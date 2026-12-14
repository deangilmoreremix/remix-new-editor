# SmartSales AI host layer (apps/decroche/host)

What turns the vendored Décroche app — a **single-company** Symfony application — into one deployment that serves many
unrelated SmartVideo customers, each signing in with their existing SmartVideo account.

Upstream files are **not edited in git**. `apply.mjs` copies `overlay/` over a build copy and makes thirty-three anchored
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
| BYOK | `src/Host/TenantApiKey.php`, `TenantApiKeyStore.php`, `HostKeyController.php`, `ByokHttpClient.php` | Customer key encrypted at rest (libsodium secretbox), validated against the provider, masked on display, applied per request by decorating `ai.http_client`. No global env mutation, no cross-tenant sharing, no silent fallback to the platform key |
| Framing | `src/Host/HostRequestListener.php` | `Content-Security-Policy: frame-ancestors` limited to the SmartVideo origins, `X-Frame-Options` dropped |
| Health | `src/Host/HealthController.php` | `GET /health` for Beam |
| Coaching dashboard | `src/Host/TrainingSummaryController.php`, `TrainingSummary.php` | `GET /api/host/training-summary`: the signed-in member's finished calls (totals, trend, per-criterion averages, recent calls) for the studio's Progress tab. Tenant-scoped through `CompanyRepository::get()`; CORS only for the origins allowed to frame the app |
| Practice deep links | `src/Host/HostPracticeContext.php`, `HostPracticeController.php`, patches to `HostSsoController` and `LibraryController::prepare` | The studio appends `source`, `businessId`, `businessName`, `videoId`, `industryId`, `objectionId`, `difficulty`, `lessonId` (and `scenarioId`) to the sign-in link. The exchange validates them, keeps the typed, length-capped context in the session (`smartsales_practice`), and redirects `GET /api/host/practice/start`, which consumes it once: an existing scenario id is replayed, a specific context is written into a rehearsal by the upstream `ScenarioWriter::prepare()` (tenant- and quota-scoped) and lands on its briefing, a thin context only prefills `/prepare` (`smartsales_practice_form`). Any failure redirects `/` |
| Hosted lock | patch to `OnboardingController::account()` | With `SMARTSALES_HOSTED=1`, no public form can create the first manager |
| Schema | `overlay/migrations/Version20261214120000.php`, `Version20261214130000.php` | `tenant`, `tenant_api_key`, `tenant_id` on company/member/invitation, with a legacy backfill and a real `down()` |

Endpoints: `GET|POST /api/host/sso/exchange?token=…`, `GET /api/host/reauth`, `GET /api/host/practice/start`, `GET /health`, `GET|PUT|DELETE /api/host/key`,
`GET /api/host/training-summary`. The whole `^/api/host` prefix is `PUBLIC_ACCESS` at the firewall on purpose: each controller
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
| `SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY` | for BYOK | base64 of 32 random bytes (`openssl rand -base64 32`). Rotating it invalidates stored customer keys |
| `AI_API_KEY`, `AI_BASE_URL`, `AI_*_MODEL`, `AI_*_REASONING` | yes | the platform provider (see `env.example`) |
| `SOURCE_URL` | before public launch | the published corresponding source (AGPL) |

## Tenancy: what is enforced, and what is not

- **Enforced on the backend:** every page reads the company through `CompanyRepository::get()`, which is tenant-scoped. Members, scenarios, calls, debriefs, missions and invitations all reference the tenant, and the list queries that used to read the whole table (`MemberRepository::team()`, `CallRepository::all()`, `ScenarioRepository::library()/allLibrary()`, `MissionRepository::all()/forMember()`, `InvitationRepository::pending()/findPendingByEmail()`, the mission assignee list, the MCP team lookup) now filter on the current tenant (`TenantContext::current()`, or the member's own tenant in `MissionRepository::forMember()`). `Scenario::visibleTo()/editableBy()` and `CallVoter` refuse a scenario or call from another tenant, and every `TeamController` action that resolves a row by id 404s when the row belongs to another tenant. `TeamManager::create()/invite()/accept()` attach the tenant, so an invited seller never lands in the legacy "first company" branch; on a hosted instance an invitation with no tenant is refused.
- **Sessions:** `Member::__serialize()` leaves the tenant out of the session payload, because Doctrine's native lazy objects can hold a half-initialised association. `HostRequestListener` reloads the member by id (normally an identity-map hit) and takes the tenant from that copy.
- **Still to check:** a new upstream query that reads a table directly (rather than through the scoped methods above) is a tenant-isolation review item. `MemberRepository::hasAny()` stays global (it gates first-run onboarding, where there is no tenant yet) and `findOneByEmail()` stays global on purpose (it is the authentication lookup, and `TenantProvisioner` uses it to refuse an email already owned by another tenant). A mission with neither an assignee nor a surviving creator carries no tenant to compare, so `TeamController::removeMission` cannot attribute it; that only happens when both members were deleted.
- **Email uniqueness** is global upstream (`member.email` unique). Two workspaces cannot share one address; the second sign-in is refused rather than merged. Fine for one-person-per-purchase; revisit for teams that resell.
- **PostgreSQL** is not supported by the upstream migrations (SQLite DDL). See `docs/SMARTSALES_AI_DEPLOYMENT.md` §8.

## Testing

- `node --test host/apply.test.mjs` — anchors, idempotency, fail-closed behaviour, and the landing of the tenant/serialization/
  security patches. Runs without PHP.
- `tests/Host/SsoTokenTest.php` — token contract, replay, expiry. Needs the patched tree and `vendor/`.
- `tests/Host/TrainingSummaryTest.php` — the dashboard aggregation (finished calls only, categories, objectives, empty state).
  Needs the patched tree and `vendor/`; it does not start a kernel or a database.
- Tenant isolation end to end needs a running instance with a model key; see `docs/SMARTSALES_AI_TEST_RESULTS.md` for the
  exact state (not run in this branch: no PHP/Docker runtime here).
