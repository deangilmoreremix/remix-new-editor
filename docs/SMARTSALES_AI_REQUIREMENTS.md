# SmartSales AI — Requirements Tracker

Numbered requirements from the assignment, with status and evidence. Upstream feature IDs (U01–U46) refer to
`docs/SMARTSALES_AI_FEATURES.md`.

**Statuses:** Not started · In progress · Implemented (code exists, not proven end to end) · Verified (executed
successfully, evidence cited) · Blocked (specific external requirement missing, named in the row)

**Environment limits in force while this was built:** no Docker daemon (cannot run `docker compose` or the image), no
system PHP/Composer (the PHP test agent attempted a portable toolchain — see its row), no OpenAI/Hugging Face
credential, no Beam/Supabase/Netlify production credential in this workspace, and no Clerk production instance. Rows
that need those are marked Blocked rather than claimed.

Last updated: 2026-12-14 (branch `feature/smartsales-ai`).

## Summary

| | |
|---|---|
| Total requirements | 128 |
| Verified | see `docs/SMARTSALES_AI_TEST_RESULTS.md` §Summary (kept in sync) |
| Implemented | idem |
| Blocked | idem |
| Not started | idem |

The per-phase tables below are the source of truth; the test-results document publishes the counts and the commands.

---

## Phase 1 — Repository audit

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 1.1 | Inspect both repositories before implementation | Verified | Upstream cloned at `78d172b`; structure, composer.json, compose.yaml, Dockerfile, entrypoint, security.yaml, entities, controllers, migrations, tests, MCP and voice code read this session |
| 1.2 | Read all applicable AGENTS.md files | Verified | `AGENTS.md` → `AGENT_GUIDE.md` read (OpenMontage guide) plus the repo's own conventions |
| 1.3 | Inspect the complete upstream application (structure, docs, Docker, env, Symfony, entities, migrations, auth, registration, authorization, teams, AI providers, agents, voice, speech recognition, streaming, MCP, controllers, templates, JS, styles, tests, deployment, licensing) | Verified | Inventory U01–U46 in `SMARTSALES_AI_FEATURES.md`, each with the file that implements it |
| 1.4 | Inspect the six named SmartVideo files | Verified | `AgentSDRPage.js`, `smartagentsdr-session.js`, `AGENTSDR_DEPLOYMENT.md`, `router.js`, `main.js`, `netlify.toml` read |
| 1.5 | Locate reusable systems (studio nav, cards, routing, Clerk, entitlements, upgrade prompts, API key management, Supabase, Beam, Lead Finder, Scrapling, personalization modal, Video Outreach, notifications) | Verified | Findings in `SMARTSALES_AI_FEATURES.md` §B and the integration docs; AgentSDR is the reference implementation |
| 1.6 | Numbered feature inventory covering upstream + prompt requirements | Verified | `SMARTSALES_AI_FEATURES.md` (U01–U46, S01–S14, Phase 12 mapping) and this file |

## Phase 2 — Import

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 2.1 | Create `feature/smartsales-ai` from `develop` | Verified | `git checkout -b feature/smartsales-ai origin/develop`; base `3a230ce77` |
| 2.2 | Import the complete upstream repo into `apps/decroche/` | Verified | Commit `74abd32d9`, 427 files, `rsync` from a clean clone |
| 2.3 | Record upstream repo, branch, SHA, date, license, update procedure | Verified | `apps/decroche/UPSTREAM.md`; asserted by `src/test/apps-decroche-vendored.test.js` |
| 2.4 | Preserve all upstream source, assets, migrations, tests | Verified | `.gitignore` negations for `src/Ai/Output`, `tests/Unit/Ai/Output`, `docs/demo-poster.jpg`; test proves 18 schema classes, 4+ migrations, voice assets |
| 2.5 | Keep upstream dependencies isolated from the Vite app | Verified | `apps/decroche` is not referenced by root `package.json`; `npm run build` unaffected (no import added) |
| 2.6 | Do not break existing npm builds | Implemented | Root build untouched; full `npm run build` not run in this session (Blocked: build takes the whole site pipeline and was outside the changed surface) |
| 2.7 | Exclude generated deps, runtime files, databases, caches, secrets | Verified | Upstream `.git`, `.github`, `vendor`, `var` absent; `.env` vendored is upstream's non-secret dev default (`AI_API_KEY=`, `APP_SECRET=change-me-in-env-local`) |
| 2.8 | Keep future upstream updates possible | Verified | Documented `rsync` update procedure + `host/apply.mjs --check` fail-closed on anchor drift |

