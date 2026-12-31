# Database: the shared Postmill schema in the existing SmartVideo Supabase database

Status: **applied to the real Supabase project on 2026-12-16** (schema `postmill`, 100 tables, 404 indexes, 235 constraints, pgvector table included), in chunks via the Supabase MCP, not via `apply-baseline.sh`. Structure matches the offline rehearsal table by table. Roles have no passwords yet and no Postmill service has connected. Evidence: `evidence/production-apply.txt`. Admin review package: see "Admin approval package" below.

**Upstream v2.0.0 delta (`0003`): prepared and rehearsed on a local scratch Postgres 16, NOT applied to the Supabase project. Applying it needs the owner's explicit approval.** See "0003: upstream v2.0.0 delta" below and `evidence/v2-db-delta/REVIEW_PACKAGE.md`.

## Decision

Postmill uses the **existing** SmartVideo Supabase project and database, in a dedicated schema named `postmill`. No new
project, database, container or subscription. One shared Postmill service uses it for both SmartVideo apps.

## What was inspected (read-only, against the real project)

| Fact | Value |
|---|---|
| Projects visible to this account | 1: `VideoRemix Product` (`bzxohkrxcwodllketcpz`), us-east-1, Postgres 17, ACTIVE_HEALTHY |
| Same project in both repos? | Almost certainly. `OpenHiggsBolt/supabase/config.toml` `project_id` is that ref, and it is the ref used throughout `remix-new-editor` (2,095 occurrences). A second project ref appears 3 times, in `apps/openthorn/docs` plan files. The deployed Netlify environment variables were not inspected, so this is confirmed from the repos only |
| Existing schemas | `public` (527 tables), `agentos`, `bba`, `smartcrm`, `subwaytakes`, `drizzle`, `auth`, `storage`, `realtime`, `vault`, `cron`, `net`, `graphql*`, `supabase_migrations`, `extensions`, `pgbouncer` |
| `postmill` schema | does not exist (0 tables) |
| pgvector | already installed (0.8.0) in schema `extensions` |
| Login roles | `postgres`, `service_role`, `authenticator`, `cli_login_postgres`, `anon`, `authenticated`, `dashboard_user`; no `postmill_*` roles yet |

Other schemas (`agentos`, `bba`, `smartcrm`, `subwaytakes`) show this database already serves more than these two apps. The guard
therefore treats every existing schema as off limits, not just `public`.

## What upstream does to a database, and what is disabled

| Upstream behaviour | Risk to a shared database | Handling |
|---|---|---|
| `pnpm run pm2-run` runs `prisma-migrate-deploy-safe` on every start, which can auto-baseline | Applies and records migrations unreviewed | **Not used.** `bin/start.sh` starts the two processes directly |
| `docker/dev-entrypoint.sh` runs `prisma db push --accept-data-loss` | Can drop columns and data | **Not used**; `checkCommand` refuses it |
| `prisma-reset` (`db push --force-reset`), `prisma-db-push`, `prisma-migrate-dev` | Wipe or reshape the schema | Refused by `checkCommand` |
| App runs `CREATE EXTENSION IF NOT EXISTS vector` and `CREATE TABLE IF NOT EXISTS "AIContentEmbedding"` at runtime | DDL from the runtime role | **Patched** (`patches/0002-postmill-pgvector-qualified.patch`): the runtime only checks that the table exists; the table is created by the reviewed migration `0002`. See `PGVECTOR_COMPATIBILITY.md` |

`vendor/postmill` is untouched; the safeguards live in `services/postmill/` (wrapper scripts and the guard), so the upstream
snapshot stays byte-identical to the pinned commit.

## Files

| File | Purpose |
|---|---|
| `services/postmill/db/admin/00_prepare_postmill.sql` | **One-time, needs your approval.** Creates the `postmill` schema, roles `postmill_migrator` and `postmill_runtime` (no superuser, no createdb/createrole, no BYPASSRLS), grants. Passwords are psql variables, never in a file |
| `services/postmill/db/migrations/0001_postmill_baseline.sql` | Prisma 6.5.0 `migrate diff --from-empty --to-schema-datamodel` output at the pinned commit, unmodified: 99 tables, 8 enums, 238 indexes, 65 unique indexes, 135 foreign keys. Wrapped in `BEGIN; SET LOCAL search_path = postmill, extensions; … COMMIT;` |
| `services/postmill/db/migrations/0002_postmill_pgvector.sql` | `postmill."AIContentEmbedding"` (`extensions.vector(1536)`), btree index, HNSW index with `extensions.vector_cosine_ops`. Does not touch the extension |
| `services/postmill/db/migrations/0003_postmill_v2_delta.sql` | **Needs the owner's approval, not applied.** DDL-only delta from the pinned schema to upstream `v2.0.0` (section "0003" below): 15 tables, 1 enum, 1 enum value, 68 columns, 75 index creations, 27 foreign keys, 2 `DROP INDEX` (each replaced by a stricter unique index), 4 `DROP NOT NULL`. No data statements |
| `services/postmill/patches/0002-postmill-pgvector-qualified.patch` | Carried patch: schema-qualified pgvector SQL, no runtime DDL (`PGVECTOR_COMPATIBILITY.md`) |
| `services/postmill/db/guard.mjs`, `cli.mjs` | The safety guard (below) |
| `services/postmill/db/apply-pgvector.sh` | Same dry-run / approval-hash pattern for `0002`; never installs pgvector |
| `services/postmill/db/apply-v2-delta.sh` | Same pattern for `0003`: dry run by default, approval hash for that file, runs the pre-flight and refuses on any offender, refuses a second run |
| `services/postmill/db/verify/fingerprint.sql`, `postmill_objects.sql` | Read-only before/after verification (below) |
| `services/postmill/db/verify/0003_preflight.sql`, `catalog.sql` | Read-only: duplicate/orphan pre-flight for `0003`; order-independent catalog listing used to prove two databases have the same structure |
| `services/postmill/db/apply-baseline.sh` | Dry run by default; applies only with `POSTMILL_APPROVED_MIGRATION=<sha of that file>`; refuses if `postmill` already has tables |
| `services/postmill/bin/start.sh` | Starts the service without upstream's auto-migrating entrypoints, after checking `DATABASE_URL` |
| `services/postmill/db/test/*` | Guard unit tests (`guard*.test.mjs`) and the offline rehearsals (`simulate-supabase.sh`, `dry-run.sh`, `rehearse-0003.sh`, `dry-run-0003.sh`) |

