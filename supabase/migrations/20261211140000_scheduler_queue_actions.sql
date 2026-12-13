-- Social scheduling 3/5: calendar and queue actions.
--
-- Adds the owner actions the calendar and queue need, all as SECURITY DEFINER functions that only the social-schedule edge
-- function (service role) can call, after it has verified the Clerk user:
--   reschedule_scheduled_target   drag-and-drop / edit time          (pending destinations only)
--   update_scheduled_target       edit the publish fields            (pending destinations only)
--   publish_scheduled_target_now  move a pending destination to "due now"
--   duplicate_scheduled_post      copy a destination into a new DRAFT
--   resolve_unknown_target        the owner checked the platform and says what happened
--   retry_failed_target           retry a failure MuAPI definitely answered with "no" (throttled, down, low balance)
--   cancel_scheduled_targets      (replaced) drafts can now be deleted too
--
-- Safe to apply while the scheduler is paused or running: every action takes the destination row lock, re-reads the status and
-- refuses anything the worker has claimed. Nothing here can send a post. Rollback notes are in docs/social-scheduling.md.

-- ---------------------------------------------------------------- drafts
alter table public.scheduled_post_targets drop constraint if exists scheduled_post_targets_status_check;
alter table public.scheduled_post_targets add constraint scheduled_post_targets_status_check
  check (status in ('draft', 'scheduled', 'processing', 'submitted', 'published', 'retry_scheduled',
                    'failed', 'cancelled', 'authorization_required', 'outcome_unknown'));

