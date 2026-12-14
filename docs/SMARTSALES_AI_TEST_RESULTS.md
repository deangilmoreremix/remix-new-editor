# SmartSales AI — Test Results

Every line below is a command that was actually run in this workspace on 2026-12-14, with its real result. Anything that
was not run is in `SMARTSALES_AI_BLOCKERS.md`, not here.

Environment: macOS arm64, Node 22, no Docker daemon (Docker Desktop refuses connections), no `php`, no `composer`, no
`brew`, no OpenAI/Beam/Clerk/Supabase production credentials.

## Summary

| Suite | Command | Result |
|---|---|---|
| Academy + practice library | `npx vitest run src/test/smartsales-academy.test.js src/test/smartsales-practice-library.test.js` | **39 passed** (2 files) |
| Studio page | `npx vitest run src/test/smartsales-page.test.js` | **16 passed** |
| Netlify sign-in | `npx vitest run netlify/functions/__tests__/smartsales-session.test.js netlify/functions/__tests__/smartagentsdr-session.test.js` | **24 passed** (2 files, AgentSDR untouched) |
| Vendored integrity | `npx vitest run src/test/apps-decroche-vendored.test.js` | **7 passed** |
| Studio regressions | `npx vitest run src/test/apps-guides.test.js src/test/agentsdr-page.test.js src/test/new-app-thumbnails.test.js` | **45 passed** (3 files) |
| Cross-studio links | `npx vitest run src/test/smartsales-integration-links.test.js` | **9 passed** |
| Host overlay (Node) | `node --test apps/decroche/host/apply.test.mjs` | **6 passed** |
| Deploy script | `bash -n scripts/deploy-smartsales-beam.sh` + `--dry-run` | syntax OK; dry run printed the command and deployed nothing |
| Overlay on a copy | `node apps/decroche/host/apply.mjs --apply --target /tmp/dhost2` then `--check` | **9/9 patches, 15 files copied, 0 errors, check exit 0** |
| PHP / PHPUnit | — | **not run** (no PHP runtime) |
| Docker image | — | **not built** (no Docker daemon) |
| Browser E2E / real OpenAI | — | **not run** (nothing deployed, no credential) |

JavaScript tests executed: **140** (vitest) + **6** (node:test) = **146**.

## Deployed verification — Beam staging (executed)

This is the part the local environment could not do: a real container build and run on Beam, using the workspace CLI.

