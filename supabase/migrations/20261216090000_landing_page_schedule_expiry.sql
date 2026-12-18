-- ===========================================================================
-- landing_page_schedule_expiry.sql
--
-- Video Pages: an optional "go live at" time and an optional "expires at" time per page, enforced IN THE
-- DATABASE (not only in the browser), plus an optional message / https redirect shown after expiry.
--
-- Additive and idempotent: four new NULLABLE columns (null = no limit, so every existing published page and URL
-- behaves exactly as before), `create or replace` functions, drop-and-recreate of one policy.
--
-- Where a page is gated (all now require go_live_at <= now() < expires_at, when set):
--   * RLS policy "Anyone reads published landing pages": anon / visitor reads of the page row, which is what the
--     /p/<slug> viewer (fetchPublicPage) and the page-meta edge function use. Outside the window the row is simply
--     not returned, so no content, title, poster or config reaches the visitor.
--   * record_page_event, landing_page_record_event, record_page_interaction, record_page_heat: no views, plays or
--     heat are recorded for a page that is not available.
--   * landing_page_contact_tokens: a personal link (?c=) no longer reveals a contact's fields.
--   * (supabase/functions/lead-capture checks the same window with the service role, which bypasses RLS.)
-- Owners are unaffected: "Owners read own landing pages" still returns their rows whatever the window.
--
-- landing_page_availability(page_id) is the only thing a visitor can learn outside the window: the status
-- (live / scheduled / expired) and, once expired, the owner's fallback message / https redirect. It never returns
-- the page content or the start time.
--
-- APPLY THIS BEFORE deploying the app change: the owner queries now select the new columns.
--
-- DOWN (run in this order; it restores the objects exactly as they were before this migration):
--
-- drop policy if exists "Anyone reads published landing pages" on public.landing_pages;
-- create policy "Anyone reads published landing pages" on public.landing_pages
--   for select to anon, authenticated using (published = true);
--
-- create or replace function public.record_page_event(page_id text, kind text, contact_id text default null)
-- returns void
-- language plpgsql
-- security definer
-- set search_path to ''
-- as $function$
-- begin
--   if kind not in ('view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'lead', 'like') then return; end if;
--   if contact_id is not null and contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then contact_id := null; end if;
--   insert into public.landing_page_events (page_id, contact_id, kind)
--   select p.id, record_page_event.contact_id, record_page_event.kind from public.landing_pages p where p.id = record_page_event.page_id and p.published = true;
--   if kind = 'view' then
--     update public.landing_pages set view_count = view_count + 1 where id = record_page_event.page_id and published = true;
--   end if;
-- end; $function$;
--
-- create or replace function public.landing_page_record_event(p_page_id text, p_kind text, p_contact_id text default null)
-- returns void
-- language plpgsql
-- security definer
-- set search_path to 'public', 'pg_temp'
-- as $function$
-- begin
--   if p_kind not in ('view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'lead', 'like') then return; end if;
--   if p_contact_id is not null and p_contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then p_contact_id := null; end if;
--   insert into public.landing_page_events (page_id, contact_id, kind)
--   select p.id, p_contact_id, p_kind from public.landing_pages p where p.id = p_page_id and p.published = true;
--   if p_kind = 'view' then
--     update public.landing_pages set view_count = view_count + 1 where id = p_page_id and published = true;
--   end if;
-- end; $function$;
--
-- create or replace function public.landing_page_contact_tokens(page_id text, contact_id text)
-- returns jsonb
-- language sql
-- stable security definer
-- set search_path to ''
-- as $function$
--   select coalesce(
--     jsonb_object_agg(kv.key, kv.value) filter (
--       where kv.key in (
--         'firstname', 'lastname', 'company', 'companylogo', 'role', 'city', 'custom1', 'custom2', 'custom3',
--         'website', 'phone', 'offer', 'cta', 'industry', 'accent', 'image', 'video'
--       )
--     ),
--     '{}'::jsonb
--   )
--     from public.landing_page_contacts c
--     join public.landing_pages p on p.id = c.page_id and p.published = true
--     cross join lateral jsonb_each(c.fields) as kv
--    where c.id = landing_page_contact_tokens.contact_id
--      and c.page_id = landing_page_contact_tokens.page_id;
-- $function$;
--
-- create or replace function public.record_page_interaction(p_page_id text, p_session text, p_events jsonb, p_contact_id text default null)
-- returns text[]
-- language plpgsql
-- security definer
-- set search_path to ''
-- as $function$
-- declare
--   v_ids text[];
-- begin
--   if p_session is null or p_session !~ '^[A-Za-z0-9_-]{6,40}$' then return '{}'; end if;
--   if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) = 0 or jsonb_array_length(p_events) > 20 then return '{}'; end if;
--   if p_contact_id is not null and p_contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then p_contact_id := null; end if;
--   if not exists (select 1 from public.landing_pages p where p.id = p_page_id and p.published = true) then return '{}'; end if;
--   if (select count(*) from public.landing_page_interactions i where i.page_id = p_page_id and i.session_id = p_session) >= 2000 then return '{}'; end if;
--
--   with ins as (
--     insert into public.landing_page_interactions (page_id, session_id, event_id, contact_id, kind, detail, device, source, variant, ts)
--     select p_page_id, p_session,
--            case when e ->> 'eventId' ~ '^[A-Za-z0-9_-]{6,40}$' then e ->> 'eventId' end,
--            p_contact_id, e ->> 'kind',
--            jsonb_strip_nulls(jsonb_build_object(
--              'componentId', case when e ->> 'componentId' ~ '^[A-Za-z0-9_-]{1,60}$' then e ->> 'componentId' end,
--              'clipId', case when e ->> 'clipId' ~ '^[A-Za-z0-9_-]{1,40}$' then e ->> 'clipId' end,
--              'experimentId', case when e ->> 'experimentId' ~ '^[A-Za-z0-9_-]{1,60}$' then e ->> 'experimentId' end,
--              'revision', case when e ->> 'revision' ~ '^\d{1,6}$' then (e ->> 'revision')::int end,
--              'value', case when e ->> 'value' ~ '^\d{1,5}(\.\d)?$' then least(86400, (e ->> 'value')::numeric) end,
--              'from', case when e ->> 'from' ~ '^\d{1,5}(\.\d)?$' then least(86400, (e ->> 'from')::numeric) end,
--              'to', case when e ->> 'to' ~ '^\d{1,5}(\.\d)?$' then least(86400, (e ->> 'to')::numeric) end)),
--            case when e ->> 'device' in ('mobile', 'tablet', 'desktop') then e ->> 'device' end,
--            case when e ->> 'source' ~ '^[A-Za-z0-9 _.:/@+-]{1,80}$' then e ->> 'source' end,
--            case when e ->> 'variant' ~ '^[A-Za-z0-9_-]{1,40}$' then e ->> 'variant' end,
--            now() - make_interval(secs => case when e ->> 'ago' ~ '^\d{1,7}$' then least(3600, (e ->> 'ago')::numeric / 1000.0) else 0 end)
--       from jsonb_array_elements(p_events) as e
--      where jsonb_typeof(e) = 'object'
--        and e ->> 'kind' in (
--          'view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'like',
--          'watch', 'seek', 'cue_shown', 'cue_click', 'form_start', 'scroll_25', 'scroll_50', 'scroll_75', 'scroll_100',
--          'booking_click', 'ab_exposure')
--     on conflict (page_id, event_id) do nothing
--     returning event_id
--   )
--   select coalesce(array_agg(event_id) filter (where event_id is not null), '{}') into v_ids from ins;
--   return v_ids;
-- end;
-- $function$;
--
-- create or replace function public.record_page_heat(p_page_id text, p_session text, p_events jsonb, p_contact_id text default null)
-- returns void
-- language plpgsql
-- security definer
-- set search_path to ''
-- as $function$
-- begin
--   if p_session is null or p_session !~ '^[A-Za-z0-9_-]{8,40}$' then return; end if;
--   if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) = 0 or jsonb_array_length(p_events) > 40 then return; end if;
--   if p_contact_id is not null and p_contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then p_contact_id := null; end if;
--   if not exists (select 1 from public.landing_pages p where p.id = p_page_id and p.published = true) then return; end if;
--   if (select count(*) from public.landing_page_heat h where h.page_id = p_page_id and h.session = p_session) >= 3000 then return; end if;
--
--   insert into public.landing_page_heat (page_id, contact_id, session, type, viewport, x, y, depth, sec, cta)
--   select p_page_id, p_contact_id, p_session, e ->> 't',
--          case when e ->> 'vp' in ('mobile', 'tablet', 'desktop') then e ->> 'vp' else 'desktop' end,
--          case when e ->> 't' = 'click' and e ->> 'x' ~ '^\d{1,4}$' then least(1000, (e ->> 'x')::int) end,
--          case when e ->> 't' = 'click' and e ->> 'y' ~ '^\d{1,4}$' then least(1000, (e ->> 'y')::int) end,
--          case when e ->> 't' = 'scroll' and e ->> 'd' ~ '^\d{1,3}$' then least(100, (e ->> 'd')::int) end,
--          case when e ->> 't' = 'watch' and e ->> 's' ~ '^\d{1,5}$' then least(86400, (e ->> 's')::int) end,
--          case when e ->> 't' = 'click' and e ->> 'c' ~ '^[A-Za-z0-9 _.-]{1,80}$' then e ->> 'c' end
--     from jsonb_array_elements(p_events) as e
--    where jsonb_typeof(e) = 'object'
--      and e ->> 't' in ('click', 'scroll', 'watch')
--      and (
--        (e ->> 't' = 'click' and e ->> 'x' ~ '^\d{1,4}$' and e ->> 'y' ~ '^\d{1,4}$')
--        or (e ->> 't' = 'scroll' and e ->> 'd' ~ '^\d{1,3}$')
--        or (e ->> 't' = 'watch' and e ->> 's' ~ '^\d{1,5}$')
--      );
-- end;
-- $function$;
--
-- drop function if exists public.landing_page_availability(text);
-- drop function if exists public.landing_page_is_live(boolean, timestamptz, timestamptz);
-- alter table public.landing_pages drop constraint if exists landing_pages_window_order;
-- alter table public.landing_pages drop constraint if exists landing_pages_expired_message_len;
-- alter table public.landing_pages drop constraint if exists landing_pages_expired_redirect_https;
-- alter table public.landing_pages
--   drop column if exists go_live_at, drop column if exists expires_at,
--   drop column if exists expired_message, drop column if exists expired_redirect_url;
-- ===========================================================================

