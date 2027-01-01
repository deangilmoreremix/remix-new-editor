-- READ-ONLY, order-independent catalog listing of the `postmill` schema, used to prove two databases have the same structure:
--   psql -X -At -f catalog.sql <db> | sort > a.txt ; ... > b.txt ; diff a.txt b.txt
-- Column POSITION is deliberately not part of the listing (ALTER ... ADD COLUMN appends, a fresh CREATE TABLE does not), everything else
-- that Prisma or the app can observe is: table kind, column type/nullability/default, constraints, indexes, enum labels, sequences,
-- functions, triggers, owners and privileges.
BEGIN READ ONLY;
select 'table|' || c.relname || '|' || c.relkind::text || '|' || c.relpersistence::text || '|owner=' || c.relowner::regrole::text || '|acl=' || coalesce(c.relacl::text, '') || '|opts=' || coalesce(c.reloptions::text, '')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'postmill' and c.relkind in ('r','p','v','m','S');
select 'column|' || c.relname || '.' || a.attname || '|' || format_type(a.atttypid, a.atttypmod) || '|notnull=' || a.attnotnull || '|default=' || coalesce(pg_get_expr(d.adbin, d.adrelid), '') || '|identity=' || a.attidentity::text || '|generated=' || a.attgenerated::text || '|collation=' || coalesce(a.attcollation::regcollation::text, '')
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where n.nspname = 'postmill' and c.relkind in ('r','p') and a.attnum > 0 and not a.attisdropped;
select 'constraint|' || c.relname || '|' || k.conname || '|' || k.contype::text || '|' || pg_get_constraintdef(k.oid) || '|deferrable=' || k.condeferrable || '|validated=' || k.convalidated
  from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'postmill';
select 'index|' || tablename || '|' || indexname || '|' || indexdef from pg_indexes where schemaname = 'postmill';
select 'enum|' || t.typname || '|' || coalesce(string_agg(e.enumlabel, ',' order by e.enumsortorder), '') from pg_type t join pg_namespace n on n.oid = t.typnamespace left join pg_enum e on e.enumtypid = t.oid where n.nspname = 'postmill' and t.typtype = 'e' group by t.typname;
select 'enumset|' || t.typname || '|' || string_agg(e.enumlabel, ',' order by e.enumlabel) from pg_type t join pg_namespace n on n.oid = t.typnamespace join pg_enum e on e.enumtypid = t.oid where n.nspname = 'postmill' and t.typtype = 'e' group by t.typname;
select 'type|' || t.typname || '|' || t.typtype::text || '|owner=' || t.typowner::regrole::text from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'postmill' and t.typtype in ('e','d','c') and t.typrelid = 0;
select 'function|' || p.proname || '|' || pg_get_function_identity_arguments(p.oid) || '|' || md5(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'postmill';
select 'trigger|' || c.relname || '|' || t.tgname || '|' || pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'postmill' and not t.tgisinternal;
select 'policy|' || c.relname || '|' || p.polname from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'postmill';
select 'default_acl|' || defaclrole::regrole::text || '|' || defaclobjtype::text || '|' || defaclacl::text from pg_default_acl where defaclnamespace = 'postmill'::regnamespace;
select 'comment|' || c.relname || '|' || d.objsubid || '|' || d.description from pg_description d join pg_class c on c.oid = d.objoid and d.classoid = 'pg_class'::regclass join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'postmill';
ROLLBACK;
