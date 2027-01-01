# Final service verification (PORT-FIX-10 part B)

Scope: the **patched Postmill service** (`vendor/postmill` + `services/postmill/patches/0001..0131` + brand), checked two ways: (1) the same broad spec sets on an unpatched copy (baseline) and on the fully patched copy, and (2) the patched backend booted against a real local Postgres 16 and Redis and driven through real HTTP. Nothing was committed, pushed, deployed or applied to a real database, no network and no real key was used, and `vendor/postmill` was not edited. This file is identical in `remix-new-editor` and `OpenHiggsBolt`. Run files and the rig are in `evidence/final-service-verification/`.

## 1. Baseline versus patched

Method: a scratch copy of `vendor/postmill` ("baseline") and a second copy with `services/postmill/apply-patches.sh` ("patched": 131 patches plus brand; 0 reject, 0 fuzz, 0 offset, before and after every patch edit below). Same `node_modules`, real `class-validator` (no stubs), `vitest run --no-file-parallelism --testTimeout=60000`, run from each package directory.

| Suite | Baseline (files / tests / failed) | Patched, first run | Patched, after fixes |
|---|---|---|---|
| `libraries/nestjs-libraries` (whole package: smartvideo, chat, providers, integrations, posts, notifications, webhooks, autopost, organizations, ...) | 605 / 13533 / **1** | 673 / 15816 / 11 in 5 files | 673 / 15817 / **1** (the same file as baseline) |
| `apps/backend` | 190 / 2687 / **1** | 210 / 3022 / 10 in 4 files | 210 / 3022 / **1** (same file as baseline) |
| `apps/frontend` (whole package) | 927 / 8983 / 2501 | 960 / 9328 / 2551 | not rerun (see 1.3) |

### 1.1 Failing files and tests

| File | Baseline | Patched (first run) | Cause | Resolution |
|---|---|---|---|---|
| `ai/governance/agent-budget-0.2.0.spec.ts` | 1 fails | 1 fails | upstream; fails identically without our patches | pre-existing, not touched |
| `apps/backend/src/api/routes/template-store.controller.spec.ts` | 1 fails | 1 fails | upstream; reads a cwd-relative file (ENOENT) | pre-existing, not touched |
| `chat/tools/__tests__/integration.schedule.post.spec.ts` (our 0091 spec) | pass | 5 fail | **our regression**: 0091 made the schedule tool draft-only, the spec and the tool output shape did not agree | fixed in patch 0091: refusal returned as `{ output: { errors } }` (matches the tool output schema), mock gained `getSocialIntegrationUnchecked`, `now` expected refused with "drafts only", test 4.2d rewritten (a disabled or refresh-needed channel is still stored, as a draft) |
| `api/routes/billing-cap-access.spec.ts` | pass | 1 fails | **our regression**: 0091 refuses public `status: schedule` with 403 `draft_only` before any cap is read; spec still expected 402 | fixed in patch 0091 (spec hunk) |
| `chat/__evals__/routing.eval.ts` (2 tests: supervisor routing, flat-agent tool list) | pass | 2 fail | **our regression**: 0091 reworded the `reschedulePost` description so it no longer contained "reschedule" | fixed in patch 0091: description starts "Reschedule a post that is not published: move its planning date" |
| `chat/load.tools.service.spec.ts` (2 tests) | pass | 2 fail | patch 0003/0050 makes `loadTools` also ask the module ref for the optional agent-port service, so the spec's "called once / twice" count was off | fixed in patch 0101 (spec counts tool-class lookups only) |
| `database/prisma/posts/post-deletion.native-delete.spec.ts` | n/a (new file) | 1 fails | our spec (0073) expected an imported post to be hidden, upstream (and the code) refuses it outright as read-only | fixed in patch 0073: spec expects the refusal |
| `apps/backend/src/smartvideo-native-gate.spec.ts` (6 tests) | n/a (new file) | 6 fail | our source-scan gate spec had allow-lists that predate 0071/0072/0073/0080. Checked that each new caller is protected (see below), then listed them with reasons | fixed in patch 0080 (spec hunk) |
| `services/auth/auth.service.spec.ts` (2 SSO tests) | pass | 2 fail | **our regression**: 0110 made the broker's synthetic SSO address count as a placeholder, so `isProviderVerifiedEmail` turned false and a first-time SSO customer was created with `emailVerified: false` | fixed in patch 0110: the host-verified synthetic address counts as verified (it is still never mailed); new spec cases added |