## The guard

`guard.mjs` is **fail-closed and token based**. SQL is lexed the way PostgreSQL does (line comments, nested `/* */`, `'strings'` with `''`, `E'..'` strings with backslash
escapes, `B/X/N/U&` strings, `"quoted identifiers"` with `""`, `$tag$` dollar-quoted bodies, `$1` parameters, psql `:'vars'`). A file that does not lex (unterminated quote or comment,
stray backslash = psql meta-command, stray `$`, NUL) is rejected. Each statement must then match an explicit allow-list shape; anything else is rejected, so unknown statements fail.

- **Migration SQL** must be exactly `BEGIN; SET LOCAL search_path = postmill[, extensions]; <statements>; COMMIT;` (once each, in that order, nothing after `COMMIT`), where every statement is
  `CREATE TABLE`, `CREATE [UNIQUE] INDEX` (optionally partial, `WHERE <predicate>`), `CREATE TYPE ... AS ENUM` or `ALTER TABLE ... ADD COLUMN|ADD CONSTRAINT`, plus the three narrow `0003` forms listed below. Objects are defined only in `postmill` (unqualified or `postmill.`; a quoted
  `"POSTMILL"` is a different schema and is rejected). Inside the body, any schema-qualified name must be `postmill.*` or a pgvector type / operator class in `extensions`
  (`vector`, `halfvec`, `sparsevec`, `*_ops`); everything else (`public`, `auth`, `storage`, `realtime`, `extensions.<anything else>`, other apps' schemas, 3-part names) is rejected.
  Only `now()`, `gen_random_uuid()`, `lower/upper/coalesce/nullif/length/char_length` may be called; subqueries, `LIKE`/`INHERITS`/`PARTITION`/`TABLESPACE`, `regclass`-style casts, bind parameters and psql variables are rejected.
  `ON DELETE|UPDATE CASCADE|RESTRICT|NO ACTION|SET NULL|SET DEFAULT` is recognised as a foreign-key action, not as DML.
- Rejected with a specific reason: `DROP`/`TRUNCATE` (everywhere, including inside `postmill`), `ALTER ROLE|USER|DATABASE|SYSTEM|SCHEMA|EXTENSION`, `CREATE/ALTER/DROP EXTENSION`, any `CREATE SCHEMA`, `GRANT`/`REVOKE`,
  `INSERT/UPDATE/DELETE/COPY/SELECT`, `DO` and `EXECUTE` (dynamic SQL, also when `EXECUTE` hides in a dollar-quoted function body), functions, triggers, policies, views, sequences, `CREATE INDEX CONCURRENTLY`, and
  `ALTER TABLE` actions other than ADD (and the one `DROP NOT NULL` form below). Keywords inside quoted names ("role", "User", "Drop"), string literals, dollar-quoted literals and comments are not mistaken for commands.
- **Narrow additions for `0003`** (each is scoped to the `postmill` schema and the exact shape, everything else stays rejected; tests in `guard-v2-delta.test.mjs`):
  1. `ALTER TYPE postmill."Enum" ADD VALUE [IF NOT EXISTS] 'LABEL'`. The enum must be written `postmill.`-qualified; plain string label of 1 to 63 bytes; no `BEFORE/AFTER`, `RENAME`, `OWNER`, `SET SCHEMA`, `ADD ATTRIBUTE`, `E''`/`$$` labels.
  2. `ALTER TABLE postmill."Table" ... ALTER COLUMN "col" DROP NOT NULL` as one or more comma-separated actions next to `ADD COLUMN`. The table must be `postmill.`-qualified. `SET NOT NULL`, `DROP DEFAULT`, `TYPE`, `DROP COLUMN/CONSTRAINT`, `RENAME`, `OWNER` stay rejected.
  3. `DROP INDEX postmill."<table>_<cols>_idx"`, one index, no `IF EXISTS`/`CASCADE`/`CONCURRENTLY`/lists, and only if the same file creates a `UNIQUE` index `"<table>_<cols...>_key"` on the same table (a stricter replacement). `DROP TABLE/SCHEMA/TYPE/VIEW/...` and `TRUNCATE` stay rejected.
  4. A fourth addition the delta needed, beyond the three the gap analysis predicted: **partial indexes** (`CREATE [UNIQUE] INDEX ... WHERE <predicate>`). The predicate is scanned like any statement body: no sub-select, no function calls except the safe list, no foreign schema, no `regclass`-style casts, no `LIKE` (write the operator `~~`), no bind parameters.
- **`DATABASE_URL`** must be Postgres, on the approved host (`POSTMILL_ALLOWED_DB_HOST`, no default), database `postgres` (override with `POSTMILL_ALLOWED_DB_NAME`), include `schema=postmill`, and not use an owner/admin role.
- **Commands** that reset, push, run `migrate dev`, or use upstream's auto-migrating entrypoints are refused (regex on command lines, unchanged).
- **Admin SQL** is matched token-for-token against ten statements (BEGIN/COMMIT, the postmill schema, the two named roles with `:'migrator_password'` / `:'runtime_password'`, the two `ALTER ROLE ... SET search_path`,
  the `extensions`/`postmill` USAGE grants, the two default-privilege grants, `REVOKE ALL ... FROM PUBLIC`). Comments cannot smuggle a statement past it.

Guard results: `node --test services/postmill/db/test/guard.test.mjs services/postmill/db/test/guard-lexer.test.mjs services/postmill/db/test/guard-v2-delta.test.mjs` = 25 tests pass (19 before `0003`: the original 7 plus 12 covering comments, quoted identifiers, strings/E-strings/dollar bodies,
psql meta-commands, schema-qualified DDL in 18 schemas, FK actions vs DML, DROP/TRUNCATE/ALTER ROLE/DATABASE/SYSTEM/EXTENSION/SCHEMA, dynamic SQL, unsupported statements, wrapper/search_path, admin, `0002`, the patch).
and 6 new ones for the `0003` additions: positive and negative cases for each of the four forms, every previously rejected statement kind still rejected, quoted-identifier and dollar-quote tricks, a census of the statement kinds in `0003`, and mutation checks that appending any destructive statement to `0003` makes the guard reject it; run against the original guard they all fail). `cli.mjs sql` passes `0001`, `0002` and `0003`; `cli.mjs admin` passes `00_prepare_postmill.sql`. Output: `evidence/v2-db-delta/guard-results.txt`.
One fixture fix: the original `wrap()` helper in `guard.test.mjs` omitted the `;` after the body, so the body and `COMMIT` formed one statement; the stricter guard correctly refused that, so the helper now emits `;`.

