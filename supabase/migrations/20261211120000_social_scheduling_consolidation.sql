-- ===========================================================================
-- social_scheduling_consolidation.sql
--
-- ONE scheduling system: Supabase Cron -> social-schedule-worker edge function -> MuAPI, with the
-- customer's MuAPI key in Supabase Vault. Replaces the two incompatible designs that shared the table
-- name public.scheduled_posts:
--   * 20261125120000_scheduled_social_posts.sql  (Vault + run_at columns)   -> REMOVED from the repo, it was never applied
--   * 20261126120000_scheduled_publishing.sql    (Netlify + jobs/results)   -> kept as history, superseded here
--
-- Shape after this migration
--   public.scheduled_posts          the POST: content, owner, time, time zone, derived status. Same table production
--                                   already has (additive columns only).
--   public.scheduled_post_targets   one row per DESTINATION (platform + connected account). Each destination has its
--                                   own status, attempts, lease, MuAPI request id and result, so one platform failing
--                                   never blocks another. The worker claims and processes THESE rows.
--   public.social_schedule_keys     reference to the customer's key in Vault (no key material in any table).
--   public.scheduler_settings       singleton: global pause switch + legacy Netlify worker switch.
--
-- Safe to apply to the live project (additive; the old Netlify worker keeps running until cutover) and to a fresh
-- database; safe to re-run. The new scheduler is installed PAUSED and its cron job is installed INACTIVE.
-- See docs/social-scheduling.md for the cutover and rollback procedure and supabase/cutover/*.sql for the steps.
--
-- Target (destination) status
--   scheduled -> processing -> submitted -> published
--   scheduled|retry_scheduled -> processing -> retry_scheduled        (only replies that certainly did NOT create the post)
--   processing -> failed | authorization_required | outcome_unknown   (never retried blindly)
--   scheduled|retry_scheduled|authorization_required -> cancelled      (owner)
--   Draft is a POST-level state. A post's status is derived from its destinations (refresh_scheduled_post_status).
-- ===========================================================================

-- ---------------------------------------------------------------- preconditions
do $$
begin
  if to_regnamespace('vault') is null then raise exception 'Supabase Vault (schema vault) is required'; end if;
  if to_regnamespace('cron') is null then raise exception 'pg_cron (schema cron) is required'; end if;
  if to_regnamespace('net') is null then raise exception 'pg_net (schema net) is required'; end if;
  if to_regclass('public.scheduled_posts') is null then
    raise exception 'public.scheduled_posts is missing: apply 20261125120000_scheduled_posts.sql and 20261126120000_scheduled_publishing.sql first';
  end if;
  if to_regclass('public.owner_notifications') is null then
    raise exception 'public.owner_notifications is missing (20261112030000_retargeting_notifications.sql)';
  end if;
end $$;

-- ---------------------------------------------------------------- global switches
create table if not exists public.scheduler_settings (
  id integer primary key default 1 check (id = 1),
  paused boolean not null default true,
  paused_reason text check (paused_reason is null or char_length(paused_reason) <= 300),
  paused_at timestamptz,
  paused_by text check (paused_by is null or char_length(paused_by) <= 120),
  -- Turned OFF during cutover: the old Netlify worker then claims nothing, whatever code is deployed.
  legacy_netlify_worker_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.scheduler_settings (id, paused, paused_reason, paused_at, paused_by)
values (1, true, 'New scheduler installed paused. Resume it during cutover.', now(), 'migration')
on conflict (id) do nothing;
alter table public.scheduler_settings enable row level security;
revoke all on public.scheduler_settings from public, anon, authenticated;
grant select, update on public.scheduler_settings to service_role;

-- ---------------------------------------------------------------- post (parent) columns
alter table public.scheduled_posts
  add column if not exists title text check (title is null or char_length(title) <= 200),
  add column if not exists description text check (description is null or char_length(description) <= 5000),
  add column if not exists thumbnail_url text check (thumbnail_url is null or char_length(thumbnail_url) <= 2048),
  add column if not exists client_request_id text check (client_request_id is null or char_length(client_request_id) between 8 and 80),
  add column if not exists scheduler text not null default 'legacy' check (scheduler in ('legacy', 'supabase')),
  add column if not exists updated_at timestamptz not null default now();

-- double-click / repeated-request protection: one post per (owner, client request id)
create unique index if not exists scheduled_posts_client_request_idx
  on public.scheduled_posts (clerk_user_id, client_request_id) where client_request_id is not null;

alter table public.scheduled_posts drop constraint if exists scheduled_posts_status_check;
alter table public.scheduled_posts add constraint scheduled_posts_status_check
  check (status in ('scheduled', 'draft', 'posted', 'failed', 'publishing', 'cancelled', 'partial'));

create or replace function public.scheduled_posts_touch()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists scheduled_posts_touch_trg on public.scheduled_posts;
create trigger scheduled_posts_touch_trg before update on public.scheduled_posts
  for each row execute function public.scheduled_posts_touch();

-- Clients no longer write posts directly: create / cancel / authorize go through the social-schedule edge function
-- (Clerk-verified, entitlement-checked, service role). Owners can still READ their posts (RLS policy from the first migration).
revoke insert, update, delete on public.scheduled_posts from anon, authenticated;
grant select on public.scheduled_posts to anon, authenticated;

-- ---------------------------------------------------------------- destinations (targets)
create table if not exists public.scheduled_post_targets (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.scheduled_posts (id) on delete cascade,
  clerk_user_id text not null,
  platform text not null check (platform in ('youtube', 'tiktok', 'instagram', 'facebook')),
  account_id bigint not null check (account_id > 0),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) < 32768),
  run_at timestamptz not null,
  status text not null default 'scheduled' check (status in (
    'scheduled', 'processing', 'submitted', 'published', 'retry_scheduled',
    'failed', 'cancelled', 'authorization_required', 'outcome_unknown')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 5),
  next_attempt_at timestamptz not null,
  locked_until timestamptz,
  locked_by text check (locked_by is null or char_length(locked_by) <= 80),
  -- written (by the worker, separately) immediately BEFORE the MuAPI call: if it is set and no request id came back,
  -- the outcome is unknown and the destination is never sent again automatically.
  submit_started_at timestamptz,
  submitted_at timestamptz,
  request_id text check (request_id is null or char_length(request_id) <= 200),
  result jsonb,
  post_url text check (post_url is null or char_length(post_url) <= 2048),
  error_code text check (error_code is null or char_length(error_code) <= 40),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  idempotency_key uuid not null default gen_random_uuid(),
  published_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scheduled_post_targets_destination_unique unique (post_id, platform, account_id)
);

create index if not exists scheduled_post_targets_due_idx
  on public.scheduled_post_targets (next_attempt_at) where status in ('scheduled', 'retry_scheduled');
create index if not exists scheduled_post_targets_inflight_idx
  on public.scheduled_post_targets (locked_until) where status in ('processing', 'submitted');
create index if not exists scheduled_post_targets_owner_idx
  on public.scheduled_post_targets (clerk_user_id, run_at desc);
create index if not exists scheduled_post_targets_post_idx
  on public.scheduled_post_targets (post_id);
create unique index if not exists scheduled_post_targets_idempotency_idx
  on public.scheduled_post_targets (idempotency_key);

alter table public.scheduled_post_targets enable row level security;
drop policy if exists "Owners read own scheduled targets" on public.scheduled_post_targets;
-- Same access model as scheduled_posts (first migration): the browser client may run as anon or authenticated with the Clerk
-- identity, and the policy only ever matches the caller's own Clerk subject, so an anonymous caller sees nothing.
create policy "Owners read own scheduled targets"
  on public.scheduled_post_targets for select to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);
revoke all on public.scheduled_post_targets from public, anon, authenticated;
grant select on public.scheduled_post_targets to anon, authenticated;
grant select, insert, update, delete on public.scheduled_post_targets to service_role;
grant select, insert, update, delete on public.scheduled_posts to service_role;

-- ---------------------------------------------------------------- customer MuAPI key (Vault)
-- No policy and no grant: the service role (edge functions) only. The key itself lives only in Vault.
create table if not exists public.social_schedule_keys (
  clerk_user_id text primary key,
  vault_secret_id uuid not null,
  authorized_at timestamptz not null default now(),
  revoked_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.social_schedule_keys enable row level security;
revoke all on public.social_schedule_keys from public, anon, authenticated;
grant select, insert, update, delete on public.social_schedule_keys to service_role;

create or replace function public.save_schedule_key(p_user text, p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare existing uuid;
begin
  select vault_secret_id into existing from public.social_schedule_keys where clerk_user_id = p_user;
  if existing is not null then
    perform vault.update_secret(existing, p_key);
    update public.social_schedule_keys set updated_at = now(), revoked_at = null where clerk_user_id = p_user;
  else
    insert into public.social_schedule_keys (clerk_user_id, vault_secret_id)
    values (p_user, vault.create_secret(p_key, 'muapi_schedule_' || p_user, 'MuAPI key for scheduled posts'));
  end if;
end $$;

create or replace function public.read_schedule_key(p_user text)
returns text language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret
    from public.social_schedule_keys k
    join vault.decrypted_secrets s on s.id = k.vault_secret_id
   where k.clerk_user_id = p_user;
$$;

-- The key is needed only while the owner has a destination that may still be sent or whose result is awaited.
create or replace function public.delete_schedule_key_if_idle(p_user text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare secret_id uuid;
begin
  if exists (
    select 1 from public.scheduled_post_targets
     where clerk_user_id = p_user and status in ('scheduled', 'retry_scheduled', 'processing', 'submitted')
  ) then return false; end if;
  select vault_secret_id into secret_id from public.social_schedule_keys where clerk_user_id = p_user;
  if secret_id is not null then
    delete from public.social_schedule_keys where clerk_user_id = p_user;
    delete from vault.secrets where id = secret_id;
  end if;
  return true;
end $$;

-- Owners whose key is no longer needed: nothing pending and nothing touched for a grace period.
create or replace function public.idle_schedule_key_owners(p_limit integer default 50)
returns table (clerk_user_id text) language sql security definer set search_path = '' as $$
  select k.clerk_user_id from public.social_schedule_keys k
   where k.updated_at < now() - interval '10 minutes'
     and not exists (
       select 1 from public.scheduled_post_targets t
        where t.clerk_user_id = k.clerk_user_id
          and (t.status in ('scheduled', 'retry_scheduled', 'processing', 'submitted')
               or t.updated_at >= now() - interval '10 minutes'))
   limit greatest(1, least(p_limit, 200));
$$;

-- Does the CALLER (verified Clerk sub) have scheduling authorized? The browser cannot read the key table.
create or replace function public.has_schedule_key()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.social_schedule_keys k
                  where k.clerk_user_id = (select auth.jwt() ->> 'sub') and k.revoked_at is null);
$$;

-- ---------------------------------------------------------------- post status (derived from its destinations)
create or replace function public.refresh_scheduled_post_status(p_post_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  n_all int; n_cancelled int; n_published int; n_active int; n_inflight int;
  new_status text;
begin
  select count(*),
         count(*) filter (where status = 'cancelled'),
         count(*) filter (where status = 'published'),
         count(*) filter (where status in ('scheduled', 'retry_scheduled', 'processing', 'submitted')),
         count(*) filter (where status in ('processing', 'submitted'))
    into n_all, n_cancelled, n_published, n_active, n_inflight
    from public.scheduled_post_targets where post_id = p_post_id;
  if n_all = 0 then return null; end if;
  if n_cancelled = n_all then new_status := 'cancelled';
  elsif n_inflight > 0 then new_status := 'publishing';
  elsif n_active > 0 then new_status := case when n_published > 0 then 'publishing' else 'scheduled' end;
  elsif n_published = n_all - n_cancelled then new_status := 'posted';
  elsif n_published > 0 then new_status := 'partial';
  else new_status := 'failed';
  end if;
  update public.scheduled_posts
     set status = new_status,
         published_at = case when new_status = 'posted' then coalesce(published_at, now()) else published_at end,
         cancelled_at = case when new_status = 'cancelled' then coalesce(cancelled_at, now()) else cancelled_at end
   where id = p_post_id and status is distinct from new_status;
  return new_status;
end $$;

-- ---------------------------------------------------------------- create (atomic, idempotent)
create or replace function public.create_scheduled_post(p_user text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  existing_id uuid;
  new_post_id uuid;
  when_at timestamptz;
  pending int;
  t jsonb;
  tz text;
  plats text[];
  created jsonb := '[]'::jsonb;
  tid uuid;
begin
  if p_user is null or p_user = '' then raise exception 'owner required' using errcode = '42501'; end if;
  if jsonb_typeof(p -> 'targets') is distinct from 'array' or jsonb_array_length(p -> 'targets') not between 1 and 8 then
    raise exception 'targets must be 1 to 8 destinations' using errcode = '22023';
  end if;

  -- a repeated request (double click, retry, duplicate batch) returns the post that already exists
  if nullif(p ->> 'client_request_id', '') is not null then
    select id into existing_id from public.scheduled_posts
     where clerk_user_id = p_user and client_request_id = p ->> 'client_request_id';
    if existing_id is not null then
      return jsonb_build_object('post_id', existing_id, 'duplicate', true,
        'targets', coalesce((select jsonb_agg(id order by created_at) from public.scheduled_post_targets where post_id = existing_id), '[]'::jsonb));
    end if;
  end if;

  if not exists (select 1 from public.social_schedule_keys where clerk_user_id = p_user and revoked_at is null) then
    raise exception 'authorization_required' using errcode = 'P0001';
  end if;

  when_at := (p ->> 'scheduled_for')::timestamptz;
  if when_at is null or when_at < now() + interval '55 seconds' then raise exception 'scheduled_for must be at least a minute ahead' using errcode = '22023'; end if;
  if when_at > now() + interval '91 days' then raise exception 'scheduled_for must be within 90 days' using errcode = '22023'; end if;

  select count(*) into pending from public.scheduled_post_targets
   where clerk_user_id = p_user and status in ('scheduled', 'retry_scheduled', 'processing', 'submitted');
  if pending + jsonb_array_length(p -> 'targets') > 100 then raise exception 'pending_limit' using errcode = 'P0001'; end if;

  tz := nullif(p ->> 'time_zone', '');
  select array_agg(distinct (x ->> 'platform')) into plats from jsonb_array_elements(p -> 'targets') x;

  insert into public.scheduled_posts (
    clerk_user_id, media_url, media_type, studio, platforms, caption, hashtags, scheduled_for, status,
    auto_publish, scheduler, time_zone, title, description, thumbnail_url, client_request_id)
  values (
    p_user, p ->> 'media_url', coalesce(nullif(p ->> 'media_type', ''), 'video'), coalesce(p ->> 'studio', ''),
    plats, coalesce(p ->> 'caption', ''),
    coalesce((select array_agg(h) from jsonb_array_elements_text(coalesce(p -> 'hashtags', '[]'::jsonb)) h), '{}'),
    when_at, 'scheduled', false, 'supabase', tz, p ->> 'title', p ->> 'description',
    nullif(p ->> 'thumbnail_url', ''), nullif(p ->> 'client_request_id', ''))
  returning id into new_post_id;

  for t in select * from jsonb_array_elements(p -> 'targets') loop
    insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, payload, run_at, next_attempt_at)
    values (new_post_id, p_user, t ->> 'platform', (t ->> 'account_id')::bigint, coalesce(t -> 'payload', '{}'::jsonb), when_at, when_at)
    returning id into tid;
    created := created || to_jsonb(tid);
  end loop;

  return jsonb_build_object('post_id', new_post_id, 'duplicate', false, 'targets', created);
end $$;

-- ---------------------------------------------------------------- claim / recover / release (worker)
-- Atomically claim due destinations. FOR UPDATE SKIP LOCKED: two overlapping worker runs never take the same row.
-- A claimed destination gets a LEASE (locked_until). 'submitted' destinations whose lease ended are re-claimed only to
-- CHECK their result; they are never sent again. Returns nothing while the scheduler is paused.
create or replace function public.claim_due_scheduler_targets(
  p_limit integer default 10, p_lease_seconds integer default 90, p_worker text default null)
returns setof public.scheduled_post_targets
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.scheduler_settings where id = 1 and paused) then return; end if;
  return query
  with due as (
    select t.id from public.scheduled_post_targets t
     where (t.status in ('scheduled', 'retry_scheduled') and t.next_attempt_at <= now())
        or (t.status = 'submitted' and coalesce(t.locked_until, now()) <= now())
     -- New submissions go first; follow-ups of already-submitted posts rotate by least recently touched, so a
     -- few slow-to-finish destinations can never starve the rest of the queue.
     order by (t.status = 'submitted'),
              case when t.status = 'submitted' then t.updated_at else t.next_attempt_at end,
              t.id
     limit greatest(1, least(p_limit, 50))
     for update skip locked
  )
  update public.scheduled_post_targets t
     set status = case when t.status = 'submitted' then 'submitted' else 'processing' end,
         attempts = case when t.status = 'submitted' then t.attempts else t.attempts + 1 end,
         locked_until = now() + make_interval(secs => greatest(30, p_lease_seconds)),
         locked_by = p_worker,
         updated_at = now()
    from due where t.id = due.id
  returning t.*;
end $$;

-- A destination stuck in 'processing' (lease ended, worker presumably died).
--   submit marker never written -> nothing was sent: back to 'scheduled', the attempt is refunded.
--   submit marker written, no request id -> the post MAY exist: 'outcome_unknown'. NEVER re-sent automatically
--   (a missed post is recoverable by the owner; a duplicate public post is not).
create or replace function public.recover_stuck_scheduler_targets()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare unknown_ids uuid[]; released_ids uuid[]; pid uuid;
begin
  with u as (
    update public.scheduled_post_targets
       set status = 'outcome_unknown', error_code = 'outcome_unknown', locked_until = null,
           last_error = 'Publishing was interrupted, so it is unknown whether this post went out. Check the platform before posting it again.',
           updated_at = now()
     where status = 'processing' and locked_until < now() and submit_started_at is not null and request_id is null
    returning id)
  select coalesce(array_agg(id), '{}') into unknown_ids from u;
  with r as (
    update public.scheduled_post_targets
       set status = 'scheduled', attempts = greatest(0, attempts - 1), next_attempt_at = now(),
           locked_until = null, locked_by = null, updated_at = now()
     where status = 'processing' and locked_until < now() and submit_started_at is null
    returning id)
  select coalesce(array_agg(id), '{}') into released_ids from r;
  for pid in select distinct post_id from public.scheduled_post_targets where id = any (unknown_ids || released_ids) loop
    perform public.refresh_scheduled_post_status(pid);
  end loop;
  return jsonb_build_object('outcome_unknown', coalesce(array_length(unknown_ids, 1), 0), 'released', coalesce(array_length(released_ids, 1), 0));
end $$;

-- Hand a claimed destination back WITHOUT consuming an attempt (e.g. the run is out of time or MuAPI throttled the whole run).
create or replace function public.release_scheduler_target(p_id uuid, p_next timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.scheduled_post_targets
     set status = 'scheduled', attempts = greatest(0, attempts - 1), next_attempt_at = coalesce(p_next, now()),
         locked_until = null, locked_by = null, updated_at = now()
   where id = p_id and status = 'processing' and submit_started_at is null;
end $$;

-- ---------------------------------------------------------------- owner actions
create or replace function public.cancel_scheduled_targets(p_user text, p_post_id uuid default null, p_target_id uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer; pid uuid; ids uuid[];
begin
  if p_post_id is null and p_target_id is null then raise exception 'post_id or target_id required' using errcode = '22023'; end if;
  -- Only destinations that have not started publishing. A row the worker holds is locked: this waits, re-checks the status
  -- and then (correctly) skips it.
  with c as (
    update public.scheduled_post_targets
       set status = 'cancelled', cancelled_at = now(), locked_until = null, updated_at = now()
     where clerk_user_id = p_user and status in ('scheduled', 'retry_scheduled', 'authorization_required')
       and ((p_post_id is not null and post_id = p_post_id) or (p_target_id is not null and id = p_target_id))
    returning id, post_id)
  select count(*), coalesce(array_agg(distinct post_id), '{}') into n, ids from c;
  foreach pid in array ids loop perform public.refresh_scheduled_post_status(pid); end loop;
  perform public.delete_schedule_key_if_idle(p_user);
  return n;
end $$;

-- Owner turns unattended publishing off. Destinations not yet sent stop and are flagged; ones already with MuAPI keep their
-- key until their result is known. The key is deleted as soon as nothing needs it.
create or replace function public.revoke_schedule_authorization(p_user text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n integer; pid uuid; ids uuid[]; deleted boolean;
begin
  with c as (
    update public.scheduled_post_targets
       set status = 'authorization_required', error_code = 'authorization_revoked', locked_until = null,
           last_error = 'Automatic publishing was turned off. Authorize it again to resume this post.', updated_at = now()
     where clerk_user_id = p_user and status in ('scheduled', 'retry_scheduled')
    returning id, post_id)
  select count(*), coalesce(array_agg(distinct post_id), '{}') into n, ids from c;
  foreach pid in array ids loop perform public.refresh_scheduled_post_status(pid); end loop;
  update public.social_schedule_keys set revoked_at = now(), updated_at = now() where clerk_user_id = p_user;
  deleted := public.delete_schedule_key_if_idle(p_user);
  return jsonb_build_object('affected', n, 'key_deleted', deleted);
end $$;

-- Owner authorizes again (key already saved): destinations that were waiting for authorization and are still in the future resume.
create or replace function public.resume_after_authorization(p_user text)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer; pid uuid; ids uuid[];
begin
  with c as (
    update public.scheduled_post_targets
       set status = 'scheduled', error_code = null, last_error = null, attempts = 0, next_attempt_at = run_at, updated_at = now()
     where clerk_user_id = p_user and status = 'authorization_required' and error_code in ('authorization_revoked', 'invalid_key')
       and run_at >= now() + interval '1 minute'
    returning id, post_id)
  select count(*), coalesce(array_agg(distinct post_id), '{}') into n, ids from c;
  foreach pid in array ids loop perform public.refresh_scheduled_post_status(pid); end loop;
  -- Already-due destinations that never reached muapi (no request id) go out one minute from now. A rejected key
  -- (401) means nothing was sent, so its submit marker is cleared; a revoked authorization never wrote one.
  with c as (
    update public.scheduled_post_targets
       set status = 'scheduled', error_code = null, last_error = null, attempts = 0,
           submit_started_at = case when error_code = 'invalid_key' then null else submit_started_at end,
           next_attempt_at = now() + interval '1 minute', updated_at = now()
     where clerk_user_id = p_user and status = 'authorization_required' and error_code in ('authorization_revoked', 'invalid_key')
       and run_at < now() + interval '1 minute' and run_at >= now() - interval '7 days' and request_id is null
       and (submit_started_at is null or error_code = 'invalid_key')
    returning id, post_id)
  select count(*) + n, coalesce(array_agg(distinct post_id), '{}') into n, ids from c;
  foreach pid in array ids loop perform public.refresh_scheduled_post_status(pid); end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- pause switch
create or replace function public.set_scheduler_paused(p_paused boolean, p_reason text default null, p_by text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update public.scheduler_settings
     set paused = p_paused,
         paused_reason = case when p_paused then left(coalesce(p_reason, 'Paused'), 300) else null end,
         paused_at = case when p_paused then now() else null end,
         paused_by = case when p_paused then left(coalesce(p_by, 'unknown'), 120) else null end,
         updated_at = now()
   where id = 1;
  return public.scheduler_state();
end $$;

create or replace function public.scheduler_state()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('paused', paused, 'paused_reason', paused_reason, 'paused_at', paused_at,
                            'legacy_netlify_worker_enabled', legacy_netlify_worker_enabled)
    from public.scheduler_settings where id = 1;
$$;

-- ---------------------------------------------------------------- legacy Netlify worker gate
-- Same signature and body as 20261126120000, plus the cutover switch. Until scheduler_settings.legacy_netlify_worker_enabled is
-- turned off (default ON) this behaves exactly as before. Once off, the Netlify timer claims nothing whatever code is deployed.
create or replace function public.claim_due_scheduled_posts(p_limit integer default 10, p_lock_seconds integer default 90)
returns setof public.scheduled_posts
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.scheduler_settings where id = 1 and not legacy_netlify_worker_enabled) then return; end if;
  return query
  with due as (
    select s.id from public.scheduled_posts s
    where s.auto_publish and s.jobs is not null and s.scheduler = 'legacy'
      and ((s.status = 'scheduled' and s.scheduled_for <= now() and coalesce(s.next_attempt_at, s.scheduled_for) <= now())
        or (s.status = 'publishing' and coalesce(s.locked_until, now()) <= now()))
    order by coalesce(s.locked_until, s.scheduled_for), s.scheduled_for
    limit greatest(1, least(p_limit, 50))
    for update skip locked
  )
  update public.scheduled_posts t
     set status = 'publishing', locked_until = now() + make_interval(secs => greatest(30, p_lock_seconds))
    from due where t.id = due.id
  returning t.*;
end $$;
revoke all on function public.claim_due_scheduled_posts(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_due_scheduled_posts(integer, integer) to service_role;

-- ---------------------------------------------------------------- hand existing legacy jobs to the new scheduler
-- import_legacy_scheduled_posts() turns every legacy automatic job (jobs[] + results[]) into one destination row per
-- platform/account, preserving what is already known: published stays published, a post MuAPI already accepted is only CHECKED
-- (never re-sent), a send that was in progress or ambiguous becomes outcome_unknown. It is RE-RUNNABLE: posts the old worker is
-- still working on (a live lease) are skipped and picked up by the next run, so the cutover runs it again
-- AFTER the legacy worker is frozen and drained (supabase/cutover/02b_import_legacy.sql). Destinations on platforms the app no
-- longer offers (linkedin, pinterest, threads, x) are not carried over.
--
-- Credentials: legacy keys are AES-encrypted by the Netlify function with SCHEDULER_KEY_SECRET and cannot be read here, so the
-- new worker has no key for those owners. Their waiting destinations become 'authorization_required' (the owner reconnects once and
-- resume_after_authorization puts them back); a legacy post already sent to MuAPI cannot be followed without a key, so it
-- becomes 'outcome_unknown' (confirm on the platform). Nothing is ever published with a key we do not hold.
create or replace function public.import_legacy_scheduled_posts()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  p record; j jsonb; r jsonb; tstatus text; rid text; has_key boolean; imported integer := 0;
begin
  for p in
    select * from public.scheduled_posts sp
     where sp.scheduler = 'legacy' and sp.auto_publish and sp.jobs is not null
       and coalesce(sp.locked_until, '-infinity'::timestamptz) <= now()
       and not exists (select 1 from public.scheduled_post_targets t where t.post_id = sp.id)
     for update skip locked
  loop
    has_key := exists (select 1 from public.social_schedule_keys k where k.clerk_user_id = p.clerk_user_id and k.revoked_at is null);
    for j in select * from jsonb_array_elements(p.jobs) loop
      continue when (j ->> 'platform') not in ('youtube', 'tiktok', 'instagram', 'facebook');
      select e into r from jsonb_array_elements(coalesce(p.results, '[]'::jsonb)) e
       where e ->> 'platform' = j ->> 'platform' and e ->> 'account_id' = j ->> 'account_id' limit 1;
      rid := nullif(r ->> 'request_id', '');
      tstatus := case
        when p.status = 'cancelled' then 'cancelled'
        when r ->> 'status' = 'published' then 'published'
        when r ->> 'status' = 'processing' and rid is not null then case when has_key then 'submitted' else 'outcome_unknown' end
        when r ->> 'status' = 'submitting' or coalesce((r ->> 'ambiguous')::boolean, false) then 'outcome_unknown'
        when r ->> 'status' = 'failed' and coalesce((r ->> 'retryable')::boolean, false) then case when has_key then 'retry_scheduled' else 'authorization_required' end
        when r ->> 'status' = 'failed' then 'failed'
        else case when has_key then 'scheduled' else 'authorization_required' end end;
      insert into public.scheduled_post_targets (
        post_id, clerk_user_id, platform, account_id, payload, run_at, next_attempt_at, status, attempts,
        request_id, post_url, last_error, error_code, published_at, submitted_at, cancelled_at)
      values (
        p.id, p.clerk_user_id, j ->> 'platform', (j ->> 'account_id')::bigint, coalesce(j -> 'payload', '{}'::jsonb),
        coalesce(p.scheduled_for, now()),
        case when tstatus = 'retry_scheduled' then coalesce(nullif(r ->> 'retry_at', '')::timestamptz, now()) else coalesce(p.scheduled_for, now()) end,
        tstatus, coalesce((r ->> 'attempts')::int, 0), rid, left(r ->> 'url', 2048),
        case
          when tstatus = 'authorization_required' then 'Automatic publishing needs to be authorized again after the scheduler upgrade. Reconnect to resume this post.'
          when tstatus = 'outcome_unknown' and rid is not null then 'This post was sent before the scheduler upgrade and cannot be followed automatically. Check the platform before sending it again.'
          else left(r ->> 'error', 500) end,
        case
          when tstatus = 'authorization_required' then 'authorization_revoked'
          when tstatus = 'outcome_unknown' then 'outcome_unknown' end,
        case when tstatus = 'published' then coalesce(nullif(r ->> 'published_at', '')::timestamptz, now()) end,
        case when tstatus = 'submitted' then now() end,
        case when tstatus = 'cancelled' then coalesce(p.cancelled_at, now()) end)
      on conflict (post_id, platform, account_id) do nothing;
    end loop;
    update public.scheduled_posts set scheduler = 'supabase', auto_publish = false where id = p.id;
    perform public.refresh_scheduled_post_status(p.id);
    imported := imported + 1;
  end loop;
  return imported;
end $$;
revoke all on function public.import_legacy_scheduled_posts() from public, anon, authenticated;
grant execute on function public.import_legacy_scheduled_posts() to service_role;
-- First pass at migration time; the cutover runs it again after the old worker is frozen and drained.
select public.import_legacy_scheduled_posts();

-- ---------------------------------------------------------------- cron wake-up (installed INACTIVE)
-- Wakes the one shared worker once a minute, but only when it is not paused, a Vault secret exists and there is work.
create or replace function public.run_social_schedule_worker()
returns void language plpgsql security definer set search_path = '' as $$
declare cron_secret text; worker_url text;
begin
  select decrypted_secret into cron_secret from vault.decrypted_secrets where name = 'social_schedule_cron_secret';
  if cron_secret is null then return; end if;
  if exists (select 1 from public.scheduler_settings where id = 1 and paused) then return; end if;
  if not exists (
    select 1 from public.scheduled_post_targets
     where (status in ('scheduled', 'retry_scheduled') and next_attempt_at <= now())
        or (status in ('processing', 'submitted') and coalesce(locked_until, now()) <= now())
  ) and not exists (select 1 from public.social_schedule_keys where revoked_at is not null) then
    return;
  end if;
  select decrypted_secret into worker_url from vault.decrypted_secrets where name = 'social_schedule_worker_url';
  perform net.http_post(
    url := coalesce(worker_url, 'https://bzxohkrxcwodllketcpz.supabase.co/functions/v1/social-schedule-worker'),
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', cron_secret));
exception when others then
  return; -- the next minute retries; a failed wake-up must never raise
end $$;

-- Function privileges: service role only (cron runs as postgres).
revoke all on function public.save_schedule_key(text, text) from public, anon, authenticated;
revoke all on function public.read_schedule_key(text) from public, anon, authenticated;
revoke all on function public.delete_schedule_key_if_idle(text) from public, anon, authenticated;
revoke all on function public.refresh_scheduled_post_status(uuid) from public, anon, authenticated;
revoke all on function public.create_scheduled_post(text, jsonb) from public, anon, authenticated;
revoke all on function public.claim_due_scheduler_targets(integer, integer, text) from public, anon, authenticated;
revoke all on function public.recover_stuck_scheduler_targets() from public, anon, authenticated;
revoke all on function public.release_scheduler_target(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.cancel_scheduled_targets(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.revoke_schedule_authorization(text) from public, anon, authenticated;
revoke all on function public.resume_after_authorization(text) from public, anon, authenticated;
revoke all on function public.set_scheduler_paused(boolean, text, text) from public, anon, authenticated;
revoke all on function public.scheduler_state() from public, anon, authenticated;
revoke all on function public.run_social_schedule_worker() from public, anon, authenticated;
revoke all on function public.idle_schedule_key_owners(integer) from public, anon, authenticated;
revoke all on function public.has_schedule_key() from public;
grant execute on function public.save_schedule_key(text, text) to service_role;
grant execute on function public.read_schedule_key(text) to service_role;
grant execute on function public.delete_schedule_key_if_idle(text) to service_role;
grant execute on function public.idle_schedule_key_owners(integer) to service_role;
grant execute on function public.refresh_scheduled_post_status(uuid) to service_role;
grant execute on function public.create_scheduled_post(text, jsonb) to service_role;
grant execute on function public.claim_due_scheduler_targets(integer, integer, text) to service_role;
grant execute on function public.recover_stuck_scheduler_targets() to service_role;
grant execute on function public.release_scheduler_target(uuid, timestamptz) to service_role;
grant execute on function public.cancel_scheduled_targets(text, uuid, uuid) to service_role;
grant execute on function public.revoke_schedule_authorization(text) to service_role;
grant execute on function public.resume_after_authorization(text) to service_role;
grant execute on function public.set_scheduler_paused(boolean, text, text) to service_role;
grant execute on function public.scheduler_state() to service_role;
grant execute on function public.has_schedule_key() to authenticated, service_role;

-- Create the cron job only if it does not exist, and leave it INACTIVE: cutover step 9 activates it.
do $$
declare jid bigint;
begin
  if not exists (select 1 from cron.job where jobname = 'social-schedule-worker') then
    select cron.schedule('social-schedule-worker', '* * * * *', 'select public.run_social_schedule_worker();') into jid;
    perform cron.alter_job(jid, active := false);
  end if;
end $$;