Gate spec, what was checked before widening the allow-lists: `nativeThread.ts` is the thread helper of the approved publish service (imported only by `smartvideo-native-publish.service.ts`, runs inside its approved context); `smartvideo-native-delete.service.ts` runs `runWithApprovedNativePublish` for the approved remote delete (0073); `smartvideo-import.service.ts` is the customer-clicked import (0080). The Bluesky `agent.post` in `replyToComment` is protected by `requireApprovedNativeAction` (0071, bound to the approved comment and text), so the assertion now accepts either gate function; the comments service call now has a third argument (the approved target and text) so the regex accepts it. No gate was removed.

The earlier agents' "14 pre-existing failures" were not all pre-existing: against a real baseline only **2** are upstream (agent-budget, template-store). `truncateContent` (x5) did not fail in either run here (the earlier failures came from the earlier environment), `load.tools.service` x2, supervisor routing, the flat-agent list, the three 0091 specs and the two schedule-cap specs were our regressions and are fixed. The 0091 behaviour (automated paths store drafts only) is unchanged.

### 1.2 Patched backend after fixes

Full rerun of `apps/backend` on the fixed patched tree: 210 files, 3022 tests, 3021 passed, **1 failed**: `template-store.controller.spec.ts`, the same upstream failure as the baseline (cwd-relative file read). The libraries rerun above is a full rerun of the same 673 files (15817 tests: 15777 passed, 39 skipped, 1 failed = agent-budget, as on the baseline).

### 1.3 Frontend

The frontend suite cannot give a clean signal in this environment. The hoisted `node_modules` contains two copies of React (`node_modules/react` and `node_modules/node_modules/react`), so about 2500 tests fail on the baseline with `TypeError: Cannot read properties of null (reading 'useContext' | 'useRef' | 'useCallback' ...)`, before any of our code runs. Baseline: 927 files, 8983 tests, 6482 passed, 2501 failed (281 files). Patched: 960 files, 9328 tests, 6777 passed, 2551 failed (289 files). Of the 2551, 2491 also fail on the baseline; 5 fail only on the baseline; **55 fail only in the patched run, and every one of them is the same React null-dispatcher error** (spec files for UI we added or changed: autopost, native publish, native delete, URL selector, webhook delivery status, comms tab, storage tab, new-modal, delete-post modal, telegram provider, account and user pages). A `resolve.dedupe` or alias attempt did not remove the duplicate. So these 55 are classified as environment, not regressions, but they are **not proven** green here. The sibling Part A agent owns the host-app lint/build/tests; a frontend run in a clean install is listed under NOT RUN.

## 2. End to end against a real database

Rig (all local, under a scratch directory, deleted afterwards): throwaway Postgres 16 cluster (port 5733, database `pf10b`, schema `postmill`, pgvector in schema `extensions`, roles `postmill_migrator` and `postmill_runtime` with random passwords); migrations `0001` to `0006` applied in order as the migrator (157 tables); local `redis-server` (port 7390); the backend built with `nest build` from the fully patched tree and started as the non-owner `postmill_runtime` role; a local identity broker (the shipped `services/postmill/broker/src/server.mjs`) behind a local TLS edge with a throwaway certificate; a local HTTPS stub for an RSS feed and a webhook receiver. Environment: `SMARTVIDEO_SSO=1`, `SMARTVIDEO_SCALE_TO_ZERO=1`, `SMARTVIDEO_MASTRA_SCHEMA=postmill`, `SMARTVIDEO_CALENDAR_SHARE=1`, `SMARTVIDEO_AI_PROVIDERS=openai`, `SMARTVIDEO_APPROVAL_PUBLIC_KEYS` (test Ed25519 keys), no AI key, `USE_INNGEST=false`. Files: `evidence/final-service-verification/rig/` (`env.sh` redacted, `start.sh`, `be.sh`, `broker.mjs`, `edge.mjs`, `dnsmap.mjs`, `e2e.mjs`, `lib.mjs`, `stub.mjs`, `enc.cjs`) and the full output `e2e-run.txt`.

Commands: `rig/start.sh` (redis, broker, backend, edge), then `NODE_EXTRA_CA_CERTS=run/cert.pem node --import dnsmap.mjs e2e.mjs`. Requests go to `https://social.smartvid.test:7601/api` (the edge). Cookie-authenticated writes send `x-csrf-token`. Secrets, tokens, keys and signatures are redacted in the output.

Result of the final run (after all fixes, backend rebuilt): **31 PASS, 0 FAIL, 1 INFO**.