alter table public.landing_pages add column if not exists go_live_at timestamptz;
alter table public.landing_pages add column if not exists expires_at timestamptz;
alter table public.landing_pages add column if not exists expired_message text;
alter table public.landing_pages add column if not exists expired_redirect_url text;

alter table public.landing_pages drop constraint if exists landing_pages_window_order;
alter table public.landing_pages add constraint landing_pages_window_order
  check (go_live_at is null or expires_at is null or expires_at > go_live_at);
alter table public.landing_pages drop constraint if exists landing_pages_expired_message_len;
alter table public.landing_pages add constraint landing_pages_expired_message_len
  check (expired_message is null or char_length(expired_message) <= 500);
alter table public.landing_pages drop constraint if exists landing_pages_expired_redirect_https;
alter table public.landing_pages add constraint landing_pages_expired_redirect_https
  check (expired_redirect_url is null or (expired_redirect_url ~ '^https://[^[:space:]]+$' and char_length(expired_redirect_url) <= 2000));

-- One definition of "visible to visitors", shared by the policy and the functions below.
create or replace function public.landing_page_is_live(p_published boolean, p_go_live_at timestamptz, p_expires_at timestamptz)
returns boolean
language sql
stable
set search_path to ''
as $function$
  select coalesce(p_published, false)
     and (p_go_live_at is null or p_go_live_at <= now())
     and (p_expires_at is null or p_expires_at > now());
