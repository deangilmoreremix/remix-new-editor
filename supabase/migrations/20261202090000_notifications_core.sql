-- ===========================================================================
-- notifications_core.sql — generic owner notifications on top of owner_notifications
--
-- owner_notifications already powers the bell, Web Push, e-mail and quiet hours, but it only
-- knew nine retarget types (plus post_published / post_failed) and every row was tied to a
-- published video. This makes it a general event store WITHOUT a second pipeline:
--
--   * new columns: category, priority, resource_type, resource_id, action_url, archived_at, expires_at
--   * the closed `type` list becomes a format check, so a new event type needs no migration
--     (retarget_push_types_ok follows)
--   * emit_notification(): the one way a signed-in app (or, via emit_notification_for, a
--     server job) records an event. It respects the owner's in-app / category preferences,
--     dedupes on (owner, dedupe_key), rate-limits, validates the link, and never raises.
--     The existing push / e-mail trigger fires on the insert, as before.
--   * read / unread / archive / delete RPCs, unread counts per category
--   * notification_delivery_log: what the server actually did per channel (no "delivered"
--     claim: only what the push service or mail provider accepted)
--   * prune_owner_notifications(): expiry and retention
--
-- Additive and safe to re-run. Existing rows are back-filled. Nothing existing is renamed.
-- ===========================================================================

-- ---------------------------------------------------------------- columns
alter table public.owner_notifications
  add column if not exists category text,
  add column if not exists priority text not null default 'normal',
  add column if not exists resource_type text,
  add column if not exists resource_id text,
  add column if not exists action_url text,
  add column if not exists archived_at timestamptz,
  add column if not exists expires_at timestamptz;

alter table public.owner_notifications drop constraint if exists owner_notifications_priority_check;
alter table public.owner_notifications add constraint owner_notifications_priority_check
  check (priority in ('low', 'normal', 'high', 'urgent'));
alter table public.owner_notifications drop constraint if exists owner_notifications_category_check;
alter table public.owner_notifications add constraint owner_notifications_category_check
  check (category is null or category ~ '^[a-z][a-z0-9_]{0,39}$');
alter table public.owner_notifications drop constraint if exists owner_notifications_action_url_check;
alter table public.owner_notifications add constraint owner_notifications_action_url_check
  check (action_url is null or (char_length(action_url) <= 500 and action_url ~ '^/[^/\\]' ));

-- A new event type is a string, not a migration: lower-case words with _ or .
alter table public.owner_notifications drop constraint if exists owner_notifications_type_check;
alter table public.owner_notifications add constraint owner_notifications_type_check
  check (type ~ '^[a-z][a-z0-9_.]{0,63}$');