-- A draft is never claimed: both claim functions only look at 'scheduled' / 'retry_scheduled' (and the lease states).
create or replace function public.refresh_scheduled_post_status(p_post_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  n_all int; n_cancelled int; n_published int; n_active int; n_inflight int; n_draft int;
  new_status text;
begin
  select count(*),
         count(*) filter (where status = 'cancelled'),
         count(*) filter (where status = 'published'),
         count(*) filter (where status in ('scheduled', 'retry_scheduled', 'processing', 'submitted')),
         count(*) filter (where status in ('processing', 'submitted')),
         count(*) filter (where status = 'draft')
    into n_all, n_cancelled, n_published, n_active, n_inflight, n_draft
    from public.scheduled_post_targets where post_id = p_post_id;
  if n_all = 0 then return null; end if;
  if n_cancelled = n_all then new_status := 'cancelled';
  elsif n_inflight > 0 then new_status := 'publishing';
  elsif n_active > 0 then new_status := case when n_published > 0 then 'publishing' else 'scheduled' end;
  elsif n_draft > 0 and n_published = 0 then new_status := 'draft';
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

-- Same as before, plus: a draft can be deleted (cancelled) too.
create or replace function public.cancel_scheduled_targets(p_user text, p_post_id uuid default null, p_target_id uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer; pid uuid; ids uuid[];
begin
  if p_post_id is null and p_target_id is null then raise exception 'post_id or target_id required' using errcode = '22023'; end if;
  with c as (
    update public.scheduled_post_targets
       set status = 'cancelled', cancelled_at = now(), locked_until = null, updated_at = now()
     where clerk_user_id = p_user and status in ('draft', 'scheduled', 'retry_scheduled', 'authorization_required')
       and ((p_post_id is not null and post_id = p_post_id) or (p_target_id is not null and id = p_target_id))
    returning id, post_id)
  select count(*), coalesce(array_agg(distinct post_id), '{}') into n, ids from c;
  foreach pid in array ids loop perform public.refresh_scheduled_post_status(pid); end loop;
  perform public.delete_schedule_key_if_idle(p_user);
  return n;
end $$;

-- ---------------------------------------------------------------- shared helpers
create or replace function public.scheduler_target_projection(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'post_id', post_id, 'platform', platform, 'status', status,
                            'run_at', run_at, 'next_attempt_at', next_attempt_at, 'attempts', attempts)
    from public.scheduled_post_targets where id = p_id;
$$;

-- The parent's scheduled_for follows its earliest destination that is still waiting.
create or replace function public.refresh_scheduled_post_time(p_post_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_next timestamptz;
begin
  select min(run_at) into v_next from public.scheduled_post_targets
   where post_id = p_post_id and status in ('draft', 'scheduled', 'retry_scheduled', 'authorization_required');
  if v_next is not null then
    update public.scheduled_posts set scheduled_for = v_next where id = p_post_id and scheduled_for is distinct from v_next;
  end if;
end $$;

-- ---------------------------------------------------------------- reschedule (drag and drop, edit time)
-- Pending destinations only. A draft or one waiting for authorization becomes 'scheduled' (and needs the unattended-publishing
-- permission, and counts against the pending limit). The row is locked first, so a worker holding it makes this wait and then
-- see 'processing', which is refused.
create or replace function public.reschedule_scheduled_target(p_user text, p_target_id uuid, p_run_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.scheduled_post_targets%rowtype;
  v_pending int;
begin
  if p_user is null or p_user = '' then raise exception 'owner required' using errcode = '42501'; end if;
  if p_run_at is null then raise exception 'run_at is required' using errcode = '22023'; end if;
  if p_run_at < now() + interval '55 seconds' then raise exception 'run_at must be at least a minute ahead' using errcode = '22023'; end if;
  if p_run_at > now() + interval '91 days' then raise exception 'run_at must be within 90 days' using errcode = '22023'; end if;

  select * into v_row from public.scheduled_post_targets where id = p_target_id and clerk_user_id = p_user for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if v_row.status not in ('draft', 'scheduled', 'retry_scheduled', 'authorization_required') then
    raise exception 'not_editable' using errcode = 'P0001';
  end if;

  if v_row.status in ('draft', 'authorization_required') then
    if not exists (select 1 from public.social_schedule_keys where clerk_user_id = p_user and revoked_at is null) then
      raise exception 'authorization_required' using errcode = 'P0001';
    end if;
    select count(*) into v_pending from public.scheduled_post_targets
     where clerk_user_id = p_user and status in ('scheduled', 'retry_scheduled', 'processing', 'submitted');
    if v_pending + 1 > 100 then raise exception 'pending_limit' using errcode = 'P0001'; end if;
  end if;

  update public.scheduled_post_targets
     set run_at = p_run_at, next_attempt_at = p_run_at, status = 'scheduled',
         attempts = case when v_row.status in ('draft', 'authorization_required') then 0 else attempts end,
         error_code = null, last_error = null, locked_until = null, updated_at = now()
   where id = p_target_id;
  perform public.refresh_scheduled_post_time(v_row.post_id);
  perform public.refresh_scheduled_post_status(v_row.post_id);
  return public.scheduler_target_projection(p_target_id);
end $$;

-- ---------------------------------------------------------------- edit the publish fields
-- p_payload is already validated by the edge function (only the platform's own fields, size capped). It is MERGED into the
-- destination's payload; a null value removes a field.
create or replace function public.update_scheduled_target(p_user text, p_target_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.scheduled_post_targets%rowtype;
  v_merged jsonb;
begin
  if p_user is null or p_user = '' then raise exception 'owner required' using errcode = '42501'; end if;
  if jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload) > 16384 then
    raise exception 'payload must be an object under 16 KB' using errcode = '22023';
  end if;

  select * into v_row from public.scheduled_post_targets where id = p_target_id and clerk_user_id = p_user for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if v_row.status not in ('draft', 'scheduled', 'retry_scheduled', 'authorization_required') then
    raise exception 'not_editable' using errcode = 'P0001';
  end if;

  v_merged := jsonb_strip_nulls(coalesce(v_row.payload, '{}'::jsonb) || p_payload);
  -- a null in the patch means "remove it": jsonb_strip_nulls drops the patched nulls and keeps every other field
  update public.scheduled_post_targets set payload = v_merged, updated_at = now() where id = p_target_id;
  return public.scheduler_target_projection(p_target_id);
end $$;

-- ---------------------------------------------------------------- publish now
-- Makes a pending destination due immediately; the worker sends it on its next run (within about a minute, and not while the
-- global pause is on). It does NOT call MuAPI from here, so the claim and duplicate protections are the same as any scheduled post.
create or replace function public.publish_scheduled_target_now(p_user text, p_target_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.scheduled_post_targets%rowtype;
  v_pending int;
begin
  if p_user is null or p_user = '' then raise exception 'owner required' using errcode = '42501'; end if;
  select * into v_row from public.scheduled_post_targets where id = p_target_id and clerk_user_id = p_user for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if v_row.status not in ('draft', 'scheduled', 'retry_scheduled', 'authorization_required') then
    raise exception 'not_editable' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.social_schedule_keys where clerk_user_id = p_user and revoked_at is null) then
    raise exception 'authorization_required' using errcode = 'P0001';
  end if;
  if v_row.status in ('draft', 'authorization_required') then
    select count(*) into v_pending from public.scheduled_post_targets
     where clerk_user_id = p_user and status in ('scheduled', 'retry_scheduled', 'processing', 'submitted');
    if v_pending + 1 > 100 then raise exception 'pending_limit' using errcode = 'P0001'; end if;
  end if;

  update public.scheduled_post_targets
     set run_at = now(), next_attempt_at = now(), status = 'scheduled',
         attempts = case when v_row.status in ('draft', 'authorization_required') then 0 else attempts end,
         error_code = null, last_error = null, locked_until = null, updated_at = now()
   where id = p_target_id;
  perform public.refresh_scheduled_post_time(v_row.post_id);
  perform public.refresh_scheduled_post_status(v_row.post_id);
  return public.scheduler_target_projection(p_target_id);
end $$;

-- ---------------------------------------------------------------- duplicate into a draft
-- Copies one destination (any status) and its post into a NEW draft. The copy has a new idempotency key and no request id, so
-- it can never be mistaken for the original. Stored media is shared by reference (the sweep below never deletes a file another
-- unfinished post still uses). p_client_request_id makes a double click return the same draft.
create or replace function public.duplicate_scheduled_post(p_user text, p_target_id uuid, p_client_request_id text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_src public.scheduled_post_targets%rowtype;
  v_post public.scheduled_posts%rowtype;
  v_new_post uuid;
  v_new_target uuid;
  v_existing uuid;
  v_drafts int;
  v_when timestamptz := now() + interval '1 day';
begin
  if p_user is null or p_user = '' then raise exception 'owner required' using errcode = '42501'; end if;

  if nullif(p_client_request_id, '') is not null then
    select id into v_existing from public.scheduled_posts where clerk_user_id = p_user and client_request_id = p_client_request_id;
    if v_existing is not null then
      return jsonb_build_object('post_id', v_existing, 'duplicate', true,
        'target_id', (select id from public.scheduled_post_targets where post_id = v_existing order by created_at limit 1));
    end if;
  end if;

  select * into v_src from public.scheduled_post_targets where id = p_target_id and clerk_user_id = p_user;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into v_post from public.scheduled_posts where id = v_src.post_id and clerk_user_id = p_user;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;

  select count(*) into v_drafts from public.scheduled_post_targets where clerk_user_id = p_user and status = 'draft';
  if v_drafts >= 200 then raise exception 'draft_limit' using errcode = 'P0001'; end if;

  insert into public.scheduled_posts (
    clerk_user_id, media_url, media_path, thumbnail_path, media_type, studio, platforms, caption, hashtags,
    scheduled_for, status, auto_publish, scheduler, time_zone, title, description, thumbnail_url, client_request_id)
  values (
    p_user, v_post.media_url, v_post.media_path, v_post.thumbnail_path, v_post.media_type, coalesce(v_post.studio, ''),
    array[v_src.platform], v_post.caption, coalesce(v_post.hashtags, '{}'), v_when, 'draft', false, 'supabase',
    v_post.time_zone, v_post.title, v_post.description, v_post.thumbnail_url, nullif(p_client_request_id, ''))
  returning id into v_new_post;

  insert into public.scheduled_post_targets (post_id, clerk_user_id, platform, account_id, payload, run_at, next_attempt_at, status)
  values (v_new_post, p_user, v_src.platform, v_src.account_id, v_src.payload, v_when, v_when, 'draft')
  returning id into v_new_target;

  return jsonb_build_object('post_id', v_new_post, 'target_id', v_new_target, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------- retry a CONFIRMED-not-sent failure
-- Only failures where MuAPI itself answered "no" before anything was sent: it throttled us for good (rate_limited), was down
-- (provider_unavailable) or the balance was too low (insufficient_credits). Those are the only codes the worker records after a
-- definite HTTP answer without a request id, so clearing the send marker here cannot cause a double post. Anything else (a
-- rejection, an unknown outcome) stays closed; the owner can copy it to a draft instead.
create or replace function public.retry_failed_target(p_user text, p_target_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.scheduled_post_targets%rowtype;
  v_pending int;
begin
  if p_user is null or p_user = '' then raise exception 'owner required' using errcode = '42501'; end if;
  select * into v_row from public.scheduled_post_targets where id = p_target_id and clerk_user_id = p_user for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if v_row.status <> 'failed' or v_row.request_id is not null or v_row.error_code is null
     or v_row.error_code not in ('rate_limited', 'provider_unavailable', 'insufficient_credits') then
    raise exception 'not_editable' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.social_schedule_keys where clerk_user_id = p_user and revoked_at is null) then
    raise exception 'authorization_required' using errcode = 'P0001';
  end if;
  select count(*) into v_pending from public.scheduled_post_targets
   where clerk_user_id = p_user and status in ('scheduled', 'retry_scheduled', 'processing', 'submitted');
  if v_pending + 1 > 100 then raise exception 'pending_limit' using errcode = 'P0001'; end if;

  update public.scheduled_post_targets
     set status = 'scheduled', attempts = 0, submit_started_at = null, error_code = null, last_error = null, locked_until = null,
         run_at = now() + interval '1 minute', next_attempt_at = now() + interval '1 minute', updated_at = now()
   where id = p_target_id;
  perform public.refresh_scheduled_post_time(v_row.post_id);
  perform public.refresh_scheduled_post_status(v_row.post_id);
  return public.scheduler_target_projection(p_target_id);
end $$;

-- ---------------------------------------------------------------- outcome unknown: the owner checked the platform
-- 'published'      the post is there: record it as published (optionally with its link).
-- 'not_published'  the post is NOT there and the owner confirms it (p_confirmed must be true): it becomes a DRAFT with the
--                  send-attempt markers cleared and a new idempotency key, so it can be scheduled again. Nothing is resent
--                  automatically; the owner must schedule it.
create or replace function public.resolve_unknown_target(p_user text, p_target_id uuid, p_outcome text, p_confirmed boolean, p_post_url text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.scheduled_post_targets%rowtype;
  v_url text;
begin
  if p_user is null or p_user = '' then raise exception 'owner required' using errcode = '42501'; end if;
  if p_outcome not in ('published', 'not_published') then raise exception 'outcome must be published or not_published' using errcode = '22023'; end if;
  if p_confirmed is not true then raise exception 'confirmation_required' using errcode = 'P0001'; end if;

  select * into v_row from public.scheduled_post_targets where id = p_target_id and clerk_user_id = p_user for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if v_row.status <> 'outcome_unknown' then raise exception 'not_editable' using errcode = 'P0001'; end if;

  v_url := nullif(btrim(coalesce(p_post_url, '')), '');
  if v_url is not null and (char_length(v_url) > 2048 or v_url !~* '^https?://') then v_url := null; end if;

  if p_outcome = 'published' then
    update public.scheduled_post_targets
       set status = 'published', published_at = coalesce(published_at, now()), post_url = coalesce(v_url, post_url),
           error_code = null, last_error = null, locked_until = null,
           result = coalesce(result, '{}'::jsonb) || jsonb_build_object('resolved_by_owner', 'published', 'resolved_at', now()),
           updated_at = now()
     where id = p_target_id;
  else
    update public.scheduled_post_targets
       set status = 'draft', attempts = 0, submit_started_at = null, submitted_at = null, request_id = null,
           idempotency_key = gen_random_uuid(), error_code = null, last_error = null, locked_until = null,
           locked_by = null, result = jsonb_build_object('resolved_by_owner', 'not_published', 'resolved_at', now()),
           run_at = now() + interval '1 day', next_attempt_at = now() + interval '1 day', updated_at = now()
     where id = p_target_id;
  end if;
  perform public.refresh_scheduled_post_time(v_row.post_id);
  perform public.refresh_scheduled_post_status(v_row.post_id);
  return public.scheduler_target_projection(p_target_id);
end $$;

-- ---------------------------------------------------------------- media sweep: never delete a file another unfinished post uses
create or replace function public.scheduled_media_in_use_elsewhere(p_path text, p_post_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.scheduled_posts p
      join public.scheduled_post_targets t on t.post_id = p.id
     where (p.media_path = p_path or p.thumbnail_path = p_path)
       and p.id is distinct from p_post_id
       and t.status not in ('published', 'failed', 'cancelled', 'outcome_unknown'));
$$;

create or replace function public.claim_scheduled_media_to_sweep(p_limit integer default 50)
returns table (id uuid, path text) language plpgsql security definer set search_path = '' as $$
begin
  return query
  with eligible as (
    select m.id from public.scheduled_media m
     where m.released_at is null
       and (
         (m.post_id is null and m.created_at < now() - interval '24 hours')
         or (m.post_id is not null
             -- 'draft' is not finished: a draft keeps its files
             and not exists (select 1 from public.scheduled_post_targets t
                              where t.post_id = m.post_id and t.status not in ('published', 'failed', 'cancelled', 'outcome_unknown'))
             and (select max(coalesce(t.published_at, t.cancelled_at, t.updated_at)) from public.scheduled_post_targets t where t.post_id = m.post_id)
                 < now() - case when not exists (select 1 from public.scheduled_post_targets t where t.post_id = m.post_id and t.status <> 'cancelled')
                                then interval '1 day' else interval '14 days' end
             and not public.scheduled_media_in_use_elsewhere(m.path, m.post_id))
         or (m.post_id is not null and not exists (select 1 from public.scheduled_posts p where p.id = m.post_id)
             and not public.scheduled_media_in_use_elsewhere(m.path, m.post_id))
       )
     order by m.created_at
     limit greatest(1, least(coalesce(p_limit, 50), 200))
     for update of m skip locked
  ), marked as (
    update public.scheduled_media m set released_at = now() from eligible e where m.id = e.id returning m.id, m.path
  )
  select marked.id, marked.path from marked;
  return query
  select m.id, m.path from public.scheduled_media m
   where m.released_at is not null and m.released_at < now() - interval '1 hour'
   order by m.released_at limit 50;
end $$;

create or replace function public.scheduled_media_sweep_due()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.scheduled_media where released_at is not null and released_at < now() - interval '1 hour')
      or exists (select 1 from public.scheduled_media where post_id is null and released_at is null and created_at < now() - interval '24 hours')
      or exists (
        select 1 from public.scheduled_media m
         where m.released_at is null and m.post_id is not null
           and not exists (select 1 from public.scheduled_post_targets t
                            where t.post_id = m.post_id and t.status not in ('published', 'failed', 'cancelled', 'outcome_unknown'))
           and (select max(coalesce(t.published_at, t.cancelled_at, t.updated_at)) from public.scheduled_post_targets t where t.post_id = m.post_id)
               < now() - interval '1 day'
           and not public.scheduled_media_in_use_elsewhere(m.path, m.post_id));
$$;

-- ---------------------------------------------------------------- read helper: which of the owner's files may be previewed
-- The edge function signs short-lived preview links for these paths (the bucket is private).
create or replace function public.scheduled_preview_paths(p_user text, p_target_ids uuid[])
returns table (target_id uuid, media_path text, thumbnail_path text)
language sql stable security definer set search_path = '' as $$
  select t.id, p.media_path, p.thumbnail_path
    from public.scheduled_post_targets t
    join public.scheduled_posts p on p.id = t.post_id
   where t.clerk_user_id = p_user and p.clerk_user_id = p_user
     and t.id = any (p_target_ids)
     and (p.media_path is not null or p.thumbnail_path is not null)
   limit 100;
$$;

-- ---------------------------------------------------------------- grants: service role only
revoke all on function public.scheduler_target_projection(uuid) from public, anon, authenticated;
revoke all on function public.refresh_scheduled_post_time(uuid) from public, anon, authenticated;
revoke all on function public.reschedule_scheduled_target(text, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.update_scheduled_target(text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.publish_scheduled_target_now(text, uuid) from public, anon, authenticated;
revoke all on function public.duplicate_scheduled_post(text, uuid, text) from public, anon, authenticated;
revoke all on function public.resolve_unknown_target(text, uuid, text, boolean, text) from public, anon, authenticated;
revoke all on function public.retry_failed_target(text, uuid) from public, anon, authenticated;
revoke all on function public.scheduled_media_in_use_elsewhere(text, uuid) from public, anon, authenticated;
revoke all on function public.scheduled_preview_paths(text, uuid[]) from public, anon, authenticated;
revoke all on function public.cancel_scheduled_targets(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.claim_scheduled_media_to_sweep(integer) from public, anon, authenticated;
revoke all on function public.scheduled_media_sweep_due() from public, anon, authenticated;
revoke all on function public.refresh_scheduled_post_status(uuid) from public, anon, authenticated;
grant execute on function public.scheduler_target_projection(uuid) to service_role;
grant execute on function public.refresh_scheduled_post_time(uuid) to service_role;
grant execute on function public.reschedule_scheduled_target(text, uuid, timestamptz) to service_role;
grant execute on function public.update_scheduled_target(text, uuid, jsonb) to service_role;
grant execute on function public.publish_scheduled_target_now(text, uuid) to service_role;
grant execute on function public.duplicate_scheduled_post(text, uuid, text) to service_role;
grant execute on function public.resolve_unknown_target(text, uuid, text, boolean, text) to service_role;
grant execute on function public.retry_failed_target(text, uuid) to service_role;
grant execute on function public.scheduled_media_in_use_elsewhere(text, uuid) to service_role;
grant execute on function public.scheduled_preview_paths(text, uuid[]) to service_role;
grant execute on function public.cancel_scheduled_targets(text, uuid, uuid) to service_role;
grant execute on function public.claim_scheduled_media_to_sweep(integer) to service_role;
grant execute on function public.scheduled_media_sweep_due() to service_role;
grant execute on function public.refresh_scheduled_post_status(uuid) to service_role;
