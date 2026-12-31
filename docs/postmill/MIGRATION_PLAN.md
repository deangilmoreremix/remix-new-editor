# Migration plan for the owner (shared Postmill schema)

> Written 2026-12-28 (PORT-FIX-08 part B). **Update, same day: 0005, 0006 and the schema labels were applied with the owner's go-ahead (see `evidence/v2-patch-0005-0006/APPLIED.md`); steps 1 to 5, 8 and 9 below are done, the admin GRANT/exposure half of step 6 and the later steps are not.** Original note: **Nothing in this plan was run or applied by the change that wrote it**: no connection to Supabase, no SQL executed, no secret read. Identical in both repositories. Every path below was checked to exist on this date. Background and evidence: `DATABASE_MIGRATIONS.md`, `DEPLOYMENT_CONFIGURATION.md` ("SmartVideo agent tools", sections 3 to 5), `evidence/v2-db-delta/APPLIED.md`, `evidence/v2-patch-0013/db-0004/APPLIED.md`.

The target is the existing SmartVideo Supabase project (`bzxohkrxcwodllketcpz`, Postgres 17), schema `postmill` only. Every migration is one transaction of DDL accepted by the guard (`services/postmill/db/guard.mjs`); grants, revokes, role changes and PostgREST settings are **admin steps outside the guard**.

## Status today (from the repository docs; the live database was not queried)

| Item | Status | Where recorded |
|---|---|---|
| Admin prepare (`postmill` schema, roles `postmill_migrator` and `postmill_runtime`, grants) | applied 2026-12-16, roles have no passwords yet | `DATABASE_MIGRATIONS.md` header, `evidence/production-apply.txt` |
| `0001_postmill_baseline.sql`, `0002_postmill_pgvector.sql` | applied 2026-12-16 (100 tables) | same |
| `0003_postmill_v2_delta.sql` | applied 2026-12-22 (115 tables) | `evidence/v2-db-delta/APPLIED.md` |
| `0004_postmill_mastra_tables.sql` | applied (153 tables, 588 indexes, 315 constraints), Supabase migration `postmill_mastra_tables_0004` | `evidence/v2-patch-0013/db-0004/APPLIED.md` |
| `0005_postmill_spend_ledger.sql` | **applied 2026-12-28** (157 tables; not rehearsed on a branch, owner chose to apply directly) | `evidence/v2-patch-0005-0006/APPLIED.md` |
| `0006_postmill_agent_reservation_sweep.sql` | **applied 2026-12-28** (one partial index) | `evidence/v2-patch-0005-0006/APPLIED.md` |
| `supabase/migrations/20261216120000_postmill_approvals.sql` (host table `public.postmill_approvals`) | **already applied 2026-12-16** (Supabase migration `postmill_approvals`; RLS on, 0 rows, `service_role` only). An earlier version of this table said there was no record; that was wrong | `evidence/v2-patch-0005-0006/APPLIED.md` |
| Schema changes added by patches since (0010 to 0121, PORT-FIX-03 to 07) | **none**: the patch notes and tracker entries for 0100 to 0121 state "no migration"; `ls services/postmill/db/migrations` still ends at `0006`. Patch 0013 needs 0004 (applied) and patch 0100 refuses to run agents without `SMARTVIDEO_MASTRA_SCHEMA=postmill` | `IMPLEMENTATION_TRACKER.md`, `tracker.overrides.json` |

Not applied anywhere, so not part of "must run": the service has not been deployed, the roles have no passwords, no Postmill process has connected.

## What MUST NOT be touched

- Any table, view, function, policy, trigger, index, grant or row in SmartVideo's `public` schema (527+ tables), and in `auth`, `storage`, `realtime`, `vault`, `cron`, `net`, `extensions` (apart from the two existing `USAGE` grants), `agentos`, `bba`, `smartcrm`, `subwaytakes`, `drizzle`, `graphql*`, `supabase_migrations`, `pgbouncer`.
- pgvector: never create, move or upgrade the extension (`0002` only creates a table that uses it).
- Postmill's own migration tooling is never used (`prisma migrate`, `db push`, `pm2-run`, `prisma-reset`); the guard's `checkCommand` refuses them.
- Do not run an applied migration again (each fails at its first statement and changes nothing, but do not rely on that).
- Data: no migration contains a data statement; keep it that way.

Exactly one change outside `postmill` is requested below, and it is a decision, not a step: the `public` finding. The host `public.postmill_approvals` table is **new** (a `create table if not exists`, RLS on, all rights revoked from `public`, `anon`, `authenticated`); it does not alter an existing SmartVideo table.

## Role and grant requirements (both already created by `services/postmill/db/admin/00_prepare_postmill.sql`)

