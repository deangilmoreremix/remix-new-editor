-- ===========================================================================
-- landing_pages_private_profile.sql — keep a page's discovery profile out of the public page row
--
-- Problem: the public policy "Anyone reads published landing pages" returns the whole `config` of a published page, so the
-- saved business profile (config.businessProfile: facts, source URLs, approvals, rights decisions) and the raw discovery
-- imports (config.imports) were readable by anyone through the REST API.
--
-- Fix: a BEFORE INSERT/UPDATE trigger moves those two keys out of `config` into landing_page_private, a table only the page's
-- owner (the verified Clerk `sub`) can read or write. Visitors keep reading the same columns; the keys are simply no longer in
-- `config`. A save that omits the keys leaves the stored copy alone; a save that sends a key as JSON null removes it.
-- Existing rows are moved by the backfill below. The page's `brandKit`, `publish` and `profileRevision` stay in `config`
-- (the first two are applied to the visible page anyway).
--
-- NOT APPLIED automatically. Client side: src/lib/landingPages/client.js puts the private keys back into `config` for the
-- owner's own reads (listPages, createPage, updatePage), so the editor sees no difference.
-- Rollback (restores the old, public behaviour):
--   update public.landing_pages p set config = p.config || coalesce(pr.data, '{}'::jsonb)
--     from public.landing_page_private pr where pr.page_id = p.id;
--   drop trigger if exists landing_pages_move_private on public.landing_pages;
--   drop function if exists public.landing_pages_move_private();
--   drop table if exists public.landing_page_private;
-- ===========================================================================

create table if not exists public.landing_page_private (
  page_id text primary key references public.landing_pages (id) on delete cascade deferrable initially deferred,
  clerk_user_id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint landing_page_private_data_is_object check (jsonb_typeof(data) = 'object'),
  constraint landing_page_private_data_size check (pg_column_size(data) < 524288)
);

alter table public.landing_page_private enable row level security;

drop policy if exists "Owners read own private page data" on public.landing_page_private;
drop policy if exists "Owners write own private page data" on public.landing_page_private;
create policy "Owners read own private page data"
  on public.landing_page_private for select to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);
create policy "Owners write own private page data"
  on public.landing_page_private for all to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id)
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);

revoke all on public.landing_page_private from anon;
grant select, insert, update, delete on public.landing_page_private to authenticated;

-- Moves the private keys out of config on every save. SECURITY DEFINER so it can write the table whatever the caller's grants;
-- it only ever writes the row of the page being saved, with that page's own owner.
create or replace function public.landing_pages_move_private()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  keys constant text[] := array['businessProfile', 'imports'];
  k text;
  moved jsonb := '{}'::jsonb;
  removed text[] := '{}';
begin
  if NEW.config is null or jsonb_typeof(NEW.config) <> 'object' then return NEW; end if;
  foreach k in array keys loop
    if NEW.config ? k then
      if jsonb_typeof(NEW.config -> k) = 'null' then removed := removed || k;
      else moved := moved || jsonb_build_object(k, NEW.config -> k);
      end if;
      NEW.config := NEW.config - k;
    end if;
  end loop;
  if moved = '{}'::jsonb and cardinality(removed) = 0 then return NEW; end if;
  insert into public.landing_page_private as t (page_id, clerk_user_id, data, updated_at)
    values (NEW.id, NEW.clerk_user_id, moved, now())
  on conflict (page_id) do update
    set data = (t.data - removed) || excluded.data, updated_at = now();
  return NEW;
end;
$function$;

drop trigger if exists landing_pages_move_private on public.landing_pages;
create trigger landing_pages_move_private
  before insert or update of config on public.landing_pages
  for each row execute function public.landing_pages_move_private();

-- Backfill: move the keys that are already stored in public config.
insert into public.landing_page_private (page_id, clerk_user_id, data)
  select id, clerk_user_id,
         (case when config ? 'businessProfile' and jsonb_typeof(config -> 'businessProfile') <> 'null' then jsonb_build_object('businessProfile', config -> 'businessProfile') else '{}'::jsonb end)
         || (case when config ? 'imports' and jsonb_typeof(config -> 'imports') <> 'null' then jsonb_build_object('imports', config -> 'imports') else '{}'::jsonb end)
  from public.landing_pages
  where config ? 'businessProfile' or config ? 'imports'
on conflict (page_id) do nothing;

update public.landing_pages set config = config - 'businessProfile' - 'imports'
  where config ? 'businessProfile' or config ? 'imports';