| # | Requirement | Result | Evidence (status and excerpt) |
|---|---|---|---|
| E01 | Unauthorized without a session | PASS | `GET /user/self` 401, `POST /brands` 401 `{"statusCode":401,"error":"Unauthorized"}` |
| E02 | SSO handoff creates a session | PASS | handoff 302, link 200, authorize 302, exists 200 `{"login":true}`; cookies `auth`, `refresh_token`, `csrf_token`; `/user/self` 200 |
| E02b | Handoff signed by an unregistered key | PASS | 401 `{"error":"invalid_handoff","reason":"bad-signature"}` |
| E02c | Handoff without entitlement | PASS | 401 `reason: not-entitled` |
| E03 | Brand profile create, list, update, delete | PASS | 201, 200, 200, 200 |
| E03b | Cookie POST without CSRF header | PASS | 403 `Invalid or missing CSRF token` |
| E04 | Composer draft create via API | PASS | `POST /posts` type `draft` 201; DB row state `DRAFT` |
| E04b | Web composer `type: now` (person path) | INFO | 201; the post sits in `QUEUE` and nothing publishes: publish workflows are closed by patch 0001 and `USE_INNGEST` is off. The draft-only clamp applies to automated paths, not the signed-in person's composer |
| E05 | Draft-only clamp: public API `now` refused | PASS | 400 `{"code":"draft_only","message":"Type \"now\" is refused: this path saves drafts only ..."}` |
| E05c | Public API `schedule` stored as draft | PASS | 201, DB state `DRAFT` |
| E05d | Public API `draft` stored | PASS | 201 |
| E06 | Calendar share link create, read, revoke | PASS | PUT 200, public read 200, DELETE 200, read after revoke 404 |
| E07a | Invite link create (copyable, not e-mailed) | PASS | 201 `emailed:false`, listed in the ledger |
| E07b | Invite accepted by the invitee's own SSO session | PASS | membership row created, invite consumed |
| E07c | Used invite refused | PASS | `inviteError: invitation_already_used`, no new membership |
| E07d | Revoked invite refused | PASS | revoke 200, accept refused, no membership |
| E08 | Import preview for an unsupported provider | PASS | 409 `IMPORT_UNSUPPORTED` |
| E09 | Autopost generate without a customer AI key | PASS | source create 201, test 200 (2 feed items), generate 422 `ai_not_configured` (the real code name; no drafts created) |
| E10 | Agent endpoint without a key | PASS | `/copilot/agent` and `/copilot/chat` 422 `ai_key_missing` "Add your OpenAI key in Settings > AI." |
| E11a | Publish preview computes the content hash server side | PASS | 200 with `contentHash` |
| E11 | Native publish without approval | PASS | 403 `approval_missing` |
| E12a | Approval signed by an unregistered key | PASS | 403 `approval_signature_invalid` |
| E12b | Approval for different content | PASS | 403 `approval_content_mismatch` |
| E12c | Approval granted to a different person | PASS | 403 `approval_wrong_user` |
| E12d | Expired approval | PASS | 403 `approval_expired` |
| E12 | Valid approval with the test Ed25519 key | PASS | verification passes; then 502 `publish_failed` (placeholder channel token, no network). That is the expected end of the test: nothing was published |
| E13 | Webhook signature header | PASS | test ping delivered with `X-Postmill-Signature: sha256=<HMAC-SHA256(JWT_SECRET, raw body)>`, recomputed in the script |
| E13b | `draft.created` webhook fires for a public-API draft | PASS | delivery captured by the local stub |
| E13c | http or loopback webhook URL refused at create | PASS | 400 "Webhook URL must be a public HTTPS URL ..." |

Notes: the requirement said "422 ai_key_missing" for autopost; the actual code is `ai_not_configured` (422), the agent endpoints answer `ai_key_missing` (422). The e2e backend `dist` was built before the final `reschedulePost` description wording change (a text-only change in one tool description, covered by the routing eval).

## 3. Defects found by this run and fixed

Fixed in our patches (each regenerated so 0001..0131 applies with 0 reject, 0 fuzz, 0 offset; patch directories identical in both repos; hook-patch test 7 green):

