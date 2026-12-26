-- READ-ONLY pre-flight for migration 0005 (per-account spend ledger + agent paid-generation queue). Run as postmill_migrator BEFORE 0005:
--   psql "$MIGRATION_URL" -X -At -f services/postmill/db/verify/0005_preflight.sql
-- Expected: not_already_applied 0, prior_migrations_present 1, default_privileges 2, runtime_can_create false, migrator_can_create true.
-- The last two rows (postgrest_exposed, service_role_can_write) describe the ADMIN steps the host needs before the ledger works; they are
-- informational before 0005 and become "expected true" once the schema is exposed. Nothing here writes: READ ONLY, rolled back.
BEGIN READ ONLY;
SET LOCAL search_path = postmill, extensions;
select 'preflight|0005_not_already_applied|' || count(*) || '|expected 0 (any other value means 0005 already ran or a partial run exists: do not run it again, investigate)' from pg_class c where c.relnamespace = 'postmill'::regnamespace and c.relname in ('spend_ledger_period','spend_ledger_entry','agent_spend_request','agent_generation_job');
select 'preflight|prior_migrations_present|' || (select count(*) from pg_class c where c.relnamespace = 'postmill'::regnamespace and c.relname = 'mastra_agent_versions') || '|expected 1 (0004 applied)';
select 'preflight|default_privileges_migrator_to_runtime_rows|' || count(*) || '|expected 2 (tables arwd, sequences rU)' from pg_default_acl d where d.defaclnamespace = 'postmill'::regnamespace and d.defaclrole = 'postmill_migrator'::regrole and d.defaclacl::text like '%postmill_runtime=%';
select 'preflight|runtime_can_create_in_postmill_or_public|' || (has_schema_privilege('postmill_runtime', 'postmill', 'CREATE') or has_schema_privilege('postmill_runtime', 'public', 'CREATE')) || '|expected false';
select 'preflight|migrator_can_create_in_postmill|' || has_schema_privilege('postmill_migrator', 'postmill', 'CREATE') || '|expected true';
select 'preflight|no_clashing_names_in_public|' || count(*) || '|expected 0 (public must never be touched; a same-named public table is a sign of a wrong search_path)' from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('spend_ledger_period','spend_ledger_entry','agent_spend_request','agent_generation_job');
select 'preflight|postgrest_exposed_schemas|' || coalesce((select setting from pg_settings where name = 'pgrst.db_schemas'), 'unknown') || '|informational: the host reads postmill.* through PostgREST, so "postmill" must be listed here (admin step) before the ledger is enabled';
select 'preflight|service_role_usage_on_postmill|' || coalesce(has_schema_usage, false) || '|informational: expected true before the ledger is enabled (admin step: GRANT USAGE ON SCHEMA postmill TO service_role)' from (select has_schema_privilege('service_role', 'postmill', 'USAGE') as has_schema_usage where exists (select 1 from pg_roles where rolname = 'service_role')) s;
ROLLBACK;
