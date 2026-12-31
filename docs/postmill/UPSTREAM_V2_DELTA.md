# Upstream v2.0.0 gap analysis (pin 21505377 -> v2.0.0)

> Written 2026-12-21. Read-only analysis. Nothing was built, no test suite was run, no database was contacted, no migration was applied. Scratch work was done outside the repositories and deleted. Machine-readable outputs are in `docs/postmill/evidence/upstream-v2-delta/` (same files in both repositories).
>
> Conventions: **[V]** = verified by running a command against the upstream clone (`/home/user/postmill-ai/postmill-app`, `origin/main` = `v2.0.0`) or against our patch files; **[J]** = judgement, estimate or inference. Upstream paths are relative to the upstream repository root; evidence paths are relative to `docs/postmill/evidence/upstream-v2-delta/`.

## 0. Summary (read this first)

| Question | Answer |
|---|---|
| How big is the move? | **[V]** 3,410 files changed, +605,668 / -47,362 (1,267 added, 2,126 modified, 17 deleted); 9,609 commits (`git diff 21505377..v2.0.0`, `name-status.txt`). About 1,591 of the files are tests (+365k lines) and 16 are locale JSON (+62k lines), so the production-code part is roughly half of the file count. |
| Do our patches carry forward? | **[V]** Applied in order with `patch -p1` to a pristine `git archive` of `v2.0.0`: **only 0001, 0002-pgvector and 0003 apply without a rejected hunk.** 7 of 10 patch files leave rejects: **46 rejected hunks in 19 files** (`patch-results/sequential-*.txt`, `rejects/`). The brand layer stops on one removed translation key (`setup_intro_2`). |
| Is the database baseline compatible? | **[V]** The v2.0.0 schema is **purely additive in terms of tables/columns/enums** (0 dropped models, 0 dropped enums, 0 dropped columns). It does **not** replay on our baseline: the already-applied baseline has no `_prisma_migrations` history, and 42 of the 96 new upstream migration files are rejected by `services/postmill/db/guard.mjs`. A **reviewed DDL-only incremental delta** is the safe route (section 2). |
| Does v2.0.0 conflict with our constraints? | **[V]** Yes, in several places, none of them fatal: two new always-scheduled/event workflows slip past our gates (`payments-renewal-reminders` cron, `post-import-published` event), the publish gate must be re-fitted around new write paths, our agent-tools hook (0003) would be **denied by upstream's new fail-closed permission policy**, and the public logged-out calendar-share routes have no off switch (section 4). |
| Recommendation | **[J]** Move, but as a planned project (about 2 to 3 engineer-weeks including verification), not a routine bump. Do the database delta first, then re-port patches in dependency order, and only then re-run the UI/feature parity checks. Staying on the pin is defensible for a while because publishing is ours, but it forfeits real security fixes (section 5). |

### Corrections to the brief (so nobody builds on wrong assumptions)

1. **[V]** The provider directory set is **identical**: `libraries/providers` has 168 entries at both the pin and v2.0.0 (`ls` of both trees). The "new provider dirs" named in the brief (azure, backblaze-b2, bluesky, ..., x) already existed at the pin; v2.0.0 changes files **inside** them (357 provider files, 45 of them added, almost all added files are specs; non-spec additions: `azure/src/v1/resource-name.ts`, `telegram/src/v1/update-reader.ts`, `kernel/src/domains/{meta-graph-errors,social-delete,social-legacy-comments}.ts`, `kernel/src/domains/social-dtos/bluesky.settings.dto.ts`, `kernel/src/redact.ts`).
2. **[V]** The Node 24 move had **already happened at the pin** (`package.json` engines `>=24.0.0 <25.0.0` at both ends, `Dockerfile` `node:24.19.0-bookworm-slim`). Only Jenkins changes 22 -> 24. Prisma stays 6.5.0 at both ends.
3. **[V]** The pin is not on a clean line with the `v1.6.0` tag: `git rev-list --count 21505377..v1.6.0` is 1297 and `v1.6.0..21505377` is 1; `git diff --shortstat 21505377 v1.6.0` is only 114 files (+137/-12,281), so for our purposes the pin and `v1.6.0` have nearly the same content. There is **no `v1.7.0` tag**; the release merge is commit `1c1e1ae1f` (2026-12-09).
4. **[V]** `v2.0.0` commit date is 2026-12-20 (`28dbf3bcc`), the CHANGELOG heading says 2026-12-17. The CHANGELOG says "ninety-five migrations since v1.6.0"; we count **96** new migration directories against the pin (`mig-new.txt`; the pin already contains 47 migrations, v2.0.0 has 143).

## 1. Feature delta catalogue

Source of counts: `name-status.txt` (3,410 rows), `area-numstat.txt`, `tools-numstat.txt`, `frontend-areas.txt`, upstream `CHANGELOG.md` at `v2.0.0` (sections 2.0.0 and 1.7.0).

### 1.1 Where the change is (files / added / removed lines)

| Area | Files | + | - |
|---|---:|---:|---:|
| `apps/frontend` | 1,420 | 183,988 | 16,178 |
| `libraries/nestjs-libraries` | 994 | 225,675 | 14,571 |
| `libraries/providers` | 357 | 47,612 | 4,151 |
| `apps/backend` | 249 | 40,070 | 2,379 |
| `docs` | 119 | 3,163 | 1,068 |
| `e2e` | 53 | 5,450 | 1,058 |
| `libraries/helpers` | 51 | 7,340 | 183 |
| `agents` (repo guides for coding agents, not runtime agents) | 34 | 3,825 | 538 |
| `tools` | 31 | 15,037 | 60 |
| `libraries/react-shared-libraries` (i18n) | 30 | 62,934 | 2,346 |
| `apps/commands` / `apps/extension` / `apps/sdk` | 18 / 11 / 6 | 1,322 / 181 / 472 | 17 / 14 / 101 |
| `.github` / `docker` / `Jenkins` | 13 / 6 / 2 | 643 / 236 / 18 | 345 / 15 / 4 |
| root files (`openapi.yml`, `pnpm-lock.yaml`, `Dockerfile`, `.env.example`, ...) | ~15 | | |

English translation file: **5,436 -> 9,144 keys** (`en/translation.json`), 16 locales at both ends. **[V]**

### 1.2 Agents and agent logic (runtime)

All under `libraries/nestjs-libraries/src/chat` (97 files, +9,745/-886 including specs). **[V]** unless marked.

