-- ===========================================================================
-- landing_page_revisions.sql
--
-- Video Pages: a server-side (cross-device) version history. Today versions live only in the browser
-- (IndexedDB). This adds one owner-only table; the app saves a revision after Save / Publish / Autosave and
-- lists them in the History panel next to the local ones. Restoring goes through the normal updatePage path.
--
-- Additive: one new table, three functions, one trigger pair. Nothing existing is changed. The public read
-- policy on landing_pages is untouched. No data is read from or written to existing tables.
--
-- Access (same RLS style as landing_pages: auth.jwt()->>'sub' = clerk_user_id):
--   * select / insert only, and only for the page owner (revision owner = JWT sub AND the page is theirs).
--   * no update, no delete for clients (retention and the page cascade do the deleting, as definer).
--   * no policy for anyone else, so a second user, or a caller with no identity (anon with no JWT sub), sees
--     0 rows and cannot insert. Table grants mirror landing_pages (anon, authenticated) because the app's
--     signed-in client may use either role; the policy, not the role, is the gate.
-- Guards in the database (not only in the browser):
--   * config must be a JSON object and < 1.5 MB (pg_column_size).
--   * rev is assigned by the database (per-page counter); clients cannot choose it.
--   * an insert whose title+config equal the page's newest revision is skipped silently (no duplicates).
--   * retention: only the newest 50 revisions per page are kept.
--
-- APPLY THIS BEFORE deploying the app change (the app tolerates the table being absent: it falls back to local
-- history only, so deploying first is harmless but shows no online history).
--
-- DOWN (run as one block; removes only what this file created):
--
-- drop trigger if exists landing_page_revisions_after_insert on public.landing_page_revisions;
-- drop trigger if exists landing_page_revisions_before_insert on public.landing_page_revisions;
-- drop function if exists public.landing_page_revisions_retain();
-- drop function if exists public.landing_page_revisions_prepare();
-- drop table if exists public.landing_page_revisions;
-- ===========================================================================

create table if not exists public.landing_page_revisions (
  id bigint generated always as identity primary key,
  page_id text not null references public.landing_pages(id) on delete cascade,
  clerk_user_id text not null,
  rev integer not null,
  title text not null default '' check (char_length(title) <= 200),
  config jsonb not null default '{}'::jsonb,
  label text not null default 'Saved' check (char_length(label) <= 40),
  created_at timestamptz not null default now(),
  constraint landing_page_revisions_config_is_object check (jsonb_typeof(config) = 'object'),
  constraint landing_page_revisions_config_size check (pg_column_size(config) < 1500000),
  constraint landing_page_revisions_page_rev unique (page_id, rev)
);

create index if not exists landing_page_revisions_page_created_idx
  on public.landing_page_revisions (page_id, created_at desc);

alter table public.landing_page_revisions enable row level security;

drop policy if exists "Owners read own page revisions" on public.landing_page_revisions;
drop policy if exists "Owners insert own page revisions" on public.landing_page_revisions;

create policy "Owners read own page revisions"
  on public.landing_page_revisions for select to anon, authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

create policy "Owners insert own page revisions"
  on public.landing_page_revisions for insert to anon, authenticated
  with check (
    (select auth.jwt() ->> 'sub') = clerk_user_id
    and exists (select 1 from public.landing_pages p where p.id = page_id and p.clerk_user_id = (select auth.jwt() ->> 'sub'))
  );

revoke all on public.landing_page_revisions from anon, authenticated;
grant select, insert on public.landing_page_revisions to anon, authenticated;

-- Assign rev, and skip an insert identical to the newest revision of the page.
create or replace function public.landing_page_revisions_prepare()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  newest record;
begin
  perform pg_advisory_xact_lock(hashtext('landing_page_revisions:' || new.page_id));
  select r.rev, r.title, r.config into newest
    from public.landing_page_revisions r
   where r.page_id = new.page_id
   order by r.rev desc limit 1;
  if found and newest.title = new.title and newest.config = new.config then
    return null; -- same as the newest: nothing to keep
  end if;
  new.rev := coalesce(newest.rev, 0) + 1;
  new.created_at := now();
  return new;
end;
$$;

-- Keep the newest 50 per page. Definer: clients have no delete right.
create or replace function public.landing_page_revisions_retain()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.landing_page_revisions r
   where r.page_id = new.page_id
     and r.id in (
       select o.id from public.landing_page_revisions o
        where o.page_id = new.page_id
        order by o.rev desc offset 50
     );
  return null;
end;
$$;
revoke all on function public.landing_page_revisions_retain() from public, anon, authenticated;

drop trigger if exists landing_page_revisions_before_insert on public.landing_page_revisions;
create trigger landing_page_revisions_before_insert
  before insert on public.landing_page_revisions
  for each row execute function public.landing_page_revisions_prepare();
drop trigger if exists landing_page_revisions_after_insert on public.landing_page_revisions;
create trigger landing_page_revisions_after_insert
  after insert on public.landing_page_revisions
  for each row execute function public.landing_page_revisions_retain();
