# SmartSales AI — Blockers

Requirements that could not be completed or verified in this workspace, the exact missing dependency, and what unblocks
each one. Nothing here is hidden in the code; the same items are marked Blocked in `SMARTSALES_AI_REQUIREMENTS.md`.

## 1. No local PHP runtime (partially worked around: the container was built and run on Beam)

A staging deployment now exists and proved the container build, Symfony compile, migrations, health, the SSO handshake,
replay refusal, the dashboard endpoint, BYOK validation/isolation and the framing policy (see
`SMARTSALES_AI_TEST_RESULTS.md`, "Deployed verification"). What is still blocked locally: `php bin/phpunit` (the project's
own 76 test files and the host tests), and any interactive Docker workflow on this machine.

## 1b. (original note) No PHP runtime

**Missing:** `php` (8.5) and `composer` are not installed; no `brew`; Docker Desktop is installed but its daemon refuses
connections (`Cannot connect to the Docker daemon at unix:///var/run/docker.sock`), and it cannot be started headless here.
A dedicated attempt to provision a portable PHP 8.5 toolchain was made during this run; no working binary was available
(a successful run would have been reported in `SMARTSALES_AI_TEST_RESULTS.md` — it is not there).

**Blocks:** `php bin/phpunit` (all 76 upstream test files), `doctrine:migrations:migrate`, `app:install`, the host layer's
SSO verifier and tenant provisioning, and the upstream app running at all.

**Unblocks:**
```bash
docker compose up -d --build          # apps/decroche, port 7077
docker compose exec decroche php bin/phpunit
```
or a machine with PHP 8.5 + Composer + `pdo_sqlite`/`intl`:
```bash
cd apps/decroche && composer install && php bin/phpunit
```
The host overlay must be applied first (`node host/apply.mjs --apply`), which copies the new `tests/Host/SsoTokenTest.php`.

## 2. No usable OpenAI credential (blocks Phase 4 verification and every real AI behaviour)

**Missing:** there is no key in this environment, and the Beam workspace's `OPENAI_API_KEY` is redacted (a placeholder is
all `beam secret show` returns). `beam deploy --secrets OPENAI_API_KEY` did not inject it: the entrypoint reported it empty.
The staging deployment therefore runs with a placeholder `AI_API_KEY`, so the app boots and BYOK is fully exercised, but a
real scenario/call/debrief returns 401.

**Working path (verified on the live pod):** the product is BYOK. The customer's key from the Settings modal is pushed with a
5-minute `smartsales-key` token, validated against OpenAI (a bad key returns 422 and is not stored), encrypted per tenant, and
used for that tenant's calls. A real generation still needs a real customer key; the platform key is only a fallback and is
currently a placeholder.

**Blocks:** model availability for `gpt-5.4-mini`, reasoning-parameter compatibility, scenario generation, persona
conversation, debrief quality, offer extraction, streaming and tool calling under real load, token-cost measurement.

**Unblocks:** set `AI_API_KEY` in `apps/decroche/.env.docker` (or Beam secrets) and run the app. The cheapest first check
is in `SMARTSALES_AI_SETUP.md` §3 (`GET /v1/models`). Do not mark Phase 4 verified until a real scenario and a real call
have been generated.

## 3. No deployed app (blocks the 33-point browser E2E list)

**Missing:** no Beam deployment exists for `smartvideo-smartsales-ai` and this run did not create one (the assignment
forbids changing production infrastructure without authorization). There is consequently no origin for the iframe.

**Blocks:** microphone capture, speech recognition, audible persona, interruption, completed call, coaching report, saved
transcript/history, refresh persistence, backend restart persistence, mobile/desktop layouts, Lead Finder → studio →
coaching round trip.

**Unblocks:** run `./scripts/deploy-smartsales-beam.sh --env-file ~/.smartsales-ai.env` (dry run first), set
`SMARTSALES_URL` on Netlify, then walk the E2E list in `SMARTSALES_AI_REQUIREMENTS.md` row 20.8.

## 4. No Clerk production instance / Billing feature (blocks Phase 9 and 11 verification)

**Missing:** no Clerk secret for a deployed site, no Billing feature named `smartsalesai` created in a production
instance. The Netlify function is covered by unit tests with a faked Clerk; that is not the same as a real session.