| Item | What changed in v2.0.0 |
|---|---|
| Agent file set | Unchanged by name. Content changes only in `agents/media.agent.ts` (4 lines), `agents/ops.agent.ts` (2 lines), `agents/resolve-org-context.ts` (+57: unwraps MCP `authInfo` so the first model call has an org id), content-pipeline `brand-critic`/`copywriter`/`strategist` (7 lines each, per-stage `AbortSignal`) and `content-pipeline-conductor.service.ts` (+61: per-stage timeouts). Supervisor text lives in `load.tools.service.ts` (11 lines). |
| Instruction changes | The "ask the user to confirm before outward actions" rules are **replaced by server-side gating**: outward/destructive tools are parked by the server (approval card on the web, YES/NO in chat apps) and the model is told **not** to ask first and **not** to claim success (`load.tools.service.ts`, `ops.agent.ts`, `media.agent.ts`). Media agent: content-pack stock results must go through `uploadFromUrlTool` with `stockId/stockSource/stockType`, never the preview URL. Supervisor adds "call `manualPosting` to open the prefilled composer when the user wants to review first". |
| Permissions | **New `tools/tool-permissions.ts`** (166 lines): a `TOOL_PERMISSIONS` map giving every registered tool an RBAC resource/action plus a legacy `access` class; a tool with no entry **fails closed** (`requireToolPermission` throws "no permission policy registered for tool"). 20 tool files change only by swapping `requireRead/requireWrite` for `requireToolPermission(ctx, '<toolName>', input)` (verified one by one from the diffs). |
| Comms/UI gate | `tools/comms-confirmation.gate.ts` +490/-19: in a browser agent session (`ui=true`, mode `user`) **every non-`readOnlyHint` tool is parked for approval** except `commentReply` and `mediaStudioGenerate`; before parking it calls `requireToolPermission`, and again on execution. Fail-closed by design. `comms-action-summary.ts` +122 builds the full untruncated approval summary; `/copilot/confirmations/{id}` is the new approve route. |
| MCP scopes | **New `mcp-scopes.ts`** (75 lines): scopes `mcp:read`, `mcp:posts:write`, `mcp:admin`; org API keys get write only for system owner/admin roles (or role-less super-admin), everything else is capped to `mcp:read`; consent-time clamp to the approving user's current role. `start.mcp.ts` is rewritten (+713 lines changed). |
| Media MCP server | **New `media-mcp.ts` (367 lines) + `media-mcp-security.ts` (134)**: mounts the pinned `@reaatech/media-pipeline-mcp-server` on `/media-mcp`, run as a **loopback-only in-process listener on an ephemeral port** and reverse-proxied after Postmill auth/RBAC/rate-limit/audit; tenant header injected by the proxy; body cap `MEDIA_MCP_MAX_BODY_BYTES` (50 MB default); artifacts path `MEDIA_MCP_ARTIFACTS_PATH`. Mounted only when media is enabled. |
| Budget/guardrails | `ai/governance/budget.service.ts` +699 (in-flight USD reservations via new `AIBudgetReservation`, UTC windows), `media.service.ts` +1,735 (storage-cap 402 before provider call), `rag.service.ts` +1,864 (heartbeat + recovery timers for the RAG worker), `idempotency.*` (new body guard), `guardrail.service.ts`. `@reaatech/hybrid-rag*` 0.1 -> 2.0.1, `@reaatech/agent-budget-*` 0.1 -> 0.2. |
| Agent mesh (AI Designer) | `ai-designer/agent-mesh/*`: `@reaatech/agent-mesh-redis` 0.2 -> 0.3 moves Redis keys to a tenant/principal namespace with a one-time idempotent copy migration (`agent-mesh-store.migration.ts`, Redis only). The Postgres store (`AI_DESIGNER_MESH_STORE=postgres`) stays opt-in and runs its own DDL (`ensureSchema`) against a dedicated URL, same as at the pin. |

#### The 37 tool files (all modified)

The brief says 36; I count **37** `*.tool.ts` plus `integration.schedule.post.ts` in `chat/tools` (registry `tool.list.ts` names are identical at both ends). **[V]** All 37 change; lines are +/- from `tools-numstat.txt`.

| Tool file(s) | +/- | Behavioural change |
|---|---|---|
| `integration.schedule.post.ts` | 80/67 | Posts-per-month quota check **removed from the tool** (`_postsBudgetError`, SubscriptionService, dayjs); adds `_applyOutputGuardrails` so the gate can approve the exact guarded text; permission via `requireToolPermission`. |
| `generate.image.tool.ts` | 219/20 | Decodes inline `data:image` results locally (SSRF-safe fetch rejects data URLs), turns post-bill failures into a durable notice instead of a silent paid loss. |
| `upload.from.url.tool.ts` | 145/30 | New optional `stockId/stockSource/stockType/contentPack` args: licensed download minted by id, never the preview URL. |
| `run.generator.tool.ts` | 57/10 | Paid pictures filed to Files, persistent in-app notice and link returned; tolerates runs with no user. |
| `integration.trigger.tool.ts` | 50/17 | Channel VPN egress dispatcher around provider method calls and token refresh; credentials resolved from the channel's bound provider config. |
| `comments.reply.tool.ts` | 62/7 | Returns a normal "channel can't accept replies" result instead of a draft; does not re-guard text already guarded for a parked comms action. |
| `designer.design.tool.ts` | 30/11 | Preview persisted through `DesignPreviewService` (internal marker keeps it out of Files). |
| `stock.search.tool.ts` | 27/10 | Results carry `id/contentPack/stockType`; content-pack hits are previews only. |
| `media.studio.generate.tool.ts` | 25/10 | Storage-cap 402 surfaced as a model-readable error before billing. |
| `analytics.best-time.tool.ts`, `analytics.recommendations.tool.ts` | 20/4 each | New optional `timezone` (IANA, default UTC). |
| `generate.video.tool.ts` | 16/4 | Small permission/typing change (not studied further). |
| `comments.inbox.tool.ts` | 11/4 | Cursor pagination (`nextCursorId`, timestamp cursor). |
| `posts.reschedule.tool.ts` | 8/4 | Refuses undated/PUBLISHED/in-flight PUBLISHING posts (would republish or re-queue). |
| `media.job.status.tool.ts` | 8/12 | Org-scoped read; same response for missing and foreign jobs (no existence oracle). |
| `campaign.create.tool.ts`, `campaign.update.tool.ts` | 6/3, 5/3 | New `brandId` (`null` clears) and typed `goals` (`metric` enum + `target`). |
| `tool.helpers.ts` | 136/10 | `requireToolPermission`, RBAC assertions. |
| 20 tools: `analytics.overview/post/watchlist`, `brand.memory.reindex/search`, `brand.profile`, `campaign.dashboard/tag`, `files.search`, `generate.content`, `integration.list/validation`, `media.models/providers`, `posts.approve/delete/get/list`, `rag.search`, `run.content.pipeline` | 2/2 each | Only `requireRead/requireWrite` -> `requireToolPermission(ctx, '<name>', input)`. |

### 1.3 Inngest workflows

**[V]** Function files (excluding specs, `index.ts`, `track-run.ts`): 25 at the pin, 27 at v2.0.0 (`payments-reminders.ts`, `post-import-published.ts` added). Crons are listed in `crons.txt`.

