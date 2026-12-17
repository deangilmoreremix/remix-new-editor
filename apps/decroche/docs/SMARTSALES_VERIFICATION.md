# SmartSales host: verification evidence

Everything below is the real output of the commands shown, captured on 2026-12-16 in the build container (PHP 8.5.13, SQLite 3.45.1,
Node 22, PHPUnit 13.4.5). Nothing here was run on Docker/Beam: **there is no docker daemon in this environment**, so the
`Dockerfile.beam` image build, the container healthcheck and `docker/beam-entrypoint.sh` at runtime were not exercised (the
entrypoint was only syntax-checked with `sh -n`). Nothing was run against a real OpenAI/Hugging Face endpoint: every model client in
the tests is a `MockHttpClient` or the scripted test platform.

How the patched tree is tested without patching git: `host/apply.mjs --apply --target /tmp/dec-build` on a copy of the app (vendor
packages symlinked, `vendor/composer` and the autoload files copied so PSR-4 resolves to the copy). The checked-in tree stays upstream.

## 1. Overlay applies, idempotently, only to the copy

```
$ node host/apply.mjs            # dry run on the checked-in tree (changes nothing)
0/34 patches applied, 34 pending, 27 overlay file(s) to copy, 0 error(s) — target /home/user/OpenHiggsBolt/apps/decroche
$ node host/apply.mjs --apply --target /tmp/dec-build && node host/apply.mjs --check --target /tmp/dec-build
34/34 patches applied, 0 pending, 0 overlay file(s) to copy, 0 error(s) — target /tmp/dec-build
$ node host/apply.mjs --apply --target /tmp/dec-build   # again
34/34 patches applied, 0 pending, 0 overlay file(s) to copy, 0 error(s) — target /tmp/dec-build
$ git status --short -- src config   # the checked-in tree is not patched
0
```

## 2. Static checks

```
$ cd apps/decroche; for f in $(git ls-files "*.php"); do php -l $f; done   # includes host/overlay/**
files checked: 304, with syntax errors: 0

##### /home/user/OpenHiggsBolt/apps/decroche
$ php bin/console lint:yaml config

 [OK] All 30 YAML files contain valid syntax.                                   

$ php bin/console lint:twig templates

 [OK] All 59 Twig files contain valid syntax.                                   

$ php bin/console lint:container

 [OK] The container was linted successfully: all services are injected with     
      values that are compatible with their type declarations.                  

##### /tmp/dec-build
$ php bin/console lint:yaml config

 [OK] All 30 YAML files contain valid syntax.                                   

$ php bin/console lint:twig templates

 [OK] All 59 Twig files contain valid syntax.                                   

$ php bin/console lint:container

 [OK] The container was linted successfully: all services are injected with     
      values that are compatible with their type declarations.                  

```

(`lint:*` run with `APP_ENV=dev`, `AI_API_KEY` empty as in `.env`. The checked-in tree and the patched copy both pass.)

## 3. Test suites

```
$ cd apps/decroche && APP_ENV=test vendor/bin/phpunit   # unpatched (checked-in) tree

Time: 00:25.275, Memory: 99.00 MB

OK (538 tests, 2150 assertions)
$ cd /tmp/dec-build && APP_ENV=test phpunit   # patched build copy (node host/apply.mjs --apply --target /tmp/dec-build), SQLite

OK, but some tests were skipped!
Tests: 609, Assertions: 2527, Skipped: 16        # the 16 are the two PostgreSQL groups, which skip without a PostgreSQL
$ same suite on PostgreSQL (DATABASE_URL=postgresql://<owner>@127.0.0.1:<port>/ssdb?search_path=smartsales, SMARTSALES_TEST_PG_*_URL set)

OK (609 tests, 2659 assertions)                  # nothing skipped: includes the `postgres` and `postgres-rls` groups
$ node --test host/apply.test.mjs
# tests 15
# pass 15
# fail 0
# cancelled 0
# skipped 0
```

