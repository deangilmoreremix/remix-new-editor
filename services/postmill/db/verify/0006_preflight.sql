-- READ-ONLY pre-flight for migration 0006 (open-agent-reservation index). Run as postmill_migrator BEFORE 0006:
--   psql "$MIGRATION_URL" -X -At -f services/postmill/db/verify/0006_preflight.sql
-- Expected: not_already_applied 0, ledger_entry_table_present 1, source_allows_agent true, released_at_column_present 1, migrator_can_create true.
-- Nothing here writes: READ ONLY, rolled back.
BEGIN READ ONLY;
SET LOCAL search_path = postmill, extensions;
select 'preflight|0006_not_already_applied|' || count(*) || '|expected 0 (any other value means 0006 already ran: do not run it again)' from pg_class c where c.relnamespace = 'postmill'::regnamespace and c.relname = 'spend_ledger_entry_agent_open_idx';
select 'preflight|ledger_entry_table_present|' || count(*) || '|expected 1 (0005 applied)' from pg_class c where c.relnamespace = 'postmill'::regnamespace and c.relname = 'spend_ledger_entry' and c.relkind = 'r';
select 'preflight|entry_source_check_allows_agent|' || coalesce(bool_or(pg_get_constraintdef(k.oid) like '%''agent''%'), false) || '|expected true (the sweep tags its reservations with source agent)' from pg_constraint k where k.conrelid = 'postmill.spend_ledger_entry'::regclass and k.conname = 'spend_ledger_entry_source_check';
select 'preflight|released_at_column_present|' || count(*) || '|expected 1' from pg_attribute a where a.attrelid = 'postmill.spend_ledger_entry'::regclass and a.attname = 'released_at' and not a.attisdropped;
select 'preflight|migrator_can_create_in_postmill|' || has_schema_privilege('postmill_migrator', 'postmill', 'CREATE') || '|expected true';
select 'preflight|no_clashing_names_in_public|' || count(*) || '|expected 0 (public must never be touched)' from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = 'spend_ledger_entry_agent_open_idx';
ROLLBACK;
