# SmartSales AI host layer (apps/decroche/host)

What turns the vendored Décroche app — a **single-company** Symfony application — into one deployment that serves many
unrelated SmartVideo customers, each signing in with their existing SmartVideo account.

Upstream files are **not edited in git**. `apply.mjs` copies `overlay/` over a build copy and makes thirty-eight anchored
insertions into upstream files; a changed anchor fails the build instead of producing a half-patched app. The Dockerfile
does this in its `host` stage, so the running image always contains the patched tree.

```bash
node host/apply.mjs           # what would change (changes nothing)
node host/apply.mjs --apply   # apply to this tree
node host/apply.mjs --check   # fail unless fully applied
node host/apply.mjs --list    # every overlay file and patch, with why
node --test host/apply.test.mjs
```

## What it adds

| Piece | File | Why |
|---|---|---|
| Tenant | `src/Host/Tenant.php`, `TenantRepository.php` | One row per Clerk identity (`externalId`); owns one company |
| Current tenant | `src/Host/TenantContext.php` | Set per request from the signed-in member, cleared on terminate (FrankenPHP workers reuse processes) |
| Sign-in | `src/Host/SsoToken.php`, `HostSsoController.php` | Verifies the 60-second token from `netlify/functions/smartsales-session.js` (HMAC, aud, iss, exp with a 30 s clock-skew tolerance on the PHP side only, iat, single-use `jti`), provisions the workspace, signs the member in, redirects home |
| Provisioning | `src/Host/TenantProvisioner.php` | Find-or-create tenant + company + manager. Idempotent; refuses an email already owned by another tenant |
| Tenancy enforcement (company) | patch to `CompanyRepository::get()` | The single chokepoint every page uses; with a tenant it returns that tenant's company, and the per-request id cache is skipped |
| Tenancy enforcement (lists) | patches to `MemberRepository::team()`, `CallRepository::all()`, `ScenarioRepository::library()/allLibrary()`, `MissionRepository::all()/forMember()`, `InvitationRepository::pending()/findPendingByEmail()`, `Scenario::visibleTo()/editableBy()`, `CallVoter`, `MissionType`, `Mcp\TeamTools` | Upstream has one company per instance, so its list queries read the whole table. Each now filters on the current tenant; with no tenant in context (CLI, a legacy install) the upstream query is left exactly as it was |
| Tenancy enforcement (by id) | patch to `TeamController` | Every action that takes an id (`member`, `role`, `password`, invitation `withdraw`, mission `remove`) 404s when the row belongs to another tenant. Scenarios and calls resolved by id are already behind `ScenarioVoter`/`CallVoter`, which now compare tenants too |
| Session | patch to `Member::__serialize()` | The session never carries the tenant (native lazy objects can hold a half-initialised association). `HostRequestListener` reloads the member by id, and so the tenant, on the next request |
| BYOK | `src/Host/TenantApiKey.php`, `TenantApiKeyStore.php`, `HostKeyController.php` (+ `src/Ai/*` in the app proper) | Customer key encrypted at rest with **AES-256-GCM** (`App\Ai\OpenAiKeyCrypto`, shared with the standalone instance key; rows from the first release's libsodium secretbox still read and are converted by `app:openai-key:rotate`), validated against the provider, masked on display (`••••` + last four), never returned. `TenantApiKeyStore` implements `App\Ai\TenantCredentialProvider`: while a tenant is in context, `OpenAiKeyResolver` asks it, and only it, for the key. The ONE decorator on `ai.http_client` (`App\Ai\OpenAiKeyAuthClient`) attaches it, only to https hosts of `AI_BASE_URL` + `AI_ALLOWED_CREDENTIAL_HOSTS`, with `max_redirects = 0`. No global env mutation, no cross-tenant sharing, no fallback to another tenant's, the instance's or (in `byok`) the platform's key; no key → `ModelException` before the network |
| Locale | `src/Host/HostLocaleListener.php` | Upstream's `LocaleListener` is moved after the firewall (it needs the tenant's company); this hands the resulting locale to the translator, which the framework had already set |
| Logout | `HostSsoController::logout()` | `POST /api/host/logout` ends the session, the remember-me cookie and the tenant; same-origin only |
| Framing | `src/Host/HostRequestListener.php` | `Content-Security-Policy: frame-ancestors` limited to the SmartVideo origins, `X-Frame-Options` dropped |
| Session cookie | `src/Host/HostSessionCookieListener.php` | Hosted only: the session cookie is sent `SameSite=None; Secure; Partitioned`, because the app is framed by a different site and a `Lax` cookie is not sent on a cross-site iframe navigation (the sign-in was lost on the next request). Safari and any browser that blocks all third-party cookies still cannot keep a session in a cross-site frame: serve the app from a subdomain of the embedding site for those |
| Health | `src/Host/HealthController.php` | `GET /health` for Beam |
| Coaching dashboard | `src/Host/TrainingSummaryController.php`, `TrainingSummary.php` | `GET /api/host/training-summary`: the signed-in member's finished calls (totals, trend, per-criterion averages, recent calls) for the studio's Progress tab. Tenant-scoped through `CompanyRepository::get()`; CORS only for the origins allowed to frame the app |
| Practice deep links | `src/Host/HostPracticeContext.php`, `HostPracticeController.php`, patches to `HostSsoController` and `LibraryController::prepare` | The studio appends `source`, `businessId`, `businessName`, `videoId`, `industryId`, `objectionId`, `difficulty`, `lessonId` (and `scenarioId`) to the sign-in link. The exchange validates them, keeps the typed, length-capped context in the session (`smartsales_practice`), and redirects `GET /api/host/practice/start`, which consumes it once: an existing scenario id is replayed, a specific context is written into a rehearsal by the upstream `ScenarioWriter::prepare()` (tenant- and quota-scoped) and lands on its briefing, a thin context only prefills `/prepare` (`smartsales_practice_form`). Any failure redirects `/` |
| Hosted lock | patch to `OnboardingController::account()` | With `SMARTSALES_HOSTED=1`, no public form can create the first manager |
| One sign-in | `src/Host/HostSignInGuard.php` | With `SMARTSALES_HOSTED=1` the pod's own sign-in (`/login`, the emailed login link, `/join`) answers 403 with a page pointing back to SmartVideo, before the firewall can authenticate anything; `/welcome` is closed to a visitor without a session. The Clerk handover is the only way in. Optional `SMARTSALES_PARENT_URL` sets the link target (default: the first `SMARTSALES_FRAME_ANCESTORS` origin). |
| Schema | `overlay/migrations/Version20261214120000.php`, `Version20261214130000.php` | `tenant`, `tenant_api_key`, `tenant_id` on company/member/invitation, with a legacy backfill and a real `down()` |