Counts: PHPUnit unpatched **538 tests / 2150 assertions, 0 failures, 0 skipped** (run before the database work; not re-run on the
checked-in tree since, which the overlay does not touch); PHPUnit patched on **SQLite 609 tests / 2527 assertions, 0 failures, 16
skipped** (the PostgreSQL groups); patched on **PostgreSQL 609 tests / 2659 assertions, 0 failures, 0 skipped**; `node --test
host/apply.test.mjs` **15 pass, 0 fail, 0 skipped**. The 609 include tests added by other work on the same branch (the figures are for
the working tree at the time of the run, not for the database work alone).

Prerequisite: the functional tests render pages that need the importmap vendor asset (`assets/vendor/@hotwired/stimulus`, git-ignored).
It is fetched with `php bin/console importmap:install` (jsdelivr; the Docker build does the same). Without it the upstream functional
tests error or fail (63 errors, 11 failures) on "The @hotwired/stimulus vendor asset is missing", independent of this work.

Defects found only because the reference overlay was actually executed (it had never been run with PHP): the moved `LocaleListener`
left the translator on the default language (fixed by `HostLocaleListener`), the upstream `AccessTest` pins `X-Frame-Options: DENY`
while the hosted app is framed on purpose (anchored test patch `access-test-framing`), `MigrationTenantTest::run()` clashed with
PHPUnit's final `TestCase::run()`.

## 4. Database verification

Script: `host/verify-db.php` (run on the patched copy, throwaway SQLite files under `/tmp/dec-verify`, never `var/`). The pre-SmartSales
database is a real one: migrations only up to `Version20261114060614`, then rows seeded by SQL (1 company, 3 members, 1 invitation, 1
mission, 2 scenarios, 2 calls one with a debrief). There is no `sqlite3` binary here, so the backup uses `VACUUM INTO` (the SQL
equivalent of `.backup`) after `PRAGMA wal_checkpoint(TRUNCATE)`.

