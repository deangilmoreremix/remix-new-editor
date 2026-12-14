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