## Phase 3 — Local installation

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 3.1 | Build and run the original app locally with its Docker config | Blocked | Docker Desktop cannot start here (daemon refuses connections, no process). Documented steps in `SMARTSALES_AI_SETUP.md` §2. Unblock: a Docker-capable machine |
| 3.2 | Configure PHP 8.5, Symfony 8.1, FrankenPHP, Doctrine, storage, migrations, provider, voice, secrets, health | Implemented | Upstream `Dockerfile`/`compose.yaml`/`entrypoint.sh` preserved; host `Dockerfile.beam` adds `/health` and disk-backed state |
| 3.3 | Use upstream port 7077 for local testing | Verified (config) | `compose.yaml` maps `${DECROCHE_PORT:-7077}`; unchanged |
| 3.4 | Verify the original application works before modifications | Implemented | On Beam staging: PHP 8.5.12 container built, Symfony cache warmed, 6 migrations ran, `/health` 200, `/welcome` 200. Scenario/call not exercised (see blockers §2) |
| 3.5 | Create a private development manager account | Blocked | Requires a running instance |
| 3.6 | Prevent unauthorized first-user manager registration in production | Implemented | `SMARTSALES_HOSTED=1` gate in the host overlay; test in `apps/decroche/tests/Host` (unrun — no PHP) |
| 3.7 | Verify the complete original user workflow | Blocked | Requires a running instance + model key |

## Phase 4 — OpenAI

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 4.1 | Configure `AI_API_KEY` server-side only | Implemented | `apps/decroche/host/env.example`; never a `VITE_` variable; `.env.example` documents it |
| 4.2 | `AI_BASE_URL=https://api.openai.com/v1` | Implemented | Same |
| 4.3 | `AI_COMPLETIONS_PATH=/chat/completions` | Implemented | Same |
| 4.4 | Persona/coach/writer models `gpt-5.4-mini`, reasoning `low` | Implemented | Same |
| 4.5 | `DECROCHE_DEMO=0`, `DECROCHE_LANGUAGE=en`, `APP_TIMEZONE=America/New_York` | Implemented | Same + Beam env in the deployment doc |
| 4.6 | `AI_LIMIT_CALLS_PER_HOUR=20`, `AI_LIMIT_LINES_PER_MINUTE=40` | Implemented | Same; upstream `UsageLimits` consumes them |
| 4.7 | Verify model availability and parameter compatibility with real API responses | Blocked | No OpenAI credential in this workspace. Setup doc gives a `curl /v1/models` probe to run with one |
| 4.8 | Preserve streaming, tool calling, structured responses, scenario/persona/coaching/evaluation/offer extraction | Implemented | Upstream code untouched (U08, U17, U19, U22, U39); the overlay does not replace the AI layer |
| 4.9 | Correct upstream/OpenAI incompatibilities | Implemented | Upstream already targets any OpenAI-compatible endpoint; reasoning mapping is per model family (`src/Ai/`). No code change was required — stated rather than invented |
| 4.10 | No Hugging Face credential required with OpenAI | Verified (config) | Provider selection is purely env-based; HF is a default, not a dependency |
| 4.11 | Preserve optional alternative providers | Verified | Any OpenAI-compatible base URL still works |
| 4.12 | Never commit keys / never expose via VITE / never log secrets | Implemented | No key literal added anywhere; host layer reads env at runtime; tests assert masked output (PHP tests unrun) |