| Function id | v2.0.0 status | Our gate today |
|---|---|---|
| `post-publish-<taskQueue>` (incl. repeat/resume/pause logic, `post.ts` +claims) | changed heavily (publish claim markers, recurring posts, stale `PUBLISHING` handling) | blocked by 0001 regex `^post-publish-` (id format `post-publish-${taskQueue}` confirmed in `post-publish.ts:1342`) |
| `autopost-process`, `missing-post-finder` (hourly cron) | present | blocked by 0001 |
| **`post-import-published`** (event, concurrency 2) | **NEW**: imports up to 50 of the account's own posts (last 30 days) when an X/Threads/Bluesky/Mastodon-family channel connects or reconnects | **NOT blocked** (does not match the regex) |
| **`payments-renewal-reminders`** (daily `45 3 * * *`) | **NEW**: returns early when `billingEnabled()` is false (`payments.service.ts:2902`) but the cron still fires | **NOT in 0005's scale-to-zero list** -> wakes a sleeping host daily |
| `comments-collection` (minutely), `comms-matrix-sync` (minutely), `analytics-collection` (daily), `digest-email-*`, `agent-digest`, `payments-expire-canceled` | unchanged ids | blocked by 0005 when `SMARTVIDEO_SCALE_TO_ZERO=1` |
| `media-jobs-poll` (minutely), `org-portability-export` (hourly) | unchanged | rewritten by 0005 (see section 3) |
| `template-store-submission` (event) | in the registered set; **the only id in `REQUIRED_INNGEST_FUNCTION_IDS`**, `/health` lists it if missing | not gated, fine |
| `campaign-tag-purge`, `retention-purge`, `analytics-sync-*`, `refresh-token`, `streak-tracker`, `comms-inbound`, ... | present | unchanged status |

