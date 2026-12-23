# Move to upstream Postmill v2.0.0: status

> Written 2026-12-22 on the dev branch `claude/stoic-ramanujan-5qq1d1` of both repositories (not deployed). Identical in remix-new-editor and OpenHiggsBolt. Analysis behind the plan: `UPSTREAM_V2_DELTA.md` (read-only gap analysis) and `evidence/upstream-v2-delta/`. Evidence for slice B1: `evidence/v2-b1/`. Slice B1 is done; B2, B3 and B4 are **not started**. **The patch set is partial: nothing here is shippable yet.**

## Owner decisions this move applies

MuAPI is the exclusive social publisher; no automatic, scheduled, recurring or RSS publishing and no calendar-triggered publishing (calendar dates are planning only); Bluesky is the only native social provider (patch 0009); calendar sharing exists in the build but is OFF by default behind a server-side switch; post import is OFF (not registered); the new daily `payments-renewal-reminders` cron and other schedules must not wake a scale-to-zero host; the scheduling and autopost UI stays visible and is relabelled later (B3).

## Slice plan

| Slice | Scope | Status |
|---|---|---|
| **B1** | Swap `vendor/postmill` to pristine v2.0.0; rebase the publish/schedule gates and the small patches (0001, 0002 x2, 0004, 0005, 0008); add the calendar-share switch (0010); partial-state plumbing (`pending-v2/`, `SMARTVIDEO_SKIP_BRAND`) | **Done** (this document) |
| B2 | **B2a done (see "Slice B2a" below):** 0003 agent-tools hook (policy registration seam for v2.0.0's fail-closed `requireToolPermission`, single approval = upstream's). **B2b done (see "Slice B2b" below):** 0009 native Bluesky re-ported with a security review (approved-Publish-Now guard on every provider write path, remote delete disabled) | B2a and B2b done |
| B3 | 0006 seamless Clerk login (against email verification, browser-bound OAuth state, session revocation), 0007 SmartSocial brand patch + brand layer (the 58 new "Postmill" strings, `setup_intro_2` removal), relabel the scheduling/autopost UI as planning-only | Not started |
| B4 | Re-run the UI/UX parity check (`UI_PARITY_REPORT.md`) and the feature/agent parity check (`FEATURE_PARITY_REPORT.md`) on the finished patched v2.0.0 tree; full test suites; end-to-end login | Not started |
| (parallel, separate agent) | Database delta `services/postmill/db/**` and DB docs | Not part of B1 |

## What B1 changed

- **Vendor tree**: `vendor/postmill/` is `git archive v2.0.0` (`28dbf3bccfe7448d74ab8904d038b664fdd67379`, 6,390 files) minus `.github`, plus `.gitattributes` (`* -text`) and `SMARTVIDEO_PROVENANCE.md`. `diff -rq vendor/postmill <git archive export>` prints exactly those two entries and nothing else (`.github` is excluded from both sides). Size on disk 60 MB to 84 MB; the commit adds 13.4 MB compressed to the repository (`git pack-objects` of the new objects).
- **Pointers**: `SMARTVIDEO_PROVENANCE.md`, `UPSTREAM_MANIFEST.md`, `UPSTREAM_UPDATE_GUIDE.md` (banner plus the new gate procedure), `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`, `scripts/postmill-inventory.mjs` (pin constant). Reports written about the v1.6.0 pin (`SOURCE_COMPARISON.md`, `UI_PARITY_REPORT.md`, `FEATURE_PARITY_REPORT.md`, `TEST_REPORT.md`, the evidence folders and others that quote `21505377`) are historical and were not edited; `services/postmill/db/migrations/0001_postmill_baseline.sql` names the old pin in a comment and belongs to the DB work.
- **Inventory** `docs/postmill/feature-inventory.json`: regenerated with `node scripts/postmill-inventory.mjs` (same scheme, new commit): 428 to 434 entries, 0 upstream paths missing in the vendor tree. Added: `PM-API-admin.lifetime-codes`, `PM-API-calendar-share`, `PM-API-leave-organization`, `PM-UI-guided-tour`, `PM-WORKFLOW-payments-reminders`, `PM-WORKFLOW-post-import-published`. Removed: none. Changed `upstreamPath`: none. Route counts changed on 13 API controllers (e.g. `posts` 30 to 41, `brands` 5 to 9, `notifications` 8 to 12).