```
$ cd /tmp/dec-build && php host/verify-db.php /tmp/dec-verify
Environment
  php 8.5.13, sqlite 3.45.1, work dir /tmp/dec-verify

=== (i) fresh install: migrate from an empty database ===
$ DATABASE_URL=sqlite:////tmp/dec-verify/fresh.db php bin/console doctrine:migrations:migrate --no-interaction
    [notice] Migrating up to DoctrineMigrations\Version20261216000100
    [notice] finished in 14ms, used 16M memory, 10 migrations executed, 97 sql queries
    
     [OK] Successfully migrated to version: DoctrineMigrations\Version20261216000100
    (exit 0)
  PASS  migrate from empty exits 0
  tables: company, doctrine_migration_versions, host_sso_replay, invitation, member, mission, openai_key_settings, practice_call, scenario, tenant, tenant_api_key
  PASS  table company exists
  PASS  table member exists
  PASS  table invitation exists
  PASS  table mission exists
  PASS  table scenario exists
  PASS  table practice_call exists
  PASS  table tenant exists
  PASS  table tenant_api_key exists
  PASS  table openai_key_settings exists
  PASS  openai_key_settings.customer_id exists
  PASS  a fresh install has no legacy tenant and no company
$ DATABASE_URL=sqlite:////tmp/dec-verify/fresh.db php bin/console doctrine:schema:validate
    Mapping
    -------
    
     [OK] The mapping files are correct.
    
    Database
    --------
    
     [OK] The database schema is in sync with the mapping files.
    (exit 0)
  PASS  doctrine:schema:validate: the mapping and the migrated schema are in sync (tenant foreign keys, ON DELETE CASCADE and index names included)

=== (ii) upgrade: a database at the last upstream migration, with data, migrated to latest ===
$ DATABASE_URL=sqlite:////tmp/dec-verify/legacy.db php bin/console doctrine:migrations:migrate 'DoctrineMigrations\Version20261114060614' --no-interaction
    [notice] Migrating up to DoctrineMigrations\Version20261114060614
    [notice] finished in 10.9ms, used 16M memory, 4 migrations executed, 23 sql queries
    
     [OK] Successfully migrated to version: DoctrineMigrations\Version20261114060614
    (exit 0)
  PASS  migrated to DoctrineMigrations\Version20261114060614
  PASS  the legacy database has no tenant table yet
  seeded rows: {"company":1,"member":3,"invitation":1,"mission":1,"scenario":2,"practice_call":2}
  PASS  migrated to DoctrineMigrations\Version20261215000000 (instance-wide key table, no customer_id)
  stored: one AES-GCM instance key, one libsodium (first release) tenant key; both under key A
$ DATABASE_URL=sqlite:////tmp/dec-verify/legacy.db php bin/console doctrine:migrations:migrate --no-interaction
    [notice] Migrating up to DoctrineMigrations\Version20261216000100
    [notice] finished in 8.9ms, used 16M memory, 3 migrations executed, 59 sql queries
    
     [OK] Successfully migrated to version: DoctrineMigrations\Version20261216000100
    (exit 0)
  PASS  migrate to latest exits 0
  PASS  legacy rows of company survive unchanged (1 rows, identical content)
  PASS  legacy rows of member survive unchanged (3 rows, identical content)
  PASS  legacy rows of invitation survive unchanged (1 rows, identical content)
  PASS  legacy rows of mission survive unchanged (1 rows, identical content)
  PASS  legacy rows of scenario survive unchanged (2 rows, identical content)
  PASS  legacy rows of practice_call survive unchanged (2 rows, identical content)
  PASS  a "legacy" tenant was created for the existing workspace
  PASS  every company row has tenant_id = legacy tenant (1)
  PASS  every member row has tenant_id = legacy tenant (1)
  PASS  every invitation row has tenant_id = legacy tenant (1)
  PASS  legacy tenant carries the first member's email
  PASS  openai_key_settings.customer_id and tenant_api_key exist
  PASS  the instance credential survives the upgrade (customer_id NULL) and still decrypts under key A
  PASS  the first-release tenant ciphertext is untouched by the upgrade
  PASS  doctrine:schema:validate after the upgrade: in sync (the corrective migration rebuilt the tenant foreign keys)
  PASS  PRAGMA foreign_key_check after the upgrade: no violation
  PASS  deleting the legacy tenant cascades to its company, members and invitations, and leaves the other tenant alone (companies 2 -> 1)
  PASS  and removes the members' calls, missions and authored scenarios: nothing orphaned, nothing leaks into the shared library
  PASS  PRAGMA foreign_key_check after the delete: no violation

=== (iii) migrate twice is a no-op; status ===
$ DATABASE_URL=sqlite:////tmp/dec-verify/legacy.db php bin/console doctrine:migrations:migrate --no-interaction
    [OK] Already at the latest version ("DoctrineMigrations\Version20261216000100")
    (exit 0)
  PASS  second migrate: already at the latest version
  PASS  the database file is byte-identical after the no-op migrate
$ DATABASE_URL=sqlite:////tmp/dec-verify/legacy.db php bin/console doctrine:migrations:status
    +----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
    | Configuration                                                                                                                                                                                                  |
    +----------------------+-------------------------+---------------------------------------------------------------------------------------------------------------------------------------------------------------+
    | Storage              | Type                    | Doctrine\Migrations\Metadata\Storage\TableMetadataStorageConfiguration                                                                                        |
    |                      | Table Name              | doctrine_migration_versions                                                                                                                                   |
    |                      | Column Name             | version                                                                                                                                                       |
    |----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
    | Database             | Driver                  | Doctrine\DBAL\Driver\Middleware\AbstractDriverMiddleware@anonymous\/tmp/dec-build/src/Host/Database/PlatformMiddleware.php:27$86 |
    |                      | Name                    | main                                                                                                                                                          |
    |----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
    | Versions             | Previous                | DoctrineMigrations\Version20261216000000                                                                                                                      |
    |                      | Current                 | DoctrineMigrations\Version20261216000100                                                                                                                      |
    |                      | Next                    | Already at latest version                                                                                                                                     |
    |                      | Latest                  | DoctrineMigrations\Version20261216000100                                                                                                                      |
    |----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
    | Migrations           | Executed                | 10                                                                                                                                                            |
    |                      | Executed Unavailable    | 0                                                                                                                                                             |
    |                      | Available               | 10                                                                                                                                                            |
    |                      | New                     | 0                                                                                                                                                             |
    |----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
    | Migration Namespaces | DoctrineMigrations      | /tmp/dec-build/migrations                                                                                                        |
    |                      | DoctrineMigrationsPgsql | /tmp/dec-build/migrations_pgsql                                                                                                  |
    +----------------------+-------------------------+---------------------------------------------------------------------------------------------------------------------------------------------------------------+
    (exit 0)

=== (vi) existing credentials after rotation (key A -> key B) ===
$ DATABASE_URL=sqlite:////tmp/dec-verify/legacy.db php bin/console app:openai-key:rotate --dry-run   (OPENAI_ENCRYPTION_KEY set)
    Dry run: 2 re-encrypted, 0 already current, 0 unreadable.
    (exit 0)
  PASS  dry run reports 2 rows to re-encrypt
  PASS  the dry run wrote nothing
$ DATABASE_URL=sqlite:////tmp/dec-verify/legacy.db php bin/console app:openai-key:rotate   (OPENAI_ENCRYPTION_KEY set)
    Done: 2 re-encrypted, 0 already current, 0 unreadable.
    (exit 0)
  PASS  rotate re-encrypts both rows
  PASS  the instance credential decrypts under key B alone
  PASS  the first-release tenant credential is now AES-GCM and decrypts under key B alone
  PASS  key A no longer reads the rotated row
$ DATABASE_URL=sqlite:////tmp/dec-verify/legacy.db php bin/console app:openai-key:rotate   (OPENAI_ENCRYPTION_KEY set)
    Done: 0 re-encrypted, 2 already current, 0 unreadable.
    (exit 0)
  PASS  rotating again is a no-op
$ DATABASE_URL=sqlite:////tmp/dec-verify/legacy.db php bin/console app:openai-key:rotate   (OPENAI_ENCRYPTION_KEY set)
    Done: 0 re-encrypted, 0 already current, 2 unreadable.
    (exit 1)
  PASS  with neither key known, rotate reports the rows unreadable and fails (and rewrites nothing)
  PASS  the unreadable row is left exactly as it was

=== (iv) migrate down to the last upstream version, then up again (on a copy) ===
$ DATABASE_URL=sqlite:////tmp/dec-verify/downup.db php bin/console doctrine:migrations:migrate 'DoctrineMigrations\Version20261114060614' --no-interaction
    [notice] Migrating down to DoctrineMigrations\Version20261114060614
    [notice] finished in 39.5ms, used 16M memory, 6 migrations executed, 52 sql queries
    
     [OK] Successfully migrated to version: DoctrineMigrations\Version20261114060614
    (exit 0)
  PASS  migrate down to DoctrineMigrations\Version20261114060614 exits 0
  PASS  tenant, tenant_api_key and openai_key_settings are gone
  PASS  tenant_id columns are gone
  PASS  after down, the legacy rows of company are intact
  PASS  after down, the legacy rows of member are intact
  PASS  after down, the legacy rows of invitation are intact
  PASS  after down, the legacy rows of mission are intact
  PASS  after down, the legacy rows of scenario are intact
  PASS  after down, the legacy rows of practice_call are intact
$ DATABASE_URL=sqlite:////tmp/dec-verify/downup.db php bin/console doctrine:migrations:migrate --no-interaction
    [notice] Migrating up to DoctrineMigrations\Version20261216000100
    [notice] finished in 36.7ms, used 16M memory, 6 migrations executed, 74 sql queries
    
     [OK] Successfully migrated to version: DoctrineMigrations\Version20261216000100
    (exit 0)
  PASS  migrate up again exits 0
  PASS  up again re-creates the legacy tenant and backfills it
  PASS  after up, the legacy rows of company are intact
  PASS  after up, the legacy rows of member are intact
  PASS  after up, the legacy rows of invitation are intact
  PASS  after up, the legacy rows of mission are intact
  PASS  after up, the legacy rows of scenario are intact
  PASS  after up, the legacy rows of practice_call are intact
  note: the credentials live in tables the down migration drops; that loss on a downgrade is by design (re-save the key).

=== (v) backup and recovery ===
  $ sqlite: PRAGMA wal_checkpoint(TRUNCATE); VACUUM INTO '/tmp/dec-verify/backup.db'   (the .backup equivalent; no sqlite3 binary here)
  PASS  backup file written
  PASS  PRAGMA integrity_check on the backup: ok
  PASS  doctrine:migrations:status on the restored database: already at latest version, 0 new migrations
  PASS  migrate on the restored database is a no-op
  PASS  restored: legacy rows of company intact
  PASS  restored: legacy rows of member intact
  PASS  restored: legacy rows of invitation intact
  PASS  restored: legacy rows of mission intact
  PASS  restored: legacy rows of scenario intact
  PASS  restored: legacy rows of practice_call intact
  PASS  restored: the instance credential decrypts under key B
  PASS  restored: the tenant credential decrypts under key B
  PASS  restored: integrity_check ok, foreign_key_check clean
  PASS  restored: doctrine:schema:validate in sync

ALL CHECKS PASSED
```