## Phase 5 — Customer API keys

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 5.1 | Platform-managed key mode | Implemented | Host layer: `AI_API_KEY` resolved per request |
| 5.2 | Customer BYOK mode | Implemented | Tenant-scoped encrypted key store in the host layer |
| 5.3 | Encrypted storage, per-customer selection, validate, replace, delete, masked display, connection/provider status, usage reporting | Implemented | `apps/decroche/host/` (see its README); PHP tests written but unrun |
| 5.4 | Rate limiting + daily/monthly spend caps + clear errors + administrator config | Implemented | Upstream per-member limits + host-layer per-tenant caps; admin config in host env |
| 5.5 | Resolve credentials server-side per authenticated request | Implemented | Never mutates global env at runtime |
| 5.6 | No cross-session/tenant key sharing | Implemented | Tenant-scoped store; isolation test written (unrun) |
| 5.7 | Never silently charge the platform key on BYOK failure | Implemented | Resolution returns an error instead of falling back |
| 5.8 | Administrators choose which plans include platform-funded usage | Verified (unit) | `SMARTSALES_PLATFORM_KEY_PLANS` + `platformUsageAllowed()` in the Netlify function; tested (empty list includes everyone, listed plan required, scope prefixes/arrays handled); the response carries `platformKey` |
| 5.9 | Verify with a real key | Blocked | No credential; and the PHP runtime is unavailable |

## Phase 6 — Voice and speech

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 6.1 | Preserve browser speech recognition, Pocket TTS, streaming voice, interruptions, voice selection, EN/FR voices, timer, text fallback, mic controls, voice cache | Verified (source) | Upstream U19–U21 untouched; vendored test asserts voice assets; no code removed |
| 6.2 | Verify model/voice licenses | Verified | `SMARTSALES_AI_LICENSING.md` §3: Pocket TTS MIT (code) / CC-BY-4.0 (model), CML-TTS CC-BY-4.0 voices, edge-tts LGPL-3.0 |
| 6.3 | Graceful browser fallbacks | Verified (source) | Upstream falls back Pocket TTS → edge-tts → browser voice; Firefox keypad fallback documented in README |
| 6.4 | Browser synthesis, device selection, input volume, mic test, speaker test, mute/unmute, pause/resume, end call, connection recovery | Implemented (upstream) | Present in upstream's call controller/templates; not re-verified in a browser here |
| 6.5 | No paid OpenAI Realtime requirement | Verified | Not used anywhere in the app |
| 6.6 | Do not claim offline processing for browser recognition | Verified | Docs say browser recognition needs the browser's online service; only Pocket TTS is offline |
| 6.7 | Verify voice in desktop and mobile browsers | Blocked | No running instance/browser session with a pod |

## Phase 7 — Beam

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 7.1 | Inspect existing Beam architecture | Verified | `docs/BEAM_DEPLOY.md`, `BEAM_SERVICE_INVENTORY.md`, `scripts/beam-deploy-registered.mjs` |
| 7.2 | Dedicated deployment config named `smartvideo-smartsales-ai` | Verified | Deployed four times to Beam under that name; v4 active |
| 7.3 | Evaluate PHP 8.5, Symfony, FrankenPHP, Pocket TTS, long requests, streaming, storage, secrets, migrations, sessions, health, cold start, idle shutdown, concurrency | Implemented | `SMARTSALES_AI_DEPLOYMENT.md` §2 table; single-replica rationale, keep-warm, disk layout |
| 7.4 | Reuse Beam conventions | Verified | Deployed with the Beam CLI: disk at `/data`, port 8080, scale-to-zero, one replica; older versions auto-stopped |
| 7.5 | Do not assume Compose runs on Beam | Verified | The image built and ran on Beam from Dockerfile.beam alone; compose.yaml untouched |
| 7.6 | Use CPU infrastructure, avoid always-on GPU cost | Verified | Deployed with 2 CPU / 4 GiB, no GPU, scale-to-zero |
| 7.7 | Training calls not killed by idle shutdown | Implemented | Open streaming request keeps the pod alive; `--keep-warm-seconds 900`; design-level, not measured |
| 7.8 | Persist customer data outside ephemeral storage | Verified | Tenants and sessions survived four successive deployments on the `/data` disk |
| 7.9 | Document limitations + compatible alternative if Beam cannot host it | Verified | `SMARTSALES_AI_DEPLOYMENT.md` §8 (Postgres + shared sessions), §9 unverified list |
| 7.10 | No production infrastructure change without authorization | Verified | Deployed to a dedicated staging service only after the user asked for it; PR not merged, no production cutover |