**Blocks:** real sign-in, entitlement purchase, `not_entitled` for a real non-buyer, session renewal, logout
synchronisation, account switching, revoked-access handling.

**Unblocks:** create the feature in Clerk Billing, set `CLERK_SECRET_KEY` + `SMARTSALES_SSO_SECRET` + `SMARTSALES_URL` on
Netlify, then sign in with an entitled and a non-entitled test account.

## 5. No Supabase/PostgreSQL instance (blocks Phase 8.6)

**Missing:** no PostgreSQL DSN. Also, upstream's four migrations are **SQLite-specific DDL** (`INTEGER PRIMARY KEY
AUTOINCREMENT`, `CLOB`, `DATETIME`); they will not run on PostgreSQL unchanged.

**Blocks:** "verify PostgreSQL compatibility before replacing SQLite", and any multi-replica deployment.

**Unblocks:** either stay on SQLite with exactly one replica (the current Beam configuration), or regenerate the schema for
PostgreSQL from Doctrine metadata (`doctrine:schema:dump` + a new baseline migration) and then test with two tenants. Until
then, `SMARTSALES_AI_DEPLOYMENT.md` §8 describes the path but marks it unverified.

## 6. Tenant isolation is implemented at the repository chokepoint, not as a global query filter

**What is true:** every page reaches the company through `CompanyRepository::get()`, which is tenant-scoped by the overlay.
Members, scenarios, calls, debriefs and missions hang off members/company, and the API key row references the tenant.

**What is not true:** a Doctrine filter that would automatically scope *any* future direct repository query (for example a
new `ScenarioRepository::findAll()`). Upstream has no such query today; a future upstream feature could add one.

**Unblocks full confidence:** run the two-tenant functional test on a live instance (blocked by 1), and treat every new
repository method as a tenancy review item. A `TenantFilter` (Doctrine SQL filter) is the next hardening step if the app
grows queries that bypass the company.

## 7. The personalization modal has no per-video surface to hang "Practice Selling This Video" on

**What was done:** the action lives on the personalization hub's active client profile
(`src/components/personalize/PersonalizationHubPanel.js`), which is the place the app knows both the business and the video
work. It carries the profile id as `businessId`/`videoId` and the business name.

**What is missing:** the modal does not expose a stable list of *saved personalized videos* with their business as a single
component; adding the action inside the React flow would mean inventing a surface. A product decision is needed about
where the action belongs (per project? per export?).

## 8. Coaching dashboard (Phase 18, rows 18.1/18.4): built, PHP unverified

**What was done:** `GET /api/host/training-summary` in the host overlay (`apps/decroche/host/overlay/src/Host/`) summarizes
the signed-in member's finished calls from `Call`/`CallRepository` and the debrief's per-criterion grades. The studio's fourth
tab (`src/components/SmartSalesDashboard.js`) renders it with the academy progress stored in the browser, deterministic next
exercises, and loading/empty/locked/error states. Covered by `src/test/smartsales-dashboard.test.js` and, on the PHP side,
`tests/Host/TrainingSummaryTest.php` (aggregation only).

**What is unverified:** no PHP runtime or database is available in this branch, so the controller, the session requirement,
the tenant scoping and the cross-origin fetch have not been run end to end. The aggregation is unit-tested with the upstream
`Fixtures` trait; the HTTP surface and the browser's session cookie behaviour must be checked on a deployed pod.

**Known data-model gap:** upstream `Scenario` stores no industry, so `recent[].industry` is `null`; `scenarioId` is added for
"Practise again", but the app's sign-in exchange does not yet act on that query context (the same limitation already applies
to the academy/library deep links).

## 9. Corresponding-source publication (Phase 19, row 19.7)

**Missing:** an organisation decision (public repository name/owner) and authorization to publish. The export procedure is
written and uses `host/apply.mjs` to produce exactly the running tree; publishing the private SmartVideo repository is
explicitly out of the question.

## 10. Legal review items (do not block development, do block a public launch)

1. AGPL boundary: whether the Netlify function/host overlay is part of the covered work. The safest reading is that it is,
   and the publication procedure covers it.
2. `edge-tts` drives Microsoft's consumer Edge TTS endpoint; the library is LGPL-3.0 but the service terms are a separate
   question. Recommended: ship with Pocket TTS + browser voice (`EDGE_TTS` unset) until cleared.

Both are detailed in `SMARTSALES_AI_LICENSING.md` §6.