Reading the results:

- **Drift resolved (was a known limitation):** SQLite cannot `ADD COLUMN ... REFERENCES`, so the first host migrations added `tenant_id` to
  `company`, `member`, `invitation` and `tenant_api_key` without the `ON DELETE CASCADE` key the mapping declares (and with shorter
  index names), and `doctrine:schema:validate` reported them. `Version20261216000000` rebuilds the four tables (SQLite's 12-step
  rebuild, run non-transactionally with its own `BEGIN IMMEDIATE`, because `PRAGMA foreign_keys` is a no-op inside a transaction) so a
  migrated database now equals a fresh one: `doctrine:schema:validate` is in sync and `PRAGMA foreign_key_check` is clean, on a
  database upgraded from the pre-SmartSales schema as well as on a fresh one (both asserted above, and by
  `TenantDeleteCascadeTest`, which also compares the full table/column/FK/index/trigger shape of a fresh and a migrated database).
  Rows whose tenant had been deleted under the old schema (the cascade never ran) are exactly what the cascade would have removed and
  are purged by the migration rather than left to fail the new constraint.
- **Downgrade drops credentials by design:** `down()` of the BYOK/host migrations drops `openai_key_settings`, `tenant_api_key` and
  the tenant columns; legacy business rows are preserved (checked), stored customer keys are not.
