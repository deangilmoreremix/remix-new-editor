-- ===========================================================================
-- FOR remix-new-editor (copy to supabase/migrations/). NOT APPLIED. Idempotent: safe to run on production, where the table already exists
-- (it was created there by OpenHiggsBolt's 20261210120000_landing_page_interactions.sql), and the only way a FRESH remix database gets it.
--
-- Why a separate file: OpenHiggsBolt's migration also alters public.landing_page_leads (submission_id, attribution), which remix does not have
-- (remix stores leads in public.video_leads). This file therefore holds only what remix's code reads and writes:
--   * table landing_page_interactions (read by the service role in server/interactions.js listInteractions; written by record_page_interaction)
--   * the unique (page_id, event_id) index the function's ON CONFLICT needs
--   * prune_landing_page_interactions (retention helper)
-- record_page_interaction() itself is already redefined (schedule aware) by remix's 20261216090000_landing_page_schedule_expiry.sql. That file
-- must run AFTER this table exists for the function to work; plpgsql resolves the table at call time, so the order of the two files is safe.
-- Column list, checks and kinds are identical to production (verified read-only against the live catalog).
--
-- ROLLBACK: drop table if exists public.landing_page_interactions; drop function if exists public.prune_landing_page_interactions(integer);
-- ===========================================================================
create table if not exists public.landing_page_interactions (
  id bigint generated always as identity primary key,
  page_id text not null references public.landing_pages (id) on delete cascade,
  session_id text not null check (session_id ~ '^[A-Za-z0-9_-]{6,40}$'),
  event_id text check (event_id is null or event_id ~ '^[A-Za-z0-9_-]{6,40}$'),
  contact_id text check (contact_id is null or contact_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  kind text not null check (kind in (
    'view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'lead', 'like',
    'watch', 'seek', 'cue_shown', 'cue_click', 'form_start', 'scroll_25', 'scroll_50', 'scroll_75', 'scroll_100',
    'booking_click', 'ab_exposure', 'booking_confirmed', 'purchase_confirmed')),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 512),
  device text check (device is null or device in ('mobile', 'tablet', 'desktop')),
  source text check (source is null or char_length(source) <= 80),
  variant text check (variant is null or variant ~ '^[A-Za-z0-9_-]{1,40}$'),
  ts timestamptz not null default now()
);
create index if not exists landing_page_interactions_page_ts_idx on public.landing_page_interactions (page_id, ts desc);
create index if not exists landing_page_interactions_page_session_idx on public.landing_page_interactions (page_id, session_id);
create unique index if not exists landing_page_interactions_page_event_uq on public.landing_page_interactions (page_id, event_id);

-- Owner-only by construction: RLS on, no client policy, no client grants. Rows are written by record_page_interaction() (security definer) and read
-- by the service role after the app has checked the Clerk owner (getOwnedPage). A signed-in browser can never read another owner's events.
alter table public.landing_page_interactions enable row level security;
revoke all on public.landing_page_interactions from public, anon, authenticated;

create or replace function public.prune_landing_page_interactions(p_days integer default 400)
returns bigint language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin
  delete from public.landing_page_interactions where ts < now() - make_interval(days => greatest(30, coalesce(p_days, 400)));
  get diagnostics n = row_count;
  return n;
end; $$;
revoke all on function public.prune_landing_page_interactions(integer) from public, anon, authenticated;
grant execute on function public.prune_landing_page_interactions(integer) to service_role;