## Evidence (local rehearsal only — a throwaway local Postgres 16, not Supabase)

`services/postmill/db/test/simulate-supabase.sh` builds a database shaped like the shared one (customer table with rows, a
second app schema with rows, pgvector in `extensions`), runs the real admin file, then applies the baseline as the restricted
migration role:

- `postmill`: 99 tables, 8 enums. No table created in any other schema. Table lists and row counts of the pre-existing schemas identical before and after.
- `db/test/dry-run.sh`: dry run changes nothing; a wrong approval hash changes nothing; the right hash applies once; a second apply is refused; an owner role is refused; `schema=public` is refused.
- `db/test/runtime-targeting.cjs`, with the **real upstream Prisma client**: the runtime role writes and reads `postmill."Organization"`; reads of `public` and another app's schema, DDL in `postmill`, DDL in `public` and `DROP` are all refused.
- `node --test services/postmill/db/test/guard.test.mjs services/postmill/db/test/guard-lexer.test.mjs`: 19 tests pass.
- `db/test/pgvector-prisma.cjs` and `docs/postmill/evidence/pgvector.txt`: pgvector through the real Prisma client, restricted role, patched repository (see `PGVECTOR_COMPATIBILITY.md`).
- `db/test/review-package.sh` and `docs/postmill/evidence/review-package.txt`: fingerprint, install, inventory, rollback, fingerprint again (identical to the original).

These prove the design on a copy. They are **not** evidence about the real database.

## pgvector semantic search from the `postmill` schema

Prisma forces `search_path` to exactly `"postmill"`, so Supabase's `extensions.vector` was unreachable and upstream's runtime `CREATE EXTENSION`/`CREATE TABLE` could not work from a restricted role.
Fixed without moving or reinstalling the extension: schema-qualified SQL in a carried patch plus the reviewed migration `0002`. Details, every upstream reference, and results in
`PGVECTOR_COMPATIBILITY.md`; command output in `evidence/pgvector.txt`. Until `0002` and the patch are both applied on the real project, Postmill keeps using its text-search fallback (vector search is **incomplete**).

## To apply (after approval) — steps 1-4 and 6 were done another way, see `evidence/production-apply.txt`; steps 5 and 7 and password setup remain

1. Take a Supabase backup or branch point. Run `db/verify/fingerprint.sql` as admin and keep the output (`before.txt`).
2. As an admin, run `admin/00_prepare_postmill.sql` with generated passwords (it creates only the schema and two roles).
3. With `MIGRATION_DATABASE_URL` (migrator role, `?schema=postmill`) and `POSTMILL_ALLOWED_DB_HOST=bzxohkrxcwodllketcpz`, run
   `services/postmill/db/apply-baseline.sh` (dry run), read its output, then rerun with `POSTMILL_APPROVED_MIGRATION=<printed sha>`.
4. Same for `services/postmill/db/apply-pgvector.sh` (migration `0002`, its own sha). Optional: skipping it keeps text-search fallback.
5. Mark upstream's own history as applied without re-running SQL: `prisma migrate resolve --applied` for `0_init`,
   `20260629151301_campaign_metadata`, `20260629183542_org_default_model`.
