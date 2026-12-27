-- ===========================================================================
-- landing_page_library.sql — the owner's saved sections, reusable templates and brand kits for Video Pages
-- (VP-038 saved section library, VP-039 reusable page templates, VP-031 reusable page brand kits)
--
-- Until now these three lists lived in the browser's localStorage (vp-library:<owner>, vp-brand-kits:<owner>) and did
-- not follow the owner to another device. This adds ONE owner-private table the editor syncs them to:
--
--   landing_page_library_items   one row per saved item: kind = 'section' | 'template' | 'brand_kit'
--                                (clerk_user_id, kind, item_id) is the key; `data` is the sanitized item itself
--                                (the same JSON the browser keeps), `name` / `version` / `saved_at` are lifted out for listing.
--
-- Auth convention (same as 20261118100000_landing_page_leads_heat.sql and 20261210100000_landing_page_drafts.sql):
-- owner = clerk_user_id = JWT `sub`. RLS is enabled with owner-only policies, nothing is readable by anon or the public,
-- and a row can only ever be written for the caller's own id. The Netlify function uses the service role and scope every query
-- to the signed-in owner themselves (src/lib/landingPages/server/library.js (called by netlify/functions/landing-pages-server.js, action "library")); the policies are the second wall.
-- A saved item never touches landing_pages: it holds a copy of a design, not a page, a contact, a lead or a secret.
--
-- Idempotent: safe to run twice. Additive: no existing table, column or function is changed.
--
-- ROLLBACK (drops every synced item; the browser copies are not affected and keep working):
--   drop trigger if exists landing_page_library_items_cap on public.landing_page_library_items;
--   drop function if exists public.landing_page_library_items_cap();
--   drop table if exists public.landing_page_library_items;
-- The editor keeps working without this table: it falls back to this-browser storage.
-- ===========================================================================

create table if not exists public.landing_page_library_items (
  clerk_user_id text not null default (auth.jwt() ->> 'sub')
    check (char_length(clerk_user_id) between 1 and 200),
  kind text not null check (kind in ('section', 'template', 'brand_kit')),
  item_id text not null check (char_length(item_id) between 1 and 80),
  name text not null default '' check (char_length(name) <= 60),
  version integer not null default 1 check (version between 1 and 100000),
  saved_at timestamptz not null default now(),
  data jsonb not null
    check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (clerk_user_id, kind, item_id)
);

create index if not exists landing_page_library_items_owner_idx
  on public.landing_page_library_items (clerk_user_id, kind, saved_at desc);

alter table public.landing_page_library_items enable row level security;

drop policy if exists "library items: owner select" on public.landing_page_library_items;
create policy "library items: owner select" on public.landing_page_library_items
  for select to authenticated using (clerk_user_id = (select auth.jwt() ->> 'sub'));

drop policy if exists "library items: owner insert" on public.landing_page_library_items;
create policy "library items: owner insert" on public.landing_page_library_items
  for insert to authenticated with check (clerk_user_id = (select auth.jwt() ->> 'sub'));

drop policy if exists "library items: owner update" on public.landing_page_library_items;
create policy "library items: owner update" on public.landing_page_library_items
  for update to authenticated
  using (clerk_user_id = (select auth.jwt() ->> 'sub'))
  with check (clerk_user_id = (select auth.jwt() ->> 'sub'));

drop policy if exists "library items: owner delete" on public.landing_page_library_items;
create policy "library items: owner delete" on public.landing_page_library_items
  for delete to authenticated using (clerk_user_id = (select auth.jwt() ->> 'sub'));

revoke all on public.landing_page_library_items from public, anon;
grant select, insert, update, delete on public.landing_page_library_items to authenticated;

-- Backstop: no owner keeps more than 100 items of one kind, whichever client wrote them (the app's own limits are lower:
-- 50 sections, 30 templates, 20 brand kits). Only a NEW row counts; replacing an existing item is always allowed.
create or replace function public.landing_page_library_items_cap() returns trigger
language plpgsql set search_path = public as $$
begin
  -- INSERT ... ON CONFLICT DO UPDATE fires this trigger before it knows the row exists: an item being replaced never counts.
  if exists (select 1 from public.landing_page_library_items
              where clerk_user_id = new.clerk_user_id and kind = new.kind and item_id = new.item_id) then
    return new;
  end if;
  if (select count(*) from public.landing_page_library_items
       where clerk_user_id = new.clerk_user_id and kind = new.kind) >= 100 then
    raise exception 'landing_page_library_items: at most 100 saved % items per owner', new.kind using errcode = '54000';
  end if;
  return new;
end;
$$;
revoke all on function public.landing_page_library_items_cap() from public, anon, authenticated;

drop trigger if exists landing_page_library_items_cap on public.landing_page_library_items;
create trigger landing_page_library_items_cap
  before insert on public.landing_page_library_items
  for each row execute function public.landing_page_library_items_cap();
