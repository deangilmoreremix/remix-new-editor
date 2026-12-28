-- READ-ONLY fingerprint of everything that must NOT change when Postmill is installed. Run it before and after, then diff the outputs:
--   psql "$ADMIN_URL" -X -At -f fingerprint.sql > before.txt   (install)   psql ... > after.txt   diff before.txt after.txt
-- Expected diff: ONLY `schemas` (postmill added), `extensions_acl_postmill_grantees` (USAGE for the two roles), `role_count`, `roles`, `postmill_schema`.
-- Every line prefixed `foreign_` or `extensions_installed` MUST be identical. Nothing here writes: the transaction is READ ONLY.
BEGIN READ ONLY;
select 'server_version|' || current_setting('server_version');
select 'pgvector|' || e.extversion || ' in ' || n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'vector';
select 'extensions_installed|' || string_agg(extname || '@' || extversion || '/' || extnamespace::regnamespace::text, ',' order by extname) from pg_extension;
select 'schemas|' || string_agg(nspname, ',' order by nspname) from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema';
select 'extensions_acl_other_grantees|' || coalesce(string_agg(a.grantee::regrole::text || '=' || a.privilege_type || case when a.is_grantable then '*' else '' end, ',' order by a.grantee::regrole::text, a.privilege_type), '(none)') from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a where n.nspname = 'extensions' and a.grantee::regrole::text not like 'postmill\_%';
select 'extensions_acl_postmill_grantees|' || coalesce(string_agg(a.grantee::regrole::text || '=' || a.privilege_type, ',' order by a.grantee::regrole::text, a.privilege_type), '(none)') from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a where n.nspname = 'extensions' and a.grantee::regrole::text like 'postmill\_%';
select 'foreign_schema_acls_md5|' || md5(coalesce(string_agg(nspname || ':' || coalesce(nspacl::text, ''), ',' order by nspname), '')) from pg_namespace where nspname !~ '^pg_' and nspname not in ('information_schema', 'postmill', 'extensions');
select 'foreign_relations_count|' || count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'postmill');
select 'foreign_relations_md5|' || md5(coalesce(string_agg(n.nspname || '.' || c.relname || ':' || c.relkind::text || ':' || c.relowner::regrole::text || ':' || coalesce(c.relacl::text, ''), ',' order by n.nspname, c.relname), '')) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'postmill');
select 'foreign_functions_md5|' || md5(coalesce(string_agg(n.nspname || '.' || p.proname || ':' || p.proowner::regrole::text || ':' || coalesce(p.proacl::text, ''), ',' order by n.nspname, p.proname, p.oid), '')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'postmill');
select 'foreign_types_md5|' || md5(coalesce(string_agg(n.nspname || '.' || t.typname || ':' || t.typtype::text, ',' order by n.nspname, t.typname), '')) from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'postmill') and t.typtype in ('e', 'd');
select 'foreign_triggers_count|' || count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal and n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'postmill');
select 'foreign_policies_count|' || count(*) from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname <> 'postmill';
select 'default_acl_foreign_md5|' || md5(coalesce(string_agg(defaclrole::regrole::text || ':' || defaclnamespace::regnamespace::text || ':' || defaclobjtype::text || ':' || defaclacl::text, ',' order by defaclrole::regrole::text, defaclnamespace::regnamespace::text, defaclobjtype::text), '')) from pg_default_acl where defaclnamespace::regnamespace::text <> 'postmill';
select 'grants_to_PUBLIC_on_foreign_tables|' || count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join lateral aclexplode(c.relacl) a where a.grantee = 0 and c.relkind in ('r', 'v', 'm', 'p') and n.nspname !~ '^pg_' and n.nspname not in ('information_schema', 'postmill');
select 'role_count|' || count(*) from pg_roles;
select 'roles|' || coalesce(string_agg(rolname, ',' order by rolname), '(none)') from pg_roles where rolname like 'postmill\_%';
select 'postmill_schema|' || case when exists (select 1 from pg_namespace where nspname = 'postmill') then 'exists' else 'absent' end;
ROLLBACK;
