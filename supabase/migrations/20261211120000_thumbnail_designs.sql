-- ===========================================================================
-- thumbnail_designs.sql
--
-- Saved personalized-thumbnail designs (the Social Publishing Thumbnail Designer and the
-- Thumbnail Studio), synced so they follow a signed-in user across devices. The local copy
-- (IndexedDB, per browser) stays the first place a design is saved; this table is the
-- optional cloud copy used when a Clerk session exists.
--
--   clerk_user_id owner: the verified Clerk `sub` (same identity model as template_generator_templates)
--   id            client-generated design id; unique per owner
--   name          the name the design was saved under (several revisions may share a name)
--   width/height  output size in pixels, for listing without opening the project
--   project       the design project JSON (layers, picture sources, size); pictures that are
--                 data URLs count toward the size limit below
--   deleted_at    tombstone, so a design removed on one device is removed on the others
--   updated_at    last edit (client clock, capped one day ahead; an older write never wins)
--
-- SHARED DATABASE: this project is shared by several applications. This migration only
-- creates one new, app-specific table with its own policies, function and trigger.
--
-- RLS: signed-in owners (verified JWT, role 'authenticated') manage only their own rows.
-- The anon role gets nothing. At most 200 live designs per owner (enforced by the trigger).
--
-- IDEMPOTENT: safe to re-run.
-- ===========================================================================

create table if not exists public.thumbnail_designs (
  clerk_user_id text not null default (auth.jwt() ->> 'sub'),
  id text not null
    check (id ~ '^[A-Za-z0-9_-]{4,64}$'),
  name text not null default 'Untitled thumbnail'
    check (char_length(name) <= 120),
  width integer not null check (width between 16 and 8192),
  height integer not null check (height between 16 and 8192),
  project jsonb not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (clerk_user_id, id),
  constraint thumbnail_designs_project_is_object check (jsonb_typeof(project) = 'object'),
  constraint thumbnail_designs_project_size check (pg_column_size(project) < 3145728)
);

create index if not exists thumbnail_designs_owner_updated_idx
  on public.thumbnail_designs (clerk_user_id, updated_at desc);

alter table public.thumbnail_designs enable row level security;

drop policy if exists "Owners read own thumbnail designs" on public.thumbnail_designs;
drop policy if exists "Owners insert own thumbnail designs" on public.thumbnail_designs;
drop policy if exists "Owners update own thumbnail designs" on public.thumbnail_designs;
drop policy if exists "Owners delete own thumbnail designs" on public.thumbnail_designs;

create policy "Owners read own thumbnail designs"
  on public.thumbnail_designs
  for select
  to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

create policy "Owners insert own thumbnail designs"
  on public.thumbnail_designs
  for insert
  to authenticated
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);

create policy "Owners update own thumbnail designs"
  on public.thumbnail_designs
  for update
  to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id)
  with check ((select auth.jwt() ->> 'sub') = clerk_user_id);

create policy "Owners delete own thumbnail designs"
  on public.thumbnail_designs
  for delete
  to authenticated
  using ((select auth.jwt() ->> 'sub') = clerk_user_id);

-- Only the privileges the policies are written for (no TRUNCATE, which would bypass RLS, and nothing for anon).
revoke all on public.thumbnail_designs from anon;
revoke all on public.thumbnail_designs from authenticated;
grant select, insert, update, delete on public.thumbnail_designs to authenticated;

create or replace function public.thumbnail_designs_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- an absurd client clock must not pin a design as "newest forever"
  new.updated_at := least(coalesce(new.updated_at, now()), now() + interval '1 day');
  if tg_op = 'UPDATE' then
    -- a late-arriving older write (another device finishing last) must not overwrite a newer edit or a delete
    if new.updated_at < old.updated_at then
      return null;
    end if;
    new.created_at := old.created_at;
  else
    if new.deleted_at is null
       and (select count(*) from public.thumbnail_designs d
            where d.clerk_user_id = new.clerk_user_id and d.deleted_at is null) >= 200 then
      raise exception 'thumbnail_designs: limit of 200 saved designs reached' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.thumbnail_designs_guard() from public, anon, authenticated;

drop trigger if exists thumbnail_designs_guard on public.thumbnail_designs;
create trigger thumbnail_designs_guard
  before insert or update on public.thumbnail_designs
  for each row execute function public.thumbnail_designs_guard();

comment on table public.thumbnail_designs is '[app: thumbnail-designer] Saved personalized-thumbnail designs synced across a signed-in user''s devices. Owner-only RLS on the Clerk subject; no anon access. Max 200 live designs per owner.';