$function$;

drop policy if exists "Anyone reads published landing pages" on public.landing_pages;
create policy "Anyone reads published landing pages" on public.landing_pages
  for select to anon, authenticated
  using (public.landing_page_is_live(published, go_live_at, expires_at));

create or replace function public.record_page_event(page_id text, kind text, contact_id text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if kind not in ('view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'lead', 'like') then return; end if;
  if contact_id is not null and contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then contact_id := null; end if;
  insert into public.landing_page_events (page_id, contact_id, kind)
  select p.id, record_page_event.contact_id, record_page_event.kind from public.landing_pages p where p.id = record_page_event.page_id and public.landing_page_is_live(p.published, p.go_live_at, p.expires_at);
  if kind = 'view' then
    update public.landing_pages set view_count = view_count + 1 where id = record_page_event.page_id and public.landing_page_is_live(published, go_live_at, expires_at);
  end if;
end; $function$;

create or replace function public.landing_page_record_event(p_page_id text, p_kind text, p_contact_id text default null)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if p_kind not in ('view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'lead', 'like') then return; end if;
  if p_contact_id is not null and p_contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then p_contact_id := null; end if;
  insert into public.landing_page_events (page_id, contact_id, kind)
  select p.id, p_contact_id, p_kind from public.landing_pages p where p.id = p_page_id and public.landing_page_is_live(p.published, p.go_live_at, p.expires_at);
  if p_kind = 'view' then
    update public.landing_pages set view_count = view_count + 1 where id = p_page_id and public.landing_page_is_live(published, go_live_at, expires_at);
  end if;
end; $function$;

create or replace function public.landing_page_contact_tokens(page_id text, contact_id text)
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  select coalesce(
    jsonb_object_agg(kv.key, kv.value) filter (
      where kv.key in (
        'firstname', 'lastname', 'company', 'companylogo', 'role', 'city', 'custom1', 'custom2', 'custom3',
        'website', 'phone', 'offer', 'cta', 'industry', 'accent', 'image', 'video'
      )
    ),
    '{}'::jsonb
  )
    from public.landing_page_contacts c
    join public.landing_pages p on p.id = c.page_id and public.landing_page_is_live(p.published, p.go_live_at, p.expires_at)
    cross join lateral jsonb_each(c.fields) as kv
   where c.id = landing_page_contact_tokens.contact_id
     and c.page_id = landing_page_contact_tokens.page_id;
$function$;

create or replace function public.record_page_interaction(p_page_id text, p_session text, p_events jsonb, p_contact_id text default null)
returns text[]
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_ids text[];
begin
  if p_session is null or p_session !~ '^[A-Za-z0-9_-]{6,40}$' then return '{}'; end if;
  if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) = 0 or jsonb_array_length(p_events) > 20 then return '{}'; end if;
  if p_contact_id is not null and p_contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then p_contact_id := null; end if;
  if not exists (select 1 from public.landing_pages p where p.id = p_page_id and public.landing_page_is_live(p.published, p.go_live_at, p.expires_at)) then return '{}'; end if;
  if (select count(*) from public.landing_page_interactions i where i.page_id = p_page_id and i.session_id = p_session) >= 2000 then return '{}'; end if;

  with ins as (
    insert into public.landing_page_interactions (page_id, session_id, event_id, contact_id, kind, detail, device, source, variant, ts)
    select p_page_id, p_session,
           case when e ->> 'eventId' ~ '^[A-Za-z0-9_-]{6,40}$' then e ->> 'eventId' end,
           p_contact_id, e ->> 'kind',
           jsonb_strip_nulls(jsonb_build_object(
             'componentId', case when e ->> 'componentId' ~ '^[A-Za-z0-9_-]{1,60}$' then e ->> 'componentId' end,
             'clipId', case when e ->> 'clipId' ~ '^[A-Za-z0-9_-]{1,40}$' then e ->> 'clipId' end,
             'experimentId', case when e ->> 'experimentId' ~ '^[A-Za-z0-9_-]{1,60}$' then e ->> 'experimentId' end,
             'revision', case when e ->> 'revision' ~ '^\d{1,6}$' then (e ->> 'revision')::int end,
             'value', case when e ->> 'value' ~ '^\d{1,5}(\.\d)?$' then least(86400, (e ->> 'value')::numeric) end,
             'from', case when e ->> 'from' ~ '^\d{1,5}(\.\d)?$' then least(86400, (e ->> 'from')::numeric) end,
             'to', case when e ->> 'to' ~ '^\d{1,5}(\.\d)?$' then least(86400, (e ->> 'to')::numeric) end)),
           case when e ->> 'device' in ('mobile', 'tablet', 'desktop') then e ->> 'device' end,
           case when e ->> 'source' ~ '^[A-Za-z0-9 _.:/@+-]{1,80}$' then e ->> 'source' end,
           case when e ->> 'variant' ~ '^[A-Za-z0-9_-]{1,40}$' then e ->> 'variant' end,
           now() - make_interval(secs => case when e ->> 'ago' ~ '^\d{1,7}$' then least(3600, (e ->> 'ago')::numeric / 1000.0) else 0 end)
      from jsonb_array_elements(p_events) as e
     where jsonb_typeof(e) = 'object'
       and e ->> 'kind' in (
         'view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'like',
         'watch', 'seek', 'cue_shown', 'cue_click', 'form_start', 'scroll_25', 'scroll_50', 'scroll_75', 'scroll_100',
         'booking_click', 'ab_exposure')
    on conflict (page_id, event_id) do nothing
    returning event_id
  )
  select coalesce(array_agg(event_id) filter (where event_id is not null), '{}') into v_ids from ins;
  return v_ids;
end;
$function$;

create or replace function public.record_page_heat(p_page_id text, p_session text, p_events jsonb, p_contact_id text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if p_session is null or p_session !~ '^[A-Za-z0-9_-]{8,40}$' then return; end if;
  if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) = 0 or jsonb_array_length(p_events) > 40 then return; end if;
  if p_contact_id is not null and p_contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then p_contact_id := null; end if;
  if not exists (select 1 from public.landing_pages p where p.id = p_page_id and public.landing_page_is_live(p.published, p.go_live_at, p.expires_at)) then return; end if;
  if (select count(*) from public.landing_page_heat h where h.page_id = p_page_id and h.session = p_session) >= 3000 then return; end if;

  insert into public.landing_page_heat (page_id, contact_id, session, type, viewport, x, y, depth, sec, cta)
  select p_page_id, p_contact_id, p_session, e ->> 't',
         case when e ->> 'vp' in ('mobile', 'tablet', 'desktop') then e ->> 'vp' else 'desktop' end,
         case when e ->> 't' = 'click' and e ->> 'x' ~ '^\d{1,4}$' then least(1000, (e ->> 'x')::int) end,
         case when e ->> 't' = 'click' and e ->> 'y' ~ '^\d{1,4}$' then least(1000, (e ->> 'y')::int) end,
         case when e ->> 't' = 'scroll' and e ->> 'd' ~ '^\d{1,3}$' then least(100, (e ->> 'd')::int) end,
         case when e ->> 't' = 'watch' and e ->> 's' ~ '^\d{1,5}$' then least(86400, (e ->> 's')::int) end,
         case when e ->> 't' = 'click' and e ->> 'c' ~ '^[A-Za-z0-9 _.-]{1,80}$' then e ->> 'c' end
    from jsonb_array_elements(p_events) as e
   where jsonb_typeof(e) = 'object'
     and e ->> 't' in ('click', 'scroll', 'watch')
     and (
       (e ->> 't' = 'click' and e ->> 'x' ~ '^\d{1,4}$' and e ->> 'y' ~ '^\d{1,4}$')
       or (e ->> 't' = 'scroll' and e ->> 'd' ~ '^\d{1,3}$')
       or (e ->> 't' = 'watch' and e ->> 's' ~ '^\d{1,5}$')
     );
end;
$function$;

-- What a visitor may learn when the page row is not returned: no content, no start time.
create or replace function public.landing_page_availability(p_page_id text)
returns table(status text, message text, redirect_url text)
language sql
stable security definer
set search_path to ''
as $function$
  select s.status,
         case when s.status = 'expired' then p.expired_message end,
         case when s.status = 'expired' then p.expired_redirect_url end
    from public.landing_pages p
   cross join lateral (
     select case when p.go_live_at is not null and p.go_live_at > now() then 'scheduled'
                 when p.expires_at is not null and p.expires_at <= now() then 'expired'
                 else 'live' end as status
   ) s
   where p.id = p_page_id and p.published = true;
$function$;

revoke all on function public.landing_page_availability(text) from public;
grant execute on function public.landing_page_availability(text) to anon, authenticated;