- **Not covered here:** concurrent writers during a SQLite backup, Beam disk snapshots, and anything on a real Supabase project (see section 4b).

## 4b. Delete semantics and PostgreSQL

**Delete rules** (identical on SQLite after `Version20261216000000` and on PostgreSQL from the baseline; asserted by
`TenantDeleteCascadeTest` on a fresh and on an earlier-schema database, and by `PostgresTest` on PostgreSQL):

| Deleting | Removes | Keeps |
|---|---|---|
| a tenant | its company, members, invitations, API key; through the members their calls (and debriefs, coaching reports, academy progress, which live in `practice_call`), missions assigned to them, and the scenarios they authored | every other tenant, untouched |
| a member | their calls and missions assigned to them, **and the scenarios they authored and the team-wide missions they gave** (a `BEFORE DELETE` trigger on `member`, only for tenant members) | the tenant, the company, the other members; `invitation.invited_by`, `mission.created_by` become NULL |
| a scenario | the calls made on it | `practice_call.replay_of` becomes NULL |

Why the trigger: `scenario` has no tenant column, and upstream sets `author_id` to NULL when the author goes. A NULL author means "shared
example library", visible to every tenant, so deleting a member would have published their scenarios to all other customers. Hence the
authored scenarios go with the member. `openai_key_settings` is the legacy instance-wide key row (`customer_id` is an optional selector with
no foreign key); hosted tenants keep their keys in `tenant_api_key`, which cascades, so a tenant delete leaves no key behind.

**PostgreSQL** (disposable local PostgreSQL 16 started as a non-root user on port 54329 / 54399, roles `ss_owner` and `smartsales_app`,
both NOSUPERUSER NOBYPASSRLS; schema `smartsales`; nothing here touched a Supabase project or any production database):

