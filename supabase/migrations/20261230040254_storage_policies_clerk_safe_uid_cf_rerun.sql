-- The contactsfeature_* migrations (2026-12-28) re-added storage.objects policies that call auth.uid().
-- auth.uid() casts the JWT sub straight to uuid, so for a Clerk user (sub = 'user_...') it raises 22P02
-- while the query is PLANNED, which broke every SELECT / UPDATE / DELETE on storage.objects for signed-in
-- SmartVideo users (INSERT only escaped because its WITH CHECK is evaluated after the bucket check).
-- public.jwt_sub_uuid() returns the same uuid for uuid subs and NULL for any other sub, so this is a
-- no-op for uuid users and removes the error for Clerk users (same fix as storage_policies_use_clerk_safe_uid).
-- Data-driven and idempotent: rewrites whatever storage.objects policy still calls auth.uid().
--
-- Already applied to the shared production project (version 20261230040254); this file keeps the
-- repository in step with the database. Re-running it is a no-op.
do $$
declare
  r record;
  stmt text;
begin
  for r in
    select policyname, qual, with_check
    from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') like '%auth.uid()%' or coalesce(with_check, '') like '%auth.uid()%')
  loop
    stmt := format('alter policy %I on storage.objects', r.policyname);
    if coalesce(r.qual, '') like '%auth.uid()%' then
      stmt := stmt || format(' using (%s)', replace(r.qual, 'auth.uid()', 'public.jwt_sub_uuid()'));
    end if;
    if coalesce(r.with_check, '') like '%auth.uid()%' then
      stmt := stmt || format(' with check (%s)', replace(r.with_check, 'auth.uid()', 'public.jwt_sub_uuid()'));
    end if;
    execute stmt;
  end loop;
end $$;
