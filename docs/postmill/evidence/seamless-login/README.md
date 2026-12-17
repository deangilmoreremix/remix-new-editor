# Seamless login: local end-to-end run (2026-12-17)

Owner requirement: "there should not be a different login, the original login should log users in so there is no login page and it takes the original login from Clerk". An entitled SmartVideo customer who opens `/social` must reach the Postmill dashboard with no Postmill login page, no "Sign in with SmartVideo" click, no popup, no first-login "Company" prompt and no setup wizard.

Change under test: carried patch `services/postmill/patches/0006-smartvideo-seamless-login.patch` (flag `SMARTVIDEO_SSO=1`), plus broker changes (`services/postmill/broker/src/pages.mjs`, `identity.mjs`, `server.mjs`). This folder is byte-identical in `remix-new-editor` and `OpenHiggsBolt`.

**Scope, stated plainly:** everything here ran on a local rig. Clerk is simulated (a local JWKS and token minter; the host function's Clerk user lookup is faked, everything else in `postmill-session.js` and `withClerkAuth` is the repo's real code). Nothing is deployed, no live service, database or key was touched. **A real Clerk session, a deployed Postmill, a cross-site embedder and the real SmartVideo `/social` pages are NOT verified** (the host page in the rig is a stub with one iframe).

## Rig
Same topology as `../backend-e2e/README.md`: local Postgres 16 (port 5650, `postgres` superuser used only for the evidence SQL, runtime role for the backend) with the baseline schema from that run, local Redis (port 5679), a TLS edge (`social.smartvid.test:5601`, API origin `:5605`), the real broker handler (`:5610`), Clerk simulator (`:5620`), host stubs for remix (`app.smartvid.test:5602`, loads this repo's `postmill-session.js`) and OHB (`go.smartvid.test:5603`, loads the OpenHiggsBolt copy). `*.test` is mapped to 127.0.0.1 in Chromium (`--host-resolver-rules`) and in the Node simulators. Postmill is a **fresh copy of `vendor/postmill` with `services/postmill/apply-patches.sh` run on it** (all seven patch files, `logs/apply-patches.log`), built with `nest build` and `next build` (the first `next build` stopped once on the known Next.js advisory nudge, the second succeeded: `logs/build-status.log`). Postmill ran with `SMARTVIDEO_SSO=1`, `DISABLE_REGISTRATION=true`, `POSTMILL_GENERIC_OAUTH=true`, no AI key anywhere, `USE_INNGEST=false`. The same dev-only local flags as the earlier run were used (`SSRF_ALLOWED_PRIVATE_CIDRS`, `NODE_EXTRA_CA_CERTS`, self-signed cert); none may be set in production. All keys and secrets are throwaway local values that are not stored here.

Browser: Playwright Chromium 158 launched through `/usr/bin/google-chrome` (a wrapper around the preinstalled `/opt/pw-browsers/chromium`), `deviceScaleFactor` 1, viewport 1280x860. Launching Playwright's default Chromium without `executablePath` could not reach the `*.test` names in this sandbox (`ERR_CONNECTION_RESET`, cause not investigated), so the wrapper was used, as in the earlier run.

## Results
| Check | Result | Evidence |
|---|---|---|
| (i) First-time customer, host iframe -> dashboard, zero clicks | **PASS** (remix host, user `user_sl_ada`): frame went `/auth` -> `/auth?code=...&provider=GENERIC` -> `/dashboard` at 2.2 s (first request after start, cold server); 0 clicks, 0 popups; the sampled frame (every 120 ms) never showed a "Sign in with" button, a Company field, an e-mail/password input or `/setup`. Postmill created user `smartvid:user_sl_ada` and an organization named `SmartVideo AI workspace` with `setupCompletedAt` set | `data/seamless-login.json` (`firstTime`, `firstBefore`, `firstAfter`), `screenshots/i-first-time-dashboard.png` |
| (i) Returning customer | **PASS**: new browser context (no Postmill cookies), same customer, new handoff; dashboard at 0.7 s, zero clicks, same checks; still 1 user for that id | `returning`, `screenshots/i-returning-dashboard.png` |
| (i) First-time customer from the other host app | **PASS** (OHB host, `user_sl_gia`): same path (dashboard at 0.6 s), user `go:user_sl_gia`, org `SmartVideo GO AI workspace` | `goFirstTime`, `screenshots/i-go-first-time-dashboard.png` |
| (ii) Direct visit, no handoff cookie | **PASS**: top-level `GET /` -> `/auth` -> `GET /sso/authorize` answered **401 text/html**, `Cache-Control: no-store`; page "Open Social from SmartVideo" with links to `https://app.smartvid.test:5602/` and `https://go.smartvid.test:5603/` (the `home` values), 0 forms/inputs/buttons | `directVisit`, `screenshots/ii-direct-visit-no-cookie.png` |
| (iii) Replayed handoff | **PASS**: the first use reached the dashboard; the same URL in a second browser context returned `401 {"error":"invalid_handoff","reason":"replayed"}` | `replay` |
| (iv) The other host app's user is a separate Postmill user | **PASS**: the same Clerk id `user_sl_bo` through both hosts gave two users (`smartvid:user_sl_bo`, `go:user_sl_bo`), two different synthetic e-mails and two organizations | `separateUsers`, `screenshots/iv-go-same-clerk-id.png` |
| (v) SSO provisioning with `DISABLE_REGISTRATION=true` | **PASS**: `/auth/can-register` returned `{"register":false}`, e-mail/password `POST /auth/register` was refused (400, backend log "Registration failed"), and first-time SSO customer `user_sl_reg` was provisioned and reached the dashboard. Every first-time run above also ran with registration closed | `registrationClosed`, `rig.canRegister`, `screenshots/v-registration-closed-first-time.png` |
| (vi) AI features stay gated, no AI call | **PASS**: AI Designer "Start designing" shows "AI Designer isn't configured for this workspace. The following model default(s) are missing ..." (no `/setup` redirect); Agent page shows "AI is not configured ... Configure AI provider"; 0 `AIOrgProviderConfig` rows, 0 AI Designer sessions. Page loads fetched only `js.stripe.com` and `gravatar.com` outside the rig (upstream page assets, no AI provider) | `aiDesigner`, `agents`, `data/ai-designer-gate.json`, `screenshots/vi-ai-designer-gated.png`, `screenshots/vi-agents-gated.png` |
| Unchanged: non-entitled customer | `postmill-session` still answers `403 not_entitled` (no `fea`), so the customer never reaches Postmill | `notEntitled` |
| Failure path: no redirect loop | **PASS**: with the broker's client secret deliberately wrong the code exchange fails; the page shows "Sign-in failed" (upstream callback page) with its "Back to login" link; after two automatic starts the login route stops and shows "Sign-in did not finish ... We could not sign you in automatically" with a "Try again" link (sessionStorage counter `{"n":2,...}`). This path involves two clicks on upstream's "Back to login" link by the script, by design | `data/failure-no-loop.json`, `screenshots/fail-1-sign-in-failed.png`, `screenshots/fail-2-capped-with-retry.png`, `logs/broker-failure-run.log` |

## Unit and suite runs (patched copy, this session)
| Suite | Result |
|---|---|
| `apps/frontend` (vitest, whole suite) | 453 files, 4044 tests, all pass; the new `smartvideo-sign-in.spec.tsx` has 5 tests |
| `apps/backend` (`vitest run --root apps/backend`) | 111 files, 1294 tests, all pass; 9 new `checkExists` tests in `auth.service.spec.ts`, `auth.controller.spec.ts` updated for the new argument |
| `libraries/providers` | 215 files + 2 skipped, 3941 tests + 10 skipped; 2 new tests in the generic adapter spec |
| `libraries/nestjs-libraries` | 463 files + 1 skipped, 8400 tests + 12 skipped; 3 new `createOrgAndUser` tests |
| Broker (`node --test services/postmill/broker/test/*.test.mjs`) | 13 tests, 13 pass (3 new: no-cookie page, page without homes, workspace name) |
| Deploy bundle (`node --test services/postmill/deploy/test/deploy.test.mjs`) | 18 tests, 18 pass (1 new) |
| `nest build` and `next build` of the patched copy | exit 0 (`next build` on its second try, the known advisory nudge) |

## What the evidence does not show
- A real Clerk session, real entitlement data, a deployed Postmill or Beam, TLS from a real CA.
- A cross-site embedder: the broker cookie is `SameSite=Lax`, so the iframe flow needs the host and Postmill to be same-site (`smartvid.app` and `social.smartvid.app` are); the rig's hosts and Postmill share `smartvid.test`. Third-party-cookie blocking was not enabled.
- The real `/social` pages of either app (a stub iframe page was used).
- The Postmill dashboard still shows its own dismissible "Welcome to Postmill / Let's get you set up (0/6)" checklist card (`screenshots/i-first-time-dashboard.png`). It is not a gate (nothing is blocked, "Dismiss" works) and is left as upstream has it.
- Organizations that existed before `SMARTVIDEO_SSO=1` (the older rig users) keep their setup wizard; no backfill exists.
- The `company` claim from a host: no host sends one, so every organization is named `<app label> workspace`. Unit-tested only (`broker.test.mjs`, `auth.service.spec.ts`).
- Observation, not investigated: opening the Agent page logged `MastraError: permission denied for schema public` (the restricted runtime role cannot use schema `public`); the page still showed the "AI is not configured" gate. It is unrelated to this patch (`logs/backend-notable.log`).
- Concurrent first sign-ins of the same customer in two tabs were not tested (the broker's single-use code makes a second exchange fail; the unique `(providerId, provider)` constraint would stop a duplicate user).

## Files
- `screenshots/`: one PNG per step (names above).
- `data/`: `seamless-login.json` (all checks), `failure-no-loop.json`, `ai-designer-gate.json`.
- `logs/`: trimmed service logs (no secrets), build status, vitest and node-test summaries, `apply-patches.log`.
- `scripts/`: the rig start/stop scripts and the Playwright drivers (`run-all.cjs`, `run-fail.cjs`, `run-ai-shot.cjs`, `lib.cjs`) with the simulators. They reference `/tmp` paths from this session and read throwaway keys that are not stored; they document what ran, they are not a supported tool.
