# Review package: migration 0004, Mastra agent-memory tables (`postmill` schema)

**Status: prepared and rehearsed on a local scratch Postgres 16. NOT applied to the Supabase project (`bzxohkrxcwodllketcpz`). Approval from the owner is required before anything is applied.**
Nothing here connected to the production project or any network database.

## What approval is being asked for

Permission to apply **one** file, `services/postmill/db/migrations/0004_postmill_mastra_tables.sql`
(sha256 `1b1a15b9b8b232380b9e4df1a2f19b27bef5949e8c49e64f44beae863d8c9770`, prefix `1b1a15b9b8b23238`), as the restricted role `postmill_migrator`, in a single transaction, to the existing
project, schema `postmill`, **after 0001, 0002 and 0003**. Also approved by saying yes: running `verify/0004_preflight.sql` (read only) first, and the rollback `0004_rollback_while_empty.sql` if it is ever needed.
Not asked: any change to roles, grants, the `extensions` schema, `public` or any other schema; any data statement.

## Why it exists (defect U1)

Upstream v2.0.0 builds its agent memory with `new PostgresStore({ id, connectionString })` (`libraries/nestjs-libraries/src/chat/mastra.store.ts`, `@mastra/pg` 1.22.0). That store creates about 45 `mastra_*` tables lazily, **at runtime**, in schema `public`.
The runtime role (`postmill_runtime`) has DML only and no CREATE anywhere, and `public` holds SmartVideo's 535 tables, which Postmill must never touch. So `GET /copilot/list` answered 500
(`MASTRA_STORAGE_PG_CREATE_TABLE_FAILED ... permission denied for schema public`; `evidence/v2-patch-0013/runtime/runtime-ddl-check.txt` window A: 23 refused `CREATE TABLE IF NOT EXISTS "public"."mastra_*"`).
Patch 0013 points the store at the `postmill` schema and turns its init off (`schemaName` + `disableInit`, switch `SMARTVIDEO_MASTRA_SCHEMA=postmill`), so the runtime role sends **no DDL at all**. This migration creates, once, what init would have created.

## Where the DDL comes from (derived, not hand-written)

The installed library's own `PostgresStore.init()` was run as `postmill_migrator` (`schemaName: 'postmill'`) on a copy of a database with 0001..0003 applied (`services/postmill/db/derive/init-mastra.cjs`). The resulting objects were dumped with `pg_dump --schema-only`
and diffed against the dump taken before init by `services/postmill/db/derive/derive-0004.mjs`; the script's output is the body of the migration. No statement was typed by hand. Proof that the file equals init():
`rehearse-0004.sh` runs init() again on a pre-0004 copy and compares `verify/catalog.sql` of that database with the catalog 0004 produces: **identical except 2 lines** (the observability function and trigger, see "Left out").

## What the file contains (counted from the file, `services/postmill/db/test/guard-0004.test.mjs`)

| Statement kind | Count | Notes |
|---|---|---|
| `CREATE TABLE postmill.mastra_*` | 38 | all text ids, `jsonb`, `timestamp`; defaults only `now()`; no foreign keys, no enums, no sequences |
| `ALTER TABLE postmill.mastra_scorers ADD COLUMN` | 6 | `batchId, datasetId, datasetItemId, organizationId, projectId, requestContext` (0001 created `mastra_scorers` from the older Prisma shape) |
| `ALTER TABLE ONLY ... ADD CONSTRAINT` | 38 | 37 primary keys (one per new table), 1 `UNIQUE (workflow_name, run_id)` on `mastra_workflow_snapshot` |
| `CREATE INDEX` | 47 | one is partial (`WHERE "parentSpanId" IS NULL`); 4 on old tables |
| `CREATE UNIQUE INDEX` | 11 | 1 on an old table |
| `DROP`, `TRUNCATE`, `DELETE`, `UPDATE`, `INSERT`, `GRANT`, `REVOKE`, `CREATE SCHEMA`, `CREATE EXTENSION`, functions, triggers, `DO`/dynamic SQL, `REPLICA IDENTITY`, `CONCURRENTLY` | **0** | |

Totals: 143 statements including `BEGIN`, `SET LOCAL search_path = postmill, extensions`, `COMMIT`. Every object name is `postmill.`-qualified; the file never mentions `public`. **Destructive statements: 0.**
Catalog effect (local rehearsal): tables 115 to 153 (`mastra_*` 6 to 44), indexes 492 to 588, constraints 277 to 315, enums 9 (unchanged), functions 0, triggers 0, sequences 0. Apply time 0.20 s, rollback 0.10 s on empty tables.

**The guard (`services/postmill/db/guard.mjs`) was not changed.** Every statement is a shape it already allowed; `guard-0004.test.mjs` (3 tests, the 25 earlier guard tests still pass: 28/28) pins that, and pins that what init() also emits stays rejected.

## Left out on purpose (the guard allows none of it, and none of it is needed)

- `CREATE FUNCTION postmill.trigger_set_timestamps()` and `CREATE TRIGGER mastra_ai_spans_timestamps`: they belong to Mastra's **observability** storage (`mastra_ai_spans`). Postmill configures no Mastra observability and nothing writes that table, so the trigger never fires. Needing no function and no trigger keeps the guard unchanged and keeps SECURITY-relevant objects out of the schema.
  If observability is ever enabled, a separate reviewed migration adds both.