```
$ doctrine:migrations:migrate --no-interaction            # owner role, empty database
 [notice] Migrating up to DoctrineMigrationsPgsql\Version20261216100100
 [notice] finished in 49ms, used 16M memory, 2 migrations executed, 81 sql queries
$ doctrine:schema:validate
 [OK] The mapping files are correct.
 [OK] The database schema is in sync with the mapping files.
$ doctrine:migrations:migrate --no-interaction            # again
 [OK] Already at the latest version
$ doctrine:migrations:migrate first --no-interaction      # down: 0 tables left (besides the version table) ...
 [OK] Successfully migrated to version: 0
$ doctrine:migrations:migrate --no-interaction            # ... and up again: 10 tables, 12 policies
 tenant:true company:true member:true invitation:true scenario:true practice_call:true mission:true tenant_api_key:true openai_key_settings:true   (relforcerowsecurity)
$ curl http://127.0.0.1:8099/health                       # php -d variables_order=EGPCS -S, runtime role, APP_ENV=prod
 {"status":"ok","db":"ok"} (HTTP 200)
$ node host/sign-token.mjs ... | curl /api/host/sso/exchange?token=...    # two locally signed tokens
 exchange alpha -> 302 /          exchange alpha-replay -> 403          exchange beta -> 302 /
 tenant: 1|user_alpha 2|user_beta     member per tenant: 1|1 2|1     host_sso_replay rows: 2
$ psql as smartsales_app (RLS FORCEd, not superuser)
 no tenant set: companies visible = 0
 app.tenant_id=1: companies visible = 1;  tenant 2's company visible: 0
 INSERT of a tenant-2 company: ERROR: new row violates row-level security policy for table "company"
 UPDATE of tenant 2's company: UPDATE 0
```

What was run and what it proves (all green, counts in section 3):

- `phpunit --group postgres` (`PostgresTest`, 8 tests / 63 assertions): migrations repeatable and reversible; the mapping equals the
  migrated schema; an earlier baseline holding data upgrades to the RLS migration; tenant and member delete cascades on PostgreSQL;
  the runtime role sees only its tenant and cannot write across tenants; no tenant set sees nothing; the worker reset (`TenantContext::clear()`)
  and a rolled-back transaction leave no stale `app.tenant_id`; **single-use `jti` is atomic across 8 concurrent processes (exactly one
  wins)**; the migration finder offers only the PostgreSQL history on PostgreSQL.
- `phpunit --group postgres-rls` (`PostgresRlsIsolationTest`, 8 tests / 69 assertions): the whole two-tenant `TenantIsolationTest`
  re-run with the real policies installed and FORCEd, so the application's tenant filters and the database's policies must both hold.
  Where the application answers 403, the database may already answer 404 because the row is invisible; both are accepted there.
- The full upstream + overlay suite on PostgreSQL (609 tests, no RLS, schema built by SchemaTool), which exercises roleplay sessions
  (scenario, call), conversation persistence, debriefs/coaching reports, academy progress and training assignments (missions) on PostgreSQL.
- The built app on PostgreSQL through the runtime role with RLS enforced: `/health`, SSO exchange for two tenants, replay refused,
  `/api/host/training-summary` and `/api/host/key` answer 200.

**Not verified:** a real Supabase project or its pooler (Supavisor session/transaction modes), `sslmode=require` against a real server,
FrankenPHP worker mode (the per-request reset is unit-tested through `TenantContext::clear()` and the connection wrapper, and the app
was run under `php -S`), load or lock contention beyond the 8-process `jti` race, and copying data from an existing SQLite database
to PostgreSQL (no tool is provided: start PostgreSQL instances fresh, or export/import by hand per tenant).

## 5. What the tests prove about BYOK (file map)

