# Database: the shared Postmill schema in the existing SmartVideo Supabase database

Status: **applied to the real Supabase project on 2026-12-16** (schema `postmill`, 100 tables, 404 indexes, 235 constraints, pgvector table included), in chunks via the Supabase MCP, not via `apply-baseline.sh`. Structure matches the offline rehearsal table by table. Roles have no passwords yet and no Postmill service has connected. Evidence: `evidence/production-apply.txt`. Admin review package: see "Admin approval package" below.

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
| `services/postmill/patches/0002-postmill-pgvector-qualified.patch` | Carried patch: schema-qualified pgvector SQL, no runtime DDL (`PGVECTOR_COMPATIBILITY.md`) |
| `services/postmill/db/guard.mjs`, `cli.mjs` | The safety guard (below) |
| `services/postmill/db/apply-pgvector.sh` | Same dry-run / approval-hash pattern for `0002`; never installs pgvector |
| `services/postmill/db/verify/fingerprint.sql`, `postmill_objects.sql` | Read-only before/after verification (below) |
| `services/postmill/db/apply-baseline.sh` | Dry run by default; applies only with `POSTMILL_APPROVED_MIGRATION=<sha of that file>`; refuses if `postmill` already has tables |
| `services/postmill/bin/start.sh` | Starts the service without upstream's auto-migrating entrypoints, after checking `DATABASE_URL` |
| `services/postmill/db/test/*` | Guard unit tests and the offline rehearsal |

## The guard

`guard.mjs` is **fail-closed and token based**. SQL is lexed the way PostgreSQL does (line comments, nested `/* */`, `'strings'` with `''`, `E'..'` strings with backslash
escapes, `B/X/N/U&` strings, `"quoted identifiers"` with `""`, `$tag$` dollar-quoted bodies, `$1` parameters, psql `:'vars'`). A file that does not lex (unterminated quote or comment,
stray backslash = psql meta-command, stray `$`, NUL) is rejected. Each statement must then match an explicit allow-list shape; anything else is rejected, so unknown statements fail.

- **Migration SQL** must be exactly `BEGIN; SET LOCAL search_path = postmill[, extensions]; <statements>; COMMIT;` (once each, in that order, nothing after `COMMIT`), where every statement is
  `CREATE TABLE`, `CREATE [UNIQUE] INDEX`, `CREATE TYPE ... AS ENUM` or `ALTER TABLE ... ADD COLUMN|ADD CONSTRAINT`. Objects are defined only in `postmill` (unqualified or `postmill.`; a quoted
  `"POSTMILL"` is a different schema and is rejected). Inside the body, any schema-qualified name must be `postmill.*` or a pgvector type / operator class in `extensions`
  (`vector`, `halfvec`, `sparsevec`, `*_ops`); everything else (`public`, `auth`, `storage`, `realtime`, `extensions.<anything else>`, other apps' schemas, 3-part names) is rejected.
  Only `now()`, `gen_random_uuid()`, `lower/upper/coalesce/nullif/length/char_length` may be called; subqueries, `LIKE`/`INHERITS`/`PARTITION`/`TABLESPACE`, `regclass`-style casts, bind parameters and psql variables are rejected.
  `ON DELETE|UPDATE CASCADE|RESTRICT|NO ACTION|SET NULL|SET DEFAULT` is recognised as a foreign-key action, not as DML.
- Rejected with a specific reason: `DROP`/`TRUNCATE` (everywhere, including inside `postmill`), `ALTER ROLE|USER|DATABASE|SYSTEM|SCHEMA|EXTENSION`, `CREATE/ALTER/DROP EXTENSION`, any `CREATE SCHEMA`, `GRANT`/`REVOKE`,
  `INSERT/UPDATE/DELETE/COPY/SELECT`, `DO` and `EXECUTE` (dynamic SQL, also when `EXECUTE` hides in a dollar-quoted function body), functions, triggers, policies, views, sequences, `CREATE INDEX CONCURRENTLY`, and
  `ALTER TABLE` actions other than ADD. Keywords inside quoted names ("role", "User", "Drop"), string literals, dollar-quoted literals and comments are not mistaken for commands.
- **`DATABASE_URL`** must be Postgres, on the approved host (`POSTMILL_ALLOWED_DB_HOST`, no default), database `postgres` (override with `POSTMILL_ALLOWED_DB_NAME`), include `schema=postmill`, and not use an owner/admin role.
- **Commands** that reset, push, run `migrate dev`, or use upstream's auto-migrating entrypoints are refused (regex on command lines, unchanged).
- **Admin SQL** is matched token-for-token against ten statements (BEGIN/COMMIT, the postmill schema, the two named roles with `:'migrator_password'` / `:'runtime_password'`, the two `ALTER ROLE ... SET search_path`,
  the `extensions`/`postmill` USAGE grants, the two default-privilege grants, `REVOKE ALL ... FROM PUBLIC`). Comments cannot smuggle a statement past it.

Guard results: `node --test services/postmill/db/test/guard.test.mjs services/postmill/db/test/guard-lexer.test.mjs` = 19 tests pass (the original 7 plus 12 covering comments, quoted identifiers, strings/E-strings/dollar bodies,
psql meta-commands, schema-qualified DDL in 18 schemas, FK actions vs DML, DROP/TRUNCATE/ALTER ROLE/DATABASE/SYSTEM/EXTENSION/SCHEMA, dynamic SQL, unsupported statements, wrapper/search_path, admin, `0002`, the patch).
`cli.mjs sql` passes `0001_postmill_baseline.sql` and `0002_postmill_pgvector.sql`; `cli.mjs admin` passes `00_prepare_postmill.sql`.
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