Other timers found by grep (in-process, not Inngest): `rag.service.ts` heartbeat + recovery `setInterval` (new, `unref`'d), `collaboration.gateway.ts` re-auth timer, `parent-process-guard.ts`, `notification-digest.service.ts`/`org-portability.service.ts`/`design-bulk-create.service.ts` heartbeat or lease-renewal timers during a job (and one `setInterval` in `payments.service.ts` I did not inspect). `apps/backend/src/services/collaboration/collaboration.gateway.ts` is **new** (real-time collaboration gateway). I did not verify how many of these run while idle. **[J]** None looks like an idle-time poller except the RAG worker timers; this needs a real idle-CPU/wakeup test.

### 1.4 API controllers, routes and `openapi.yml`

**[V]** New controllers: `api/routes/calendar-share.controller.ts`, `api/routes/leave-organization.controller.ts`, `api/routes/admin.lifetime-codes.controller.ts`, `public-api/routes/public.calendar-share.controller.ts` (+ `media-budget.filter.ts`, `services/auth/{auth-refresh.middleware,auth.origin}.ts`, `services/auth/rbac/channel-oauth.guard.ts`, `cors.config.ts`, `parent-process-guard.ts`). 44 existing controller files are modified.

`openapi.yml`: 630 -> 678 operations (**49 added, 1 removed**: `GET /integrations/moltbook/status` became `POST`); list in `openapi-ops-diff.txt`. Highlights: calendar share (`/calendar-share`, `/public/calendar-share/{token}`, approve/request-changes), `/posts/pause` and `/posts/resume`, `/posts/group/{group}/deletion-capabilities`, `DELETE /posts/{group}/remote`, `GET /posts/drafts/undated`, inbox saved replies (5 routes), brand hashtag sets (4), `POST /settings/team/leave`, `POST /settings/team/{id}/re-enable`, `POST /admin/lifetime-codes`, `POST /billing/{cancellation-feedback,resume}`, `/auth/verify-email`, `/user/email-verification`, `POST /auth/native/v1/oauth/{provider}/exists`, `POST /integrations/social/{integration}/credentials`, four notification event routes, `GET /public/v1/find-slot`, `/copilot/confirmations/{id}`, file usage/save-attempt routes. Behaviour changes from the CHANGELOG: public API credentials inherit the granting member's **current RBAC** (403 where v1.6 bypassed role checks), `Authorization` accepts raw or `Bearer`, **`POST /public/v1/generate-video` requires `output`** (`vertical|horizontal`), provisioning routes need a dedicated `ENTERPRISE_PROVISIONING_SECRET`. SDK is now 3.0.0 and throws `PostmillApiError` on non-2xx. Nothing under `services/postmill` calls the public API or the SDK (grep for `generate-video|/public/v1|postmill-sdk` found hits only in unrelated `src/lib/editor/aiTools.*`), so these breaking changes do not reach our code directly. **[V]**

### 1.5 Providers (168 directories, none added or removed)

| Group | Files changed | Notes |
|---|---:|---|
| `kernel` | 66 (18 added) | New `redact.ts`, `social-delete.ts` (`runSocialDelete`), `social-legacy-comments.ts`, `meta-graph-errors.ts`, `bluesky.settings.dto.ts`, S3 bounded transport tests, mp4 extension case |
| Social adapters | ~60 | `x`, `bluesky`, `telegram`, `facebook`, `youtube`, `tiktok`, `threads`, `gmb`, `linkedin(-page)`, `pixelfed`, `tumblr`, `vk`, `kick`, `instagram`, `wrapcast`, ... mostly delete-from-platform, comment sync, error envelopes; adds analytics specs |
| AI / media | ~50 | `openai`, `gateway`, `vertex`, `azure` (`resource-name.ts`), `replicate`, `runway` (**Gen-3 Alpha Turbo removed**, Gen-4 Turbo only), `xai`, `togetherai`, `siliconflow`, `deepinfra`, `tavus`, `qwen`, ... |
| Storage | ~15 | `cloudflare-r2`, `backblaze-b2`, `idrive-e2`, `local`, ... (bounded transport, endpoint validation, `File.storageProviderId`) |
| Payments / email / shortlink / VPN / auth / content packs | ~70 | `stripe`, `paypal`, `apple`, `mailgun`, `ses`, `sendgrid`, `postmark`, shortlinkers, VPN vendors, `google`/`github`/`wallet`/`wrapcast` auth (new auth specs), `vecteezy`/`envato`/`adobe-stock` (content-pack preview vs licensed download) |
| Comms | `telegram` (+`update-reader.ts`, `TELEGRAM_COMMS_TOKEN` is a **dedicated** bot token), `slack`, `discord`, `matrix`, `line` | |

### 1.6 Frontend (1,420 files), routes and screens

Per component area (`frontend-areas.txt`): `media-tools/designer` 323 files, `launches` (calendar) 185, `composer` 136, `settings` 113, `analytics` 93, `files` 79, `campaigns` 65, `layout` 40, `dashboard` 38, `setup` 28, `billing` 20, `comments` 18, `auth` 17, `new-layout` 15.

- Routes: **added** `/share/calendar/[token]`, `/auth/verify-email/[code]`, `/auth/native/invite-outcome`, `/auth/native/login` and `/auth/native/register` (route handlers); **deleted** `/(app)/(preview)/p/[id]` (layout + page, the public post preview) plus its `preview/*` components. **[V]**
- Features from the CHANGELOG (1.7.0 + 2.0.0), not each one spot-checked in code: client calendar sharing; pause-all-scheduled-posts; import published posts; delete published posts from platforms (25 channels); Inbox grouped threads, Needs reply/Done, saved replies; composer rewrite (text styles, hashtags + brand hashtag sets, Post-now/Schedule switch, Best time, "Before you post" checklist, carousel thumbnails, media viewer); calendar (undated draft tray, time-zone selector, grouped cards); four-step setup incl. "Turn on AI" and a Setup guide; billing (renewal reminders, cancellation feedback, billing contact); File Library tabs + Recently/Most used; Designer folders, **Vertical Type** (DesignerDoc **v18**, "upgrade frontend and backend together"), linked-format scopes, Needs-a-check, Turn into sticker, immersive editor <= 1025 px; Analytics overview/compare/insights tabs; campaign dashboard with six tabs; Brand Studio cards; leave organisation; email verification.
- Removed UI: setup steps `step-ai-media`, `step-content-packs`, `step-shortlinks`, `step-storage`, `step-vpn` (replaced by the four-step flow); campaign dashboard `comments` and `drafts` sections. **[V]**
- Bulk Create: server side `media/design-render/design-bulk-create.service.ts` +1,088/-134 (rolls back on failure, lease heartbeats); client `bulk-create-dialog.tsx` only +6/-3. `bulk-import.md` docs touched. **[V]**
- Extension (`apps/extension`, 11 files; manifest host permissions split into `manifest.host-permissions.ts`; CORS allow-listed from `EXTENSION_ID`), SDK 3.0.0, CLI commands (`audit-template-formats`, `reseed-template-formats`, bounded S3 handler, boot seeds no longer run for standalone commands).

### 1.7 Docs, agents guides, deployment, dependencies, licence

- `docs/` 119 files modified (operations guide `upgrading.md` +702 lists every migration since v1.6.0 and operator steps); `e2e/` 53 files; `agents/` guides + 10 skills (`add-*-provider`, `new-inngest-job`, `schema-change`, ...). **[V]**
- Deployment: `docker/entrypoint.sh` now runs `tools/db/migrate-deploy-safe.mjs --no-baseline` **before** starting anything and exits if it fails; entrypoint backend-URL substitution is hardened; build memory `--max-old-space-size` 4096 -> **8192**; `railway.toml` 2-line change; new `tools/release/verify-deploy.mjs`, `tools/deploy/check-node-version.mjs`, `tools/db/{schema-destructive-guard,migration-timestamp-guard,prisma-reset,...}`. **[V]**
- Dependencies (`package.json` files): 522 -> 528 distinct deps, **6 added** (`@aws-sdk/client-secrets-manager`, `@google-cloud/secret-manager` (no source use found in `apps|libraries|tools`), `@reaatech/idempotency-middleware`, `@smithy/node-http-handler`, `@uppy/locales`, `entities`), 0 removed, 54 version changes, mostly `@reaatech/*` majors (`agent-mesh` 1 -> 2, `hybrid-rag` 0.1 -> 2.0.1, `media-pipeline-mcp-*` 0.3 -> 0.4, `idempotency-middleware-*` 1 -> 2) and `next` 16.4.2 -> 16.5.1 (workspace override 16.3.3 -> 16.5.1; upstream's own comment says 16.4.5 is the patched line for seven advisories). Node, Prisma (6.5.0), pnpm (10.34.4), Mastra and Inngest majors are unchanged. **[V]**
- Licence: `LICENSE`, `ICLA.md`, `CCLA.md` have **no diff** (`git diff --stat` empty); `CONTRIBUTING.md` changes only release/deploy-verification text. **[V]**

## 2. Database analysis

Evidence: `prisma-schema-diff.json`, `prisma-diff-pin-to-v2.sql` (Prisma 6.5.0 `migrate diff --from-schema-datamodel <pin> --to-schema-datamodel <v2> --script`, offline, no database), `guard-on-prisma-diff.txt`, `guard-output.json`, `migrations-guard-index.tsv`, `migrations-sql/` (the 96 upstream migration files), `mig-new.txt`.

### 2.1 Schema delta (schema.prisma, +632/-39 lines)

| Item | Count / detail |
|---|---|
| Models | 98 -> 113: **15 new**, **0 dropped**, 28 altered |
| New models | `RedeemedLifetimeCode`, `FileUsageEvent`, `SubscriptionGrantIntent`, `OrganizationDeletionIntent`, `SubscriptionCancellationFeedback`, `PaymentEventEffect`, `PaymentRefundDecision`, `InboxSavedReply`, `NotificationDelivery`, `NotificationDigestDelivery`, `AIBudgetReservation`, `StorageCleanupTask`, `BrandHashtagSet`, `AIRagSourceVersion`, `CalendarShare` |
| Enums | 8 -> 9: new `CalendarShareScope`; `CreationMethod` gains `IMPORT` (`ALTER TYPE ... ADD VALUE`); 0 dropped |
| Generated delta SQL | 641 lines: 15 `CREATE TABLE`, 1 `CREATE TYPE`, 1 `ALTER TYPE`, 68 `ADD COLUMN`, 50 `CREATE INDEX`, 17 `CREATE UNIQUE INDEX`, 27 foreign keys, **2 `DROP INDEX`**, **4 `DROP NOT NULL`** |
| Altered tables | `Organization` (+19 columns: pause, deletion, billing ids...), `User` (+8, `emailVerified`), `File` (+15: storage provider, identity keys, usage counters...), `Post` (+16: repeat, pause, publish claim, client approval...), `Subscription` (+14), `AIMediaJob` (+12), `Campaign` (+7), `SocialComment` (+6: inbox handled), `Credits`, `PaymentEvent`, `Integration`, `Notifications`, `NotificationRead`, `NotificationDigestQueue`, `AIBrandProfile`, `Design`, `DesignTemplate`, `TemplateStoreSubmission`, `EmailLog`, `AuditLog`, `UsedCodes`, `OAuthAuthorization`, `InstanceIdentity`, `OrgPortabilityJob`, `FileFolder`, `StorageProviderConfig`, `AnalyticsAlertRule`, `AnalyticsShare` |
| Relaxed (NOT NULL dropped) | `Post.publishDate`, `Post.integrationId` (undated, channel-less drafts), `UsedCodes.orgId`, `AuditLog.organizationId` |
| Indexes dropped | `UsedCodes_code_idx` (replaced by a unique index), `EmailLog_provider_providerMessageId_idx` (replaced by unique `(provider, providerMessageId, toAddress)`) |
| Extensions | none added in the schema; pgvector side table `AIContentEmbedding` is created out of band and its DDL is **byte-identical** at both ends (`ai-rag.repository.ts`) |

Raw-SQL-only objects (in upstream migration files but **not** in `schema.prisma`, so a pure schema diff misses them) **[V]**: partial/unique indexes `AIOrgProviderConfig_organizationId_active_key`, `MediaProviderConfig_organizationId_active_key`, `OrgShortLinkConfig_organizationId_active_key` (single active provider config per org), `AppRole_system_key_unique`, `Post_integrationId_releaseId_key`, `User_providerName_providerId_key`, `File_readyNoticePending_createdAt_idx`, `File_storageIdentityKeys_{current,empty,v4_current,v5_current}_idx` (the v4 one is dropped again later), plus two functions and two triggers for lifetime-code legacy receipts (`20261220000026_lifetime_code_legacy_receipt.sql`, only needed for a rolling upgrade with old replicas). The `isActive` columns on the three provider-config models are removed from the Prisma model comments but not dropped as columns in the diff (the single-active rule moves to the partial index); I did not trace this further. **[J]**

### 2.2 Migrations (96 new, 0 changed, 0 removed)

The 47 migration directories at the pin are byte-for-byte unchanged in v2.0.0 (`git diff --name-status` over the migrations dir shows only additions). New: 96 directories `20261205174352_add_brand_hashtag_sets` ... `20261220000031_drop_file_storage_identity_keys_v4_idx`.

Statement census (`mig-new.txt` files, counted with a line-start regex): 87 `ALTER TABLE`, 55 `CREATE INDEX`, 19 `CREATE UNIQUE INDEX`, 15 `CREATE TABLE`, **19 `UPDATE`, 7 `DELETE FROM`, 4 `INSERT INTO`**, 7 `DROP INDEX`, 2 functions, 2 triggers, 1 `DO` block, 1 `CREATE TYPE`, 1 `ALTER TYPE`. Sixteen files use `CREATE INDEX CONCURRENTLY` (21 files mention `CONCURRENTLY`). Data repairs that delete rows include `20261211120000_used_codes_unique_code` (dedupe `UsedCodes`), `20261212000000_reconcile_system_roles`, `20261212120000_analytics_org_cascade`, `20261218140000_email_log_delivery_identity` (deletes duplicate `EmailLog` rows), `20261220000019_remove_whisper_text_defaults`, `20261220000025_add_digest_delivery_claims`, `20261220000026_lifetime_code_legacy_receipt`.

### 2.3 What our migration guard flags (`services/postmill/db/guard.mjs`, `checkMigrationSql`, run in-process, no database)

| Input | Result |
|---|---|
| 96 upstream files **as shipped** | **0 pass**: none has the mandatory `BEGIN; SET LOCAL search_path = postmill, extensions; ... COMMIT;` wrapper |
| 96 files **wrapped** in that envelope | **54 pass, 42 flagged**. Flag reasons: statement not on the allow-list 32 (e.g. `CREATE INDEX CONCURRENTLY`, `CREATE FUNCTION/TRIGGER`, `ALTER TYPE`), `UPDATE` 9, `DROP` 7, `WITH` (data access) 7, `ALTER TABLE` other than `ADD COLUMN/CONSTRAINT` 6, `DELETE` 5, `LOCK` 4, `DO`/dynamic SQL 3, `INSERT` 3, `SELECT` 1 |
| Prisma schema delta (641 lines) **wrapped** | **Flagged, 4 distinct statement kinds, nothing else**: `ALTER TYPE "CreationMethod" ADD VALUE 'IMPORT'`; `DROP INDEX "UsedCodes_code_idx"`; `DROP INDEX "EmailLog_provider_providerMessageId_idx"`; `ALTER COLUMN ... DROP NOT NULL` on `UsedCodes.orgId`, `Post.publishDate`/`Post.integrationId`, `AuditLog.organizationId` (the `Post` alter is one multi-clause statement that also holds 12 `ADD COLUMN`s). All 15 `CREATE TABLE`, 67 index creations and 27 foreign keys pass. |

### 2.4 Verdict (plainly)

- **Destructive:** 7 upstream migration files `DELETE`/`UPDATE` existing rows, and 7 `DROP INDEX`. On our current baseline all postmill tables are **empty** (docs say no service has ever connected: `DATABASE_MIGRATIONS.md` status line), so none of the data repairs would touch data; they are the part of upstream's migration set we should **not** replay. Net destructive effect of the schema delta on data: **none**; on structure: 2 index drops (each replaced by a stricter unique index) and 4 nullability relaxations. The new unique indexes (`UsedCodes(code)`, `EmailLog(provider, providerMessageId, toAddress)`, `Post(integrationId, releaseId)`) would **fail on a populated database that holds duplicates**, which is why upstream ships dedupe steps; irrelevant while empty, mandatory pre-checks if any data exists by then.
- **Conflict with the applied baseline:** (a) our baseline is `prisma migrate diff --from-empty` at the pin, **verified identical** to a fresh regeneration from the pin schema (stripped of comments and our wrapper; empty diff), so the schema starts from a known state; (b) the baseline did not create `_prisma_migrations`, so upstream's `migrate deploy` / `docker/entrypoint.sh` (`migrate-deploy-safe.mjs --no-baseline`) would refuse or try to run `0_init` against existing tables. **Running upstream's migration path against the shared schema is unsafe and must stay disabled** (our `bin/start.sh` already bypasses the entrypoint). (c) The guard rejects the delta as written; it needs three reviewed allow-list additions.
- **Safe strategy: incremental delta migration (recommended).** Add `0003_postmill_v2_delta.sql` = the Prisma schema diff (DDL only, 641 lines, produced offline) + the 11 raw-SQL-only indexes above, applied under the existing approval-hash procedure. Extend the guard, with tests, for exactly: `ALTER TABLE <postmill table> ALTER COLUMN <col> DROP NOT NULL`, `ALTER TYPE <postmill enum> ADD VALUE`, and `DROP INDEX postmill.<name>` for named indexes. Use plain (non-concurrent) `CREATE INDEX` inside the transaction, which is fine on empty tables. Skip the data repairs, the lifetime-code legacy triggers and the `CONCURRENTLY` variants. **[J]** Estimated effort 1 to 2 days including a local rehearsal on the existing simulated Postgres (not done here, see section 6).
- **Alternative: rebaseline** (generate a fresh v2 baseline and re-create the schema). Only reasonable while the 100 tables are provably empty and nothing is connected; it requires dropping the applied tables, which the guard forbids and which is irreversible once anything has written. It also still needs the raw-SQL-only indexes. **[J]** I would not choose it unless the guard changes are unacceptable.
- **Rollback caveat (upstream's own):** making `Post.publishDate`/`Post.integrationId` nullable is not cleanly reversible once undated or channel-less drafts exist (CHANGELOG 1.7.0).

## 3. Patch carry-forward

Method **[V]**: pristine `git archive v2.0.0` (92 MB) copied per run; `patch -p1` per file in apply order (`0001, 0002-pgvector, 0002-bulk, 0003 ... 0009`; the two `0002-*` files sort in that order in `apply-patches.sh`'s glob). "Independent" runs each patch alone on the pristine tree; "sequential" is the real order and is what counts, because 0005/0007/0008/0009 are stacked on earlier ones (`patch-results/independent-*.txt`, `patch-results/sequential-*.txt`, `patch-*-summary.json`, rejected hunks saved as `rejects/*.rej`). As a harness check the same loop run on the **pin** applies all 10 patches without error. I used `patch` directly instead of `apply-patches.sh` so a failing patch does not stop the later ones; `apply-patches.sh` would abort at **0002-bulk** (`patch --dry-run` fails).

Static follow-up **[V]**: the 50 files our patches **add** contain 208 imports; all resolve to existing files in the patched v2.0.0 tree and all named imports from our aliased modules exist textually in their target module (`scripts/importcheck.py`). That is a necessary, not sufficient, condition: types and signatures were not compiled.

| Patch | Files: clean / offset / fuzz / rejected | Rejected hunks and why | Purpose still needed? | Rebase effort **[J]** |
|---|---|---|---|---|
| **0001** publish gate | 2: 1 / 1 / 0 / 0 | none | **Yes.** Still sufficient for `post-publish-*`, `autopost-process`, `missing-post-finder` ids; `providers.bootstrap.ts` unchanged upstream. **Must be extended** to `post-import-published` (see 4.1). | 1 to 2 h |
| **0002** pgvector qualified | 2: 0 / 1 / 1 / 0 (spec hunk fuzz 1, repository hunks offset +169) | none | **Yes.** v2.0.0 still runs `CREATE EXTENSION IF NOT EXISTS vector` and `CREATE TABLE IF NOT EXISTS "AIContentEmbedding"` and uses unqualified `<=>`/`vector` in `ai-rag.repository.ts`; table DDL identical so our `0002_postmill_pgvector.sql` stays valid. New `sourceHasVectors` joins the table unqualified (fine with `search_path`). Raw-SQL files grew from 8 to 24; none uses `public.` or other-schema names (grep). | 1 to 2 h plus re-running the pgvector tests |
| **0002** bulk-create video output | 4: 3 / 0 / 0 / **1** | `bulk-create-dialog.tsx` 1 hunk: the import block (upstream edited the imports, +6/-3) | Yes (host bridge for bulk video); upstream did not add video output natively (no matching change in `design-bulk-create.service.ts` that I found; not exhaustively compared) | 1 to 3 h (rewrite one import hunk, re-test dialog) |
| **0003** agent-tools hook | 2: 2 / 0 / 0 / 0 | none | Yes, but **semantically broken against v2.0.0** (see 4.2): `loadTools()` wraps our write tools with the comms gate, which now calls `requireToolPermission` and **denies any tool with no `TOOL_PERMISSIONS` entry**; in browser sessions it also parks every write tool for upstream's approval card on top of our own approval store. | 0.5 to 1 day (policy registration hook, decide single vs double approval, tests) |
| **0004** frame-ancestors | 4: 2 / 1 / 0 / **1** | `apps/frontend/vitest.config.ts` 1 hunk (new line in the spec include list moved) | Yes; v2.0.0 still emits `frame-ancestors 'none'` from `next.config.ts` (line 112) and `proxy.ts` has no framing policy | 1 h |
| **0005** scale-to-zero | 8: 3 / 2 / 2 / **1** | `ai-settings.service.ts` 3 hunks (service restructured: `createMediaJob` is now a thin wrapper and two more creation paths exist) | Yes, **and incomplete**: add `payments-renewal-reminders` (new daily cron) to the sleepy-blocked set; send the `media/sweep` event also from `createMediaJobIdempotently` and `createMediaJobWithinVideoExportLimit`, otherwise jobs created through those paths are never polled when the minutely cron is off. Two files apply with fuzz 1, which needs a read. | 0.5 to 1 day |
| **0006** seamless Clerk login | 15: 3 / 3 / 1 / **8** | 9 hunks in `auth.controller.ts`, `auth.service.ts` (synthetic-email newsletter/welcome-mail exemption, `client` argument to the OAuth callback), their specs, `organization.repository.ts` (+spec; org creation moved from ~line 413 to ~740), `auth/page.tsx`, `auth/login/page.tsx`. Two further hunks "applied" in `auth.service.ts` with **offsets of 2,922 and 885 lines and fuzz 1 and 2** in a file that is now over 4,000 lines: they must be re-read by a human. | Yes (Clerk-only login). v2.0.0 adds cross-site form-post rejection, browser-bound OAuth state, email verification, native-client login routes and session revocation changes, which our seam must be re-validated against. | 1 to 2 days incl. login e2e |
| **0007** SmartSocial brand | 15: 9 / 3 / 1 / **2** | `(app)/layout.tsx` 1 hunk (new import block), `vitest.config.ts` 2 hunks; 3 hunks apply with fuzz 2 | Yes. **Brand layer** (`apply-brand.mjs`) fails on `setup_intro_2`; and v2.0.0 has **108** English keys containing "Postmill" vs 52 at the pin (**58 new**), so the curated list covers a shrinking share of user-visible strings (`en-keys-with-postmill-*.json`) | 0.5 to 1 day (patch) + 0.5 to 1 day (brand audit, 16 locales, screenshots) |
| **0008** channel sync | 18: 14 / 1 / 2 / **1** | `vitest.config.ts` 1 hunk; fuzz 1 and 2 on `api.module.ts` and `rbac-coverage.spec.ts` (new RBAC coverage spec, check our new routes are covered) | Yes (MuAPI channel list into `integrationList`); the tool body changed (`integration.list.tool.ts` is a permission swap only) | 2 to 4 h |
| **0009** native Bluesky | 40: 23 / 6 / 4 / **7** | 28 hunks: `libraries/providers/bluesky/src/v1/social.adapter.ts` **13** (adapter rewritten, +569 lines: `deletePost`, comment sync, `assertSafeMediaUrl`, per-channel VPN transport), `social.adapter.spec.ts` 7, `manage.modal.tsx` 4 (composer rewrite), `add.provider.component.tsx` 1, `bluesky.provider.spec.ts` 1, `bluesky.post.int-spec.ts` 1, `README.md` 1 | **Partly superseded:** upstream now ships a credentials POST route (`/integrations/social/{integration}/credentials`) and stopped putting channel credentials in OAuth callback URLs, which is the problem our `connect-handoff` stash solved. Our **fail-closed approved-Publish-Now guard is still needed** and now must also cover new write paths (`deletePost` / `DELETE /posts/{group}/remote`, comment replies, import). The fixed `https://bsky.social` service and host allow-list overlap with upstream's own `service` custom-instance field (default `https://bsky.social`). | 2 to 4 days incl. security re-review of the approval gate |
| **brand layer** | steps: assets ok (9), titles ok (18 files, min 15), **strings FAIL**, defaults ok (25, min 10), data-deletion page ok, overrides ok (17) | `setup_intro_2` no longer exists (setup is 4 steps; `setup_intro` also lost its "Postmill" text) | Yes | included in 0007 |

Totals (sequential, 10 patch files, 110 file entries): **60 clean, 18 offset-only, 11 with fuzz, 21 file entries rejected (19 distinct files, because `vitest.config.ts` is rejected by 0004, 0007 and 0008) / 46 rejected hunks**. 23 hunks applied with fuzz and many with offsets of 100 to 2,900 lines; fuzz and large offsets are applied silently and are not proof the result is right. Honest total for patches plus brand: **about 6 to 10 engineer-days**, dominated by 0009, 0006 and 0003/0005 semantic work. **[J]**

Upstream-native overlaps I checked **[V]**: SSRF-safe fetch (`safe.fetch.ts`, no upstream diff in the range; our 0009 host allow-list hunk applied); tool permissions (new, see 1.2; it does **not** replace 0003, it constrains it); Bluesky provider (existed at the pin; v2.0.0 adds delete, comments, safe media URL, VPN transport; our 0009 is a guard plus approval service on top); Telegram provider (existed; v2.0.0 adds update reader and a separate comms bot token, which would be useful for a later "no developer app" Telegram path).

## 4. Conflicts with our constraints

### 4.1 Publishing and scheduling

| Item | Detail | Needed adaptation |
|---|---|---|
| **`post-import-published`** event function | Not matched by 0001. Registered under our gate, runs `postActivity.importPublishedPosts` when a channel connects or reconnects (X, Threads, Bluesky, Mastodon family), reading the account's last 30 days of posts and creating calendar rows marked Imported ("never republished" per CHANGELOG). Outbound read to the social network on connect. **[V]** registration; behaviour per CHANGELOG | Add `/^post-import-published$/` to the blocked list unless we decide imports are wanted for native Bluesky. |
| Publish workflows | `post-publish-<queue>` now also owns recurring posts, resume dispatch recovery and pause logic. Still blocked by 0001. **[V]** | Keep the gate, add a spec asserting v2.0.0's full function id list. |
| UI that implies publishing | "Post now / Schedule" switch, Best time, recurring posts, pause-all, autopost (RSS) screens (5 `autopost` component files changed) remain in the frontend although the workflows are not registered. **[J]** | UX decision per screen (hide or relabel as planning-only); cannot be settled from code reading. |
| Remote delete | `DELETE /posts/{group}/remote` + `deletion-capabilities` can delete published posts on 25 platforms. For our native Bluesky provider this is a write outside "approved Publish Now". **[V]** route and `deletePost` adapter method exist; **[J]** that 0009's guard does not cover it until re-ported | Extend the fail-closed guard to every write method. |
| Calendar-share approval | Logged-out clients can approve or request changes on posts via `POST /public/calendar-share/{token}/posts/{reference}/approve|request-changes`. That only changes approval state (not publishing) per the controller. **[V]** | See 4.5. |

### 4.2 Agent tools

- **0003 vs fail-closed policy [V]:** `comms-confirmation.gate.ts` calls `requireToolPermission(context, name, input)` for every non-read-only tool in `comms` mode and browser sessions, and `resolveToolPolicy` returns `null` for an unknown name, which throws "no permission policy registered". `smartvideo.hook.ts` wraps our tools with `this._commsGate.wrap(...)`, so every non-read-only SmartVideo tool would be denied in those sessions. Fix: let `loadSmartVideoTools` return a policy map and merge it into the resolver, or expose a registration function in `tool-permissions.ts`.
- **Double approval [V]:** in browser sessions the gate parks all non-allow-listed write tools for its own approval card; our tools already use `services/postmill/agent-tools/approvals.ts`. Decide whether upstream's card replaces ours or the tool is marked as UI-typed (`UI_TYPED_DRAFT_TOOL_IDS` is a closed set of two ids).
- **MCP/scopes [V]:** org API keys and OAuth tokens are now clamped to the member's current role; `mcp:posts:write` only for system owner/admin. If the host app calls Postmill MCP with an org key it needs an owner/admin grantor. `/media-mcp` is new and mounts a loopback listener when media is enabled.
- **Agent prompts [V]:** instructions now tell the model not to ask permission first; with our own approval store that should still hold, but our tool descriptions should be re-read for contradicting text.

### 4.3 Billing, payments and lifetime codes

- `POST /admin/lifetime-codes` (super-admin only, `SuperAdminGuard`), `RedeemedLifetimeCode`, `PaymentEventEffect`, `PaymentRefundDecision`, `SubscriptionGrantIntent`, `OrganizationDeletionIntent`, billing cancellation feedback and resume routes, renewal-reminder emails. All are inert without payment provider env keys (`billingEnabled()` false), **except** that the schema and the daily `payments-renewal-reminders` cron still exist (see 1.3). `BILLING_CONTACT_EMAIL` optional. **[V]**
- Stripe, PayPal, Apple, Google adapters changed (idempotent add-ons, webhook effects) but need keys we do not set. **[J]**

### 4.4 Login and identity

- New email-verification flow (`User.emailVerified`, `POST /auth/verify-email`, `POST /user/email-verification`, settings component), account activation with new-password step, native-client login routes, `POST /auth/native/v1/oauth/{provider}/exists`, rejection of cross-site login/registration form posts, OAuth state bound to the browser, logout revokes all sessions, password reset revokes sessions. Our Clerk-only seam (0006) must be re-tested against all of these; none of them is disabled by an obvious env switch, and "email is off unless an adapter, `EMAIL_FROM_*` and `USE_INNGEST=true` are all set" means unverified accounts activate automatically only in that off state. **[V]** from CHANGELOG and `.env.example`; interplay **[J]**.

### 4.5 Calendar sharing and leave-organisation exposure

- `GET /public/calendar-share/{token}` and the approve/request-changes POSTs are unauthenticated token routes (throttled at 60 and 10 per minute per `public.calendar-share.controller.ts`), served by the same backend as our shared service, and `/share/calendar/[token]` is allow-listed in `apps/frontend/src/proxy.ts` (`startsWith('/share/')`). I found **no environment switch** that turns calendar sharing off (grep for `CALENDAR_SHARE`-style flags returned nothing). It exposes org calendar data to anyone holding a link; with a shared multi-tenant service this needs an explicit product/security decision, and 0004's frame-ancestors policy would apply to these pages as well. **[V]** routes and absence of a flag; exposure judgement **[J]**.
- `POST /settings/team/leave` retires OAuth authorisations and federation grants; membership in our case is mirrored from Clerk, so a Postmill-side leave could desynchronise the two. **[J]**

### 4.6 Analytics, comments, inbox and providers that need developer apps

- Analytics and comment collection need connected social providers; crons are already gated. Inbox saved replies, handled state, comment delete/reply paths exist as UI/API but have nothing to read from when no direct provider is connected. **[J]**
- Direct social OAuth providers needing developer apps remain unregistered by 0001 (`SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` empty). v2.0.0's `TELEGRAM_COMMS_TOKEN` (a dedicated bot token) is a new secret only if the Telegram comms app is enabled. **[V]**

### 4.7 New outbound network calls, secrets/env vars, always-on processes

| Item | Detail |
|---|---|
| Outbound | Template store at `https://templates.postmill.ai` (default, `TEMPLATE_STORE_URL`; existed at the pin, now with submission events, upload timeouts and a queued-timeout), `https://plc.directory` lookups in the Bluesky adapter, `public.api.bsky.app`/`video.bsky.app`, Sentry if configured. Counting `postmill.ai` URL occurrences in source went 26 -> 44 for `app.postmill.ai` and 17 -> 33 for `templates.postmill.ai` (mostly tests/docs). **[V]** |
| New secrets/env (all optional per CHANGELOG) | `ENTERPRISE_PROVISIONING_SECRET`, `BILLING_CONTACT_EMAIL`, `TEMPLATE_STORE_*` (5), `ALLOW_LOOPBACK_PUBLIC_URL`, `TEMPLATE_RESEED_BACKUP_DIRECTORY`, `FILE_USAGE_EVENT_RETENTION_DAYS`, `AI_PROVIDER_BUDGET_ENFORCE`, `AI_BUDGET_RESERVATION_USD/_TTL_MS`, `SENTRY_RELEASE`, `MEDIA_MCP_ARTIFACTS_PATH`, `MEDIA_MCP_MAX_BODY_BYTES`, `TELEGRAM_COMMS_TOKEN`. "No new required variables." Default `UPLOAD_IMAGE_MAX_BYTES` rises 10 MB -> 50 MB. **[V]** |
| Customer-owned OpenAI keys | Unchanged model: AI per org via `AIOrgProviderConfig`; v2.0.0 adds budget enforcement and a setup step that recommends Google Gemini (UI text only). Our org-creation tweak in 0006 sets `setupCompletedAt` for SSO orgs, so the new setup flow's "Turn on AI" step is skipped for them; the setup-guide could still appear. **[J]** |
| Always-on / schedules vs scale-to-zero | New daily cron `payments-renewal-reminders` (not blocked), new event workflows (`post-import-published`, `template-store-submission`), RAG worker `setInterval` heartbeat and recovery timers, collaboration websocket gateway with a re-auth timer, media-MCP loopback listener (only when mounted), Redis-based agent-mesh namespace migration at boot. Build needs 8 GB of Node heap (`--max-old-space-size=8192`). **[V]** presence; idle cost **[J]** (not measured). |
| Deploy | Upstream's `docker/entrypoint.sh` migrates on start and exits non-zero on failure. We must keep using our own start script (no auto-migrate) and not adopt the upstream image entrypoint. **[V]** |
| Stock media | Content-pack search results are now previews that require a licensed-download call by id; Pixabay/Pexels/Openverse come from our host app, not from Postmill, so no direct conflict found. **[J]** |

## 5. Recommendation

**Facts that drive it [V]:** upgrade is large but additive; the DB can be moved with a small reviewed delta; three of ten patches are clean but one of those (0003) is broken semantically; six patches need real work; the brand layer needs one anchor fix plus an audit; several new upstream behaviours (workflow ids, public calendar-share, import, remote delete, fail-closed tool policy) land outside the guards we built for v1.6.

**Judgement [J]:**

1. **Target `v2.0.0` directly**, not an intermediate point. The only candidate (`v1.6.0` tag) is content-equivalent to our pin (114-file diff), and the only other (v1.7.0 release merge `1c1e1ae1f`, untagged, 1,391 files from the pin) saves about 40% of the diff but leaves the same patch and conflict work and adds another full re-verification round. Because we derive the DB delta from the schema diff, we do not depend on upstream's migration ordering.
2. **Order of work**
   1. Branch with a pristine `vendor/postmill` at `v2.0.0` and `SMARTVIDEO_PROVENANCE.md`; update `UPSTREAM_MANIFEST.md`.
   2. **Database delta** (section 2.4): generate, extend the guard with tests, rehearse locally, then request approval. Doing it first removes the biggest unknown and is independent of the code port.
   3. **Publish and schedule gates** (0001 extension, 0005 completion) with a spec that fails if any new workflow id appears that is not on an allow-list.
   4. **0002 pair, 0004, 0008** (small).
   5. **0003** policy hook; decide on approval model.
   6. **0006** login, then login end-to-end against Clerk.
   7. **0009** native Bluesky guard re-port with the security review of the approval path (including remote delete and import).
   8. **0007 and brand layer**, then a brand audit of the 58 new "Postmill" strings.
   9. Only then re-run UI parity (`UI_PARITY_REPORT.md`) and feature parity; the 1,420 changed frontend files invalidate earlier parity evidence.
3. **Decisions needed before coding:** calendar sharing on or off (and how to disable); imports on or off; whether upstream's approval card or our approval store is authoritative for agent writes; whether to keep the UI for scheduling/autopost visible.
4. **Risks:** silent fuzz/offset hunks (esp. 0006), semantic breakage with no compile error (0003, 0005), Next/Node build memory (8 GB heap) on the build host, Designer doc v18 compatibility with anything that stores or exports designs, an unexpected wake-up source defeating scale-to-zero, growth in `Postmill`-branded strings.
5. **What to verify:** apply script end to end plus brand layer with zero rejects; lint/typecheck/unit tests of patched tree; the migration guard tests plus a rehearsal of the delta on the local simulated database; function-id inventory against the allow-list; idle wake-up test with `SMARTVIDEO_SCALE_TO_ZERO=1`; login e2e; approved Publish Now still the only write path to Bluesky (including delete and import); tool-permission denial test for our agent tools; screenshots for all 16 locales of the setup and sign-in screens.
6. **Effort [J]:** patches and brand 6 to 10 days; DB delta 1 to 2 days; verification and parity re-checks 4 to 6 days; roughly **2 to 3 engineer-weeks**.
7. **What we lose by staying on the pin [V where cited]:** upstream security hardening in v2.0.0 (public-API credentials now enforce the granting member's RBAC, cross-site login form post rejection, OAuth state bound to the browser, single-use authorization codes, session revocation on logout and reset, provisioning routes behind a dedicated secret); Next.js advisories that upstream states are patched in 16.4.5 and above (our patched tree runs `next` 16.3.3 per the pin's `pnpm-workspace.yaml` override; exploitability in our deployment not assessed); channel credentials in callback URLs (we already mitigate for Bluesky in 0009); `UsedCodes`/`EmailLog`/duplicate-publication integrity fixes (publishing is not ours to run, so partly moot); features: composer rewrite, calendar sharing, inbox, analytics, designer, media MCP and AI budgets. Features we would not miss under our constraints: lifetime codes, billing reminders, remote delete, import, recurring posts.
8. **Defensible alternative:** stay on the pin for now and cherry-pick only the security fixes that apply (provider/auth ones), while scheduling the full move after the DB delta tooling exists. **[J]**

## 6. Not verified

- No build, typecheck, lint, unit, int or e2e test was run on any tree; patched trees were only checked for patch application, brand anchors and static import resolution (50 added files, 208 imports).
- The DB delta was generated and guard-checked offline only. It was **not** rehearsed on any database (including our local simulation) and not reviewed by a DBA; Prisma 6.5.0 `migrate diff` output is trusted as is. I did not check that the delta plus our baseline equals a fresh v2.0.0 baseline column for column (only that the pin baseline regenerates identically).
- Whether the `isActive` columns of the three provider-config tables are dropped or retained by the upstream migrations (Prisma model shows them removed; the generated delta has no `DROP COLUMN`) was not traced.
- Behavioural claims about frontend features come from the CHANGELOG and file lists, not from running the UI. No screenshots.
- Semantics of fuzz/offset hunks in 0002, 0005, 0006, 0007, 0008, 0009 were not read hunk by hunk. The 2,922-line offset in `auth.service.ts` is flagged but not resolved.
- Whether v2.0.0's native bulk-create has any video-output feature overlapping 0002-bulk was not exhaustively compared.
- Idle CPU/wake-up behaviour of the new timers (RAG worker, collaboration gateway, media-MCP listener) was not measured.
- Which Postmill frontend pages depend on the 58 new "Postmill" strings, and the other 15 locales, were not inspected beyond the English key count.
- Whether the host app (SmartVideo) stores or exports Designer documents that would be affected by DesignerDoc v18 was not checked.
- Upstream licence/CLA files have no diff; I did not assess whether any new dependency changes licence obligations (e.g. the six added packages).
- The pin's actual runtime `next` version (the `pnpm-workspace.yaml` override says 16.3.3, `package.json` says 16.4.2) was read, not resolved from a lockfile install.