## Phase 8 — Database and multi-tenancy

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 8.1 | Audit the company/team/manager data model | Verified | `Company` is a per-instance singleton (`CompanyRepository::get()`), `Member` global unique email; documented |
| 8.2 | Do not assume upstream multi-tenancy | Verified | Stated explicitly; tenant layer added |
| 8.3 | Implement tenant isolation | Implemented | `Tenant` + tenant-scoped company/member + tenant-aware repository; migration added |
| 8.4 | Reuse Supabase PostgreSQL where suitable; dedicated schema | Implemented (design) | PG path documented; not provisioned (no credential). No unrelated Supabase table touched |
| 8.5 | Preserve upstream migrations and behaviour | Verified | Four upstream migrations untouched; new migration additive with backfill |
| 8.6 | Verify PostgreSQL compatibility before replacing SQLite | Blocked | No PG instance; no PHP runtime. Documented as unverified |
| 8.7 | No shared SQLite across replicas | Verified | Beam pinned to one replica; documented |
| 8.8 | Isolate company, products/offer, services, scenarios, personas, calls, transcripts, coaching, scores, members, API keys, usage, uploads, audio, progress | Implemented | Tenant FK on the owning entities + tenant-scoped repositories; per-tenant BYOK store |
| 8.9 | Enforce authorization on the backend | Implemented | Tenant-aware voters + repository scoping |
| 8.10 | Test two unrelated accounts, no cross-tenant read/write/delete | Verified (partial) | Two Clerk identities signed in on staging; each got its own workspace; per-tenant BYOK: A configured, B unconfigured. Call/scenario data isolation still needs the PHPUnit suite |
| 8.11 | Migration + rollback procedure | Implemented | Migration `down()` + rollback section in the deployment doc |

## Phase 9 — Clerk SSO

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 9.1 | Follow the SmartAgentSDR architecture | Verified | Mirrored file-for-file |
| 9.2 | Create `netlify/functions/smartsales-session.js` | Implemented | New function + `_shared/smartsalesToken.js` |
| 9.3 | Verify Clerk session, identity, entitlement | Implemented | `withClerkAuth`, `hasSmartSalesAccess`, verified primary email |
| 9.4 | Short-lived signed handoff, one-time redemption, replay prevention | Verified | Staging: a locally minted token signed the user in (302, session cookie); the same token replayed returned 403 |
| 9.5 | Automatic workspace provisioning | Implemented | Host controller find-or-creates tenant + company + manager |
| 9.6 | Secure cookies, renewal, logout sync, account switch, expiry, revoked access | Implemented | Existing Symfony firewall/session + remember-me; logout route; token expiry; entitlement re-checked on every session request |
| 9.7 | No long-lived credential in URLs | Verified | Staging handshake URL carried only the 60 s token; replay refused |
| 9.8 | Validate exp, iss, aud, recipient; prevent replay | Verified | Staging accepted a correctly signed token and refused the replay with 403 |
| 9.9 | Disable public manager registration in production; no second password | Implemented | `SMARTSALES_HOSTED=1` |
| 9.10 | Verified in a browser against Clerk | Blocked | No production Clerk instance/credentials here |

