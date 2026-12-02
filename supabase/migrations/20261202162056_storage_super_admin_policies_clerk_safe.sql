-- The four "Super admins can ..." storage.objects policies called brander_is_super_admin(auth.uid()) on every
-- authenticated request, in any bucket. auth.uid() casts the JWT sub to uuid, and Clerk user ids ("user_...") are not
-- uuids, so Postgres threw `invalid input syntax for type uuid` while evaluating them and the whole storage request
-- failed, before any bucket policy (e.g. personalization-assets) could allow it.
-- jwt_sub_uuid() returns the sub as a uuid, or NULL when it is not one, so the check is simply false for Clerk users.
--
-- Already applied to production (version 20261202162056); kept here so other environments match.

create or replace function public.jwt_sub_uuid()
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when (auth.jwt() ->> 'sub') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (auth.jwt() ->> 'sub')::uuid
  end
$$;

drop policy if exists "Super admins can upload files anywhere" on storage.objects;
create policy "Super admins can upload files anywhere" on storage.objects
  for insert to authenticated
  with check (public.brander_is_super_admin(public.jwt_sub_uuid()));

drop policy if exists "Super admins can view all files" on storage.objects;
create policy "Super admins can view all files" on storage.objects
  for select to authenticated
  using (public.brander_is_super_admin(public.jwt_sub_uuid()));

drop policy if exists "Super admins can update all files" on storage.objects;
create policy "Super admins can update all files" on storage.objects
  for update to authenticated
  using (public.brander_is_super_admin((select public.jwt_sub_uuid())))
  with check (public.brander_is_super_admin((select public.jwt_sub_uuid())));

drop policy if exists "Super admins can delete all files" on storage.objects;
create policy "Super admins can delete all files" on storage.objects
  for delete to authenticated
  using (public.brander_is_super_admin(public.jwt_sub_uuid()));
