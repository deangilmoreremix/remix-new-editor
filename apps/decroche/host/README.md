# SmartSales AI host layer (apps/decroche/host)

What turns the vendored Décroche app — a **single-company** Symfony application — into one deployment that serves many
unrelated SmartVideo customers, each signing in with their existing SmartVideo account.

Upstream files are **not edited in git**. `apply.mjs` copies `overlay/` over a build copy and makes nine anchored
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
| Sign-in | `src/Host/SsoToken.php`, `HostSsoController.php` | Verifies the 60-second token from `netlify/functions/smartsales-session.js` (HMAC, aud, iss, exp, iat, single-use `jti`), provisions the workspace, signs the member in, redirects home |
| Provisioning | `src/Host/TenantProvisioner.php` | Find-or-create tenant + company + manager. Idempotent; refuses an email already owned by another tenant |
| Tenancy enforcement | patch to `CompanyRepository::get()` | The single chokepoint every page uses; with a tenant it returns that tenant's company, and the per-request id cache is skipped |
| BYOK | `src/Host/TenantApiKey.php`, `TenantApiKeyStore.php`, `HostKeyController.php`, `ByokHttpClient.php` | Customer key encrypted at rest (libsodium secretbox), validated against the provider, masked on display, applied per request by decorating `ai.http_client`. No global env mutation, no cross-tenant sharing, no silent fallback to the platform key |
| Framing | `src/Host/HostRequestListener.php` | `Content-Security-Policy: frame-ancestors` limited to the SmartVideo origins, `X-Frame-Options` dropped |
| Health | `src/Host/HealthController.php` | `GET /health` for Beam |
| Hosted lock | patch to `OnboardingController::account()` | With `SMARTSALES_HOSTED=1`, no public form can create the first manager |
| Schema | `overlay/migrations/Version20261214120000.php` | `tenant`, `tenant_api_key`, `tenant_id` on company/member, with a legacy backfill and a real `down()` |

Endpoints: `GET|POST /api/host/sso/exchange?token=…`, `GET /api/host/reauth`, `GET /health`, `GET|PUT|DELETE /api/host/key`.
The key endpoints require a session, a JSON body and a same-origin `Origin` header.

## Environment

| Variable | Needed | Meaning |
|---|---|---|
| `SMARTSALES_SSO_SECRET` | yes (hosted) | 32+ chars, the same value as the Netlify function's. Without it the handshake refuses everything |
| `SMARTSALES_HOSTED` | yes in production | `1` disables public manager registration |
| `SMARTSALES_FRAME_ANCESTORS` | optional | space-separated origins allowed to frame the app (default `https://smartvid.app https://www.smartvid.app`) |
| `SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY` | for BYOK | base64 of 32 random bytes (`openssl rand -base64 32`). Rotating it invalidates stored customer keys |
| `AI_API_KEY`, `AI_BASE_URL`, `AI_*_MODEL`, `AI_*_REASONING` | yes | the platform provider (see `env.example`) |
| `SOURCE_URL` | before public launch | the published corresponding source (AGPL) |

## Tenancy: what is enforced, and what is not

- **Enforced on the backend:** every page reads the company through `CompanyRepository::get()`, which is tenant-scoped. Members, scenarios, calls, debriefs, missions, invitations and the API key row all reference the tenant. The sign-in provisioning refuses to move an existing email into another tenant.
- **Not done:** a per-tenant query filter on *every* Doctrine query. Upstream has exactly one company per instance, so its queries reach the company through the single repository; a future upstream feature that queries another table directly (e.g. `ScenarioRepository::findAll()`) must be checked. Treat any new repository method as a tenant-isolation review item.
- **Email uniqueness** is global upstream (`member.email` unique). Two workspaces cannot share one address; the second sign-in is refused rather than merged. Fine for one-person-per-purchase; revisit for teams that resell.
- **PostgreSQL** is not supported by the upstream migrations (SQLite DDL). See `docs/SMARTSALES_AI_DEPLOYMENT.md` §8.

## Testing

- `node --test host/apply.test.mjs` — anchors, idempotency, fail-closed behaviour. Runs without PHP.
- `tests/Host/SsoTokenTest.php` — token contract, replay, expiry. Needs the patched tree and `vendor/`.
- Tenant isolation end to end needs a running instance with a model key; see `docs/SMARTSALES_AI_TEST_RESULTS.md` for the
  exact state (not run in this branch: no PHP/Docker runtime here).