Endpoints (all under `^/api/host` are `PUBLIC_ACCESS` at the firewall and authenticate themselves):

| Endpoint | Auth | Answer |
|---|---|---|
| `GET\|POST /api/host/sso/exchange?token=…` | the signed 60 s, single-use token (aud `smartsalesai`) | 302 to `/` or the practice route, with the session cookie; any refusal is a plain `403` that never echoes the token |
| `GET /api/host/reauth` | none | tiny HTML page that `postMessage`s `smartsales:reauth` to the framing studio, which then mints a fresh link |
| `POST /api/host/logout` | the session cookie; `Origin` must equal the app's origin (or `Sec-Fetch-Site: same-origin`) | `200 {"signedIn":false}`, `Cache-Control: no-store`; invalidates the session and clears remember-me. Cross-origin or origin-less → `403`; idempotent |
| `GET /api/host/key` | session, or `Authorization: Bearer <key token>` (aud `smartsales-key`, reusable until its 5 min expiry) | `{configured, supported, mask, status, provider, checkedAt}`; never the key; `no-store` |
| `PUT\|POST /api/host/key` | same, plus `Content-Type: application/json` and a same-origin `Origin` (cookie auth only) | validates the key against `AI_BASE_URL/models`, stores it encrypted; `422 key_rejected`, `400 key_malformed`, `503 byok_not_configured` |
| `DELETE /api/host/key` | same | removes this tenant's key only |
| `GET /api/host/training-summary` | session; CORS only for the framing origins | the coaching dashboard's aggregates |
| `GET /api/host/practice/start` | the session the exchange just created | consumes the practice context once |
| `GET /health` | none | `200 {"status":"ok"}` or `503` when the database is down |

