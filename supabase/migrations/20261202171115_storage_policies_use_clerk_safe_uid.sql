-- Clerk user ids ("user_...") are not uuids. auth.uid() casts the JWT sub to uuid, so any query on storage.objects made
-- with a Clerk-minted token failed with `invalid input syntax for type uuid` -- not only when a policy was evaluated, but
-- while Postgres planned the query (it folds STABLE calls like auth.uid() for selectivity estimates), so checking the
-- bucket first did not help. Storage API 1.100.1 upserts with sub-selects on storage.objects, so every signed-in upload failed
-- (the "Retry" overlay in the personalization modal).
--
-- public.jwt_sub_uuid() (see 20261202162056_storage_super_admin_policies_clerk_safe) returns the sub as a uuid, or NULL when
-- it is not one. Rewrite every storage.objects policy that still calls auth.uid() to use it. For a real uuid sub the value is
-- identical, so behaviour for those users is unchanged; for a Clerk sub the comparison is simply false instead of an error.
-- Idempotent: only policies that still mention auth.uid() are touched.
--
-- Already applied to production (version 20261202171115): 82 of 135 policies rewritten, none left using auth.uid().
-- NEW storage.objects policies must use public.jwt_sub_uuid() (or auth.jwt() ->> 'sub'), never auth.uid().

do $$
declare
  p record;
  stmt text;
  n int := 0;
begin
  for p in
    select pol.polname,
           pg_get_expr(pol.polqual, pol.polrelid) as qual,
           pg_get_expr(pol.polwithcheck, pol.polrelid) as wcheck
    from pg_policy pol
    where pol.polrelid = 'storage.objects'::regclass
      and (coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') ~ '\m(auth\.)?uid\(\)'
        or coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '') ~ '\m(auth\.)?uid\(\)')
  loop
    stmt := format('alter policy %I on storage.objects', p.polname);
    if p.qual is not null then
      stmt := stmt || ' using (' || regexp_replace(p.qual, '\m(auth\.)?uid\(\)', 'public.jwt_sub_uuid()', 'g') || ')';
    end if;
    if p.wcheck is not null then
      stmt := stmt || ' with check (' || regexp_replace(p.wcheck, '\m(auth\.)?uid\(\)', 'public.jwt_sub_uuid()', 'g') || ')';
    end if;
    execute stmt;
    n := n + 1;
  end loop;
  raise notice 'rewrote % storage.objects policies to use public.jwt_sub_uuid()', n;
end $$;
