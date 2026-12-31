-- READ-ONLY pre-flight for migration 0003 (postmill v2.0.0 delta). Run it as postmill_migrator (or any role that can SELECT postmill) BEFORE 0003:
--   psql "$MIGRATION_URL" -X -At -f services/postmill/db/verify/0003_preflight.sql
-- Every `offenders` value must be 0. While every postmill table is empty (the state recorded in docs/postmill/DATABASE_MIGRATIONS.md) they all are.
-- A non-zero value means 0003 would FAIL when it builds that unique index (the whole transaction rolls back, nothing is changed): repair the
-- rows first (never by hand-editing production without a backup), then re-run this file. Nothing here writes.
BEGIN READ ONLY;
SET LOCAL search_path = postmill, extensions;
select 'preflight|0003_not_already_applied|' || (select count(*) from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'postmill' and t.typname = 'CalendarShareScope') || '|expected 0 (1 means 0003 already ran: do not run it again)';
select 'preflight|rows_in_all_postmill_tables|' || coalesce(sum((xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint), 0) || '|informational: 0 means no data repair is needed' from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'postmill' and c.relkind = 'r';
select 'preflight|UsedCodes_code_duplicates|' || count(*) || '|offenders (unique index UsedCodes_code_key)' from (select code from "UsedCodes" group by code having count(*) > 1) d;
select 'preflight|EmailLog_provider_providerMessageId_toAddress_duplicates|' || count(*) || '|offenders (unique index EmailLog_provider_providerMessageId_toAddress_key)' from (select 1 from "EmailLog" group by provider, "providerMessageId", "toAddress" having count(*) > 1) d;
select 'preflight|Post_integrationId_releaseId_duplicates|' || count(*) || '|offenders (partial unique Post_integrationId_releaseId_key)' from (select 1 from "Post" where "releaseId" is not null and "releaseId" <> 'missing' group by "integrationId", "releaseId" having count(*) > 1) d;
select 'preflight|User_providerName_providerId_duplicates|' || count(*) || '|offenders (partial unique User_providerName_providerId_key; blank providerId is ignored)' from (select 1 from "User" where "providerId" is not null and "providerId" <> '' group by "providerName", "providerId" having count(*) > 1) d;
select 'preflight|AppRole_system_key_duplicates|' || count(*) || '|offenders (partial unique AppRole_system_key_unique)' from (select 1 from "AppRole" where "organizationId" is null and "isSystem" = true group by key having count(*) > 1) d;
select 'preflight|AIOrgProviderConfig_multiple_active_per_org|' || count(*) || '|offenders' from (select 1 from "AIOrgProviderConfig" where "isActive" = true group by "organizationId" having count(*) > 1) d;
select 'preflight|MediaProviderConfig_multiple_active_per_org|' || count(*) || '|offenders' from (select 1 from "MediaProviderConfig" where "isActive" = true group by "organizationId" having count(*) > 1) d;
select 'preflight|OrgShortLinkConfig_multiple_active_per_org|' || count(*) || '|offenders' from (select 1 from "OrgShortLinkConfig" where "isActive" = true group by "organizationId" having count(*) > 1) d;
-- The only two new foreign keys on PRE-EXISTING columns (all other new FKs sit on new, NULL columns or on new empty tables).
select 'preflight|AnalyticsShare_orphans_without_organization|' || count(*) || '|offenders (new FK AnalyticsShare_organizationId_fkey; upstream deletes such orphans first)' from "AnalyticsShare" x where not exists (select 1 from "Organization" o where o.id = x."organizationId");
select 'preflight|AnalyticsAlertRule_orphans_without_organization|' || count(*) || '|offenders (new FK AnalyticsAlertRule_organizationId_fkey)' from "AnalyticsAlertRule" x where not exists (select 1 from "Organization" o where o.id = x."organizationId");
-- Default privileges: tables the migrator creates must reach postmill_runtime automatically (the guard forbids GRANT in a migration). Expect 2 rows: r and S.
select 'preflight|default_privileges_migrator_to_runtime_rows|' || count(*) || '|expected 2 (tables arwd, sequences rU); if less, ask the admin to re-run the two ALTER DEFAULT PRIVILEGES lines of admin/00_prepare_postmill.sql as postmill_migrator, then re-run this file' from pg_default_acl d where d.defaclnamespace = 'postmill'::regnamespace and d.defaclrole = 'postmill_migrator'::regrole and d.defaclacl::text like '%postmill_runtime=%';
-- InstanceIdentity gets singletonKey DEFAULT 'instance' with a unique index: two or more existing rows would all receive 'instance'.
select 'preflight|InstanceIdentity_rows_over_one|' || greatest(count(*) - 1, 0) || '|offenders (unique index InstanceIdentity_singletonKey_key)' from "InstanceIdentity";
ROLLBACK;
