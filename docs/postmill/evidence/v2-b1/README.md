# Upstream v2.0.0 move, slice B1: runtime evidence

Report: `docs/postmill/V2_MOVE_STATUS.md`. Identical folder in remix-new-editor and OpenHiggsBolt. Rig: fresh copy of `vendor/postmill` (v2.0.0), `SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh`, `pnpm install --frozen-lockfile`, `prisma generate`, `nest build` (8 GB heap), a throwaway local Postgres 16 and Redis. No production database, no Netlify, no deploy, no secrets (the `.env` is a local throwaway).

- `scripts/registry-check.cjs <tree> <label> <out.json>`: boots the built `AppModule` without a listener and lists the Inngest function registry (id and triggers, from `getConfig`), the provider registry and the calendar-share routes. Nothing is executed. Needs the tree's `.env` and `node --experimental-require-module`.
- `data/registry-unset.json` (no `SMARTVIDEO_SCALE_TO_ZERO`): 29 functions. `data/registry-deploy.json` (`SMARTVIDEO_SCALE_TO_ZERO=1`, our deployment): 22 functions, 3 crons. `data/registry-deploy-calshare.json`: same with `SMARTVIDEO_CALENDAR_SHARE=1`.
- `data/idle-measurement.txt`: CPU, Postgres, sockets and Redis commands of the running backend while idle.

## What the registry shows (runtime, not source reading)

Upstream v2.0.0 builds 76 functions (`createAllFunctions` on the built tree, activities stubbed: 43 `post-publish-<queue>`, `autopost-process`, `missing-post-finder`, `post-import-published`, `payments-renewal-reminders` and the 29 below; v1.6.0 built 74). With our env, **registered**:

- unset: 29 ids (all on the allow-list). None of `post-publish-*`, `autopost-process`, `missing-post-finder`, `post-import-published`, `payments-renewal-reminders`.
- `SMARTVIDEO_SCALE_TO_ZERO=1`: 22 ids. Removed on top: `agent-digest`, `analytics-collection`, `comments-collection`, `comms-matrix-sync`, `digest-email-daily`, `digest-email-weekly`, `payments-expire-canceled`. `media-jobs-poll` trigger is the event `media/sweep` (not a cron); `org-portability-expiry` is `45 3 * * *` (was hourly `17 * * * *`).
- The only cron triggers left: `campaign-tag-purge` (`TZ=UTC 0 3 * * *`), `org-portability-expiry` (`45 3 * * *`), `retention-purge` (`TZ=UTC 30 3 * * *`): three daily purges, 3 wake-ups a day, all in the 03:00 to 04:00 UTC window. Every other trigger is an event sent when work exists.
- Provider registry: 148 providers, **0 social** (the allow-list `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` is empty; Bluesky returns with 0009 in B2).
- Calendar sharing: 9 routes are registered in both modes (the code is in the build); with the switch off a live request to `GET|POST /public/calendar-share/...` returned 404 `{"message":"Not Found"}`; with `SMARTVIDEO_CALENDAR_SHARE=1` the same requests reach the handlers (400 invalid dates; 404 "Calendar preview unavailable" for an unknown token). The member-side `/calendar-share` routes answer 401 to a request without a session before the switch is consulted (auth runs first); a signed-in member gets the guard's 404.

## Every timer and listener that can run while idle (code reading of the built tree plus the measurement)

| Source | Where | Trigger | Wakes a sleeping host? | Handling |
|---|---|---|---|---|
| Inngest crons | `apps/backend/src/inngest/functions/*` | Inngest calls the host's `/api/inngest` | **Yes**, one HTTP call each | After 0001 + 0005 only 3 daily purges remain (list above); `payments-renewal-reminders` (new daily cron) is not registered at all (0001), even without the variable |
| Inngest event functions | same | an event sent when work is created | Only when a user or job creates work | `post-import-published` not registered (0001); `media/sweep` is sent from `createMediaJob`, `createMediaJobIdempotently` and `createMediaJobWithinVideoExportLimit` (0005; v2.0.0 added the last two) |
| RAG worker heartbeat (10 s), orphan recovery (60 s), BRPOPLPUSH loop (5 s) | `libraries/nestjs-libraries/src/ai/governance/rag.service.ts` (`onModuleInit`) | in-process timers, started at boot | **No**: they run only in an awake process and are outbound to Redis | **Documented, not gated.** Measured about 35 Redis commands a minute and about 1 percent of a core while idle (`data/idle-measurement.txt`). Gating them would change crash-recovery semantics of upstream's index queue; they are `unref`'d |
| `@Cron('0 3 * * *')` session cleanup | `apps/backend/src/services/session-cleanup.service.ts` (Nest schedule) | in-process, daily 03:00 | No (runs only if the process happens to be awake) | Documented. Existed before |
| Collaboration gateway re-authorization timer | `apps/backend/src/services/collaboration/collaboration.gateway.ts` | `setInterval` 60 s **per connected design WebSocket** | No: exists only while a member has a design open | Documented (active session, not idle) |
| `/media-mcp` loopback listener | `libraries/nestjs-libraries/src/chat/start.mcp.ts`, `media-mcp.ts` | `MCPServer.start()` on `127.0.0.1:<ephemeral port>` at boot | No: loopback only, not reachable from outside; the pinned package starts one cleanup timer in-process | Documented, not gated (it is a v2.0.0 feature; removing it would be a parity loss) |
| Add-on lock renewal | `payments.service.ts` | `setInterval` only during an add-on update request | No | Documented |
| Job heartbeats / lease renewals | `notification-digest.service.ts`, `org-portability.service.ts`, `design-bulk-create.service.ts` | `setInterval` only while that job runs | No | Documented |
| Parent-process guard | `apps/backend/src/services/parent-process-guard.ts` | `setInterval`, `unref`'d, only checks `process.ppid` | No | Documented |

Known limitation of the event-driven media sweep (also true at v1.6.0, but v2.0.0 added more recovery work to the same sweep): `processPendingMediaJobs` also reclaims stale `landing` jobs, delivers post-completion notices for completed jobs, resumes extra-artifact batches and retries failed Bulk Create rollbacks. With the minutely cron gone those passes run when a sweep runs (started by creating a media job; a run continues while any job is `pending` or `processing`), not on a clock. After a host crash, a stranded completed job or `landing` row waits for the next media job. The daily purge window does not run them.
