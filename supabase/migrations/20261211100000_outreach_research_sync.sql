-- ===========================================================================
-- outreach_research_sync.sql
--
-- Video Outreach research kept in the account instead of only in the browser:
--
--   outreach_research_profiles    one PUBLIC business profile per business (identity = its website host), shared by every campaign
--                                  of the account. Only what the business's own public pages said, with each fact's source.
--   outreach_research_approvals   one row per prospect of a campaign: what you approved or typed, the pictures you chose or rejected,
--                                  and the prospect's own Video Page (draft or published).
--
-- The tables are named outreach_research_* because outreach_business_profiles and outreach_prospect_reviews already exist in
-- the live database with different shapes (made for other features); this migration never touches them.
--
-- Identity model matches landing_pages: the verified Clerk `sub`. Every row belongs to one account and is readable and writable only by it.
-- `revision` makes writes conflict-aware: a write names the revision it was based on and fails if another device saved first.
-- Nothing here is public, and nothing here publishes, sends or generates anything.
-- ===========================================================================

create table if not exists public.outreach_research_profiles (
  clerk_user_id text not null default (auth.jwt() ->> 'sub'),
  identity text not null
    check (char_length(identity) between 3 and 253),
  website text
    check (website is null or (website ~ '^https?://' and char_length(website) <= 2048)),
  depth text not null default 'quick'
    check (depth in ('quick', 'deep', 'complete_profile')),
  profile jsonb not null
    check (jsonb_typeof(profile) = 'object' and pg_column_size(profile) < 524288),
  degraded text not null default ''
    check (char_length(degraded) <= 500),
  fetched_at timestamptz not null,
  revision integer not null default 1
    check (revision >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (clerk_user_id, identity)
);

create table if not exists public.outreach_research_approvals (
  clerk_user_id text not null default (auth.jwt() ->> 'sub'),
  campaign_id text not null
    check (campaign_id ~ '^[A-Za-z0-9_-]{4,64}$'),
  contact_id text not null
    check (contact_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  record jsonb not null
    check (jsonb_typeof(record) = 'object' and pg_column_size(record) < 131072),
  page jsonb
    check (page is null or (jsonb_typeof(page) = 'object' and pg_column_size(page) < 16384)),
  revision integer not null default 1
    check (revision >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (clerk_user_id, campaign_id, contact_id)
);

alter table public.outreach_research_profiles enable row level security;
alter table public.outreach_research_approvals enable row level security;

drop policy if exists "Owners read own business profiles" on public.outreach_research_profiles;
drop policy if exists "Owners insert own business profiles" on public.outreach_research_profiles;
drop policy if exists "Owners update own business profiles" on public.outreach_research_profiles;
drop policy if exists "Owners delete own business profiles" on public.outreach_research_profiles;

create policy "Owners read own business profiles"
  on public.outreach_research_profiles for select to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);
create policy "Owners insert own business profiles"
  on public.outreach_research_profiles for insert to anon, authenticated
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);
create policy "Owners update own business profiles"
  on public.outreach_research_profiles for update to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id)
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);
create policy "Owners delete own business profiles"
  on public.outreach_research_profiles for delete to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

drop policy if exists "Owners read own prospect approvals" on public.outreach_research_approvals;
drop policy if exists "Owners insert own prospect approvals" on public.outreach_research_approvals;
drop policy if exists "Owners update own prospect approvals" on public.outreach_research_approvals;
drop policy if exists "Owners delete own prospect approvals" on public.outreach_research_approvals;

create policy "Owners read own prospect approvals"
  on public.outreach_research_approvals for select to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);
create policy "Owners insert own prospect approvals"
  on public.outreach_research_approvals for insert to anon, authenticated
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);
create policy "Owners update own prospect approvals"
  on public.outreach_research_approvals for update to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id)
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);
create policy "Owners delete own prospect approvals"
  on public.outreach_research_approvals for delete to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

grant select, insert, update, delete on public.outreach_research_profiles to anon, authenticated;
grant select, insert, update, delete on public.outreach_research_approvals to anon, authenticated;

-- A write never changes who owns a row, and the revision only ever goes up by one.
create or replace function public.outreach_research_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.clerk_user_id is distinct from old.clerk_user_id then
      raise exception 'owner cannot change';
    end if;
    if new.revision <> old.revision + 1 then
      raise exception 'revision must advance by one';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists outreach_research_profiles_guard on public.outreach_research_profiles;
create trigger outreach_research_profiles_guard
  before update on public.outreach_research_profiles
  for each row execute function public.outreach_research_guard();

drop trigger if exists outreach_research_approvals_guard on public.outreach_research_approvals;
create trigger outreach_research_approvals_guard
  before update on public.outreach_research_approvals
  for each row execute function public.outreach_research_guard();