Without a session every JSON endpoint answers `401 {"error":"not_signed_in"}` (never a redirect), and every HTML page redirects to `/login`.
**Access revocation:** this backend cannot know a customer's entitlement; it trusts a signed token. The minting side (the Netlify
session function named in `SsoToken`, outside `apps/decroche`; it was not present in the tree this was written against, so verify it)
must check the `smartsalesai` entitlement and a verified email every time it mints a sign-in link or key token. Tokens live 60 s
(key tokens 5 min), so a revoked customer cannot enter again within a minute; a session already open ends when the studio calls
`POST /api/host/logout` (on sign-out or a failed entitlement check) or when the Symfony session expires.
The backend has no direct customer-facing login: `/login` exists but hosted members hold a random password nobody knows. The whole `^/api/host` prefix is `PUBLIC_ACCESS` at the firewall on purpose: each controller
answers its own JSON 401, so an expired session reaches the dashboard's `fetch` as a 401 instead of a 302 to the HTML login
page it cannot follow. The key endpoints require a session, a JSON body and a same-origin `Origin` header; the training
summary requires a session, and answers with CORS headers (credentials allowed) only for the origins in
`SMARTSALES_FRAME_ANCESTORS`, because the studio fetches it from the parent origin. That fetch also relies on the pod's
session cookie being sent: the studio and the pod share the `smartvid.app` site, so the default `SameSite=Lax` cookie is
included. Serving the studio from a different registrable domain would require `cookie_samesite: none` over HTTPS.
The practice route requires the session the exchange just created; it is in `OnboardingGuard::ALWAYS_OPEN` because the
handshake redirects to it before the workspace is onboarded, and it refuses to write anything (redirect `/`) when onboarding
or the member's profile is not finished. The studio must request a **fresh** sign-in link for each practice click: the token
is single-use, so reloading the link the iframe already redeemed would be refused as a replay.

## Environment

