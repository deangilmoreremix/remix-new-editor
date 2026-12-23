-- ROLLBACK of 0004_postmill_mastra_tables.sql. NOT a migration: kept out of services/postmill/db/migrations/ and out of the guard on purpose
-- (it drops objects, which the guard forbids). Admin-only, reviewed by hand, and ONLY safe while the Mastra tables hold no data: it DELETES the 38 tables
-- 0004 created and the 6 columns it added to mastra_scorers. Take a backup first if any agent thread has been written since 0004.
-- Run as postmill_migrator (owner of every object) in one transaction:
--   psql -v ON_ERROR_STOP=1 -X -f 0004_rollback_while_empty.sql
-- It refuses (raises, rolls back) if any of the 38 new tables or the six old ones holds a row, so it cannot silently destroy data.
-- Rehearsed: evidence/v2-patch-0013/db-0004/rehearsal-0004.txt (catalog after rollback equals the catalog before 0004; 0004 then re-applies cleanly).
-- Note: after a rollback the patched backend must run with SMARTVIDEO_MASTRA_SCHEMA unset or the agent endpoints fail again (the tables are gone).
BEGIN;
SET LOCAL search_path = postmill, extensions;

-- 0. Safety: refuse on any data (the non-constant divisor makes Postgres fail only when a row exists; a literal 1/0 would be folded at plan time)
SELECT CASE WHEN sum((xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint) = 0
  THEN 'mastra tables are empty: rollback may proceed'
  ELSE (1 / (SELECT 0 FROM pg_class LIMIT 1))::text END
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'postmill' AND c.relkind = 'r' AND c.relname LIKE 'mastra\_%';

-- 1a. The one UNIQUE constraint 0004 added to an old table (it owns an index of the same name)
ALTER TABLE postmill.mastra_workflow_snapshot DROP CONSTRAINT postmill_mastra_workflow_snapshot_workflow_name_run_id_key;

-- 1. Indexes that 0004 added to the six tables 0001 created (named postmill_mastra_*; Prisma's public_mastra_* indexes stay)
DROP INDEX IF EXISTS postmill.postmill_mastra_messages_thread_id_createdat_idx;
DROP INDEX IF EXISTS postmill.postmill_mastra_scores_trace_id_span_id_created_at_idx;
DROP INDEX IF EXISTS postmill.postmill_mastra_threads_resourceid_createdat_idx;
DROP INDEX IF EXISTS postmill.postmill_mastra_workflow_snapshot_name_createdat_idx;

-- 2. Columns that 0004 added to mastra_scorers
ALTER TABLE postmill.mastra_scorers DROP COLUMN IF EXISTS "batchId";
ALTER TABLE postmill.mastra_scorers DROP COLUMN IF EXISTS "datasetId";
ALTER TABLE postmill.mastra_scorers DROP COLUMN IF EXISTS "datasetItemId";
ALTER TABLE postmill.mastra_scorers DROP COLUMN IF EXISTS "organizationId";
ALTER TABLE postmill.mastra_scorers DROP COLUMN IF EXISTS "projectId";
ALTER TABLE postmill.mastra_scorers DROP COLUMN IF EXISTS "requestContext";

-- 3. The tables 0004 created (their primary keys and indexes go with them)
DROP TABLE postmill.mastra_agent_versions;
DROP TABLE postmill.mastra_agents;
DROP TABLE postmill.mastra_ai_spans;
DROP TABLE postmill.mastra_background_tasks;
DROP TABLE postmill.mastra_channel_config;
DROP TABLE postmill.mastra_channel_installations;
DROP TABLE postmill.mastra_dataset_items;
DROP TABLE postmill.mastra_dataset_versions;
DROP TABLE postmill.mastra_datasets;
DROP TABLE postmill.mastra_experiment_results;
DROP TABLE postmill.mastra_experiments;
DROP TABLE postmill.mastra_favorites;
DROP TABLE postmill.mastra_knowledge_activity;
DROP TABLE postmill.mastra_knowledge_cursors;
DROP TABLE postmill.mastra_knowledge_mentions;
DROP TABLE postmill.mastra_knowledge_nodes;
DROP TABLE postmill.mastra_knowledge_records;
DROP TABLE postmill.mastra_knowledge_semantic_outbox;
DROP TABLE postmill.mastra_mcp_client_versions;
DROP TABLE postmill.mastra_mcp_clients;
DROP TABLE postmill.mastra_mcp_server_versions;
DROP TABLE postmill.mastra_mcp_servers;
DROP TABLE postmill.mastra_notifications;
DROP TABLE postmill.mastra_observational_memory;
DROP TABLE postmill.mastra_prompt_block_versions;
DROP TABLE postmill.mastra_prompt_blocks;
DROP TABLE postmill.mastra_schedule_triggers;
DROP TABLE postmill.mastra_schedules;
DROP TABLE postmill.mastra_scorer_definition_versions;
DROP TABLE postmill.mastra_scorer_definitions;
DROP TABLE postmill.mastra_skill_blobs;
DROP TABLE postmill.mastra_skill_versions;
DROP TABLE postmill.mastra_skills;
DROP TABLE postmill.mastra_thread_state;
DROP TABLE postmill.mastra_tool_provider_connections;
DROP TABLE postmill.mastra_workflow_definitions;
DROP TABLE postmill.mastra_workspace_versions;
DROP TABLE postmill.mastra_workspaces;

COMMIT;
