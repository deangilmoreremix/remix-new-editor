-- ===========================================================================
-- outreach_engagement_thumbnail_clicks.sql   (ADDITIVE; APPLIED to the live project, 2026-12-17)
--
-- Outreach analytics gaps (checklist section 19): thumbnail click tracking, thumbnail comparison, pause and replay counts,
-- and a date-filterable per-prospect engagement report. Counters and ids only: no personal data, no form contents, no
-- fingerprint. A click is recorded only when the viewer's consent mode allows analytics (the page never calls it when off).
--
--   table    video_thumbnail_clicks        one row per (video, viewing session): which thumbnail design the viewer clicked
--   function record_thumbnail_click(...)   the only writer (security definer; anon may call it; checks the video is published)
--   function video_contact_engagement(...) per-prospect totals inside a date range (owner only, via row-level rules)
--   function video_thumbnail_performance() clicks and what those sessions went on to do, per thumbnail design
--
-- DEPENDS ON 20261112020000_video_analytics.sql (video_view_sessions, video_events, published_videos).
--
-- DOWN MIGRATION (exact SQL):
--   drop function if exists public.video_thumbnail_performance(text, date, date);
--   drop function if exists public.video_contact_engagement(text, date, date);
--   drop function if exists public.record_thumbnail_click(text, text, text, text);
--   drop table if exists public.video_thumbnail_clicks;
-- ===========================================================================