- `ALTER TABLE mastra_workflow_snapshot REPLICA IDENTITY USING INDEX ...`: only relevant for logical replication/publications, which this schema does not use.
- `CREATE SCHEMA` and `GRANT`: the schema exists (admin step). `postmill_runtime` receives SELECT/INSERT/UPDATE/DELETE on every table `postmill_migrator` creates through the `ALTER DEFAULT PRIVILEGES` of `admin/00_prepare_postmill.sql` (the guard forbids GRANT in a migration, exactly as for 0003). Verified: all 153 tables, nothing beyond DML (no TRUNCATE/REFERENCES/TRIGGER), no CREATE on `postmill` or `public`, no sequences.

## Privilege model (unchanged)

`postmill_migrator` owns the `postmill` schema objects and creates the tables. `postmill_runtime` has DML only, never the owner, no CREATE anywhere; it is not changed. Runtime DDL refusal re-tested after 0004 (`rehearsal-0004.txt`): `create table` in `postmill` and in `public`, `create table if not exists postmill.mastra_threads`
(Postgres checks CREATE on the schema even for IF NOT EXISTS), `create index`, `alter table ... add column`, `drop table`, `truncate`, `create schema` are all refused.

## Rehearsal (local scratch Postgres 16.15; `rehearsal-0004.txt`, reproduce with `services/postmill/db/test/rehearse-0004.sh <db> <built patched tree>`)

22 checks, all ok: guard over all four migrations and the admin file; build of a production-shaped database with 0001..0003; pre-flight values; apply 0004 (0.20 s); catalog before/after (nothing removed); catalog equals the one produced by the library's own init();
re-run fails at the first statement (`relation "mastra_agent_versions" already exists`) and the catalog is unchanged; runtime role has DML on all 153 tables and on the 44 `mastra_*`, no other privilege, all objects owned by the migrator; runtime DML on `mastra_threads`/`mastra_messages` works;
8 runtime DDL attempts refused; rollback restores the exact pre-0004 catalog; 0004 re-applies to the identical catalog; the rollback **refuses** (and drops nothing) when a Mastra table holds a row.
Application level, same scratch database (`runtime/`): the patched backend under `postmill_runtime` answers `GET /copilot/list` 200, `GET /copilot/<thread>/list` 200, unknown thread 404; a thread create/read/list/update/save-messages/recall/delete cycle through the real `@mastra/memory` Memory succeeds; **0 DDL statements** reach Postgres (window D of `runtime-ddl-check.txt`).
`apply-script-scratch-run.txt` is the real `apply-mastra-tables.sh` flow (guards, URL check, pre-flight, apply) against the scratch database.

## Apply order (owner steps; none of this was done)

1. Prerequisite: 0001, 0002 and 0003 applied (0003 was applied 2026-12-22, `evidence/v2-db-delta/APPLIED.md`). The agent endpoints keep failing until 0004 is applied **and** the backend runs with `SMARTVIDEO_MASTRA_SCHEMA=postmill`.
2. Backup or branch point. Run `services/postmill/db/verify/fingerprint.sql` as admin and keep the output.
3. `psql "<migrator url without ?schema>" -X -At -f services/postmill/db/verify/0004_preflight.sql`: `0004_not_already_applied` 0, `old_mastra_tables_present` 6, `prior_migrations_present` 1, `mastra_scorers_new_columns_present` 0, `default_privileges_migrator_to_runtime_rows` 2, `runtime_can_create_in_postmill_or_public` false, `migrator_can_create_in_postmill` true.
4. `MIGRATION_DATABASE_URL=<migrator, ?schema=postmill> POSTMILL_ALLOWED_DB_HOST=bzxohkrxcwodllketcpz services/postmill/db/apply-mastra-tables.sh` (dry run: guards and counts only), then again with `POSTMILL_APPROVED_MIGRATION=1b1a15b9b8b23238`.
   It runs the pre-flight itself and refuses unless every expectation holds. Or through the Supabase MCP `apply_migration` as one migration with `SET LOCAL ROLE postmill_migrator` / `RESET ROLE` around the body (as 0001 and 0003 were applied).
5. Verify (read only): `verify/postmill_objects.sql` (153 tables, 9 enums, no functions/triggers/sequences, runtime DML on all, forbidden privileges 0, runtime CREATE false); `select count(*) from pg_tables where schemaname='postmill' and tablename like 'mastra\_%'` = 44; `public` still has 535 tables.
6. Only then deploy/restart the backend with `SMARTVIDEO_MASTRA_SCHEMA=postmill` (runtime variable, patch 0013). Never set it before 0004 is applied: thread deletion needs `mastra_observational_memory`.
7. Rollback (admin-only, only while the Mastra tables are empty; it raises and changes nothing otherwise): `psql -v ON_ERROR_STOP=1 -X -f 0004_rollback_while_empty.sql` as `postmill_migrator`; then unset `SMARTVIDEO_MASTRA_SCHEMA`.

## Risks and gaps

- Rehearsed on Postgres 16, not on production's Postgres 17 or the Supabase pooler; a Supabase branch rehearsal is advisable (same as for 0003).
- Derived from `@mastra/pg` **1.22.0**. A later `@mastra/pg` (next upstream bump) may add tables or columns; `derive-0004.mjs` regenerates the delta (see `docs/postmill/UPSTREAM_UPDATE_GUIDE.md`). With init disabled, a missing new table fails loudly (`relation does not exist`) instead of silently creating DDL.
- Duplicate indexes: the five `postmill_mastra_*` indexes on the old tables sit next to Prisma's `public_mastra_*` ones, because the library names them differently. Harmless on empty tables; kept so the catalog equals init().
- Live agent runs (with an LLM) were not run: only the storage calls the agent uses for memory were driven.
