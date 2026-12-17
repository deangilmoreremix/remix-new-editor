# AG-01: the original `integrationList` agent tool lists the customer's MuAPI-connected accounts

Requirement `PM-AG-01-muapi-channels` (`docs/postmill/tracker.overrides.json`). This file is identical in both repositories.

## What was built (short)
The Postmill backend cannot call MuAPI with the customer's key (the key is BYOK and lives in the customer's browser; remix never stores it
server-side). So the customer's browser reads the accounts and the Postmill backend keeps a copy in the ORIGINAL `Integration` table, where the
unmodified upstream tool (`libraries/nestjs-libraries/src/chat/tools/integration.list.tool.ts`) already looks.

1. Host page (`/social`, the page that frames Postmill) reads `GET social/ext/accounts?external_user_id=<Clerk id>` with the customer's own key
   (`src/lib/postmill/channelDiscovery.ts` in both repos; remix through the `muapi-proxy` edge function, OHB through its same-origin `/api/v1` route).
   No key saved = `no_key`, no network call.
2. The existing postMessage bridge carries ids, platforms, names and a usable flag to the Postmill frontend (`channels.request` / `channels.snapshot`;
   tokenless, origin allow-list + envelope + replay checks as for the other messages; 6 requests a minute per origin; no key can appear in a message).
3. The Postmill frontend (patch 0008, `smartvideo-channel-sync.tsx`, only when `SMARTVIDEO_SSO=1`) posts `{status, accounts}` to its own backend
   `POST /smartvideo/channels/sync` (own session, same origin, CSRF header), once per page load, at most once per 5 minutes per browser, never blocking
   rendering; a manual refresh event (`postmill:smartvideo-channel-refresh`, at most once per 30 seconds) is available.
4. The backend (`SmartVideoChannelsController` -> `SmartVideoChannelsService` -> `SmartVideoChannelsRepository`) upserts `muapi-<platform>` Integration
   rows for the caller's organisation only (organisation comes from the session, never the body), with a deterministic id, a placeholder token that is not a
   credential, soft-deletes rows MuAPI no longer reports, and only on `ok` / `empty`. `no_key`, `unauthorized`, `rate_limited`, `provider_error` never delete.
   Permission: `channels:create` (owner, admin, editor). Audit: existing `AuditLog` table (no new table, no migration).

Tool output is unchanged (`count`, `id`, `name`, `picture`, `platform`, `disabled`, `display`, `type`). `platform` reads `muapi-youtube`, `muapi-instagram`, ...
(that is the provider identifier). Row id = `ss` + first 30 hex characters of sha256(`smartvideo-channel|<orgId>|<hostApp>|<MuAPI account id>`).

## What was run, and what it proves
| Check | Result | Kind |
|---|---|---|
| Shared adapter: `services/postmill/muapi/test/channels.test.ts`, `channelsPatch.test.ts` | 31 tests pass (several accounts, empty, no key with no network call, 401, 429, 5xx, network error, disconnected account, unknown platform ignored, deterministic ids, redaction, snapshot shape) | fake transport (STUB) |
| Bridge: `services/postmill/bridge/test/channels.test.ts`, `channelSyncPatch.test.ts` | 32 tests pass (origin rejection, malformed snapshot rejected, throttle, replay, rate limit) | in-memory windows (STUB) |
| Backend specs inside patch 0008, nearby upstream specs | `libraries/nestjs-libraries`: 464 files / 8419 tests pass (2 files skipped without the real-DB URL); `apps/backend`: 112 files / 1306 tests pass; the 36 sync specs are in `backend-specs-sync-and-realdb.txt` | stub DB for 19, REAL Postgres for 17 |
| Real agent tool through the real registry on a real database | 17 tests (`smartvideo-channels.realdb.spec.ts`): real `PrismaService` as the restricted `postmill_runtime` role, real `IntegrationService`, `IntegrationListTool`, `LoadToolsService`; multiple accounts, count, platform, name, stable ids across two syncs, rename keeps id, empty, no_key / unauthorized / rate_limited / provider_error keep rows, cross-customer isolation, both hosts (`smartvid` / `go` prefixes), upstream-created channels untouched, wrong or missing organisation context | REAL Postgres 16 (local, throwaway), upstream Prisma client |
| HTTP level | `smartvideo-channels.controller.spec.ts` 12 tests: real Nest app, real `ValidationPipe`, real RBAC guard; viewer/member 403, no session or non-member 403, `organizationId` in the body 400, oversize 400, non-muapi platform 400, GET not served | stub DB |
| Real backend process, real Postgres, header auth | `risk-probe-endpoints.txt`: sync 200; viewer 403; failure statuses keep all rows; `ok` with fewer accounts removes the others; `empty` removes all; 23 GET endpoints and the per-row endpoints answer with no 5xx while synced rows exist | REAL backend build, REAL Postgres, forged throwaway JWT instead of SSO |
| ORIGINAL tool through the real backend's MCP entry | `integrationList-through-mcp.txt`: three organisations (two `smartvid`, one `go`) each see only their own rows, with the expected ids/platform/name/disabled | REAL backend, REAL Postgres, throwaway API keys |
| Real browser (Chromium, Playwright) against the real built Postmill frontend + backend | `browser-run.txt`, `screenshots/`: host page asked exactly once across 5 page loads; exactly one POST with the CSRF header and body keys `accounts`, `status`; rows land only in the right organisation; `/agents`, `/dashboard`, `/posts`, `/launches`, `/settings` render with synced rows present (no error boundary, no page or console errors); `no_key` keeps rows; a top-level (not embedded) page sends nothing; an origin not on the allow-list is never answered; the `go` host syncs into the `go` organisation only | REAL browser, REAL build; SIMULATED host page (a local page answering the bridge), forged JWT cookie instead of the broker SSO, popup/opener instead of an iframe |
| `tsc --noEmit` on the patched copy | `apps/backend` (`tsconfig.build.json`) clean; `apps/frontend` clean; no error mentions a smartvideo file in the full backend `tsconfig.json` (that config has 70+ older spec type errors unrelated to this change) | real |
| Host code (stub fetch, labelled) | remix `src/test/postmillChannelDiscovery.test.ts` 15, `PostmillBulkBridgeHost.test.tsx` and `postmillHostEngine.test.ts` extended; OHB `tests/postmill-channel-discovery.vitest.test.ts` 15, `PostmillBulkBridgeHost.test.tsx` and `postmillBatchBridge.test.ts` extended | STUB fetch |