| Role | Needs | Must not have |
|---|---|---|
| `postmill_migrator` | owner of schema `postmill`, USAGE and CREATE there; USAGE on `extensions`; default privileges so new tables give `postmill_runtime` SELECT/INSERT/UPDATE/DELETE | superuser, createdb, createrole, bypassrls, any access to another schema's tables |
| `postmill_runtime` (the Postmill service) | USAGE on `postmill` and `extensions`; DML on `postmill` tables; no CREATE in `postmill` | DDL, TRUNCATE, any read of `public`, **write on `spend_ledger_period` and `spend_ledger_entry`** (step 6) |
| `service_role` (the host apps' ledger, through PostgREST) | USAGE on `postmill` and SELECT, INSERT, UPDATE on the four 0005 tables (step 6) | anything on the Postmill tables of 0001 to 0004 |
| `anon`, `authenticated` | nothing in `postmill` | any privilege in `postmill` (verify after exposing the schema, step 7) |

Connection strings: `MIGRATION_DATABASE_URL` = migrator, `?schema=postmill`, never an owner/admin role; `POSTMILL_ALLOWED_DB_HOST=bzxohkrxcwodllketcpz` (no default); `POSTMILL_ALLOWED_DB_NAME=postgres`. Passwords are generated by the owner and typed as psql variables or entered in the Supabase dashboard; never in a file or in git.

## Open decision before 0005: CREATE on `public` is granted to everyone

Finding (recorded in `evidence/v2-patch-0013/db-0004/APPLIED.md`, existing before any Postmill work): the ACL of schema `public` is `{postgres=UC/postgres, =UC/postgres, anon=U, service_role=U, authenticated=U}`; `=UC` means **every role, including `postmill_runtime`, can CREATE tables in SmartVideo's `public`**. Consequences:
- `verify/0005_preflight.sql` checks `runtime_can_create_in_postmill_or_public` expecting `false`; it will report **`true`**, and `apply-mastra-tables.sh` refused on the same expectation (0004 was applied by submitting the same SQL through the Supabase tool instead, after the owner accepted the deviation). Expect the same line for 0005 and decide first.
- The service-side guard is `SMARTVIDEO_MASTRA_SCHEMA=postmill` (patch 0013 and 0100): it must be set on every deployment of the shared backend, otherwise upstream's lazy init would silently create about 45 `mastra_*` tables in `public`.

Options (owner decides; nothing was changed):
1. **Accept and rely on the switch** (status quo): apply 0005 despite the preflight line; keep `SMARTVIDEO_MASTRA_SCHEMA=postmill` and the preflight (`services/postmill/deploy/preflight.mjs`) as a deploy gate. Lowest risk to SmartVideo; the exposure remains.
2. **Revoke it**: `REVOKE CREATE ON SCHEMA public FROM PUBLIC;` as an administrator. Closes the exposure, but changes an existing schema's ACL: first confirm no SmartVideo job, migration tool or extension relies on non-owner roles creating objects in `public` (list `pg_namespace`/`pg_default_acl`, check `supabase/migrations` of both host repos and the Netlify functions that run DDL), do it first on a Supabase branch, and keep the rollback `GRANT CREATE ON SCHEMA public TO PUBLIC;` ready.

## Ordered plan (each step needs the owner's go-ahead before it is run)

Before anything: take a Supabase backup or branch point, and keep this run's output.

1. **Read-only fingerprint.** As an administrator run `services/postmill/db/verify/fingerprint.sql` and `services/postmill/db/verify/postmill_objects.sql`; keep the output. Expected today: `tables|153`, `enums|9`, runtime DML on 153 of 153, `runtime ... create=false` on `postmill`. If the table count is not 153, stop and compare with `evidence/v2-patch-0013/db-0004/APPLIED.md`.
2. **Offline guard review (no database).** `node services/postmill/db/cli.mjs sql services/postmill/db/migrations/*.sql` then `node --test services/postmill/db/test/guard-0005.test.mjs services/postmill/db/test/guard-0006.test.mjs`. Both ran clean on 2026-12-28 (all six files accepted; 10 tests pass).
3. **Rehearse 0005 and 0006 on a scratch database or a Supabase branch (recommended, not done).** 0003 and 0004 each had a rehearsal script (`services/postmill/db/test/rehearse-0003.sh`, `rehearse-0004.sh`); **none exists for 0005 or 0006**, and the table and column names were checked against `host-core/src/spendLedger.ts`, `agentSpend.ts` and `host-agent-tools/src/pgAgentStores.ts` by text only. A rehearsal also exercises the host code against the real tables.
4. **Decide the `public` question** above.
5. **Run `services/postmill/db/verify/0005_preflight.sql` as `postmill_migrator`** (`psql "$MIGRATION_URL" -X -At -f ...`). Expected: `0005_not_already_applied 0`, `prior_migrations_present 1`, `default_privileges_migrator_to_runtime_rows 2`, `migrator_can_create_in_postmill true`, `no_clashing_names_in_public 0`, `runtime_can_create_in_postmill_or_public false` (will say `true` unless option 2 was taken: that is the finding above). Then **apply `0005_postmill_spend_ledger.sql`** as one transaction as `postmill_migrator`, the way 0004 was applied (the SQL statements in one migration with `search_path = postmill, extensions`; there is no `apply-0005.sh`; the existing scripts `apply-baseline.sh`, `apply-pgvector.sh`, `apply-v2-delta.sh`, `apply-mastra-tables.sh` in `services/postmill/db/` each pin their own file and sha and cannot be reused). Result: 4 tables, 3 indexes; `postmill` goes from 153 to 157 tables.
6. **Admin steps for 0005** (the guard does not allow them in a migration; run as an administrator, as written in `DEPLOYMENT_CONFIGURATION.md` section 4):
   - Add `postmill` to the project's PostgREST exposed schemas (Supabase dashboard: Settings, Data API, Exposed schemas) and reload the schema cache.
   - `GRANT USAGE ON SCHEMA postmill TO service_role;`
   - `GRANT SELECT, INSERT, UPDATE ON postmill.spend_ledger_period, postmill.spend_ledger_entry, postmill.agent_spend_request, postmill.agent_generation_job TO service_role;`
   - `REVOKE INSERT, UPDATE, DELETE ON postmill.spend_ledger_period, postmill.spend_ledger_entry FROM postmill_runtime;` (the Postmill process must never write the ledger; it keeps INSERT/UPDATE/SELECT on `agent_spend_request` and `agent_generation_job`).
7. **Verify after the admin steps.** Re-run `verify/0005_preflight.sql` (the last two informational rows should now read exposed and `true`), `verify/postmill_objects.sql` (`tables|157`, `tables_not_owned_by_migrator|0`, `runtime_access_to_foreign_tables|0`, `public create=false` only if option 2 was taken) and `verify/fingerprint.sql`: every `foreign_*` and `public`/other-schema line must equal step 1. Also check that `anon` and `authenticated` have no privilege on `postmill` (`has_schema_privilege('anon','postmill','USAGE')` must be false), because exposing a schema to PostgREST only stays safe while those roles hold no grants.
8. **0006 (optional).** `verify/0006_preflight.sql` (expected `0006_not_already_applied 0`, `ledger_entry_table_present 1`, `entry_source_check_allows_agent true`, `released_at_column_present 1`, `migrator_can_create_in_postmill true`), then `0006_postmill_agent_reservation_sweep.sql` the same way. One partial index, no privilege, no admin step; skip it and the sweep still works, only slower as the ledger grows.
9. **Host table `public.postmill_approvals`.** Decide whether the approvals route will be used at launch. If yes, apply `supabase/migrations/20261216120000_postmill_approvals.sql` once to the shared project (it is identical in `remix-new-editor` and `OpenHiggsBolt`; apply from one repo only) through the normal Supabase migration path of the host repo, after checking `select to_regclass('public.postmill_approvals')` is null. Without it, `/api/postmill/approvals` fails closed (Publish Now approvals and spend authorizations cannot be issued).
10. **Set the `postmill_runtime` / `postmill_migrator` passwords**, build the service `DATABASE_URL` (runtime role, `?schema=postmill`) and only then start the service with `services/postmill/bin/start.sh`. Set `SMARTVIDEO_MASTRA_SCHEMA=postmill` (agent memory needs 0004, which is applied).

Steps 1 to 4 touch nothing. Steps 5 to 9 are the only writes.

## Rollback notes

- 0001 to 0004: a rollback script exists only for 0003 and 0004 and is valid **only while the tables are empty**: `evidence/v2-db-delta/0003_rollback_while_empty.sql`, `evidence/v2-patch-0013/db-0004/0004_rollback_while_empty.sql`. No data has been written (the service never connected), so the window is open today; it closes with the first customer.
- 0005 and 0006: **no rollback script was written.** Both are additive and nothing else depends on them yet, so with the tables empty the rollback is `DROP TABLE postmill.agent_generation_job, postmill.agent_spend_request, postmill.spend_ledger_entry, postmill.spend_ledger_period;` (and `DROP INDEX postmill.spend_ledger_entry_agent_open_idx;` for 0006), run by the owner as `postmill_migrator`; the guard forbids DROP in migrations, so it is an admin action. Do not drop once reservations exist: reservations are money commitments counted against a customer's cap.
- Admin step 6: undo with `REVOKE` of the same grants from `service_role` and removal of `postmill` from the exposed schemas. Until the host's ledger variables are unset (`POSTMILL_SPEND_*`), paid grants fail closed with a ledger error, which is safe.
- Fast switch without touching the database: unset `POSTMILL_BRIDGE_PAID_GENERATION` and `POSTMILL_AGENT_PAID_GENERATION` on the host apps; all paid spend stops while rendering still works.
- Any unexpected difference in a `foreign_*` or other-schema fingerprint line: stop and restore from the backup.

## Not done / not verified

No migration was rehearsed for 0005 or 0006; PostgREST exposure and service-role grants were never tried; the pooler (Supavisor) behaviour with Prisma (`?pgbouncer=true`, role name `role.project_ref`) is untested; the live database state in the table above is taken from the documents, not queried.

## Owner checklist before the first deployment

Nothing below was done by the change that wrote this file; each box is an approval or an action only the owner can take. Stay within "no deploy without authorization": none of this deploys anything by itself.

- [ ] **Beam trial budget** approved for the shared service's compute (`services/postmill/deploy/beam/`, `COST_AND_INFRASTRUCTURE_REPORT.md`), including the scale-to-zero cost expectation.
- [ ] **Redis provider** chosen and a `REDIS_URL` created (the broker's single-use handoff and code stores need a shared store when more than one instance can run; Postmill uses Redis too). Without it replay protection is per process.
- [ ] **Inngest** account and keys decision (hosted Inngest vs the scale-to-zero constraint, `DEPLOYMENT_RUNBOOK.md`).
- [ ] **DNS for `social.smartvid.app`** (and `api.social.smartvid.app` if the backend keeps a separate host) pointing at the service, TLS issued. Keep it under `smartvid.app`: the iframe relies on being same-site with both host apps (see `HOST_APP_CONFIGURATION.md`).
- [ ] **Clerk settings** (both instances): Billing enabled with a plan listing the feature `smartvideo_full_access`; session token claim `fea` present; the primary e-mail verified requirement unchanged; no new Clerk redirect needed (the handoff does not use Clerk redirects), but confirm `https://social.smartvid.app` is not required in allowed origins for the Clerk frontend API. Test with a QA account, not a customer.
- [ ] **Key generation**: `node services/postmill/deploy/gen-keys.mjs` (git-ignored output), four pairs per host app (SSO, bridge, approvals, agent actor), distinct per app. Private halves go to the owning side's secret variables only; public halves per the pairing table in `HOST_APP_CONFIGURATION.md`.
- [ ] **Environment population** from `HOST_APP_CONFIGURATION.md` in the Netlify site settings of `smartvideo2` (remix) and the OHB site (id in its `netlify.toml`), Production scope only, secrets flagged secret; then `node services/postmill/deploy/preflight.mjs all --service <service.env> --remix <host-remix.env> --ohb <host-ohb.env>` must report no FAIL. Set `POSTMILL_HOST_APP=go` on OHB.
- [ ] **Leave paid generation off** (`POSTMILL_BRIDGE_PAID_GENERATION`, `POSTMILL_AGENT_PAID_GENERATION`, their `VITE_/NEXT_PUBLIC_` flags) until the spend caps are set, 0005 and its admin steps are verified, and a spend test with a QA account passed.
- [ ] **Database**: decisions and steps above (the `public` CREATE finding; 0005, 0006, `public.postmill_approvals`, passwords).
- [ ] **Agent tools host**: the agent tools bundle is built per host app and the service reads one `SMARTVIDEO_HOST_BASE_URL` and one actor key (`host-agent-tools/src/fromEnv.ts`); decide which host the shared service's agents serve first, or whether to run one agent-tools process per host. Not solved by configuration alone.
- [ ] **Pull requests**: after `npm run lint` and `npm run build` pass in each repo (lint includes `check:docs` in remix), open the `remix-new-editor` PR against **`develop`** (never `main`; production deploys from `develop`) and the `OpenHiggsBolt` PR against its own base (`main`); check the base branch before and after creating each. Netlify is the only CI (no GitHub Actions). Merging deploys the host app only: it shows the locked preview / "not set up yet" until the variables exist, so merging is safe before the service is live.
- [ ] **Go-live gate**: authorize the service deploy explicitly, then with a QA account: open `/social` in each host, confirm the frame loads with no second login, the unpaid account sees the locked preview, no post is published without a Publish Now approval, and `/social` from `go.smartvid.app` and `smartvid.app` yield two separate Postmill identities.
