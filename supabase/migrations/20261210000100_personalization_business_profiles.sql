-- Saved business profiles, server side (feature 24): the user's saved clients and the Deep / Complete discovery
-- profile kept on each, so they follow the user across devices and campaigns instead of living in one browser.
--
-- NOT APPLIED. Drafted for owner approval; apply it with the Supabase tool or the CLI, then deploy the routes.
--
-- Same ownership model as finder_saved_searches (20261115000000): Clerk user id as text, RLS keyed on the
-- app.clerk_user_id GUC (fail-closed for direct browser access), and SECURITY DEFINER RPCs that set the GUC in the
-- same transaction, with execute granted to service_role only. Nothing is shared between users.
--
-- Last write wins on the client's own updatedAt, so an older device can never overwrite a newer save.
-- Per-user cap: 200 saved businesses. Per-row size caps keep a bad client from filling the table.
--
-- Rollback (drops data):
--   drop function if exists public.personalization_business_profiles_list(text),
--     public.personalization_business_profiles_upsert(text, text, text, jsonb, jsonb, integer, timestamptz),
--     public.personalization_business_profiles_delete(text, text);
--   drop table if exists public.personalization_business_profiles;

create table if not exists public.personalization_business_profiles (
  id                uuid primary key default gen_random_uuid(),
  clerk_user_id     text not null,
  -- The browser's own client id (e.g. client-1733-ab12cd), not a UUID.
  client_id         text not null check (char_length(client_id) between 1 and 80),
  -- Website host the profile was discovered on, lowercase without www. Empty for a client with no website yet.
  host              text not null default '' check (char_length(host) <= 253),
  -- The saved client without its discovery profile (name, offer, phone, ...).
  client            jsonb not null check (jsonb_typeof(client) = 'object' and octet_length(client::text) <= 20000),
  -- SavedBusinessProfile (schemaVersion, savedAt, depth, host, profile). Null until a Deep / Complete run is saved.
  saved_profile     jsonb check (saved_profile is null or (jsonb_typeof(saved_profile) = 'object' and octet_length(saved_profile::text) <= 600000)),
  schema_version    integer not null default 1,
  -- The client's own updatedAt: the last-write-wins clock.
  client_updated_at timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint personalization_business_profiles_owner_client_key unique (clerk_user_id, client_id)
);
comment on table public.personalization_business_profiles is
  'A signed-in user''s saved businesses and their reusable discovery profiles. Owned by a Clerk user id; max 200 rows per user, enforced in the upsert RPC.';
create index if not exists personalization_business_profiles_owner_idx
  on public.personalization_business_profiles (clerk_user_id, client_updated_at desc);
create index if not exists personalization_business_profiles_owner_host_idx
  on public.personalization_business_profiles (clerk_user_id, host);

alter table public.personalization_business_profiles enable row level security;
drop policy if exists "personalization_business_profiles_select_own" on public.personalization_business_profiles;
create policy "personalization_business_profiles_select_own" on public.personalization_business_profiles for select
  using (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));
drop policy if exists "personalization_business_profiles_insert_own" on public.personalization_business_profiles;
create policy "personalization_business_profiles_insert_own" on public.personalization_business_profiles for insert
  with check (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));
drop policy if exists "personalization_business_profiles_update_own" on public.personalization_business_profiles;
create policy "personalization_business_profiles_update_own" on public.personalization_business_profiles for update
  using (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''))
  with check (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));
drop policy if exists "personalization_business_profiles_delete_own" on public.personalization_business_profiles;
create policy "personalization_business_profiles_delete_own" on public.personalization_business_profiles for delete
  using (clerk_user_id = nullif(current_setting('app.clerk_user_id', true), ''));

-- ---------------------------------------------------------------- RPCs
create or replace function public.personalization_business_profiles_list(p_clerk_user_id text)
returns setof public.personalization_business_profiles
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_business_profiles_list: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  return query select * from public.personalization_business_profiles
    where clerk_user_id = p_clerk_user_id order by client_updated_at desc limit 200;
end;
$$;

-- Saves one business. A re-save under the same client id updates it only when it is not older than what is stored
-- (last write wins); an older write is ignored and the stored row is returned so the caller can see what won.
create or replace function public.personalization_business_profiles_upsert(
  p_clerk_user_id text, p_client_id text, p_host text,
  p_client jsonb, p_saved_profile jsonb default null,
  p_schema_version integer default 1, p_client_updated_at timestamptz default now()
)
returns public.personalization_business_profiles
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_row public.personalization_business_profiles; v_count integer;
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_business_profiles_upsert: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  -- A JSON null (what a client sends for "no profile yet") is stored as no profile, not as the value 'null'.
  if p_saved_profile = 'null'::jsonb then p_saved_profile := null; end if;
  -- Only a NEW client id counts against the cap.
  if not exists (select 1 from public.personalization_business_profiles
                 where clerk_user_id = p_clerk_user_id and client_id = p_client_id) then
    select count(*) into v_count from public.personalization_business_profiles where clerk_user_id = p_clerk_user_id;
    if v_count >= 200 then
      raise exception 'personalization_business_profiles_upsert: limit of 200 saved businesses reached' using errcode = '54000';
    end if;
  end if;
  insert into public.personalization_business_profiles as b
    (clerk_user_id, client_id, host, client, saved_profile, schema_version, client_updated_at)
  values (p_clerk_user_id, p_client_id, coalesce(p_host, ''), p_client, p_saved_profile,
          coalesce(p_schema_version, 1), coalesce(p_client_updated_at, now()))
  on conflict (clerk_user_id, client_id) do update
    set host = excluded.host, client = excluded.client, saved_profile = excluded.saved_profile,
        schema_version = excluded.schema_version, client_updated_at = excluded.client_updated_at, updated_at = now()
    where b.client_updated_at <= excluded.client_updated_at;
  select * into v_row from public.personalization_business_profiles
    where clerk_user_id = p_clerk_user_id and client_id = p_client_id;
  return v_row;
end;
$$;

create or replace function public.personalization_business_profiles_delete(p_clerk_user_id text, p_client_id text)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_deleted integer;
begin
  if p_clerk_user_id is null or p_clerk_user_id = '' then
    raise exception 'personalization_business_profiles_delete: clerk_user_id is required' using errcode = '28000';
  end if;
  perform set_config('app.clerk_user_id', p_clerk_user_id, true);
  delete from public.personalization_business_profiles
    where clerk_user_id = p_clerk_user_id and client_id = p_client_id;
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

revoke all on function public.personalization_business_profiles_list(text) from public, anon, authenticated;
revoke all on function public.personalization_business_profiles_upsert(text, text, text, jsonb, jsonb, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.personalization_business_profiles_delete(text, text) from public, anon, authenticated;
grant execute on function public.personalization_business_profiles_list(text) to service_role;
grant execute on function public.personalization_business_profiles_upsert(text, text, text, jsonb, jsonb, integer, timestamptz) to service_role;
grant execute on function public.personalization_business_profiles_delete(text, text) to service_role;