## The unregistered-provider risk (task item 3)
Patch 0001 leaves no social provider registered, so every Integration row is already an "unregistered provider" row; `muapi-<platform>` is not new in kind.
Findings (read from the patched source, then exercised against the real backend with synced rows present):
- `IntegrationManager.getSocialIntegrationUnchecked` returns `undefined` for an unknown identifier. Its callers handle that: token refresh (`refresh.integration.service.ts`,
  `integration.service.ts` `refreshTokens`) skips the row, analytics (`analytics.activity.ts`, `integration.service.ts` analytics) returns empty, comments/chat tools skip.
  Synced rows have `tokenExpiration` null, so `needsToBeRefreshed` never selects them.
- `getSocialIntegration` (checked) throws `NotFoundException("Unknown integration: muapi-youtube")`, which the API answers as a clean 404 (nickname, plugs, preferences,
  `posts.service` create/update with that integration). Nothing can publish through it; that is the intended behaviour.
- `/integrations/list` (calendar/composer channel list) filters out providers it cannot resolve: it returned 0 integrations for an organisation with 3 synced rows and did not error.
  So the synced channels are visible to the agent tools and not offered as publish destinations in the calendar.
- Probed with synced rows present: `/user/self`, `/integrations`, `/integrations/plug/list`, `/posts/tags`, `/dashboard/summary`, `/settings/team`, `/notifications`, `/user/organizations`,
  `/sets`, `/signatures`, `/brands`, `/autopost`, `/campaigns`, per-row settings/time/enable/disable/plugs: no 5xx. 400/404 answers are wrong-parameter or non-existent routes.
- One pre-existing upstream behaviour, not caused by this change: `POST /integrations/<id>/nickname` for an id that is not in the caller's organisation (or does not exist) answers 500 "Invalid integration"; no write happens.
- No provider was registered and no publish workflow was added, so no code change was needed for this risk. Not exercised: the Inngest analytics and refresh sweeps were not run (Inngest is not part of the rig); they were read, see above.

## NOT verified (stated plainly)
- **Not live-verified.** No MuAPI key exists in the environment (no env var with a MuAPI name), so no discovery was run against the real MuAPI. The response shape of `GET social/ext/accounts` is the shape the existing adapter (`services/postmill/muapi/src/publish/accounts.ts`) already assumed; no new live evidence for it exists.
- Real Clerk, the real broker SSO, the real host pages (`/social` in remix and OHB), the iframe path (the rig frontend was built without `SMARTVIDEO_FRAME_ANCESTORS`), the remix `muapi-proxy` edge function and OHB's `/api/v1` route were not run for this feature.
- The agent was not run with an AI key: the Agents page shows "AI is not configured" in the screenshots; the tool was called through the MCP entry, not through the chat UI.
- The list is CLIENT-ASSERTED: the Postmill backend trusts what the signed-in customer's browser reports MuAPI returned. A customer can make their own organisation's channel list say anything; it only ever affects that organisation's agent. Nothing publishes from it.
- The list is as fresh as the last sync: one per page load, at most one per 5 minutes per browser. A customer who connects an account in the host app sees it in the agent after the next page load (or refresh event); one who disconnects keeps it until then.
- remix cannot discover server-side (it never stores the MuAPI key); OHB stores an encrypted key server-side but this design does not use it.
- A customer may disable a synced channel inside Postmill; the next sync restores the MuAPI-derived `disabled` flag.
- A web page that is not embedded in a SmartVideo host never syncs (no request is sent), so a direct visit to the Postmill origin shows the last synced list.
- Full `npm run lint` / `next build` were not run for the host apps (only targeted eslint / `next lint --file` and `tsc`).

## Local rig
Postgres 16 (database with the Postmill schema from `services/postmill/db/migrations`, a restricted runtime role), Redis, the patched backend (`nest build`) and the
patched frontend (`next build`) built from a fresh copy of `vendor/postmill` + `services/postmill/apply-patches.sh`; a local Playwright Chromium; throwaway secrets that exist only in the scratch rig and are not committed.