| Step | Command / probe | Real result |
|---|---|---|
| Image build | `beam deploy --dockerfile Dockerfile.beam ...` | **Failed first**, with `Cannot autowire service "App\Host\HostRequestListener"` — the overlay used a non-existent `Symfony\Contracts\Service\Attribute\Autowire`. Fixed to the DI attribute; rebuild succeeded (FrankenPHP **PHP 8.5.12**, cache warmup OK) |
| Boot | container logs | **6 migrations executed**, up to `Version20261214130000`; `app:install` OK; FrankenPHP started on `:8080` |
| Health | `GET /health` | **200** `{"status":"ok","db":"ok"}` |
| Persistence | four successive deploys | tenants and their sessions survived on the `/data` disk |
| Sign-in | locally minted 60 s token → `GET /api/host/sso/exchange` | **302 → /**, session cookie set; workspace + manager provisioned |
| Replay | same token a second time | **403 Forbidden** |
| Tenant A dashboard | `GET /api/host/training-summary` with the session | `{"totals":{"calls":0,...},"trend":[],"categories":[],"recent":[]}`; `generatedAt` in **-05:00** (America/New_York applied) |
| BYOK status | `GET /api/host/key` | `{"configured":false,"supported":true,"provider":"openai"}` |
| BYOK validation | `PUT /api/host/key` with `aaaa…` (40 chars) against OpenAI | **422 `key_rejected`** — the key was checked at `api.openai.com` and not stored |
| Per-tenant keys | A configured a key (temporarily), B asked for its status | A `configured:true` with a masked value, **B `configured:false`** — keys are tenant-scoped; A's test key was then deleted |
| Framing | response headers | `Content-Security-Policy: … frame-ancestors 'self' https://smartvid.app https://www.smartvid.app`, **no** `X-Frame-Options` |

What the deployment did **not** prove: a real model call. The workspace's `OPENAI_API_KEY` is redacted to a placeholder by `beam secret show`, and `beam deploy --secrets OPENAI_API_KEY` did **not** inject it (the entrypoint reported it empty). The deployment therefore runs with `AI_API_KEY=platform-key-not-configured`: it boots, the studio and BYOK work, but any scenario/call/debrief call returns the provider's 401 until a real key is passed with `--env AI_API_KEY=…` (verified mechanism) or Beam secret injection is made to work. See `SMARTSALES_AI_BLOCKERS.md` §2.


### Update — BYOK from the Settings modal, and the theme (executed on the live pod)

Beam's gateway answers **every** response with `Access-Control-Allow-Origin: *`. That makes cookie-authenticated
cross-origin calls impossible (wildcard + credentials is rejected by browsers), so the key push was redesigned and tested:

| Step | Real result |
|---|---|
| Session function | also mints a **5-minute `smartsales-key` token** (same signer, different audience); 16 netlify tests pass, including "a sign-in token is refused as a key token" |
| Pod, bearer path | `GET /api/host/key` with the token → `{"configured":false,"supported":true,"provider":"openai"}` |
| Pod, same token reused | `PUT` with a bogus key → **422 `key_rejected`** (checked at `api.openai.com`, not stored), then `GET` → 200 again (the key credential is reusable for its 5 minutes; the sign-in handshake stays single-use) |
| Frontend | `smartsalesKeySync.js` reads `apiKeyManager.getOpenAIKey()`, compares masks, pushes once, re-syncs on key changes; 9 tests, including "the key never appears in a URL or a log" |
| Theme | `/welcome` now loads `/assets/styles/host-theme-*.css` **after** `app.css`; the served CSS contains the SmartVideo lime `#d9ff00` |

Current staging: `https://7c4eb0db-6332-49d2-bf20-fea40ccda393-8080.app.beam.cloud` (v8). Health 200, migrations at
`Version20261214130000`, theme served, BYOK bearer flow verified.

### Supabase CLI (asked for; deliberately not pushed)

`supabase migration list --linked` and `supabase db push --dry-run` were run against the linked project. The remote migration
history contains **hundreds** of versions absent from this checkout ("Remote migration versions not found in local migrations
directory"), so a push from this branch would be an uncontrolled production change to the SmartVideo database, unrelated to
SmartSales AI. No SmartSales migration belongs in Supabase: Décroche's schema is Doctrine + SQLite, and its six migrations ran
in the container (see the table above). Converting the app to PostgreSQL remains a separate, deliberate task (blockers §5).

## What each suite actually proves

### `smartsales-academy.test.js` (with the lesson data)
- 22 modules, unique sequential ids, every contract field non-empty, lesson text above the word threshold, knowledge-check
  answer among the options, track assignment, `next` chains resolve.
- The UI renders all three tracks, opens a module, answers a check right and wrong, marks completion, persists across a
  remount, fires `onPractice` with the lesson payload, resets.

### `smartsales-practice-library.test.js` (with the industry data)
- 25 industries with the required ids, 3+ pain points each, every objection id resolving to the 12 objections, no duplicate
  rebuttals, `simulated: true`.
- Filters combine and narrow, empty state appears, `onPractice` carries industry/objection/difficulty.

### `smartsales-page.test.js`
- Signed out and not entitled: locked preview, no form, no server call, no iframe; every preview action opens
  `UpgradePrompt` with the SmartSales feature.
- Buyer: POST to `/.netlify/functions/smartsales-session` with the Clerk bearer token, iframe gets the returned URL with
  `allow="…microphone…"`, preview removed on load.
- `not_entitled` → locked; `email_not_verified` → explained + Retry; network error → recoverable error + Retry; a stale
  answer after sign-out never opens a workspace.
- Tabs by click and ArrowRight; `intent=academy` / `intent=industry` open the right tab; deep-link context is forwarded to
  the app URL (token preserved).
- A `postMessage` from another origin is ignored; cleanup removes the listener.

### `smartsales-session.test.js`
- 405 on GET, 401 signed out, 503 when the secret/origin configuration is missing or the origin is not https.
- 403 `not_entitled` for no feature, wrong feature, `smartsalesai_other`, `smartsalesai_pro`; legacy access allowed.
- 403 `email_not_verified`; 502 when Clerk is unavailable.
- The returned URL is on the configured origin, path `/api/host/sso/exchange`, token verifies against the documented format
  (aud/iss/exp 60 s), expires after 60 s, has a fresh single-use `jti`, and a token signed with another secret / tampered
  body / wrong audience / future `iat` is refused.
- The token and the secret never appear in `console.error` output.

### `apps-decroche-vendored.test.js`
- The upstream app is complete (composer/symfony lock, console, security config, migrations, entities, voice, templates,
  translations), the 18 `src/Ai/Output` classes survived `.gitignore`, the AGPL licence and `UPSTREAM.md` are present, no
  `.git`/`.github`/`vendor`/`var`, 10+ functional tests and 4+ migrations, the voice assets exist, and `git check-ignore`
  confirms no vendored file is silently ignored.

### `apply.test.mjs`
- All nine anchors still match the vendored upstream tree (this is the regression that matters after an upstream update).
- Applying to a copy lands every patch; a second plan has nothing left; key patches are present (tenant-aware repository,
  CSP access rules, BYOK decorator, hosted onboarding lock); applying twice changes nothing; a mutated anchor fails with a
  clear error and `apply` refuses to write a partial overlay; the repository's own `Member.php` stays upstream (the overlay
  is build-time only).

## What is *not* proven

- **No PHP ever executed.** The host layer (SSO verifier, provisioning, tenant scoping, BYOK, migration) is unrun. Its
  anchors and the overlay mechanics are proven; its PHP behaviour is not.
- **No container built.** `Dockerfile.beam` and the upstream `compose.yaml` are unexecuted.
- **No real OpenAI call**, therefore no evidence of model compatibility, streaming, tool calling or debrief quality.
- **No browser session** against a live pod: microphone capture, speech recognition, voice playback, interruption, the
  coaching report and persistence after refresh are all unverified end to end.
- **No Clerk/Billing/Beam/Netlify deployment**: entitlement in production, the handshake over TLS, cold start and idle
  shutdown are unverified.

Do not read the green suites above as "the studio works end to end". They prove the integration code's own contracts and the
invariants that can be tested without a runtime.

## Phase 18 — coaching dashboard (added after the runs above)

The fourth studio tab (`src/components/SmartSalesDashboard.js`) and its endpoint
(`apps/decroche/host/overlay/src/Host/TrainingSummaryController.php`, `TrainingSummary.php`).

| Suite | Command | Result |
|---|---|---|
| Coaching dashboard | `npx vitest run src/test/smartsales-dashboard.test.js` | **12 passed** |
| SmartSales suites together | `npx vitest run src/test/smartsales-dashboard.test.js src/test/smartsales-page.test.js src/test/smartsales-academy.test.js src/test/smartsales-practice-library.test.js` | **67 passed** (4 files) |
| Host overlay (Node) | `node --test apps/decroche/host/apply.test.mjs` | **7 passed** |
| Overlay on a copy | `node apps/decroche/host/apply.mjs --apply --target /var/folders/81/5xjpdfbn30b4w14vv7xzc3sh0000gn/T/kilo/dhost18` then `--check` | **13/13 patches, 18 overlay files, 0 errors, check exit 0** |
| PHP / PHPUnit | `tests/Host/TrainingSummaryTest.php` (overlay) | **not run** (no PHP runtime) |

What the dashboard tests prove: the loading → data transition with every metric rendered; the empty state (no invented
figures) with a start action; 401/403 and an HTML login page become a locked state; a failed fetch shows an error and Retry
recovers; the academy store's completed lessons and track progress are reflected; recommendations are deterministic
(weakest graded categories mapped to practice-library stages, then the next uncompleted module); the practice payloads
(`scenarioId` for "Practise again", `industryId`/`objectionId`/`difficulty`/`lessonId` for recommendations) carry
`source: 'dashboard'`; the Progress tab is lazy (no server call until opened), fetches with `credentials: 'include'`, does
not create or touch an iframe, and forwards a replayed scenario into the practice tab's URL.

What is not proven: the controller has never executed (no PHP, no database). The session requirement, tenancy through
`CompanyRepository::get()`, the CORS allow-list, the SameSite cookie on a real browser, and the aggregation over real rows
remain unverified end to end. `TrainingSummaryTest.php` covers the aggregation only.