create table if not exists public.video_thumbnail_clicks (
  id bigint generated always as identity primary key,
  video_id text not null references public.published_videos (id) on delete cascade,
  contact_id text check (contact_id is null or contact_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  variant text not null check (variant ~ '^[A-Za-z0-9_-]{1,40}$'),
  session_key text not null check (session_key ~ '^[A-Za-z0-9_-]{16,64}$'),
  created_at timestamptz not null default now(),
  unique (video_id, session_key)
);
create index if not exists video_thumbnail_clicks_video_created_idx on public.video_thumbnail_clicks (video_id, created_at desc);

alter table public.video_thumbnail_clicks enable row level security;
drop policy if exists "Owners read own thumbnail clicks" on public.video_thumbnail_clicks;
create policy "Owners read own thumbnail clicks" on public.video_thumbnail_clicks for select to anon, authenticated
  using (exists (select 1 from public.published_videos v
                  where v.id = video_thumbnail_clicks.video_id and v.clerk_user_id = (select auth.jwt() ->> 'sub')));
revoke all on public.video_thumbnail_clicks from anon, authenticated;
grant select on public.video_thumbnail_clicks to anon, authenticated;

-- The one writer. A bad id, an unpublished video or a repeat from the same session is ignored quietly.
-- A video that already took 5000 clicks in the last hour stops recording (bounded storage under abuse).
create or replace function public.record_thumbnail_click(p_video_id text, p_contact_id text, p_variant text, p_session text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_video_id is null or p_variant is null or p_session is null then return; end if;
  if p_variant !~ '^[A-Za-z0-9_-]{1,40}$' or p_session !~ '^[A-Za-z0-9_-]{16,64}$' then return; end if;
  if p_contact_id is not null and p_contact_id !~ '^[A-Za-z0-9_-]{1,80}$' then p_contact_id := null; end if;
  if not exists (select 1 from public.published_videos where id = p_video_id and published = true) then return; end if;
  if (select count(*) from public.video_thumbnail_clicks where video_id = p_video_id and created_at > now() - interval '1 hour') >= 5000 then return; end if;
  insert into public.video_thumbnail_clicks (video_id, contact_id, variant, session_key)
  values (p_video_id, p_contact_id, p_variant, p_session)
  on conflict (video_id, session_key) do nothing;
end;
$$;
revoke all on function public.record_thumbnail_click(text, text, text, text) from public;
grant execute on function public.record_thumbnail_click(text, text, text, text) to anon, authenticated;

-- Per-prospect totals for a date range (UTC days, inclusive). unique_viewers counts distinct random viewer ids, so a viewer who
-- blocked the id (anonymous consent) is counted in sessions but not in unique_viewers. max_progress is 0-100.
create or replace function public.video_contact_engagement(p_video_id text, p_from date, p_to date)
returns table (contact_id text, sessions bigint, unique_viewers bigint, returning_sessions bigint, plays bigint, pauses bigint,
               replays bigint, completes bigint, cta_clicks bigint, leads bigint, thumbnail_clicks bigint,
               max_progress numeric, watch_seconds numeric, last_seen timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with s as (
    select * from public.video_view_sessions
     where video_id = p_video_id and (started_at at time zone 'utc')::date between p_from and p_to),
  ev as (
    select e.session_id,
           count(*) filter (where e.type = 'pause') as pauses,
           count(*) filter (where e.type = 'replay') as replays,
           count(*) filter (where e.type in ('cta_click', 'call_click')) as cta,
           count(*) filter (where e.type = 'lead_submit') as leads
      from public.video_events e where e.session_id in (select id from s) group by e.session_id),
  per as (
    select s.contact_id,
           count(*) as sessions,
           count(distinct s.viewer_hash) as unique_viewers,
           count(*) filter (where s.is_return) as returning_sessions,
           count(*) filter (where s.played) as plays,
           coalesce(sum(ev.pauses), 0) as pauses,
           coalesce(sum(ev.replays), 0) as replays,
           count(*) filter (where s.completed) as completes,
           coalesce(sum(ev.cta), 0) as cta_clicks,
           coalesce(sum(ev.leads), 0) as leads,
           max(s.max_progress) * 100 as max_progress,
           coalesce(sum(s.watch_seconds), 0) as watch_seconds,
           max(s.last_event_at) as last_seen
      from s left join ev on ev.session_id = s.id group by s.contact_id),
  tc as (
    select c.contact_id, count(*) as clicks, max(c.created_at) as last_click
      from public.video_thumbnail_clicks c
     where c.video_id = p_video_id and (c.created_at at time zone 'utc')::date between p_from and p_to group by c.contact_id)
  select coalesce(per.contact_id, tc.contact_id),
         coalesce(per.sessions, 0)::bigint, coalesce(per.unique_viewers, 0)::bigint, coalesce(per.returning_sessions, 0)::bigint,
         coalesce(per.plays, 0)::bigint, coalesce(per.pauses, 0)::bigint, coalesce(per.replays, 0)::bigint,
         coalesce(per.completes, 0)::bigint, coalesce(per.cta_clicks, 0)::bigint, coalesce(per.leads, 0)::bigint,
         coalesce(tc.clicks, 0)::bigint, coalesce(per.max_progress, 0), coalesce(per.watch_seconds, 0),
         greatest(per.last_seen, tc.last_click)
    from per full outer join tc on coalesce(tc.contact_id, '') = coalesce(per.contact_id, '')
   order by greatest(per.last_seen, tc.last_click) desc nulls last;
$$;
revoke all on function public.video_contact_engagement(text, date, date) from public, anon;
grant execute on function public.video_contact_engagement(text, date, date) to authenticated;

-- Thumbnail comparison: for each thumbnail design, the clicks and what the clicking sessions did next (played, finished, clicked
-- the button). Rates are left to the reader so a small sample is not dressed up as a result.
create or replace function public.video_thumbnail_performance(p_video_id text, p_from date, p_to date)
returns table (variant text, clicks bigint, played bigint, completed bigint, cta_sessions bigint, avg_progress numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.variant,
         count(*) as clicks,
         count(*) filter (where s.played) as played,
         count(*) filter (where s.completed) as completed,
         count(*) filter (where exists (select 1 from public.video_events e where e.session_id = s.id and e.type in ('cta_click', 'call_click'))) as cta_sessions,
         coalesce(avg(s.max_progress) filter (where s.played) * 100, 0) as avg_progress
    from public.video_thumbnail_clicks c
    left join public.video_view_sessions s on s.video_id = c.video_id and s.session_key = c.session_key
   where c.video_id = p_video_id and (c.created_at at time zone 'utc')::date between p_from and p_to
   group by c.variant
   order by count(*) desc, c.variant;
$$;
revoke all on function public.video_thumbnail_performance(text, date, date) from public, anon;
grant execute on function public.video_thumbnail_performance(text, date, date) to authenticated;