6. Run `db/verify/fingerprint.sql` again (`after.txt`) and `db/verify/postmill_objects.sql`; compare with the expected values below.
7. Start the service (with `services/postmill/apply-patches.sh` output as the build input) via `services/postmill/bin/start.sh` using the **runtime** role.

## 0003: upstream v2.0.0 delta (prepared, rehearsed locally, NOT applied)

Source analysis: `UPSTREAM_V2_DELTA.md` section 2. Everything below was done on a local throwaway Postgres 16 (pgvector 0.6.0); nothing touched the Supabase project. Production is Postgres 17, so one more rehearsal on the same major version (a Supabase branch) before applying is advisable; nothing in `0003` is version-specific beyond `ALTER TYPE ... ADD VALUE` inside a transaction, which is allowed since Postgres 12.

### What it is

`migrations/0003_postmill_v2_delta.sql` (sha256 prefix `97ba2b529de5a7c0`, one transaction, 696 lines):

| Kind | Count |
|---|---|
| `CREATE TABLE` (new models) | 15 |
| `CREATE TYPE ... AS ENUM` (`CalendarShareScope`) | 1 |
| `ALTER TYPE ... ADD VALUE IF NOT EXISTS 'IMPORT'` (`CreationMethod`) | 1 |
| `ALTER TABLE ... ADD COLUMN` clauses (in 21 statements; 28 tables are altered in all, counting those that only gain indexes or foreign keys) | 68 |
| `ALTER COLUMN ... DROP NOT NULL`: `Post.publishDate`, `Post.integrationId`, `UsedCodes.orgId`, `AuditLog.organizationId` | 4 |
| `CREATE INDEX` / `CREATE UNIQUE INDEX` (Prisma: 50 + 17; raw-SQL-only partial indexes: 2 + 6) | 52 / 23 |
| `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY` | 27 |
| `DROP INDEX`: `UsedCodes_code_idx`, `EmailLog_provider_providerMessageId_idx`, each replaced in the same file by a stricter unique index | 2 |
| Data statements (`INSERT`/`UPDATE`/`DELETE`/`COPY`), functions, triggers, `CONCURRENTLY`, grants, extensions | 0 |

Part 1 is `prisma@6.5.0 migrate diff --from-schema-datamodel <schema.prisma @ pin 21505377> --to-schema-datamodel <schema.prisma @ v2.0.0 28dbf3bc> --script`, offline. The only edits to Prisma's text are the six statements the guard requires to be `postmill.`-qualified and `IF NOT EXISTS` on the enum value (`evidence/v2-db-delta/prisma-vs-0003.diff`). Part 2 is the 8 partial indexes that upstream ships only as raw SQL because `schema.prisma` cannot express them (`AIOrgProviderConfig`/`MediaProviderConfig`/`OrgShortLinkConfig` one active config per organization, `AppRole_system_key_unique`, `Post_integrationId_releaseId_key`, `User_providerName_providerId_key`, `File_readyNoticePending_createdAt_idx`, `File_storageIdentityKeys_v5_current_idx`), as plain non-concurrent `CREATE INDEX` with `LIKE` written as its operator `~~`.

### Proof that "applied baseline + 0003" equals "a fresh v2.0.0 schema"

`evidence/v2-db-delta/catalog-compare.txt`, using `verify/catalog.sql` (tables, columns with type/nullability/default, constraints, indexes, enums, functions, triggers, owners, ACLs, default ACLs; column position is not compared). A = 0001 + 0002 + 0003, B = Prisma's fresh v2.0.0 schema (+0002), C = upstream's own 143 migrations applied in order to an empty schema (+0002):

- A vs B: exactly **8 differing lines, the 8 raw-SQL-only indexes**, which `schema.prisma` cannot express (so B lacks them). Nothing else.
- A vs C: exactly **8 differing lines, all deliberate**: (a) 4 `UNIQUE` constraints (`Campaign_organizationId_copyIdempotencyKey_key`, `Credits_jobId_type_key`, `EmailLog_provider_providerMessageId_toAddress_key`, `File_organizationId_saveAttemptKey_key`) that upstream's SQL spells `ADD CONSTRAINT ... UNIQUE` and Prisma spells `CREATE UNIQUE INDEX`: same index, same name, same enforcement, and nothing in v2.0.0 refers to the constraint names (grep); (b) the 2 lifetime-code legacy-receipt functions and 2 triggers, only needed for a rolling upgrade with v1.7.0 replicas (we never ran v1.7.0 and run one version).
- Prisma itself: `prisma migrate diff --from-url <rehearsed DB> --to-schema-datamodel <v2.0.0 schema.prisma>` reports only the out-of-band `AIContentEmbedding` side table (as it did at the pin), and the real generated v2.0.0 client, connected as `postmill_runtime`, reads all 113 models with all columns and writes through a new table and an undated, channel-less `Post` draft; the same client against a pin-state database fails on 36 models (negative control). `evidence/v2-db-delta/prisma-v2-check.txt`.

### Data repairs upstream does and `0003` deliberately omits