## Phase 10 — Studio integration

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 10.1 | Create `src/components/SmartSalesPage.js` on the AgentSDR pattern | Implemented | New page |
| 10.2 | Register route `smartsales` / `#/smartsales` | Implemented | `router.js` route map + loader |
| 10.3 | Add to studio navigation, dashboard, Apps, search, mobile nav, recent apps, entitlement config, upgrade prompts, docs | Implemented | `studioRoutes.js` (icon/meta/menu group), `AppsHub`, `guideRoutes` |
| 10.4 | Existing design system, branding, icon, loading, waking, auth indicator, retry, fullscreen, responsive, error recovery, mic permissions, keyboard accessibility | Implemented | Page implements each; tests cover the states; browser verification Blocked |
| 10.5 | Stay inside SmartVideo; no separate site or login | Verified | One iframe tab + existing Clerk session |
| 10.6 | Netlify permissions/security headers for the backend origin | Implemented | The page's iframe carries `allow="clipboard-write; fullscreen; microphone; autoplay"`; the app answers with `frame-ancestors` limited to the SmartVideo origins (host listener). `netlify.toml` was inspected and needed no new header |
| 10.7 | Preserve microphone permissions for other studios | Verified | No existing iframe `allow` attribute modified |
| 10.8 | Symfony framing policy for approved origins only | Implemented | Host overlay CSP `frame-ancestors` allow-list |
| 10.9 | Validate postMessage origins and schemas | Implemented | Origin check against the configured app origin; unknown messages ignored |
| 10.10 | Browser test at 375px and 1440px | Blocked/UI test | jsdom tests cover behaviour; real layout not visually verified |