| Requirement | Test |
|---|---|
| Destination allow-list (approved https host gets the key; other host, sibling host, userinfo trick, `http://`, scheme-relative do not), `max_redirects = 0`, redirect not followed | `tests/Unit/Ai/OpenAiKeyAuthClientTest.php` |
| `withOptions()` clone keeps class, resolver, allow-list and honours a later `base_uri`; `stream()` pass-through | same |
| byok: missing / unreadable / corrupt / deleted customer key -> `ModelException`, nothing reaches the network, platform key never used | same |
| `disabled` fails closed through the real generic platform (`Factory::createPlatform`) | same (`testTheRealPlatformFails...`) |
| Modes `byok` / `platform` / `disabled` / unknown = disabled | `tests/Unit/Ai/OpenAiKeyResolverTest.php` |
| Two tenants resolve different keys; keyless tenant gets none (not the other's, instance's or platform's) | `OpenAiKeyResolverTest`, `host/overlay/tests/Host/TenantByokTest.php` (real DB, real store) |
| AES-256-GCM layout (12-byte nonce, 16-byte tag), fresh nonces, tamper (nonce/ciphertext/tag), truncated, wrong key, empty/invalid keys, rotation | `tests/Unit/Ai/OpenAiKeyCryptoTest.php` |
| `app:openai-key:rotate` (re-encrypt, dry run, idempotent, unreadable rows untouched) | `tests/Unit/Command/RotateOpenAiKeyCommandTest.php`, `TenantByokTest`, section 4 above (real CLI) |
| First-release libsodium tenant rows still read and are converted | `TenantByokTest`, section 4 |
| Plaintext never exposed: write-only page, no show action, no reveal URL, mask = last four, `Cache-Control: no-store, private`, CSRF | `tests/Functional/OpenAiKeySettingsTest.php`, `HostHardeningTest` |
| Boots and serves with empty `AI_API_KEY` in every mode, and with no encryption key; single decorator | `tests/Functional/ProviderBootTest.php` |
| SSO token: HMAC, audience, issuer, exp with 30 s skew (boundary), iat skew, single-use `jti` incl. grace window, tamper, wrong secret, malformed, audience swap, reusable key token | `host/overlay/tests/Host/SsoTokenTest.php` |
| Hosted: registration form unreachable, no session -> 401 JSON / redirect, replayed or forged links 403, logout ends session | `host/overlay/tests/Host/HostHardeningTest.php` |
| Two unrelated customers isolated (company, team, library, missions, invitations, calls, scenarios) | `host/overlay/tests/Host/TenantIsolationTest.php` |

## 6. SSO and AI provider path: local verification, 2026-12-16

Scope: locally signed tokens, the real PHP pod, the real Next handlers and a controlled OpenAI-compatible TLS server. **Not**
live Clerk, **not** real OpenAI: those are awaiting live verification. No mock-provider result below is a statement about OpenAI.

| Check | Command | Result |
|---|---|---|
| Patched tree, whole PHP suite | `cd /tmp/dec-build && APP_ENV=test php phpunit-build.php` (build copy produced by `host/apply.mjs --apply`) | 646 tests, 2871 assertions, 16 skipped (PostgreSQL tests, no PG URL), 0 failures |
| Checked-in tree, whole PHP suite | `cd apps/decroche && vendor/bin/phpunit` | 562 tests, 2368 assertions, 0 failures (was 538 / 2150) |
| Overlay anchors | `node --test host/apply.test.mjs` | 15 / 15 pass (overlay file count is now 52) |
| Next side | `npx vitest run tests/smartsales` | 11 files, 165 tests pass (+11 `entitlement-end-to-end`, 3 `live-pod` skipped without a pod) |
| Real routes against the live pod | `SMARTSALES_POD_URL=http://127.0.0.1:8099 ... npx vitest run tests/smartsales/live-pod` | 3 / 3 pass: mint, exchange once, replay 403, connect, masked status, remove, invalid key |
| Running pod over HTTP | `node tests/Support/live-check.mjs` against `php -S` (APP_ENV=prod, hosted, byok) | 99 PASS, 0 FAIL |

What `live-check.mjs` proved on the running pod (APP_ENV=prod): 15 anonymous page GETs and 6 anonymous POSTs refused (302 to
`/login` or 401), `/register` and `/onboarding/account` 404, `/login` has no sign-up; 13 token rejections (garbage, empty, wrong
secret, audience, issuer, expired past 30 s, missing jti/sub, wrong version, far-future iat, tampered claims, tampered signature,
unsigned) each leave the next request anonymous; a valid token signs in once and its replay is 403; a token expired 10 s ago is
accepted (PHP skew) while the strict TS verifier refuses it (vitest); an email owned by another tenant under a different Clerk id
is 403; with two real sessions every cross-tenant GET (library, edit, call, voice, team member, briefing) is 403/404 in both
directions and the forged-token POSTs are refused; each library and team page lists only its own tenant; key push: no token,
wrong audience, expired, wrong secret all 401, save (validated against the provider), masked status per tenant, invalid key 422
and the previous key kept, replace, per-tenant delete, cross-origin cookie write 403; the AI path: tenant A's talk reaches the
provider only with A's current key, tenant B (no key) makes zero provider requests (`502`, "no key saved") despite the platform
`AI_API_KEY` being set to a canary; logout: GET not allowed, cross-origin 403 and the session survives, same-origin 2xx, the
session is dead, a second logout is 2xx, the other tenant is unaffected.

Grep of the pod's stderr log, the provider log, the SQLite file and the check output for each generated test key and for the
canary platform key: 0 matches. The pod log did contain the sign-in token (see "Defects" 6), now masked by `LogRedactor`.

Requests the controlled provider recorded (authorization redacted by the server to `sk-…last4`; the server also records whether
the credential appeared in a URL or body: never):

| # | Request | Credential | Notes |
|---|---|---|---|
| 1..n | `GET /v1/models` | the tenant's key | key validation on save, one per save |
| per talk | `POST /v1/chat/completions` stream=true, model `gpt-5.4-mini`, 4 messages (system prompt + history + seller line) | the signed-in tenant's key only | persona; reasoning effort per model family |
| (PHPUnit) whole call | 5 completions per call (persona, investigation, structured debrief, ...) | one key for tenant A, another for B, never mixed | `TenantProviderPathTest` |
| (PHPUnit) no key | 0 requests | none | `ProviderPathTest::testNoKey...`, `TenantProviderPathTest` |

Defects found and fixed here (each with a regression test):

1. A provider answer that is not JSON (200 with garbage, or a redirect body) escaped `LanguageModel::answer` as `\JsonException`: an HTTP 500 page. Now a `ModelException` (`ProviderPathTest` malformed / redirect).
2. `EventSourceHttpClient` silently re-sent the same billed completion 10 s after a dropped stream and spliced the second answer onto the half sentence, which was then stored as a persona line. `OpenAiKeyAuthClient` refuses `Last-Event-ID` (`ProviderPathTest::testACutStream...`, `OpenAiKeyAuthClientTest`).
3. A provider 401 or 429 was reported as "the model is unreachable", cascaded into up to four requests per click, and never marked the tenant's key invalid. Now: that key is not sent again in the request, 429 rests that key only (`Retry-After`, clamped), 401 marks the stored key `invalid` (Settings shows it), and the user sees a specific message (`TenantProviderPathTest`).
4. A Clerk email change created a second, empty manager and hid the workspace's history behind it. `TenantProvisioner` now keeps the tenant's oldest manager (`SsoIdentityTest`).
5. Key validation accepted any 200 as valid, even an HTML body from a captive portal or a wrong base URL. A 200 must now be JSON (`TenantProviderPathTest`).
6. The sign-in token was written to the pod log by the framework's debug "Matched route" line whenever a request on the exchange URL later errored (fingers-crossed flush). `LogRedactor` masks `token=`/`key=` query values (`LogRedactorTest`).

Remaining, not defects: the PHP built-in server needs `variables_order=EGPCS` to see the environment (documented in
`host/README.md`); a forged CSRF token on `/team/{id}/role`, `/team/{id}/password` and `/library/{id}/archive` is answered with a
302 to `/login` on the own tenant's rows too (upstream behaviour). The cross-tenant proof for those routes uses VALID tokens in
`TenantIsolationTest` and `CrossTenantCallActionsTest` (403 and rows unchanged).

Still unverifiable here: a live Clerk session (no Clerk keys or outbound access; the Next route is verified with Clerk stubbed and
against the real pod), and a real OpenAI request (no outbound access to `api.openai.com`, and no customer key). Both remain
"awaiting live verification".