| Patch | Defect | Effect before the fix |
|---|---|---|
| 0090 | AI result not typed (`TS2339`) | `nest build` exit 1 |
| 0110 | invite store loaded the Redis module through the alias `@postmill-ai/nestjs-libraries/redis/redis.service` in a dynamic `import()`, which the Nest build does not rewrite | every invite call answered 503 or 500 at runtime ("Cannot find module") |
| 0110 | `result.reason` on a union type (`TS2339`) | `nest build` exit 1 |
| 0110 | `isProviderVerifiedEmail` false for the SSO synthetic address | first-time SSO customers created unverified (2 failing specs) |
| 0120, 0121 | `import type { SmartVideoNoticeService }` erased the Nest injection token | backend did not boot: "Nest can't resolve dependencies of SmartVideoNativeDeleteService (index [4])" |
| 0121 | `webhook-sink.ts` `TS2322` | `nest build` exit 1 |
| 0091 | tool refusal shape did not match the output schema; `reschedulePost` wording; stale specs | model saw a schema error instead of the refusal; routing eval and 7 specs failed |
| 0073 | spec expected imported posts hidden, code refuses them | 1 failing spec |
| 0080 | gate spec allow-lists stale | 6 failing specs |
| 0101 | `load.tools.service.spec.ts` counted the optional port lookup | 2 failing specs |

The muapi tests that pin the file list of patches 0080 and 0091 (`muapi/test/importPatch.test.ts`, `draftOnlyPatch.test.ts`) were updated for the two spec files those patches now also touch (`smartvideo-native-gate.spec.ts`, `billing-cap-access.spec.ts`).

Fixed outside the patches (shared service files, mirrored to both repos):

| File | Defect |
|---|---|
| `services/postmill/db/migrations/0005_postmill_spend_ledger.sql` | `authorization` is a reserved word; migration 0005 had never run on a database and failed with a syntax error. The column is quoted in the table, its CHECK constraint and the `agent_generation_job` table. 0005 and 0006 now apply on a scratch database |
| `services/postmill/host-agent-tools/src/pgAgentStores.ts` and `test/entry.test.ts` | the three SQL statements use `"authorization"` (verified with PREPARE as the runtime role); host-agent-tools 63/63 |

Observed, not changed (upstream or cosmetic): the RAG service logs an ERROR "RAG is not enabled for this organization" on every post save; upstream `ai-designer-composer.service.ts` has an alias dynamic import of its own (not ours, not on a tested path); a draft without a date sent to publish answers a misleading 409 "being published right now" because `claimForPublish` requires `publishDate`.

## 4. Other suites (both repos)

| Suite | remix-new-editor | OpenHiggsBolt |
|---|---|---|
| muapi (`vitest`) | 35 files / 470 tests pass | 35 files / 470 tests pass |
| host-core | 13 files / 199 tests pass | 13 files / 199 tests pass |
| bridge | 15 files / 292 tests pass | 15 files / 292 tests pass |
| host-agent-tools | 63 / 63 | 63 / 63 |
| deploy (`node --test`) | 44 / 44 | 44 / 44 |
| agent-tools (`services/postmill/agent-tools`) | 342 / 342 | 342 / 342 |
| hook-patch (test 7 included) | 7 / 7 | 7 / 7 |
| db guard | 38 / 38 | 38 / 38 |
| broker | 21 / 21 | 21 / 21 |

## 5. NOT RUN (honest list)

- **Frontend and browser UI end to end**: the frontend was neither built nor booted; the Postmill UI was not driven. Frontend unit specs cannot be trusted in this environment (duplicate React, section 1.3); 55 patched-only failures are unproven rather than proven green.
- **Real providers**: no Bluesky, Telegram, X or other platform call, no real Clerk, Inngest, Beam, Supabase or Netlify. The publish path ends at the provider call with a placeholder token and no network (E12).
- **A real AI key**: autopost generate, the agent and chat succeeding with a model were not run (only the refusal without a key).
- **Inngest workflows**: `USE_INNGEST=false`; the closed publish workflows (patch 0001) were checked by behaviour (nothing published) and not with a workflow engine.
- **Clean install**: the `node_modules` came from an earlier hoisted install (not an install from the patched lockfile); `pnpm install --frozen-lockfile`, `prisma generate` and the audit were not run (no network). The Prisma client in `node_modules` matches the schema, which the patches do not change.
- **Real database**: migrations 0001 to 0006 were applied only to the throwaway cluster, which was deleted. Nothing was applied to Supabase or any real database; 0005 and 0006 remain unapproved for production.
- **Environment gaps seen in the suites**: `@langchain/google-genai`, `@uppy/locales`, native `bcrypt` and Redis are absent or stubbed in some specs; those specs behave the same on baseline and patched.
- **Load, scale-to-zero cold start timing and cost**: not measured here.