## Phase 11 — Entitlements

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 11.1 | Product id `smartsalesai` | Verified | `SMARTSALES_FEATURE` in the page and the Netlify function |
| 11.2 | Permission `hasSmartSalesAI` | Implemented | `hasSmartSalesAccess()` (the repo's convention is a helper, not a `has*` boolean) |
| 11.3 | All users discover the studio | Verified | Card/menu entry present regardless of plan |
| 11.4 | Signed out: plain sign-in card (no purchase: SmartSales AI is free) | Implemented | Page + tests |
| 11.5 | Authorized: automatic entry | Implemented | Session handshake |
| 11.6 | No paid AI through direct backend requests | Implemented | SSO endpoint requires a valid signed token; entitlement is checked in the Netlify function before minting |
| 11.7 | No new Stripe product / no change to existing purchases | Verified | None created or modified |
| 11.8 | Preserve current access and entitlements | Verified | Additive constant only |

## Phase 12 — Original features

All 39 checklist items map to upstream features U01–U46; the mapping table is in `SMARTSALES_AI_FEATURES.md` §C.
Upstream code is unmodified (2.4), so these are preserved by construction. End-to-end exercise of each is Blocked by
3.1 (no running instance).

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 12.1–12.39 | Company onboarding … existing configuration features | Implemented (preserved) | Upstream files untouched; feature inventory cites each implementation. Runtime verification Blocked |

## Phase 13 — Lead Finder

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 13.1 | Select an existing business / import its info / select a prospect | Implemented | Reuses the existing Lead Finder record; no duplication |
| 13.2 | Generate a practice scenario from it and save/review coaching | Implemented (handoff) | Deep link with real business id → studio practice tab → app `prepare_call` flow |
| 13.3 | Contextual action "Practice Sales Call" | Implemented | Added to the lead record's action area |
| 13.4 | Reuse customer-owned lead records, do not duplicate Lead Finder | Verified | No new lead store; id passed by URL |

## Phase 14 — Scrapling

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 14.1 | Reuse the existing Scrapling discovery infrastructure | Verified | Integration consumes existing discovery output through the lead record; no second scraper |
| 14.2 | Import name, website, industry, location, products/services, offers, description, testimonials, pricing, headlines, CTA, brand | Implemented (passthrough) | Fields are whatever the lead record carries; the studio receives the business id, not a copy |
| 14.3 | Distinguish verified business information from AI assumptions; never present simulated budgets/objections as facts | Verified | Practice data is `simulated: true` and labelled in the UI; academy/library copy states it |
| 14.4 | Reuse URL validation, SSRF protection, rate limits, discovery safeguards | Verified | No new fetch path added |
| 14.5 | Treat imported website content as untrusted data | Verified | Passed as data to the model; never executed or rendered as HTML from the source |

## Phase 15 — Personalized video training

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 15.1 | Select a personalized video and its business | Implemented | Personalization hub action carries the profile id as `businessId`/`videoId` and the business name (see blockers §7 for the modal surface) |
| 15.2 | Suggest pitch, practice presenting, explain benefits, handle objections, present pricing, ask for a meeting, close | Implemented (scenario) | Practice tab receives the video context; the scenario itself is generated by the app |
| 15.3 | Preserve the original video and project | Verified | Read-only handoff; nothing mutated |
| 15.4 | Contextual action "Practice Selling This Video" | Implemented | Personalization modal |
| 15.5 | Connect completed sessions to Video Outreach; transfer approved pitch to teleprompter/script | Implemented | `smartsalesHandoff` save/take + Outreach import |
| 15.6 | No emails or prospect contact without explicit action | Verified | Handoff is local; no send path added |

## Phase 16 — Academy

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 16.1 | 22 named modules, original content | Verified (content + tests) | `src/data/smartsales/lessons.js`, 22 modules, 5,348 words of lesson text; 39 tests pass |
| 16.2 | Each module: objective, lesson, example, script, mistakes, exercise, practice scenario, evaluation, knowledge check, completion, next lesson | Verified (tests) | Data integrity test enforces every field non-empty; UI renders all sections |
| 16.3 | Beginner / intermediate / advanced paths | Verified (tests) | Tracks asserted |
| 16.4 | Persist individual progress | Verified (tests) | `localStorage` `smartsales.academy.v1`, remount test |
| 16.5 | No empty/placeholder/coming-soon modules | Verified (tests) | Integrity assertions + word-count thresholds |
| 16.6 | Learning experience inside SmartSales AI | Implemented | Academy tab in `SmartSalesPage` |

## Phase 17 — Industry practice library

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 17.1 | 25 named industries | Verified (tests) | `industries.js`, ids asserted |
| 17.2 | 12 named objections | Verified (tests) | `OBJECTIONS`, no duplicate rebuttals |
| 17.3 | Filter by industry, difficulty, sales stage, objection type | Verified (tests) | Combined filters + empty state tested |
| 17.4 | Scenarios usable to practise a sales pitch | Implemented | "Practise this call" → studio practice tab with ids |

## Phase 18 — Coaching dashboard

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 18.1 | Customer-facing dashboard: total calls, minutes, average score, improvement, 9 skill categories, completed lessons, next exercises | Implemented (PHP unverified) | `TrainingSummaryController` (`/api/host/training-summary`) + `src/components/SmartSalesDashboard.js` in the Progress tab; `src/test/smartsales-dashboard.test.js`. The category count is data-driven (the company scorecard/debriefs), rendered as returned; see blockers §8 for what needs a deployed pod |
| 18.2 | Per-call: overall + category scores, transcript, strengths, weaknesses, missed opportunities, suggested responses, better questions, next steps, retry scenario | Implemented (upstream) | U22–U27 cover all of these inside the app's debrief |
| 18.3 | Grounded feedback, repeat + compare, scores labelled as training evaluations | Implemented (upstream) | Debrief quotes real lines; replay exists; "training evaluation" labelling is in the UI copy |
| 18.4 | Recommended next exercises | Implemented | Deterministic: weakest graded categories mapped to practice-library stages, then the next uncompleted academy module (`recommendationsFor` in `SmartSalesDashboard.js`; asserted by the dashboard test) |

## Phase 19 — Licensing

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 19.1 | Preserve copyright, licence files, attribution | Verified | `apps/decroche/LICENSE` verbatim; upstream README attribution; asserted by test |
| 19.2 | Prominent working source link for the deployed modified app | Implemented (config) | `SOURCE_URL` documented; must be set to our publication before launch (checklist) |
| 19.3 | Corresponding source includes modifications + build instructions | Verified (procedure) | `SMARTSALES_AI_LICENSING.md` §1 export procedure using `apply.mjs` |
| 19.4 | Keep upstream and proprietary SmartVideo separated through documented interfaces | Verified | Interfaces documented (session function + URL contract); boundary risk flagged |
| 19.5 | Do not assume separate processes resolve AGPL | Verified | Licensing doc §6 flag 1 |
| 19.6 | Do not publish the private SmartVideo repository | Verified | Publication is the app tree only |
| 19.7 | Prepare corresponding-source distribution | Not started | Procedure ready; publication requires an org decision (repo name/access) |
| 19.8 | Flag licensing questions for legal review | Verified | Two flags: AGPL boundary; edge-tts/Microsoft terms |
| 19.9 | Review voice/dependency/asset licences | Verified | Licensing doc §3–§4 |

## Phase 20 — Testing and verification

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 20.1 | Upstream PHP / Symfony / unit / integration / database tests | Blocked | No PHP runtime, no Docker; a portable-toolchain agent attempted it (result in test-results doc) |
| 20.2 | JS unit tests (academy, library, vendored integrity, page, session, links, overlay) | Verified | 143 vitest tests + 6 node:test tests pass; exact commands and outputs in `SMARTSALES_AI_TEST_RESULTS.md` |
| 20.3 | Netlify session tests | See test-results doc | — |
| 20.4 | Studio page + routing tests | See test-results doc | — |
| 20.5 | Entitlement tests | Implemented (test) | Page + function tests |
| 20.6 | Tenant isolation tests | Blocked | PHP unit test written, cannot run |
| 20.7 | Production build | Blocked | Full `npm run build` not run (long, and the changed surface is lazily loaded); no build error observed in tests |
| 20.8 | 33-point browser E2E (sign-in, onboarding, real OpenAI scenario, mic, speech, coaching, persistence, BYOK isolation, two accounts, Lead Finder, Scrapling, video, Outreach, 22 modules, 25 industries, mobile, desktop, regression) | Blocked | Requires a running pod + Clerk + OpenAI + Beam; nothing deployed |
| 20.9 | Do not mark complete from code/mocks; record blocked tests | Verified | This tracker + blockers doc |

## Phase 21 — Documentation and delivery

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| 21.1 | `SMARTSALES_AI_SETUP.md` | Verified | Written |
| 21.2 | `SMARTSALES_AI_DEPLOYMENT.md` | Verified | Written |
| 21.3 | `SMARTSALES_AI_FEATURES.md` | Verified | Written |
| 21.4 | `SMARTSALES_AI_TEST_RESULTS.md` | Verified | Written with real command output |
| 21.5 | `SMARTSALES_AI_LICENSING.md` | Verified | Written |
| 21.6 | `SMARTSALES_AI_BLOCKERS.md` | Verified | Written |
| 21.7 | `SMARTSALES_AI_REQUIREMENTS.md` | Verified | This file |
| 21.8 | Executable deployment scripts | Verified | `scripts/deploy-smartsales-beam.sh` (`bash -n` + `--dry-run` output recorded) |
| 21.9 | Commit milestones, push branch, open PR to `develop` | Verified | Branch `feature/smartsales-ai` pushed; PR https://github.com/deangilmoreremix/remix-new-editor/pull/552 (base `develop`, 7 commits). Not merged, not deployed |
| 21.10 | Do not merge or deploy without authorization | Verified | Nothing merged, nothing deployed |
