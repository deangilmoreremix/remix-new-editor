# Database: the shared Postmill schema in the existing SmartVideo Supabase database

Status: **prepared and rehearsed offline. Nothing has been applied to the real Supabase project.**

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
| App runs `CREATE EXTENSION IF NOT EXISTS vector` and `CREATE TABLE IF NOT EXISTS "AIContentEmbedding"` at runtime | DDL from the runtime role | The runtime role has no DDL rights. Upstream catches the refusal and falls back to text search |

`vendor/postmill` is untouched; the safeguards live in `services/postmill/` (wrapper scripts and the guard), so the upstream
snapshot stays byte-identical to the pinned commit.

## Files

| File | Purpose |
|---|---|
| `services/postmill/db/admin/00_prepare_postmill.sql` | **One-time, needs your approval.** Creates the `postmill` schema, roles `postmill_migrator` and `postmill_runtime` (no superuser, no createdb/createrole, no BYPASSRLS), grants. Passwords are psql variables, never in a file |
| `services/postmill/db/migrations/0001_postmill_baseline.sql` | Prisma 6.5.0 `migrate diff --from-empty --to-schema-datamodel` output at the pinned commit, unmodified: 99 tables, 8 enums, 238 indexes, 65 unique indexes, 135 foreign keys. Wrapped in `BEGIN; SET LOCAL search_path = postmill, extensions; … COMMIT;` |
| `services/postmill/db/guard.mjs`, `cli.mjs` | The safety guard (below) |
| `services/postmill/db/apply-baseline.sh` | Dry run by default; applies only with `POSTMILL_APPROVED_MIGRATION=<sha of that file>`; refuses if `postmill` already has tables |
| `services/postmill/bin/start.sh` | Starts the service without upstream's auto-migrating entrypoints, after checking `DATABASE_URL` |
| `services/postmill/db/test/*` | Guard unit tests and the offline rehearsal |

## The guard

- **Migration SQL** is accepted only if it is `BEGIN`/`COMMIT`, `SET LOCAL search_path = postmill[, extensions]`, `CREATE TABLE`,
  `CREATE [UNIQUE] INDEX`, `CREATE TYPE`, or `ALTER TABLE … ADD CONSTRAINT|ADD COLUMN`. Rejected: `DROP`, `TRUNCATE`, `DELETE`,
  `UPDATE`, `INSERT`, `GRANT`/`REVOKE`, `COPY`, `DO`, any schema creation, extensions, functions, triggers, policies, roles,
  ownership changes, `DROP/RENAME/ALTER COLUMN`, and any qualified reference to an existing schema (`public.`, `auth.`,
  `storage.`, `smartcrm.` …). Keywords inside quoted names (a column called `"role"`) are not mistaken for commands.
- **`DATABASE_URL`** must be Postgres, on the approved host (`POSTMILL_ALLOWED_DB_HOST`, no default), database `postgres`
  (override with `POSTMILL_ALLOWED_DB_NAME`), include `schema=postmill`, and not use an owner/admin role.
- **Commands** that reset, push, run `migrate dev`, or use upstream's auto-migrating entrypoints are refused.
- **Admin SQL** may only create the `postmill` schema, the two named restricted roles and their grants.

## Evidence (local rehearsal only — a throwaway local Postgres 16, not Supabase)

`services/postmill/db/test/simulate-supabase.sh` builds a database shaped like the shared one (customer table with rows, a
second app schema with rows, pgvector in `extensions`), runs the real admin file, then applies the baseline as the restricted
migration role:

- `postmill`: 99 tables, 8 enums. No table created in any other schema. Table lists and row counts of the pre-existing schemas identical before and after.
- `db/test/dry-run.sh`: dry run changes nothing; a wrong approval hash changes nothing; the right hash applies once; a second apply is refused; an owner role is refused; `schema=public` is refused.
- `db/test/runtime-targeting.cjs`, with the **real upstream Prisma client**: the runtime role writes and reads `postmill."Organization"`; reads of `public` and another app's schema, DDL in `postmill`, DDL in `public` and `DROP` are all refused.
- `node --test services/postmill/db/test/guard.test.mjs`: 7 tests pass.

These prove the design on a copy. They are **not** evidence about the real database.

## Finding: pgvector semantic search is unavailable from the `postmill` schema

Prisma forces `search_path` to exactly `"postmill"` for the connection (it ignores the role setting and an `options=` URL
parameter; both were tried). pgvector's `vector` type and operators live in Supabase's `extensions` schema, so they cannot be
resolved from the Postmill connection. Upstream's side table creation therefore fails and Postmill's AI memory uses its built-in
**text-search fallback** (`rag.service.ts` catches the error and sets `pgvectorAvailable: false`). Moving the extension to `postmill`
would affect existing SmartVideo objects, so it is not done. Restoring vector search would need a small patch to the upstream raw
SQL to qualify `extensions.vector` and its operators; that is not done and not claimed.

## To apply (after approval) — none of this has been run

1. Take a Supabase backup or branch point.
2. As an admin, run `admin/00_prepare_postmill.sql` with generated passwords (it creates only the schema and two roles).
3. With `MIGRATION_DATABASE_URL` (migrator role, `?schema=postmill`) and `POSTMILL_ALLOWED_DB_HOST=bzxohkrxcwodllketcpz`, run
   `services/postmill/db/apply-baseline.sh` (dry run), read its output, then rerun with `POSTMILL_APPROVED_MIGRATION=<printed sha>`.
4. Mark upstream's own history as applied without re-running SQL: `prisma migrate resolve --applied` for `0_init`,
   `20260629151301_campaign_metadata`, `20260629183542_org_default_model`.
5. Start the service with `services/postmill/bin/start.sh` using the **runtime** role.

## Rollback

While `postmill` holds only Postmill data: `DROP SCHEMA postmill CASCADE; DROP ROLE postmill_runtime; DROP ROLE postmill_migrator;`
run by hand by an admin. This is deliberately not scripted and the guard refuses it. After customers use Postmill, restore from the
backup instead. Nothing in the rollback touches any other schema.

## Not done / needs decision

- Supabase Data API exposure of `postmill`: not enabled (schema stays private to the backend). If a feature ever needs it, RLS and
  tenant policies must be added and tested first.
- Whether the real project's connection should use the direct host or the pooler (`pgbouncer`/Supavisor) was not tested.
  Prisma needs `?pgbouncer=true` through a transaction pooler; the role name format differs (`role.project_ref`).
- Tenant isolation inside `postmill` rests on Postmill's own organization scoping; it has not been tested end to end here.