create or replace function public.retarget_push_types_ok(types text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select types is null or not exists (select 1 from unnest(types) t where t is null or t !~ '^[a-z][a-z0-9_.]{0,63}$');
$$;

-- ---------------------------------------------------------------- preferences
-- NULL enabled_categories = every category (the default). dnd_until = "Do Not Disturb" until that time.
alter table public.retarget_preferences
  add column if not exists enabled_categories text[],
  add column if not exists dnd_until timestamptz;

-- ---------------------------------------------------------------- category defaults
create or replace function public._alert_category(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_type = 'new_lead' then 'leads'
    when p_type in ('high_interest', 'followup_opportunity', 'interest_surge', 'returning_engagement') then 'hot_prospects'
    when p_type in ('milestone', 'pricing_cta', 'contact_cta') then 'video_engagement'
    when p_type = 'daily_digest' then 'analytics'
    when p_type in ('post_published', 'post_failed') then 'social'
    else 'system'
  end;
$$;

-- Rows written by the existing triggers (_notify) get a category and a sensible priority automatically.
create or replace function public._owner_notifications_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category is null then new.category := public._alert_category(new.type); end if;
  if new.priority = 'normal' and new.type in ('new_lead', 'high_interest', 'followup_opportunity') then new.priority := 'high'; end if;
  return new;
end;
$$;

create or replace trigger owner_notifications_defaults
  before insert on public.owner_notifications
  for each row execute function public._owner_notifications_defaults();

update public.owner_notifications set category = public._alert_category(type) where category is null;
update public.owner_notifications set priority = 'high' where priority = 'normal' and type in ('new_lead', 'high_interest', 'followup_opportunity');

create index if not exists owner_notifications_category_idx
  on public.owner_notifications (clerk_user_id, category, created_at desc);
create index if not exists owner_notifications_expiry_idx
  on public.owner_notifications (expires_at) where expires_at is not null;

-- ---------------------------------------------------------------- RLS / grants
drop policy if exists "Owners delete own notifications" on public.owner_notifications;
create policy "Owners delete own notifications" on public.owner_notifications for delete to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);
grant delete on public.owner_notifications to authenticated;
grant update (archived_at) on public.owner_notifications to authenticated; -- read_at was already editable; nothing else is

-- ---------------------------------------------------------------- emit
-- Server side (service role only): record an event for a named owner.
create or replace function public.emit_notification_for(
  p_owner text, p_type text, p_category text, p_title text, p_summary text,
  p_priority text default 'normal', p_action_url text default null,
  p_resource_type text default null, p_resource_id text default null,
  p_metrics jsonb default '{}'::jsonb, p_dedupe text default null, p_expires_at timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pref public.retarget_preferences;
  v_id uuid;
  v_cat text := lower(coalesce(nullif(p_category, ''), public._alert_category(p_type)));
  v_url text := nullif(p_action_url, '');
  v_metrics jsonb := coalesce(p_metrics, '{}'::jsonb);
begin
  begin
    if p_owner is null or p_owner = '' then return null; end if;
    if p_type is null or p_type !~ '^[a-z][a-z0-9_.]{0,63}$' then return null; end if;
    if v_cat !~ '^[a-z][a-z0-9_]{0,39}$' then v_cat := 'system'; end if;
    if coalesce(btrim(p_title), '') = '' then return null; end if;
    -- only same-site relative links: never "//host", "/\host" or an absolute URL
    if v_url is not null and (char_length(v_url) > 500 or v_url !~ '^/[^/\\]') then v_url := null; end if;
    if jsonb_typeof(v_metrics) is distinct from 'object' or length(v_metrics::text) > 4000 then v_metrics := '{}'::jsonb; end if;

    select * into pref from public.retarget_preferences where clerk_user_id = p_owner;
    if found then
      if not pref.in_app then return null; end if;
      if pref.enabled_categories is not null and not (v_cat = any(pref.enabled_categories)) then return null; end if;
    end if;

    insert into public.owner_notifications
      (clerk_user_id, type, category, priority, title, summary, action_url, resource_type, resource_id, metrics, dedupe_key, expires_at)
    values
      (p_owner, p_type, v_cat,
       case when p_priority in ('low', 'normal', 'high', 'urgent') then p_priority else 'normal' end,
       left(btrim(p_title), 200), left(coalesce(p_summary, ''), 600), v_url,
       left(p_resource_type, 40), left(p_resource_id, 120), v_metrics,
       coalesce(nullif(p_dedupe, ''), gen_random_uuid()::text), p_expires_at)
    -- A repeat of the same event (same dedupe key) UPDATES the card (e.g. a progress notification) instead of adding another,
    -- and does not push again: the push trigger only fires on insert.
    on conflict (clerk_user_id, dedupe_key) do update
      set title = excluded.title, summary = excluded.summary, metrics = excluded.metrics,
          priority = excluded.priority, action_url = excluded.action_url
    returning id into v_id;
    return v_id;
  exception when others then
    return null; -- an alert problem must never break the operation that raised it
  end;
end;
$$;
revoke all on function public.emit_notification_for(text, text, text, text, text, text, text, text, text, jsonb, text, timestamptz) from public, anon, authenticated;
grant execute on function public.emit_notification_for(text, text, text, text, text, text, text, text, text, jsonb, text, timestamptz) to service_role;

-- Signed-in app: the owner is ALWAYS the caller's own account (auth.jwt() ->> 'sub'), never a parameter.
-- Rate limit: at most 60 client-raised events a minute per account.
create or replace function public.emit_notification(
  p_type text, p_category text, p_title text, p_summary text,
  p_priority text default 'normal', p_action_url text default null,
  p_resource_type text default null, p_resource_id text default null,
  p_metrics jsonb default '{}'::jsonb, p_dedupe text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me text := auth.jwt() ->> 'sub';
  recent integer;
begin
  if me is null or me = '' then raise exception 'not signed in' using errcode = '28000'; end if;
  select count(*) into recent from public.owner_notifications
   where clerk_user_id = me and created_at > now() - interval '1 minute' and metrics ->> 'src' = 'client';
  if recent >= 60 then return null; end if;
  return public.emit_notification_for(
    me, p_type, p_category, p_title, p_summary, p_priority, p_action_url, p_resource_type, p_resource_id,
    case when jsonb_typeof(coalesce(p_metrics, '{}'::jsonb)) = 'object' then coalesce(p_metrics, '{}'::jsonb) || '{"src":"client"}'::jsonb else '{"src":"client"}'::jsonb end,
    p_dedupe, null);
end;
$$;
revoke all on function public.emit_notification(text, text, text, text, text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.emit_notification(text, text, text, text, text, text, text, text, jsonb, text) to authenticated;

-- ---------------------------------------------------------------- read state RPCs (invoker: row security applies)
create or replace function public.mark_notifications_unread(p_ids uuid[])
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare n integer;
begin
  update public.owner_notifications set read_at = null where read_at is not null and id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- p_archived true = archive, false = restore. p_ids NULL = every notification of the owner.
create or replace function public.archive_notifications(p_ids uuid[], p_archived boolean default true)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare n integer;
begin
  update public.owner_notifications
     set archived_at = case when p_archived then now() else null end
   where (archived_at is not null) is distinct from p_archived and (p_ids is null or id = any(p_ids));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- p_ids NULL = clear the owner's whole history.
create or replace function public.delete_notifications(p_ids uuid[] default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare n integer;
begin
  delete from public.owner_notifications where p_ids is null or id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- The bell counts only what is unread, not archived, not expired.
create or replace function public.owner_unread_notifications()
returns bigint
language sql stable security invoker set search_path = ''
as $$ select count(*) from public.owner_notifications
       where read_at is null and archived_at is null and (expires_at is null or expires_at > now()); $$;

create or replace function public.owner_unread_by_category()
returns table (category text, unread bigint)
language sql stable security invoker set search_path = ''
as $$ select coalesce(category, 'system'), count(*) from public.owner_notifications
       where read_at is null and archived_at is null and (expires_at is null or expires_at > now())
       group by 1; $$;

revoke all on function public.mark_notifications_unread(uuid[]) from public, anon;
revoke all on function public.archive_notifications(uuid[], boolean) from public, anon;
revoke all on function public.delete_notifications(uuid[]) from public, anon;
revoke all on function public.owner_unread_by_category() from public, anon;
grant execute on function public.mark_notifications_unread(uuid[]) to authenticated;
grant execute on function public.archive_notifications(uuid[], boolean) to authenticated;
grant execute on function public.delete_notifications(uuid[]) to authenticated;
grant execute on function public.owner_unread_by_category() to authenticated;

-- ---------------------------------------------------------------- delivery log
-- What the server did per channel. 'sent' means the push service / mail provider accepted it, not that a person saw it.
create table if not exists public.notification_delivery_log (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.owner_notifications (id) on delete cascade,
  clerk_user_id text not null,
  channel text not null check (channel in ('push', 'email')),
  status text not null check (status in ('sent', 'failed', 'removed', 'skipped')),
  attempts integer not null default 1 check (attempts >= 0),
  reason text check (reason is null or char_length(reason) <= 60),
  created_at timestamptz not null default now()
);
create index if not exists notification_delivery_log_note_idx on public.notification_delivery_log (notification_id);
create index if not exists notification_delivery_log_owner_idx on public.notification_delivery_log (clerk_user_id, created_at desc);
alter table public.notification_delivery_log enable row level security;
drop policy if exists "Owners read own delivery log" on public.notification_delivery_log;
create policy "Owners read own delivery log" on public.notification_delivery_log for select to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);
revoke all on public.notification_delivery_log from anon, authenticated;
grant select on public.notification_delivery_log to authenticated;

-- ---------------------------------------------------------------- retention
-- Expired rows go; archived rows after p_archived_days; read rows after p_read_days. Unread rows are kept.
create or replace function public.prune_owner_notifications(p_read_days integer default 90, p_archived_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  delete from public.owner_notifications
   where (expires_at is not null and expires_at < now())
      or (archived_at is not null and archived_at < now() - make_interval(days => greatest(1, p_archived_days)))
      or (read_at is not null and read_at < now() - make_interval(days => greatest(1, p_read_days)));
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.prune_owner_notifications(integer, integer) from public, anon, authenticated;
grant execute on function public.prune_owner_notifications(integer, integer) to service_role;