| Variable | Needed | Meaning |
|---|---|---|
| `SMARTSALES_SSO_SECRET` | yes (hosted) | 32+ chars, the same value as the Netlify function's. Without it the handshake refuses everything |
| `SMARTSALES_HOSTED` | yes in production | `1` disables public manager registration and makes an untrusted invitation unusable. `docker/beam-entrypoint.sh` exports a default of `1`, because `getenv()` in PHP only sees exported variables |
| `SMARTSALES_FRAME_ANCESTORS` | optional | space-separated origins allowed to frame the app (default `https://smartvid.app https://www.smartvid.app`) |
| `DEFAULT_URI` | yes in production | absolute base for links generated outside a request (invitation links, MCP call links); `https://smartsales.smartvid.app` |
| `MCP_ALLOWED_HOSTS` | yes in production | comma-separated MCP host allow-list; must name the public host, because a blank value becomes an empty list (`%env(csv:…)`) |
| `AI_PROVIDER_MODE` | yes | `byok` (default: each customer's own key, `AI_API_KEY` is never used), `platform` (the customer's key if they have one, else `AI_API_KEY`) or `disabled` (nothing is sent). Anything else = `disabled`. `docker/beam-entrypoint.sh` exports `byok` and refuses to boot `platform` without `AI_API_KEY` |
| `SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY` | for BYOK | base64 of 32 random bytes (`openssl rand -base64 32`); falls back to `OPENAI_ENCRYPTION_KEY`. Without it no key can be saved and AI stays off |
| `OPENAI_ENCRYPTION_KEY_PREVIOUS` | during rotation | comma-separated old keys, decrypt only. Rotate: set the new primary key, move the old to `PREVIOUS`, run `php bin/console app:openai-key:rotate` (`--dry-run` first), then empty `PREVIOUS` |
| `AI_ALLOWED_CREDENTIAL_HOSTS` | optional | comma-separated extra hosts (besides `AI_BASE_URL`'s) that may receive a customer's key; https only; default none |
| `AI_API_KEY` (only for `platform`), `AI_BASE_URL`, `AI_*_MODEL`, `AI_*_REASONING` | `AI_BASE_URL` and the models yes | the platform provider (see `env.example`) |
| `SOURCE_URL` | before public launch | the published corresponding source (AGPL) |

## Tenancy: what is enforced, and what is not

- **Enforced on the backend:** every page reads the company through `CompanyRepository::get()`, which is tenant-scoped. Members, scenarios, calls, debriefs, missions and invitations all reference the tenant, and the list queries that used to read the whole table (`MemberRepository::team()`, `CallRepository::all()`, `ScenarioRepository::library()/allLibrary()`, `MissionRepository::all()/forMember()`, `InvitationRepository::pending()/findPendingByEmail()`, the mission assignee list, the MCP team lookup) now filter on the current tenant (`TenantContext::current()`, or the member's own tenant in `MissionRepository::forMember()`). `Scenario::visibleTo()/editableBy()` and `CallVoter` refuse a scenario or call from another tenant, and every `TeamController` action that resolves a row by id 404s when the row belongs to another tenant. `TeamManager::create()/invite()/accept()` attach the tenant, so an invited seller never lands in the legacy "first company" branch; on a hosted instance an invitation with no tenant is refused.
- **Sessions:** `Member::__serialize()` leaves the tenant out of the session payload, because Doctrine's native lazy objects can hold a half-initialised association. `HostRequestListener` reloads the member by id (normally an identity-map hit) and takes the tenant from that copy.
- **Still to check:** a new upstream query that reads a table directly (rather than through the scoped methods above) is a tenant-isolation review item. `MemberRepository::hasAny()` stays global (it gates first-run onboarding, where there is no tenant yet) and `findOneByEmail()` stays global on purpose (it is the authentication lookup, and `TenantProvisioner` uses it to refuse an email already owned by another tenant). A mission with neither an assignee nor a surviving creator carries no tenant to compare, so `TeamController::removeMission` cannot attribute it; that only happens when both members were deleted.
- **Email uniqueness** is global upstream (`member.email` unique). Two workspaces cannot share one address; the second sign-in is refused rather than merged. Fine for one-person-per-purchase; revisit for teams that resell.
- **Database:** SQLite by default, PostgreSQL selectable with `DATABASE_URL`, with Row-Level Security as a second wall. See the next section.

## Local verification versus live verification

Everything below is **local**: locally signed tokens (the shared secret is a test value), the real PHP pod, the real Next route
handlers with Clerk and Supabase stubbed, and a controlled OpenAI-compatible TLS server. Nothing here has met a live Clerk
instance or `api.openai.com`; those two stay "awaiting live verification".

- `tests/Support/live-check.mjs` drives a RUNNING pod over HTTP (php -S, FrankenPHP or the Beam image): anonymous refusals, every
  token rejection, replay, the 30 s skew, email-owned-by-another-tenant, two sessions against each other's ids, key push with the
  scoped token, the AI path with each tenant's own key, logout. It prints PASS/FAIL lines and fails if a raw test key shows up in
  its own output. Start the pod with `php -d variables_order=EGPCS -S ...` (the built-in server otherwise ignores the
  environment), `SMARTSALES_HOSTED=1`, `AI_PROVIDER_MODE=byok`, `AI_BASE_URL=https://localhost:PORT/v1` and
  `php -d curl.cainfo=<test cert>`; run `tests/Support/provider-server.mjs` next to it.
- `tests/smartsales/live-pod.vitest.test.ts` (skipped unless `SMARTSALES_POD_URL` is set) runs the real `session` and `key` routes
  against that pod.
- **Clerk organizations are not mapped.** The Next layer has no organization concept (the session route reads the Clerk user id,
  the verified primary email and the `smartsalesai` entitlement of that user). One Clerk identity is one tenant, one company and
  one manager; teammates are invited inside the pod. Mapping an organization id to a tenant would be a product decision (who
  owns the subscription) and is deliberately not implemented.
- **Logs:** the sign-in token travels in the exchange URL's query, so `LogRedactor` (a Monolog processor) masks `token=` /
  `key=` query values in every log line. A reverse proxy's own access log is outside the pod; keep it off the exchange path or
  mask the query there. The token is single-use and valid for 60 s, so a leaked line is short-lived.

## Database: SQLite (default) or PostgreSQL

`DATABASE_URL` decides. `sqlite:///...` (the default, and what the Beam entrypoint sets) keeps working unchanged; a `postgresql://` URL
switches the app to PostgreSQL. Nothing else needs configuring: the migration history, the session setup and the row-level security
follow the platform.

| | SQLite | PostgreSQL |
|---|---|---|
| Migrations | `migrations/` (upstream, untouched) + `host/overlay/migrations/` | `host/overlay/migrations_pgsql/` (namespace `DoctrineMigrationsPgsql`), chosen by `PlatformMigrationFinder`; the SQLite history is never offered to PostgreSQL and vice versa |
| Foreign keys | `PlatformMiddleware` sends `PRAGMA foreign_keys=ON` | native |
| Tables | the one file | schema **`smartsales`** (own schema, no collision with `public` or anything else in a shared Supabase database) |
| Types | as before | `INT GENERATED BY DEFAULT AS IDENTITY`, `JSON` (not JSONB), `TIMESTAMP(0)` without time zone (wall-clock in `APP_TIMEZONE`: **never change that on a live database**), native `BOOLEAN` |
| Email uniqueness | unique, case-insensitive in practice (the app lower-cases) | same, and a `CHECK (email = lower(email))` on `member`, `invitation` and `tenant` makes it a database guarantee |
| Single-use sign-in token (`jti`) | `host_sso_replay`, `INSERT ... ON CONFLICT DO NOTHING` | same statement; atomic across processes (PostgreSQL: the loser waits for the winner's commit, then conflicts) |
| Tenant provisioning | one writer at a time | transaction + `pg_advisory_xact_lock` on the Clerk user id and the email, and an atomic `INSERT ... ON CONFLICT (external_id) DO NOTHING`, so two simultaneous first sign-ins create one tenant |
| Row-Level Security | n/a (query filters only) | `ENABLE` + `FORCE` on `tenant`, `company`, `member`, `invitation`, `scenario`, `practice_call`, `mission`, `tenant_api_key`, `openai_key_settings` |

### Pointing the app at Postgres (incl. the existing Supabase database)

1. **Bootstrap once, as an administrator** (Supabase: the `postgres` role, SQL editor or `psql`). It creates the schema and two roles:

   ```bash
   psql "$ADMIN_DATABASE_URL" -v schema=smartsales -v owner=smartsales_owner -v app=smartsales_app \
        -v owner_password="'<owner-pw>'" -v app_password="'<app-pw>'" -f host/sql/postgres-bootstrap.sql
   ```

   `owner` owns the tables and runs the migrations; `app` is the runtime role. **Both must be non-superuser; `app` must not own the tables and
   must not have `BYPASSRLS`**, otherwise the policies do not apply to it (the migration prints a warning if it detects that). Supabase's
   own `postgres` role has `BYPASSRLS`: do not run the app as it. The script also revokes the schema from `anon`/`authenticated` so
   PostgREST can never expose it, and pins `search_path` per role.
2. **Migrate, with the owner URL** (deploy step, not at app start):

   ```bash
   DATABASE_URL='postgresql://smartsales_owner:<pw>@<host>:5432/postgres?serverVersion=16&sslmode=require&search_path=smartsales' \
     php bin/console doctrine:migrations:migrate --no-interaction
   ```
3. **Run the app with the runtime URL:**
   `DATABASE_URL='postgresql://smartsales_app:<pw>@<host>:5432/postgres?serverVersion=16&sslmode=require&search_path=smartsales'`.
   The schema comes from `search_path` in the URL, else `SMARTSALES_DB_SCHEMA`, else `smartsales`. The role the grants go to defaults to
   `smartsales_app` (`SMARTSALES_PG_APP_ROLE` when migrating, if you named it differently).

Identity: the tenant's `external_id` **is the Clerk user id** (the same `sub` the SmartVideo token carries, the same id `app_users.clerk_user_id`
holds in the main Supabase schema). There is deliberately no cross-schema foreign key; the app never reads `public`.

Use a **session-mode** connection (direct, or a pooler in session mode). The tenant is carried in session settings (`app.tenant_id`,
`app.rls_system`); a transaction-mode pooler can hand the next request another client's session.

### How the tenant reaches the database

`PostgresSessionConnection` (a DBAL middleware wrapper) compares the `TenantContext` with what the session last got, before every
statement, and issues `set_config('app.tenant_id', ..., false)` only when it changed. `TenantContext::clear()` (FrankenPHP worker reuse, tests)
and a rollback forget the remembered state, so a reused connection never keeps the previous request's tenant: with no tenant set the
policies show nothing. Console commands run in *system* mode (`ConsoleSystemListener`, `app.rls_system=on`) because install, migrations,
key rotation and `app:tenant:delete` are operator actions across tenants; web requests never enter it except for the narrow
authentication/provisioning steps (`TenantContext::runAsSystem()`).

Policies: `company`, `invitation`, `tenant_api_key` by `tenant_id`; `practice_call` by the member's tenant; `mission` by its assignee's or creator's
tenant; `scenario` by its author's tenant, plus read access to the authorless shared example library; `member` and `tenant` are readable with no
tenant set (sign-in must look an account up before it knows the tenant) but writable only inside the tenant; `openai_key_settings` is
system-only.

**What this is and is not.** It stops a query that forgets its tenant filter, or a misrouted request, from returning another customer's rows;
the application's own filters stay and are the primary check. It does **not** stop code that already runs as the app role from setting
`app.tenant_id` itself (SQL injection or code execution as the runtime role): that role can issue `set_config`. Treat it as defence in depth.

### Deleting a customer, backups, recovery

- **Erase one customer:** `php bin/console app:tenant:delete <clerk-user-id> [--yes]` (works on SQLite and PostgreSQL; counts what it removes;
  refuses on SQLite if foreign keys are off). Delete rules: `tenant` cascades to its company, members, invitations and API key; a `member` cascades
  to their calls and assigned missions **and takes the scenarios they authored with them** (otherwise they would become authorless, i.e. the shared
  library every tenant sees); `invitation.invited_by` and `mission.created_by` become NULL. Other tenants are never touched.
- **Hosted `InstanceReset`:** upstream's "reset the instance" wiped every table. With a tenant in context it now erases that tenant only (this is
  `InstanceResetScope`); on PostgreSQL with no tenant it wipes the tables in dependency order; on SQLite with no tenant upstream runs as before.
- **Back up (PostgreSQL):** `pg_dump --schema=smartsales --format=custom --no-owner "$OWNER_DATABASE_URL" > smartsales.dump`; restore into an empty
  database after the bootstrap with `pg_restore --schema=smartsales --no-owner -d ...`, then `doctrine:migrations:migrate` (a no-op when current).
  On Supabase also keep the platform's own backups/PITR. **SQLite:** see `docs/SMARTSALES_VERIFICATION.md` section 4 (`VACUUM INTO`).
- **Roll back a release:** `doctrine:migrations:migrate prev` (or `first`) on the matching history. `down()` of the PostgreSQL baseline drops the
  schema's tables, so it is a development/recovery tool: for production, restore the dump instead.
- **Recovery after a bad migration (SQLite):** the corrective rebuild runs in one explicit transaction and rolls back as a whole on any failure
  (including an unexpected dangling `tenant_id`); the database is then at the previous migration. Take a backup first anyway.
- **No SQLite to PostgreSQL data copy** is provided. Start a PostgreSQL deployment empty; customers re-sign in and are provisioned again.

### Running it locally

- `sh host/pg-test.sh` (from a patched copy with `vendor/`) starts a scratch PostgreSQL as a non-root user in a temp directory on port 54399,
  bootstraps it, runs `phpunit --group postgres` and `--group postgres-rls`, and deletes the cluster. It prints a notice and exits 0 when there
  are no PostgreSQL binaries (the tests skip themselves the same way). To use your own disposable instance set `SMARTSALES_TEST_PG_OWNER_URL` and
  `SMARTSALES_TEST_PG_APP_URL`.
- `php -S` has `variables_order=GPCS`, so `DATABASE_URL` from the environment is ignored and `.env`'s SQLite wins: run it with
  `-d variables_order=EGPCS`. FrankenPHP and the Beam entrypoint are not affected.
- `node host/sign-token.mjs --secret <32+ chars> --sub user_alpha --email a@x.test --name Alpha` prints a locally signed sign-in token for
  `/api/host/sso/exchange?token=...`.

## Testing

- `node --test host/apply.test.mjs` — anchors, idempotency, fail-closed behaviour, and the landing of the tenant/serialization/
  security patches. Runs without PHP.
- PHP tests of the overlay live in `overlay/tests/Host/` and run on the PATCHED tree (the build copy), together with the whole
  upstream suite. Never patch the checked-in tree to run them; use a scratch copy:

  ```bash
  cp -r apps/decroche /tmp/dec-build && rm -rf /tmp/dec-build/var && node host/apply.mjs --apply --target /tmp/dec-build
  cd /tmp/dec-build && APP_ENV=test vendor/bin/phpunit      # vendor/ is needed in the copy (the Docker build installs it)
  ```
  `tests/Host/TenantIsolationTest.php` (two unrelated customers), `TenantByokTest.php` (two tenants, two keys, rotation, legacy
  rows), `HostHardeningTest.php` (hosted lock, no session → 401/redirect, single-use sign-in, key endpoints, logout),
  `SsoTokenTest.php`, `InvitationTenantTest.php`, `MigrationTenantTest.php`, `TrainingSummaryTest.php`, `TenantDeleteCascadeTest.php` (delete rules on a
  fresh and an earlier-schema SQLite database), and for PostgreSQL `PostgresTest.php` (group `postgres`) and `PostgresRlsIsolationTest.php` (group
  `postgres-rls`), both skipped without a PostgreSQL (`sh host/pg-test.sh`).
- `tests/Unit/Ai/*`, `tests/Functional/OpenAiKeySettingsTest.php`, `ProviderBootTest.php` (in the app proper) run on both trees.
- Evidence of what was run and its output: `docs/SMARTSALES_VERIFICATION.md`.