Upstream's 96 new migrations contain data statements (about 21 `UPDATE`, 7 `DELETE`, 5 `INSERT` in 17 files). `0003` has none, because every postmill table is empty (no service has ever connected, see the status line). The seven files that delete or detach rows are: `20261211120000_used_codes_unique_code` (dedupe `UsedCodes`), `20261212000000_reconcile_system_roles` (collapse duplicate system `AppRole`), `20261212120000_analytics_org_cascade` (delete `AnalyticsShare`/`AnalyticsAlertRule` rows whose organization is gone), `20261218140000_email_log_delivery_identity` (delete duplicate `EmailLog`), `20261220000019_remove_whisper_text_defaults` (clear stale model defaults), `20261220000025_add_digest_delivery_claims` (move claimed digest batches), `20261220000026_lifetime_code_legacy_receipt` (legacy triggers/backfill). The remaining backfills (`UPDATE`: provider-config single active, instance-identity/brand singletons, blank `providerId` to `NULL`, file storage provider, subscription provider ref, upvote ratio, manual org customer ids, reserved role keys) populate new columns of existing rows; with no rows there is nothing to fill, and the v2 service runs its own repeatable boot reconciliation for some of them.

**If data existed**, `0003` would not be enough: run `verify/0003_preflight.sql`; any non-zero offender means `0003` would fail (safely, see below) at the matching unique index or foreign key, and the matching upstream repair must be applied first, reviewed and with a backup. `apply-v2-delta.sh` runs the pre-flight itself and refuses on any offender.

### The two replaced indexes and the other unique indexes

`UsedCodes_code_idx` becomes unique `UsedCodes_code_key`, `EmailLog_provider_providerMessageId_idx` becomes unique `EmailLog_provider_providerMessageId_toAddress_key`. On an empty table a unique index cannot fail. On a populated database these can: `UsedCodes(code)`, `EmailLog(provider, providerMessageId, toAddress)`, partial `Post(integrationId, releaseId)`, partial `User(providerName, providerId)`, partial `AppRole(key)` for system roles, the three "one active config per organization" partial indexes, `InstanceIdentity.singletonKey` (the new column defaults to `'instance'` for every existing row, so a second row would collide), and the two new foreign keys on existing columns (`AnalyticsShare`/`AnalyticsAlertRule` to `Organization`, orphans). All are checked by `verify/0003_preflight.sql`. Demonstrated: `evidence/v2-db-delta/populated-db-failure.txt` (a duplicate `UsedCodes.code` is reported by the pre-flight, and applying anyway fails with the whole transaction rolled back: catalog identical, no new table, no `IMPORT` label).

### Rehearsal results (`evidence/v2-db-delta/rehearsal-0003.txt`, reproduce with `services/postmill/db/test/rehearse-0003.sh`)

- Roles: the real admin file (minus the two `CREATE ROLE` lines, because the local roles already existed) then `0001`, `0002`, `0003` applied as the login role `postmill_migrator`; 100 tables / 404 indexes / 8 enums before, **115 tables / 492 indexes / 277 constraints / 9 enums** after. Apply time on the empty schema: about 0.26 s.
- `postmill_runtime` holds SELECT/INSERT/UPDATE/DELETE on all 115 tables including the 15 new ones (through the existing default privileges; no grant is in `0003`, the guard forbids them) and nothing else; a real insert/update/delete through a new table works; `CREATE TABLE`, `ALTER TABLE`, `DROP TABLE`, `CREATE INDEX`, `ALTER TYPE ... ADD VALUE`, `TRUNCATE`, `DROP INDEX` in `postmill` and `CREATE TABLE` in `public` are all refused.
- `ALTER TYPE ... ADD VALUE` inside the transaction wrapper works; the new label cannot be used until `COMMIT` (Postgres: `unsafe use of new value`), which is why `0003` never uses `IMPORT` itself. After the commit the runtime role can use it.
- **Re-run:** not idempotent but fails safely. A second run stops at its first statement (`type "CalendarShareScope" already exists`), the transaction rolls back, and the catalog is unchanged. `apply-v2-delta.sh` refuses it before applying anything (`evidence/v2-db-delta/apply-script.txt`).
- Timings (empty schema, local): apply 0.26 s, rollback 0.10 s.
- Not covered locally: Postgres 17, Supabase pooler, and any non-empty data. Locks: `ALTER TABLE` and index builds take locks on the existing tables for the duration of the transaction; on empty tables this is milliseconds. Do it with the service stopped (nothing is connected today).

### How to apply (owner-approved admin step; not done)

1. Prerequisite: `0001` and `0002` applied (they are), and the runtime service not running.
2. Take a Supabase backup or branch point; run `db/verify/fingerprint.sql` and keep the output.
3. `psql "$MIGRATION_DATABASE_URL_without_schema" -X -At -f services/postmill/db/verify/0003_preflight.sql`: every `offenders` value must be `0`, `0003_not_already_applied` must be `0`, `default_privileges_migrator_to_runtime_rows` must be `2`.
4. With `MIGRATION_DATABASE_URL` (migrator role, `?schema=postmill`) and `POSTMILL_ALLOWED_DB_HOST=bzxohkrxcwodllketcpz`, run `services/postmill/db/apply-v2-delta.sh` (dry run), read it, then rerun with `POSTMILL_APPROVED_MIGRATION=<printed sha>`. The same SQL may instead be applied through the Supabase MCP `apply_migration` as the 2026-12-16 baseline was: strip the file's `BEGIN;`/`COMMIT;`, prefix `SET LOCAL ROLE postmill_migrator;`, suffix `RESET ROLE;`, and send it as **one** migration (not in chunks, which would lose atomicity).
5. Verify: `postmill` has 115 tables, 9 enums, 277 constraints; `has_table_privilege('postmill_runtime', ...)` is true for DML on all 115; `prisma migrate diff --from-url <migrator url> --to-schema-datamodel <v2.0.0 schema.prisma> --script` shows only `AIContentEmbedding`.
6. Do **not** run upstream's `prisma migrate deploy` or its entrypoints against this schema; upstream's own migration history cannot be replayed here (no `_prisma_migrations`, and the guard rejects 42 of its files).

