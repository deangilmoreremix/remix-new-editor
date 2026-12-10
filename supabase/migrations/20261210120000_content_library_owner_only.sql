-- content_library: each row belongs to the account that added it.
--
-- Before this, anyone (signed out too) could read every row, any signed-in user could add a row under another
-- account's name, and delete compared uploaded_by with auth.uid(), which casts the Clerk id ("user_...") to a uuid
-- and fails, so signed-in users could not delete their own rows. anon and authenticated also held TRUNCATE, which
-- row security does not cover.
--
-- Now: signed-in users read, add and delete only rows whose uploaded_by is their verified Clerk id (the JWT sub,
-- which the app already writes, see src/lib/contentLibrary.js); signed-out users get nothing.
-- There is no update policy on purpose: the app only adds and deletes rows (src/lib/contentLibrary.js), so update is
-- revoked. Row security is enabled, not forced, so table-owner jobs such as the uploads retention check
-- (20261014200000) still see every row.

alter table public.content_library enable row level security;

alter table public.content_library alter column uploaded_by set default (auth.jwt() ->> 'sub');

drop policy if exists "Anon can view content library" on public.content_library;
drop policy if exists "Authenticated users can view content library" on public.content_library;
drop policy if exists "Authenticated users can upload to content library" on public.content_library;
drop policy if exists "Users can delete their own content library entries" on public.content_library;
drop policy if exists "Allow anon full access to content_library" on public.content_library;
drop policy if exists "Owners read own content library" on public.content_library;
drop policy if exists "Owners add own content library" on public.content_library;
drop policy if exists "Owners delete own content library" on public.content_library;

create policy "Owners read own content library"
  on public.content_library for select to authenticated
  using ((select auth.jwt() ->> 'sub') = uploaded_by);

create policy "Owners add own content library"
  on public.content_library for insert to authenticated
  with check ((select auth.jwt() ->> 'sub') = uploaded_by);

create policy "Owners delete own content library"
  on public.content_library for delete to authenticated
  using ((select auth.jwt() ->> 'sub') = uploaded_by);

revoke all on public.content_library from anon;
revoke update, truncate, references, trigger on public.content_library from authenticated;
grant select, insert, delete on public.content_library to authenticated;