## Patches (all apply on a fresh copy of the vendor tree with zero offset, zero fuzz, zero rejects)

| Patch | Result | Semantic changes beyond mechanical rebasing |
|---|---|---|
| 0001 publish gate | Rebased; offsets 2 and 4 in the old patch, none now | **Yes.** Replaced the 3-regex block-list by a closed allow-list (`smartvideo-function-gate.ts`, 29 reviewed ids) plus a block-list that adds `post-import-published` and `payments-renewal-reminders`; an id on neither list is not registered. New spec `smartvideo-function-gate.spec.ts` (6 tests) fails on any unreviewed id (mutation-checked: removing `streak-tracker` from the allow-list fails the spec with "unreviewed Inngest function ids: streak-tracker"). `createAllFunctions` is now exported. Social provider gate hunk unchanged. The `post/import-published` event is still sent by `integration.service.ts` on a social connect when Inngest is on; with no function registered it is dropped (not patched, to avoid editing an upstream spec) |
| 0002 pgvector | Rebased; hunks at offsets up to +259 and one fuzz-1 hunk in the old run, none now | None. Re-read: v2.0.0's other raw SQL files never name the vector type; `remote-pgvector.adapter.ts` (an organization's own remote database) is unchanged and not ours |
| 0002 bulk video output | Rebased; the one rejected import hunk redone (our three imports now follow upstream's new `readErrorMessage` import) | None in the dialog logic. Static PNG path remains the default (`output` state starts as `'png'`; `bridge/test/dialog.test.tsx` runs the patched v2.0.0 dialog and passes). Test harness changed: the dialog test copies upstream's new `read-error-message.ts` and aliases two modules it imports (stub `i18next`, vendor `budget-error.ts`) |
| 0004 frame-ancestors | Rebased; rejected `vitest.config.ts` hunk redone against the new include list | None |
| 0005 scale-to-zero | Rebased; 3 `ai-settings.service.ts` hunks rewritten, `index.ts` hunk moved into the gate module | **Yes.** (1) The sleepy block-list and `isSmartvideoRegistrable` live in `smartvideo-function-gate.ts`. (2) The `media/sweep` request is now sent from all three media-job creation paths (`createMediaJob`, `createMediaJobIdempotently`, `createMediaJobWithinVideoExportLimit`), not only the first (v2.0.0 added the other two). (3) New spec asserts that the only crons left with the variable set are the three daily purges. (4) `payments-renewal-reminders` is blocked by 0001 unconditionally rather than listed here. Idle sources documented in `evidence/v2-b1/README.md` |
| 0008 channel sync | Rebased; one rejected `vitest.config.ts` hunk redone; fuzz-2 hunks in `api.module.ts` and `rbac-coverage.spec.ts` now exact | None. Kept in `diff -ruN` layout (tests parse it) |
| **0002 bulk i18n (new file)** | Added | v2.0.0's `i18n-guard.spec.ts` (new, "every statically-used t() key exists in the en catalog") failed on the 40 `designer_bulk_*` keys of our dialog patch; found only by the full libraries suite. New `0002-smartvideo-bulk-create-video-i18n.patch` adds them to `en` (fallback text from the dialog) and the same English text to the 15 other catalogs (parity test requires every key, non-empty; they are NOT translated, so those locales show English for the video options until translated). Separate file because the bridge test requires the `-output` patch to touch only the dialog and `bulk-video/` |
| **0010 calendar-share switch (new)** | Applies after 0008 | `SMARTVIDEO_CALENDAR_SHARE=1` enables; default OFF; `CalendarShareSwitchGuard` on `PublicCalendarShareController` and on the member-side `CalendarShareController`; off answers 404 |

Numbering: 0001, 0002 (two files), 0004, 0005, 0008 keep their numbers so history and the tests that name them stay valid; the new switch is 0010, which sorts after the reserved 0009 slot, so returning 0003/0006/0007/0009 later cannot change the order of what already applies (`patches/README.md`).

Parked (moved verbatim with `git mv` to `services/postmill/patches/pending-v2/`, never applied): 0003, 0006, 0007, 0009.

`apply-patches.sh`: applies only top-level `patches/*.patch`, with `patch -p1 -F0` (no fuzz; `SMARTVIDEO_PATCH_FUZZ` overrides for investigation), prints a "PARTIAL patch set" note while `pending-v2/` has files, and skips the brand layer only when `SMARTVIDEO_SKIP_BRAND=1` (without it the brand step runs and fails, which is also what a Docker build of this tree does).

## Verification actually run (B1)

Rig: fresh copy of `vendor/postmill` under the scratch dir, `SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh`, Node 24.22.3, pnpm 10.28 with `npm_config_manage_package_manager_versions=false`, `pnpm install --frozen-lockfile --prefer-offline --ignore-scripts` (a few packages not in the warm store were downloaded; 4,576 packages), `canvas` rebuilt, `prisma generate` (6.5.0), `nest build` with an 8 GB heap (exit 0, which type-checks the backend and libraries), frontend `tsc --noEmit -p apps/frontend` (exit 0, no output), vitest as below. The scratch tree and the throwaway Postgres and Redis were deleted at the end.

| Check | Result |
|---|---|
| Patches apply | 8 patches, no offset, no fuzz, no reject; the resulting tree is byte-identical to the one the patches were generated in |
| Backend vitest, touched areas (`src/inngest`, channel-sync controller, RBAC coverage, calendar-share, public-api, providers.bootstrap) | 45 files, 621 tests passed |
| Backend vitest, **whole** `apps/backend` suite (run from `apps/backend`) | 194 files, 2,717 tests: 2,716 passed, 1 failed. The failure (`template-store.controller.spec.ts`) reads `apps/backend/src/...` relative to the working directory, so it needs the repo's own invocation `vitest run --root apps/backend` from the tree root; re-run that way it passes (12/12). No failure is attributable to a patch |
| Libraries vitest, targeted (`ai-rag`, `ai-settings` incl. the new sweep spec, `inngest`, `integrations`, `smartvideo`, `media-providers`) | 29 files passed, 1 skipped (needs a database): 1,029 tests passed, 17 skipped |
| Libraries vitest, **whole** `libraries/nestjs-libraries` suite | 608 files, 13,577 tests: 1 failed (`i18n-guard.spec.ts`, the missing keys above) before the i18n patch; after adding it `i18n-guard` and `languages.sync` pass (15/15). The whole suite was not re-run after the fix (about 12 minutes) |
| Frontend vitest (Bulk Create dialog and template specs, `components/smartvideo`, `frame-ancestors`, `proxy`, `next.config`, `src/app/(app)`, `launches/calendar`) | 68 files, 628 tests passed |
| Frontend type-check | `tsc --noEmit` exit 0 |
| Registry (booted `AppModule`, nothing executed) | with our env: 29 ids unset, 22 ids with `SMARTVIDEO_SCALE_TO_ZERO=1`; none of the five blocked ids; 3 crons left (daily purges); 0 social providers; calendar-share routes 404 when off over live HTTP, reach their handlers when on (`evidence/v2-b1/`) |
| Idle (running backend, 120 s) | 1.25 s CPU, 0 Postgres transactions, about 35 Redis commands a minute from the RAG worker (outbound), 0 internet sockets |
| Repo node tests | `broker` 14/14, `db/guard` 7/7, `db/guard-lexer` 12/12 (these two include the DB agent's concurrent changes), `deploy` 19/19, `brand` 10 passed + 1 skipped (pending, with reason), `muapi` (vitest) 19 files 216 tests, `bridge` (vitest) 12 files 251 tests |
| `node scripts/postmill-tracker-verify.mjs --parity <other repo>` | see "Verifier" below |

### Verifier

The verifier runs, and with the inventory regenerated it finds **no** problem about the inventory or the vendor paths. It does report problems that need the lead, because `tracker.overrides.json` (not edited here) names the old locations of the four parked patches: 16 `target not found` lines for `PM-PROV-SOCIAL-bluesky`, `PM-PUB-02-bluesky` (0009), `PM-SV-agent-tools` (0003), `PM-SV-seamless-login` (0006) and `PM-SV-smartsocial-brand` (0007). **The overrides must change those targets to `services/postmill/patches/pending-v2/<file>` (and probably downgrade their statuses while the patches are unapplied).** I did not hack around it.

## Pending, with the reason kept visible (not deleted, not silently skipped)

- `services/postmill/brand/test/brand.test.mjs`: the full "apply-patches.sh on a fresh copy" test is `skip: 'PENDING v2 (slice B3) ...'`; two new tests cover the partial set (applies clean; fails loudly without `SMARTVIDEO_SKIP_BRAND`).
- `services/postmill/muapi/test/nativePublishPatch.test.ts` and `services/postmill/deploy/test/deploy.test.mjs` (seamless-login row) read the parked 0009 and 0006 from `patches/pending-v2/` with a `PENDING v2` comment; they keep checking the parked text.
- The broker, bridge host adapters and `hostAdapters.ts` are per-repository and were not touched.

## Reproduce

```
export PATH=/opt/node24/bin:$PATH
# 1. vendor equals the upstream tag
git -C <postmill-app clone> archive v2.0.0 | tar -x -C /tmp/pristine --exclude=.github && diff -rq vendor/postmill /tmp/pristine     # only .gitattributes and SMARTVIDEO_PROVENANCE.md
# 2. patches on a fresh copy
cp -a vendor/postmill /tmp/pm && SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh /tmp/pm
# 3. install, generate, build
cd /tmp/pm && npm_config_manage_package_manager_versions=false pnpm install --frozen-lockfile --prefer-offline --ignore-scripts
pnpm rebuild canvas && node_modules/.bin/prisma generate --schema libraries/nestjs-libraries/src/database/prisma/schema.prisma
cd apps/backend && NODE_ENV=production NODE_OPTIONS=--max-old-space-size=8192 ../../node_modules/.bin/nest build
# 4. specs
../../node_modules/.bin/vitest run src/inngest/functions/smartvideo-function-gate.spec.ts src/inngest/functions/scale-to-zero.spec.ts src/api/routes/calendar-share.switch.spec.ts
# 5. registry (needs a throwaway DATABASE_URL and REDIS_URL in <tree>/.env)
node --experimental-require-module docs/postmill/evidence/v2-b1/scripts/registry-check.cjs <tree> deploy out.json     # with SMARTVIDEO_SCALE_TO_ZERO=1
# 6. repo checks (repo root)
node --test services/postmill/brand/test/brand.test.mjs services/postmill/deploy/test/deploy.test.mjs services/postmill/broker/test/broker.test.mjs
(cd services/postmill/muapi && npx vitest run --config vitest.config.ts); (cd services/postmill/bridge && npx vitest run --config vitest.config.mjs)
node scripts/postmill-tracker-verify.mjs --parity <other repo> ; npm run check:docs     # remix-new-editor
```

## Netlify and lint impact

`eslint.config.js` still ignores `vendor/postmill`; the root `vitest.config.js` still excludes `vendor/postmill/**` and `services/postmill/**`; `netlify.toml`, `vite.config.js` and the root TS/JS config do not reference `vendor/postmill`, so nothing new is linted, type-checked, tested or bundled by the host build. `npm run lint` in remix-new-editor (eslint `src`, timeline-page lint, `check:docs`) exits 0 on this tree: 0 errors, 185 warnings (none from `vendor/`), `[docs:studios] up to date`. OpenHiggsBolt: `tsconfig.json` excludes `vendor/postmill`, `.eslintrc.json` has `ignorePatterns: ["vendor/postmill/**"]`, `vitest.config.ts` excludes `vendor/postmill/**`, and `next lint` only covers its default source directories, so none of it is linted or type-checked; I did not run OpenHiggsBolt's `npm run lint`/`typecheck`/build (config unchanged, tree not part of them). Repository size: the vendor commit adds 13.4 MB (compressed) to the object store; the working tree grows 60 MB to 84 MB.

## What is NOT verified

- Patches 0003, 0006, 0007, 0009, the brand layer, and therefore login, brand, agent tools and Bluesky on v2.0.0: nothing was rebased or run for them.
- The patched tree was never run in a browser, the frontend was not built (`next build` skipped as too expensive; only `tsc --noEmit` and vitest), no Playwright, no UI/UX or feature parity re-check (B4).
- The database delta (`services/postmill/db/**`) was done by another agent; the registry rig used `prisma db push` into a throwaway database, not our reviewed migrations, and no migration was applied anywhere.
- Inngest function bodies were never executed (no Inngest server); the sweep, purge and crash-recovery behaviour of the event-driven media job polling is covered by unit specs only. After a host crash, recovery passes inside the media sweep (stale `landing` jobs, post-completion notices, extra-artifact batches, Bulk Create rollback retries) wait for the next media job instead of running every minute.
- Idle wake-up was measured on a local process, not on Beam; whether Beam treats outbound Redis traffic from the RAG worker as activity is unknown. The RAG worker timers are documented, not gated.
- Calendar-share was checked on unknown tokens only (the guard and handler wiring); no real share was created or approved. The member-side `/calendar-share` routes answer 401 to a request with no session before the switch is checked.
- `post/import-published` events are still sent by upstream code on a social channel connect (only native Bluesky, after B2) and are dropped for lack of a registered function; not verified against a live Inngest server.
- Running the dev branch's Docker build was not attempted (it fails at the brand step by design).

## Slice B2a: patch 0003 (agent-tools hook) re-ported and running

Patch `services/postmill/patches/0003-smartvideo-agent-tools-hook.patch` (applies between `0002-...output` and `0004`, zero offset, fuzz and rejects; moved out of `pending-v2/`). Contract and design: `AGENT_TOOLS_HOOK.md`; runtime evidence: `evidence/v2-b2a/`.

- **Design**: still OFF by default (`SMARTVIDEO_AGENT_TOOLS_MODULE` unset returns `{}` and touches nothing; with the hook patch's files removed and the tree rebuilt, the booted introspection and the live `/mcp` tool list are identical to the patched tree with the hook off). With a module, the loader fails closed: every tool needs a declared policy (`read`/`write`/`paid` plus the RBAC permission it needs, registered through a new `registerExternalToolPolicy` seam in `tool-permissions.ts`), a publishing class (`publish`, `schedule`, ...) is rejected at load, tool id must equal name, `readOnlyHint` must agree with the class (it is what makes the comms gate park a call), name collisions throw, and a read-only role cannot satisfy a write tool. Hook tools run `checkAuth` and `requireToolPermission` first, then the firewall and the comms gate wrap them like every other tool: write tools are parked for upstream's approval (web card, chat YES/NO) and the role is re-checked on the confirmed run. Single approval: upstream's; our server-signed approval stays for publishing only (B2b). Over `/mcp` the scope contract applies (`mcp:posts:write` for writes, as for upstream's own write tools). `/media-mcp` is a separate package server and does not carry hook tools.
- **Run**: vitest in the patched tree, `smartvideo.hook.spec.ts` 31 tests and `load.tools.smartvideo.spec.ts` 5 tests (mutation-checked), whole `src/chat` area 67 files, 641 tests passed; `nest build` exit 0; booted `AppModule` against a throwaway Postgres 16 (migrations 0001 to 0003) and Redis with a MOCK module (39 tools instead of 37, `/mcp` 44 instead of 42 names; the three contract violations fail the load with the tool named); live `/mcp` over HTTP: privileged key reads and writes, read-only key reads and is refused the write; repo-level `node --test services/postmill/hook/test/hook-patch.test.mjs`.
- **Not verified / open**: the real SmartVideo tools module and composition root live in the host apps. `services/postmill/agent-tools`' `createSmartVideoToolBundle` does not yet return `policies` and includes `smartvideoPostmillPublish` (class `publish`), so the host must add policies and drop the publish tool before turning the hook on (see the "Known gap" in `AGENT_TOOLS_HOOK.md`). No browser, approval card, chat app, LLM or Inngest run; the parking of a hook write tool is proven with the real gate class and an in-memory Redis in vitest, not on the live server. Tracker status stays `unit-tested`.

## Slice B2b: patch 0009 (native Bluesky behind explicit-approval Publish Now) re-ported, with a security review

Patch `services/postmill/patches/0009-smartvideo-bluesky-native.patch` (moved out of `pending-v2/`; applies between 0008 and 0010 with zero offset, fuzz and rejects via `SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh`). Review: `BLUESKY_SECURITY_REVIEW.md` (findings, claims tied to tests and lines, open items). Runtime evidence: `evidence/v2-b2b/`.

- **Design on v2.0.0**: Bluesky is the only native social provider (code-level list, not configuration). It publishes only through `POST /smartvideo/publish/now` with a host-signed, single-use Ed25519 approval (Redis `SET NX`, fail closed). Every provider write (`post`, `comment`, `replyToComment`, `likeComment`, `deletePost`, `autoRepostPost`, `autoPlugPost`) calls `requireApprovedNativePublish` first, so no other route, tool, workflow or v2 path can reach a write. Agent traffic keeps v2's channel transport but only to approved Bluesky hosts, redirects refused, errors scrubbed of the request body; the connect form is handle + app password only (v2's own credentials route replaces the old connect handoff, which was removed with its frontend files).
- **Remote delete (decision)**: disabled for Bluesky. `PostDeletionService` reports it unsupported (409 `REMOTE_DELETE_UNSUPPORTED`), and the provider's `deletePost` fails closed; only the local delete is offered. Reason in the review, section 9.
- **Fixed in the review**: replay by re-encoding the Ed25519 signature (single-use id now hashes the signed bytes, signature must be canonical), app password retained in thrown transport errors, free-text `service` in v2's connect form, Redis offline-queue hang (bounded store, 503), v2 remote delete and reply/like/plug write paths. Key rotation (up to 4 keys per host app) and Ed25519 key-type pinning added; `deploy/preflight.mjs` accepts the list form.
- **Run**: vitest in the patched tree: Bluesky provider package 159, nestjs-libraries (smartvideo, manager, deletion) 468 (+25 skipped real-database specs), backend gate/RBAC/Inngest 228, i18n guard and provider specs 189, frontend 617; repo-level host-core 52, muapi 218, bridge 251, `node --test` deploy/brand/hook/broker. `nest build` exit 0. Live boot of the built backend against a throwaway Postgres 16 (migrations 0001 to 0003) and Redis: social providers = `social/bluesky@v1` only, `integrationSchema` lists only bluesky, publish route 401/403 without approval, wrong hash/org/person/expiry/signature refused, remote delete 409, 28/28 checks (`evidence/v2-b2b/live-run.txt`).
- **Tracker**: `PM-PROV-SOCIAL-bluesky` and `PM-PUB-02-bluesky` shared scope repointed to the new patch and lowered from `browser-verified` (a v1.6.0 run) to `unit-tested`: nothing was driven in a browser on v2.0.0.
- **Not verified / open**: no live Bluesky account (steps for the owner are in the review); no browser run of Add Channel, composer or the approval dialog on v2.0.0; the real-database specs were skipped (no test database configured); a Redis outage was seen to hold the request in the global throttler before our 503 (nothing published; the 503 is unit-tested); the approval binds media URLs, not media bytes (O1, Medium); other open items O2 to O7 are in the review.

## Slice B3a: patch 0006 (seamless Clerk login, no Postmill login page) re-ported, with a security review and a browser run

Patch `services/postmill/patches/0006-smartvideo-seamless-login.patch` (`git mv` out of `pending-v2/`, regenerated against the tree of the active patches; sorts between 0005 and 0007/0008). Result of `SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh` on a fresh vendor copy with the whole current set including 0007 and 0011: exit 0, no reject, fuzz or offset line (`patch -F0`). One context adjustment: the SSO helpers in `apps/frontend/src/proxy.ts` sit inside the function, below the 0007 hunk, so 0007 keeps zero offset (0007 itself is untouched). Review: `SSO_SECURITY_REVIEW.md`. Evidence: `evidence/v2-b3a/`.

- **Design**: provisioning runs server-side in `AuthService.checkExists` (GENERIC only, `SMARTVIDEO_SSO=1`) through v2.0.0's single-use login ticket; the user is keyed by (host app, Clerk user id), never by email; one organization per user, `owner` of its own org, never super admin, created with `setupCompletedAt` (no wizard); `emailVerified` from the broker (the host verified the Clerk e-mail); absolute 8 h session cap with no extension; native auth routes 404; `/sso/logout` revokes (Postmill `/user/logout`) and returns to the host; broker replay stores use Redis and fail closed; `iat` more than 30 s in the future is refused.
- **Tests**: vitest in the patched tree: backend auth 4 files 361 passed, libs 2 files 109, generic provider adapter 14, frontend 12 files 148 (the 0006 specs are added by the patch); repo `node --test` broker 21, deploy 19 (seamless-login row now reads `patches/0006`), brand 13; repo vitest bridge 251, muapi 218.
- **Live run** (built Nest backend and built Next frontend, real broker with Redis replay store, local Postgres 16 with migrations 0001-0003, Chromium via Playwright, fake host using remix's real `postmill-session` handler, no Clerk): zero-click arrival (first time, returning, top-level redirect), no login page, wizard or company prompt; expired, replayed, tampered, wrong-audience, wrong-key, unknown-issuer, no-jti, alg-none assertions refused; Redis down refuses a valid assertion; 16 native routes checked (404 except GENERIC/can-register/refresh); logout revokes all sessions and old cookies then give 401; two host apps with the same email give separate users; unpaid, unverified and signed-out customers get no URL and no user; session expiry and no resurrection once the 10 minute broker cookie is gone.
- **Tracker**: `PM-SV-seamless-login` repointed to patch 0006 and the new evidence; shared and remix `browser-verified` (on v2.0.0, simulated Clerk), ohb `integration-tested` (the OpenHiggsBolt `postmill-session` handler was not driven).
- **Open** (all in the review with severity): no push revocation on entitlement loss, host sign-out or deleted Clerk user (bounded by the 8 h cap); constant `aud` (per-deployment keys required); no rate limit on the broker (add nginx `limit_req`); Clerk organization mapping not built; `ALLOWED_ORIGINS` unset defaults to `*` on the host function; OHB handler not driven; real Clerk and a deployed Postmill not verified. Deploy needs `SMARTVIDEO_FRAME_ANCESTORS` at frontend build time and `SMARTVIDEO_SSO=1` on backend and frontend.
- **Files outside the patch**: `broker/src/{identity,pages,server,tokens}.mjs`, new `broker/src/replay-redis.mjs`, broker tests (21), `deploy/env.example`, `deploy/test/deploy.test.mjs`.

## Slice B3b: SmartSocial brand (0007 + brand script) re-ported, planning labels (0011), brand audit

- **Patches**: `0007-smartvideo-smartsocial-brand.patch` (`git mv` out of `pending-v2/`, regenerated against the tree of the active patches; the dropped part is the `(preview)/p/[id]` page, which v2.0.0 no longer has) and the new `0011-smartvideo-planning-labels.patch`. A fresh vendor copy takes all patches and the brand script with `patch -F0` and zero offset, fuzz or reject messages. One context fix outside the two patches: the vitest hunk header of `0008-smartvideo-channel-sync.patch` moved from line 203 to 206 because 0007 adds three lines earlier in `vitest.config.ts` (no content change).
- **Brand script**: `apply-brand.mjs` no longer needs `setup_intro_2`. `RENAMED_KEYS` is 69 keys, 39 English entries stay on purpose in `LEFT_AS_POSTMILL` with a reason each, and the build now fails on any unlisted Postmill English or translated catalog entry. Run: 9 icon files, 18 route files, 1092 strings, 63 inline defaults renamed.
- **Audit**: `docs/postmill/BRAND_AUDIT_V2.md` lists every remaining user-visible Postmill with file:line, decision and reason (39 catalog entries, 42 frontend source lines, backend emails, subjects, OpenAPI, links, meta tags; there is no PWA manifest). Open owner decisions: terms, privacy, support address and docs links still point at upstream; backend emails and notification subjects are not renamed.
- **Planning labels (0011)**: 53 English keys and inline defaults, same text in all 16 locales, plus spec updates. No behaviour change, model prompt text untouched, no UI string shared with a prompt found.
- **Tests**: frontend vitest on the patched tree 935 files, 9065 tests passed; brand node tests 13 passed; `nest build` and `tsc --noEmit` (frontend) clean; `libraries/nestjs-libraries` `src/ai/defaults` 13 of 14 files pass, the failing `i18n-guard.spec.ts` names the five `smartvideo_sso_*` keys used by patch 0006's sign-in component (no en entry), which is the login slice's to fix.
- **Browser run** (built backend and frontend, local Postgres 16 and Redis): screenshots in `docs/postmill/evidence/v2-b3b/` (login, register, setup wizard, dashboard, calendar, composer for both host brands, settings, autopost tab, agent page without AI key) and curl of the head tags. UI parity harness not re-run: deferred to slice 4.
- **Tracker**: `PM-SV-smartsocial-brand` repointed to 0007 and the new evidence (browser-verified on v2.0.0 for what was screenshotted; broker iframe path, light mode and mobile not re-run), new `PM-SV-planning-labels`.
- **Open**: composer Repeat label wraps in the bottom bar; "Plan for now" also labels the native Bluesky approval path; pause-all, `repeats_every_n_days*` and FAQ strings keep upstream scheduling wording; the PARTIAL banner and `SMARTVIDEO_SKIP_BRAND` stay for the lead to remove.

## Integration after slices B1 to B3 (lead)

- **Complete patch set:** 0001 to 0012 plus the brand script now apply to a fresh copy of pristine v2.0.0 with zero rejects, fuzz or offsets; `patches/pending-v2/` is empty. The PARTIAL banner is removed from `apply-patches.sh`, the patches README and `UPSTREAM_UPDATE_GUIDE.md`. `SMARTVIDEO_SKIP_BRAND=1` stays as an investigation switch.
- **Defect found at integration and fixed:** the sign-in screen of patch 0006 uses five `smartvideo_sso_*` strings that had no English catalog entry, so upstream's `i18n-guard.spec.ts` failed on the combined tree. New `0012-smartvideo-sso-i18n.patch` adds them to all 16 catalogs. Re-run on the fully patched, branded tree: `i18n-guard.spec.ts` and `languages.sync.spec.ts`, 15 of 15 pass.
- **Still not done:** the full set has not been built and run as one service (each slice was built with the patches it needed), UI parity and feature parity against v2.0.0 are not re-run (slice 4), nothing is deployed, and the open items listed in the B2b, B3a and B3b sections stand.


## Slice 4a: feature, function and agent-logic parity on v2.0.0 (full patched service)

- **First run of the complete set as one service.** Patches 0001 to 0012 + brand applied to a copy of pristine v2.0.0; both trees built (nest build, next build) and run on local Postgres 16 and Redis. Report: [FEATURE_PARITY_REPORT_V2.md](FEATURE_PARITY_REPORT_V2.md); evidence `evidence/feature-parity-v2/`; tracker entry `PM-SV-feature-parity-v2` (integration-tested).
- **Result: no UNEXPECTED difference.** Agent graph, 37 tools, policy table, `/mcp` (42) and `/media-mcp` (66) identical apart from the `integrationSchema` provider text; routes 727 unique, 0 removed, 3 added; Inngest 76 / 29 / 22; providers 193 / 149 (social 45 / 1); live probe 679 routes (status and shape differences all on the allow-list); vitest 22,248 vs 22,594 tests, 0 pass/fail divergences (2 shared failures are `FRONTEND_URL`-dependent, 203/203 with it unset).
- **Combined-service smoke passes:** SSO arrival to dashboard, approval gate refuses, calendar share and native login 404, public API key works, Bluesky "now" stays QUEUE.
- **Idle (10 min):** 0.4 percent of one core, 0 outbound connects, 0 database writes, but about 35 Redis commands per minute from the RAG worker (same on upstream). Not tested on Beam.
- **Findings (not fixed):** `SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS` is a constant, not an env var; shipped `openapi.yml` still lacks the 3 `/smartvideo` operations; MCP `serverInfo` still "Postmill MCP"; `/public/v1/integrations` lists integrations of unregistered providers.
- **Still not done:** UI parity and frontend vitest on v2.0.0 (next slice, built frontends are left under the scratch `v2parity/` with `START.md`), live Bluesky / Clerk / Inngest, Beam.

## Slice 4b: UI / UX parity on v2.0.0 (real browser)

- **Report**: [UI_PARITY_REPORT_V2.md](UI_PARITY_REPORT_V2.md) (history: [UI_PARITY_REPORT.md](UI_PARITY_REPORT.md)); evidence `docs/postmill/evidence/ui-parity-v2/`.
- **Run**: pristine v2.0.0 and the patched, branded tree, each with its own backend and scratch Postgres 16 DB and the same fixtures, driven in Chromium 158: 455 states per tree (294 routes, 24 seeded, 137 interactions; desktop 1440 and mobile 390, dark and light subsets), 444 rendered on both, 11 not rendered on either. Sign-in panel: 16 locales x 3 viewports x 4 states (192) on the SSO build with a mocked backend call.
- **Result**: 399 states differ only by allow-list items, 16 identical, 29 UNEXPECTED. Four findings, none fixed here: **U1** `GET /copilot/list` 500 on patched (Mastra v2 creates about 45 tables in `public`, migrations 0001-0003 cover 6, the runtime role cannot create) so the agent thread list is empty; **U2** "Share with client" button still shown while 0010 disables the feature; **U3** composer "Repeat (planning only): Never" wraps to 3 lines at 1440 (upstream 2), recommended label "Repeat: Never" or "Repeat*: Never"; **U4** SSO panel strings are English in every locale (RTL punctuation visible in ar). Axe: one extra `region` node on the non-SSO login page, otherwise identical. Remaining "Postmill" text is all on the brand audit's left list.
- **Not verified**: real Clerk, providers, LLM (tool-approval card), payments, large data, Firefox/WebKit/iOS.
- **Tracker**: new `PM-SV-ui-parity-v2` (browser-verified, with the findings in its note).