### Rollback

No down migration is shipped in `migrations/` (the guard forbids `DROP`, and a down migration there would be applied by glob). `evidence/v2-db-delta/0003_rollback_while_empty.sql` is an admin-only, hand-reviewed script, rehearsed (catalog after rollback equals the catalog before `0003`, except the enum label `CreationMethod.IMPORT`, which PostgreSQL cannot remove; and `0003` re-applies cleanly afterwards because the label is added with `IF NOT EXISTS`). It is only safe while the v2 tables and columns hold no data, because it drops them; with data, restore from the pre-apply backup instead. Re-adding `NOT NULL` fails if undated or channel-less `Post` drafts exist (upstream's own rollback caveat, CHANGELOG 1.7.0).

### Risk

Low while empty: additive DDL in one transaction, no data touched, verified equal to a fresh v2 schema, runtime role limited to DML. Residual risks: not rehearsed on Postgres 17 or the pooler; the `User_providerName_providerId_key`, `Post_integrationId_releaseId_key` and `AppRole_system_key_unique` partial indexes are taken from upstream's raw SQL and are only meaningful together with the v2 application code (applying `0003` without moving the vendored code to v2 is harmless to the pin code but leaves the new objects unused); if data appears before `0003` is applied, the omitted repairs become mandatory.

## 0004: Mastra agent-memory tables (APPLIED to the SmartVideo Supabase project; see evidence/v2-patch-0013/db-0004/APPLIED.md)

Why: upstream v2.0.0's agent memory (`@mastra/pg` 1.22.0 `PostgresStore`) creates about 45 `mastra_*` tables lazily in schema `public`; the runtime role cannot, and must not, CREATE. Patch `0013` points the store at schema `postmill` with init disabled (`SMARTVIDEO_MASTRA_SCHEMA=postmill`); this migration creates the tables once. Full review package: `evidence/v2-patch-0013/db-0004/REVIEW_PACKAGE.md`; rehearsal output `rehearsal-0004.txt` (reproduce with `services/postmill/db/test/rehearse-0004.sh`).

`migrations/0004_postmill_mastra_tables.sql` (sha256 prefix `1b1a15b9b8b23238`, one transaction, derived by `db/derive/derive-0004.mjs` from the library's own `init()`, passes `guard.mjs` unchanged):

| Kind | Count |
|---|---|
| `CREATE TABLE postmill.mastra_*` | 38 |
| `ALTER TABLE mastra_scorers ADD COLUMN` | 6 |
| `ADD CONSTRAINT` (37 primary keys, 1 unique) | 38 |
| `CREATE INDEX` / `CREATE UNIQUE INDEX` | 47 / 11 |
| drops, grants, functions, triggers, enums, sequences, `public` references | 0 |

Catalog effect on a 0001-0003 database: tables 115 to 153, indexes 492 to 588, constraints 277 to 315, enums 9. `postmill_runtime` gets DML on the new tables through the existing default privileges (no grant in the file, the guard forbids them) and nothing else. Left out on purpose: Mastra's observability trigger function and trigger (unused), REPLICA IDENTITY.
Rehearsal (local Postgres 16): apply 0.2 s; catalog equals the library's `init()` result except those two objects; re-run fails safely at the first statement; runtime DDL (8 statements) refused; rollback (`evidence/v2-patch-0013/db-0004/0004_rollback_while_empty.sql`, only while the tables are empty) restores the exact earlier catalog and refuses when a row exists; the patched backend as `postmill_runtime` answers `/copilot/list` 200 and completes a thread create/read/delete cycle with 0 DDL statements.

APPLIED with the owner's approval as Supabase migration `postmill_mastra_tables_0004` (153 tables, 588 indexes, 315 constraints, runtime DML on all 153, public unchanged; record and one pre-existing preflight deviation in `evidence/v2-patch-0013/db-0004/APPLIED.md`). The steps below are kept for a fresh environment. To apply: pre-flight `db/verify/0004_preflight.sql`; `db/apply-mastra-tables.sh` (dry run, then `POSTMILL_APPROVED_MIGRATION=1b1a15b9b8b23238`); `db/verify/postmill_objects.sql` (153 tables, runtime DML on all); then deploy the backend with `SMARTVIDEO_MASTRA_SCHEMA=postmill`. Never set the switch before 0004 is applied. Not covered: Postgres 17, the Supabase pooler, non-empty data.

## Admin approval package

### Exact objects created

By `admin/00_prepare_postmill.sql` (run once, by an admin, passwords as psql variables):

| # | Object | Detail |
|---|---|---|
| 1 | role `postmill_migrator` | LOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOBYPASSRLS; `search_path = postmill, extensions` |
| 2 | role `postmill_runtime` | same attributes and `search_path` |
| 3 | schema `postmill` | owner `postmill_migrator`; `REVOKE ALL ... FROM PUBLIC`; `USAGE` to `postmill_runtime` |
| 4 | grants on existing schema `extensions` | `USAGE` (only) to both roles. No change to the extension, its objects or the schema's other grants |
| 5 | default privileges | for objects the migrator creates in `postmill`: `SELECT, INSERT, UPDATE, DELETE` on tables and `USAGE, SELECT` on sequences to `postmill_runtime` |

By `0001_postmill_baseline.sql` (as `postmill_migrator`, all in `postmill`): 99 tables, 8 enums, 238 indexes + 65 unique indexes (plus primary keys), 135 foreign keys. No functions, triggers, sequences, views or policies.
By `0002_postmill_pgvector.sql`: table `"AIContentEmbedding"` (+ primary key), index `idx_ai_content_embedding_org`, HNSW index `idx_ai_content_embedding_hnsw`, 1 foreign key to `"AIContentIndex"`. After both: 100 tables, 8 enums, 136 foreign keys.

Nothing is created, altered or dropped in `public`, `auth`, `storage`, `extensions` (apart from the two USAGE grants), `smartcrm`, `agentos`, `bba`, `subwaytakes` or any other schema; no extension is created, moved or upgraded; no row outside `postmill` is read or written (guard-enforced, see "The guard").

### Runtime permission matrix

| Capability | `postmill_runtime` | `postmill_migrator` | Verified by |
|---|---|---|---|
| LOGIN; superuser / createdb / createrole / bypassrls | yes; no / no / no / no | yes; no / no / no / no | `postmill_objects.sql` `roles` |
| `postmill` schema | USAGE, no CREATE | owner (USAGE, CREATE) | `runtime_schema`, `migrator_schema` |
| `postmill` tables | SELECT, INSERT, UPDATE, DELETE (all 100); no TRUNCATE / REFERENCES / TRIGGER | owner | `runtime_table_privs_*` |
| DDL in `postmill` (create, alter, drop, index) | refused (not owner, no CREATE) | allowed (only via reviewed migrations) | `evidence/pgvector.txt`, `runtime-targeting.txt` |
| `extensions` schema | USAGE only; no CREATE | USAGE only; no CREATE | `runtime_schema`, `migrator_schema` |
| `extensions.vector`, `<=>`, `vector_cosine_ops` | usable (type/operator/opclass need no extra grant) | usable | `evidence/pgvector.txt` |
| CREATE/ALTER/DROP EXTENSION | refused (needs CREATE on the database, which neither role has) | refused | `database_privs`; `evidence/pgvector.txt` |
| `public`, `smartcrm`, other app schemas, `auth`, `storage` | no table privileges, no CREATE | same | `runtime_access_to_foreign_tables`, `migrator_access_to_foreign_tables` = 0 |
| Database-level | CONNECT, TEMP (PostgreSQL defaults to PUBLIC; temp tables are session-private) | same | `database_privs` |
| Supabase Data API / RLS | not exposed (schema `postmill` is not in the exposed-schemas list) | n/a | Not done / needs decision |

Caveat to check on the real project: privileges the project granted to `PUBLIC` on existing tables would also reach these roles. `fingerprint.sql` line `grants_to_PUBLIC_on_foreign_tables` reports how many exist; a non-zero value needs a look before approval (it is a property of the existing database, not something this change adds).

### Rollback

Each rollback is run by hand by an admin; the guard refuses `DROP` in migrations on purpose, and nothing is scripted.

- **Only the vector table** (text search takes over, nothing else changes): `DROP TABLE postmill."AIContentEmbedding";`
- **Everything, while `postmill` holds only Postmill data**, or after a verified backup if customers already use it:

```sql
BEGIN;
DROP OWNED BY postmill_runtime;
DROP OWNED BY postmill_migrator;  -- drops schema postmill and its contents, the default privileges, and the USAGE grants on extensions
COMMIT;
DROP ROLE postmill_runtime;
DROP ROLE postmill_migrator;
```

Keep the two `DROP OWNED` statements separate and in this order (one combined statement failed with `could not find tuple for default ACL` on PostgreSQL 16.15). `DROP OWNED` only affects objects owned by or privileges granted to those roles in the current
database, so no other schema is touched. After a **partial** failure of an apply script: the migrations run inside one transaction each, so a failed file leaves no partial objects; rerun after fixing, or roll back as above. After customers use Postmill, restore from the backup instead.
Rehearsed on the local throwaway database: the post-rollback fingerprint is byte-identical to the pre-install one (`evidence/review-package.txt`).

### Before / after verification (read-only)

Both files run in a `READ ONLY` transaction and end with `ROLLBACK`; they only read catalogs.

```
psql "$ADMIN_URL" -X -At -f services/postmill/db/verify/fingerprint.sql        > before.txt   # before step 2
psql "$ADMIN_URL" -X -At -f services/postmill/db/verify/fingerprint.sql        > after.txt    # after step 4
diff before.txt after.txt
psql "$ADMIN_URL" -X -At -f services/postmill/db/verify/postmill_objects.sql                  # after step 4
```

`fingerprint.sql` prints, per line, a value derived from everything outside `postmill`: server version, pgvector version and schema, installed extensions, schema list, ACL of `extensions`, and md5s of the relations
(name, kind, owner, ACL), functions, enum/domain types, default privileges, plus counts of triggers, policies and `PUBLIC` table grants, and the role list.

Expected `diff before.txt after.txt` (and nothing else):

```
< schemas|...extensions,public,...                      > schemas|...extensions,postmill,public,...
< extensions_acl_postmill_grantees|(none)               > extensions_acl_postmill_grantees|postmill_migrator=USAGE,postmill_runtime=USAGE
< role_count|N  < roles|(none)  < postmill_schema|absent        > role_count|N+2  > roles|postmill_migrator,postmill_runtime  > postmill_schema|exists
```

Every `foreign_*` line, `extensions_installed`, `pgvector` and `extensions_acl_other_grantees` must be identical. Any other difference means something outside `postmill` changed: stop and restore.

Expected `postmill_objects.sql` after steps 2-4: roles `login=true super=false createdb=false createrole=false bypassrls=false replication=false`; schema owner `postmill_migrator`; `tables|100`, `enums|8`, `foreign_keys|136`,
`functions_triggers_sequences_views|0/0/0/0`, `tables_not_owned_by_migrator|0`, `objects_owned_by_postmill_roles_outside_postmill|0`, `side_table|postmill."AIContentEmbedding".embedding extensions.vector(1536)`,
`extension_unchanged` equal to the pre-install `pgvector` line, `runtime_table_privs_dml_all_tables|100 of 100`, `runtime_table_privs_forbidden_any|0`, runtime `postmill usage=true create=false; extensions usage=true create=false; public create=false`,
`database_privs|runtime create=false ...; migrator create=false`, `runtime_access_to_foreign_tables|0`, `migrator_access_to_foreign_tables|0`. (The local rehearsal reports `indexes|404`; that count includes primary keys and is shown only for comparison, not as an acceptance criterion.)
After the 0001-only step, `tables` is 99 and `side_table` is absent.

Row-level data outside `postmill` is not fingerprinted (too heavy on 500+ tables); the guard guarantees no statement in the package reads or writes such rows. For extra assurance, take `select count(*)` of a few critical tables before and after.

## Not done / needs decision

- Supabase Data API exposure of `postmill`: not enabled (schema stays private to the backend). If a feature ever needs it, RLS and
  tenant policies must be added and tested first.
- Whether the real project's connection should use the direct host or the pooler (`pgbouncer`/Supavisor) was not tested.
  Prisma needs `?pgbouncer=true` through a transaction pooler; the role name format differs (`role.project_ref`).
- Tenant isolation inside `postmill` rests on Postmill's own organization scoping; it has not been tested end to end here.

## 0003 applied status

`0003_postmill_v2_delta.sql` was **applied to the production Supabase project on 2026-12-22 (UTC)** with the owner's approval, while every `postmill` table was empty. Counts and role checks are in `docs/postmill/evidence/v2-db-delta/APPLIED.md`. Do not run it again (a second run fails safely at its first statement).

## 0005: per-account spend ledger and agent paid-generation queue (APPLIED 2026-12-28, see evidence/v2-patch-0005-0006/APPLIED.md)
`migrations/0005_postmill_spend_ledger.sql` (4 tables, 3 indexes, no functions, no data, no foreign keys into Postmill tables because every row is keyed by the host's Clerk user id) and `verify/0005_preflight.sql` (read only). It passes the unchanged guard (`db/test/guard-0005.test.mjs`, no database involved). **Update (PORT-FIX-10 part B): 0005 and 0006 were rehearsed on a throwaway local Postgres 16 and 0005 had a real defect, now fixed.** `authorization` is a reserved word, so the unquoted column raised a syntax error; it is now quoted (`"authorization"`) in the migration and in the three statements of `host-agent-tools/src/pgAgentStores.ts` (verified with PREPARE as the runtime role). Migrations 0001 to 0006 then applied in order on the scratch database (157 tables); see `FINAL_SERVICE_VERIFICATION.md`. It has still **not** been applied to the real database. Earlier text, now superseded: it was not rehearsed: the table and column names are what `host-core/src/spendLedger.ts`, `agentSpend.ts` and `host-agent-tools/src/pgAgentStores.ts` were written against, checked by a text test only, so a rehearsal on a scratch Postgres (as for 0003 and 0004) is the next step before approval. Database backstops that do not depend on application code: `CHECK (reserved_usd <= cap_usd)`, unique `(user_id, ref)` reservation references, unique `auth_hash` (one authorization starts one job), unique `(user_id, plan_hash)` proposals. The admin steps (PostgREST exposure, service_role grants, revoking runtime writes on the ledger) are in `DEPLOYMENT_CONFIGURATION.md`, section "SmartVideo agent tools".

## 0006: open agent reservation index (APPLIED 2026-12-28, see evidence/v2-patch-0005-0006/APPLIED.md)
`migrations/0006_postmill_agent_reservation_sweep.sql` (one partial index on `postmill.spend_ledger_entry (user_id, created_at) WHERE released_at IS NULL AND source = 'agent'`; no table, column, constraint, function, data or privilege) and `verify/0006_preflight.sql` (read only: 0005 applied, the index absent, `source` allows `'agent'`, `released_at` present). It passes the unchanged guard (`db/test/guard-0006.test.mjs`, no database involved). It is **not** required for correctness: the release-on-read sweep (`host-core/src/agentReservations.ts`, see `AGENT_TOOLS_HOOK.md`, "Slice I") reads each customer's open agent reservations, and the index keeps that read an index scan as the ledger grows (a released row leaves the index). It was not applied and not rehearsed against a database. Apply after 0005 using the same procedure as 0005; re-running fails at the first statement and changes nothing.
