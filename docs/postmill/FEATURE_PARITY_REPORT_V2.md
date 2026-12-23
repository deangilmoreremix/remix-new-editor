# Feature, function and agent-logic parity (v2.0.0): full patched and branded SmartSocial service vs pristine upstream v2.0.0

Slice 4a of the Postmill v2.0.0 move. The v1.6.0 version of this check is kept as history: [FEATURE_PARITY_REPORT.md](FEATURE_PARITY_REPORT.md). Move status: [V2_MOVE_STATUS.md](V2_MOVE_STATUS.md). Evidence, scripts and data: [evidence/feature-parity-v2/](evidence/feature-parity-v2/README.md).

## 1. Result in one paragraph

Both trees were built and run from the same exports: `upstream` = pristine `vendor/postmill` v2.0.0 (28dbf3bc), `patched` = copy + `services/postmill/apply-patches.sh` (patches 0001 to 0012 and the brand script, all of them in one tree for the first time). Everything that could be compared at runtime was: agent graph, 37 tools, policy table, `/mcp` (42 tools) and `/media-mcp` (66 tools), 727 routes (679 probed over HTTP), the Inngest registry (76 vs 29 vs 22), the provider registry (193 vs 149), 22,248 vs 22,594 vitest tests. **No UNEXPECTED difference was found.** Every difference traces to the allow-list: 44 social providers unregistered, 47 workflows removed by 0001 plus 7 by scale-to-zero, calendar-share 404 unless enabled, native login 404 under SSO, 3 new `/smartvideo/*` routes, `integrationSchema` provider text, Bluesky connect form, i18n and planning labels. The complete set also boots and works as one service (section 8). The idle measurement (section 9) shows about 0.4 percent of one core, no outbound connection attempts and no database writes in 10 minutes, but a continuing trickle of Redis polling from the in-process RAG worker (about 35 commands per minute), identical on upstream.

Findings to read (none is a regression of the allow-list, none was fixed here): section 10.

## 2. Method and rig

- Trees: `/tmp/claude-0/s/590833020237/scratchpad/v2parity/{upstream,patched}`; Node 24, `pnpm install --frozen-lockfile --offline`, Prisma generate, `nest build` (8 GB heap), `next build` (patched built twice: localhost origins and the SSO rig origins). Build exit 0 for all.
- Infra: local Postgres 16 (patched: schema `postmill`, roles `postmill_migrator` / `postmill_runtime`, migrations 0001 to 0003 exactly as production; upstream: `prisma db push`, public schema), local Redis on :6390 (db 0 patched, db 1 upstream, db 5 tests). No network database, Supabase, Clerk, MuAPI, Bluesky, Inngest cloud or LLM was contacted. Throwaway credentials only.
- Same fixture data in both databases (`scripts/seed.cjs`): one owner and one viewer user, API keys, org provider rows for `bluesky` and `x`, two integrations (`int-bluesky`, `int-x`), three posts. Both backends run with the deployment env set and unset, one at a time.
- Scripts reused from the v1.6.0 check and adapted: `introspect.cjs`, `diff-introspect.py`, `static-routes.cjs`, `probe.cjs`, `mcp-probe.cjs`, `compare-tests.py`, `rollup.py`. New: `seed.cjs`, `policy-dump.cjs`, `compare-probe.py`, `media-mcp-probe.cjs`, `mcp-write-probe.cjs`, `run-live.sh`, `run-tests.sh`, `idle.py`, `inv-vs-patched.py`, plus the B3a rig copy in `evidence/.../rig`.

## 3. Agent logic

Runtime extraction from the built apps (`introspect-*.json`, `diff-*.json`).

| Check | Result |
|---|---|
| Supervisor + 4 specialists (content, media, analytics, ops): ids, tool lists, instruction text, 6 request contexts | identical, env unset and deploy env |
| 37 tool definitions (keys, descriptions, input/output schemas) | identical except `integrationSchema` input description: platform list now `(bluesky)` (allow-listed) |
| Permission / policy table (`tool-permissions.ts`, 37 entries, all matched to tools) | identical; patched only adds the exported seam functions of patch 0003 (`registerExternalToolPolicy`, `knownPolicyResources`, ...) |
| Firewall and comms-gate wrapping, tool-name constants, `SUPERVISOR_TOOL_NAMES`, outward/read-only lists, firewall defaults | source hashes and runtime values equal |
| Hook OFF (`SMARTVIDEO_AGENT_TOOLS_MODULE` unset) | tool map byte-identical to the patched baseline and equal to upstream apart from the item above |
| Hook ON with the B2a mock module | 39 tools: only `svMockRead` and `svMockWrite` added, only the media and ops specialists' tool keys change; live `/mcp` shows 44 tools; read key can call the read tool, a viewer key is refused the write tool (`mcp:posts:write` scope) |
| MCP `/mcp/<key>` | 42 tools in both, definitions byte-identical, `initialize` identical; of 20 read calls only `integrationSchema` for `x` and `youtube` differs (intended) |
| `/media-mcp` (only mounted when `AISystemSettings.mcpSettings` has `mediaEnabled`; enabled in the fixture for this check) | 66 tools in both, definitions identical, 401 without a key |
| MCP write calls (`mcp-write-probe.cjs`): campaign create, Bluesky now / schedule / draft, X schedule, list, delete | identical shapes for Bluesky; Post rows identical (`DRAFT`, `QUEUE`, `QUEUE`, no release); X schedule fails in both (different message: upstream output validation error, patched "integration not available") |

Observation (not a difference): agent instruction text is unchanged from upstream, so the agents still describe scheduling and publishing to the model. Publishing is refused downstream by the gate (section 8), not by the prompt. This follows the earlier decision to leave prompt text untouched.

## 4. Routes

- Runtime route table: upstream 754 router entries, patched 757; 727 unique `METHOD path`; 0 removed, 3 added: `GET /smartvideo/publish/preview`, `POST /smartvideo/publish/now`, `POST /smartvideo/channels/sync`. Static decorator scan: 674 vs 677.
- OpenAPI: runtime upstream 680 operations = shipped `openapi.yml`. Runtime patched 683 vs shipped patched `openapi.yml` 680: **the documented drift for the 3 `/smartvideo` operations still exists** (documentation only, severity low).
- Live HTTP probe (679 of 727 routes; 48 skipped by the probe's exclusion lists such as streaming, multipart, long polling; mutating routes with empty bodies only; JWT fixture and API key fixture; status and JSON key shape compared):

| Env | identical | status differences | shape differences |
|---|---|---|---|
| patched unset vs upstream | 659 | 13 | 7 |
| patched `SMARTVIDEO_SSO=1 SMARTVIDEO_SCALE_TO_ZERO=1` vs upstream | 655 | 17 | 7 |

Status differences, all allow-listed: calendar-share member and public routes 400 to 404 (11); the 3 `/smartvideo/*` routes 404 to 401/400 (3); `GET /public/v1/social/:integration` 404 to 400 (unregistered provider); under SSO additionally `GET /auth/oauth-mobile-callback`, `GET /auth/oauth/:provider`, `POST /user/change-password`, `POST /user/email-verification` answer 404.
Shape differences, all consequences of provider gating: `/integrations`, `/integrations/`, `/integrations/list` (fixture `x` integration hidden, connect form for Bluesky has `[identifier, password]` instead of `[service, identifier, password]`), `/channels/config`, `/channels/config/` (capabilities `null` for the unregistered `x` row), `/channels/config/providers` (1 provider vs 45), `/integrations/:identifier/internal-plugs` (empty list for an unregistered provider).

## 5. Inngest function registry (runtime, `InngestService.getFunctions()`)

| Env | functions | crons | notes |
|---|---|---|---|
| upstream | 76 | 13 | |
| patched unset | 29 | 11 | 47 removed by 0001: 43 `post-publish-*`, `autopost-process`, `missing-post-finder`, `post-import-published`, `payments-renewal-reminders` |
| patched `SMARTVIDEO_SCALE_TO_ZERO=1` (also with SSO) | 22 | 3 | 7 more removed by 0005: `agent-digest`, `analytics-collection`, `comments-collection`, `comms-matrix-sync`, `digest-email-daily`, `digest-email-weekly`, `payments-expire-canceled` |

Trigger changes (0005): `media-jobs-poll` cron `* * * * *` becomes event `media/sweep`; `org-portability-expiry` `17 * * * *` becomes `45 3 * * *`. The remaining 3 crons with scale-to-zero are `campaign-tag-purge` (`0 3 * * *` UTC), `org-portability-expiry` (`45 3 * * *`), `retention-purge` (`30 3 * * *` UTC); all other remaining functions are event-triggered (`refresh-token`, `send-email`, `streak-tracker`, `analytics-*`, `comments-sync-org`, `comms-inbound`, `digest-send-one`, `media-*`, `org-portability-export/import`, `template-store-submission`, ...). Every removed id is on the closed 29-id allow-list reasoning. No function outside the allow-list is registered. Function bodies were not executed (no Inngest server).

## 6. Provider registry (runtime, `ProviderKernel.listManifests()`)

Upstream 193 registrations, patched 149 (unset, deploy and full env alike). By domain, upstream / patched: social 45 / 1, media 37 / 37, ai 31 / 31, shortlink 20 / 20, vpn 16 / 16, storage 14 / 14, auth 10 / 10, email 7 / 7, comms 5 / 5, contentpack 4 / 4, payments 4 / 4. The 44 removed are exactly the social providers other than `social/bluesky@v1`; none added; non-social domains identical.

## 7. Tests (vitest, both trees, same env, one tree pair at a time)

Roots: `libraries/helpers`, `libraries/providers`, `libraries/nestjs-libraries`, `apps/backend`, `apps/commands`, `apps/sdk`. Not run here: `apps/frontend` (covered by the UI parity slice), `apps/extension`, `apps/workers`/`cron` (no vitest target).

| Root | upstream total / failed / skipped | patched total / failed / skipped |
|---|---|---|
| libraries/helpers | 483 / 0 / 0 | 483 / 0 / 0 |
| libraries/providers | 5466 / 0 / 10 | 5578 / 0 / 10 |
| libraries/nestjs-libraries | 13533 / 2 / 12 | 13695 / 2 / 37 |
| apps/backend | 2687 / 0 / 0 | 2759 / 0 / 0 |
| apps/commands | 51 / 0 / 0 | 51 / 0 / 0 |
| apps/sdk | 28 / 0 / 0 | 28 / 0 / 0 |
| total | 22248 (22224 passed) | 22594 (22545 passed) |

Per-test comparison (file + full name): 22,170 in both: 22,146 passed/passed, 22 skipped/skipped, 2 failed/failed, **0 pass-upstream-fail-patched, 0 fail-upstream-pass-patched**. 360 tests only in patched (30 files, the patches' own specs, 18 new files); 14 only in upstream, all explained:
- 5 `ai-rag.repository.spec.ts` pgvector tests: replaced by renamed versions asserting `extensions.vector` and no runtime DDL (patch 0002).
- 1 Bluesky `accepts service URLs with top-level domains longer than six characters`: the `service` field is fixed to bsky.social (0009).
- 8 whose title embeds a timestamp or the tree path (`rejects invalid expiry ...`, `returns false for an invalid invite claim`, `rejects a missing or soft-deleted file`, 2 `LINKEDIN_API_VERSION` titles): the same tests exist in the other tree under a different generated name, so these are comparison artefacts, not removed tests.

Shared failures: 2 `ai-designer-conductor.service.spec.ts` `_generateSceneVideos` tests fail in both trees because the run exported `FRONTEND_URL=http://localhost:4200` (the code then returns an absolute URL where the test expects `/uploads/scene.mp4`). Re-run of that file with `FRONTEND_URL` unset: 203/203 passed in both trees (`data/rerun-conductor-*.json`).

## 8. Combined-service smoke (patched only)

Booted: built backend with `SMARTVIDEO_SSO=1 SMARTVIDEO_SCALE_TO_ZERO=1`, approval and SSO keys, Redis, the real broker (Redis replay store), the `.next-sso` frontend, two fake host apps running remix's real `postmill-session` handler behind a local TLS edge; Playwright (Chrome) and curl. No Clerk.
- SSO arrival lands on `/dashboard` with no login page or wizard, in the host iframe and top level; same Clerk id on two host apps gives separate accounts; direct visit without handoff goes to `/sso/authorize` (401 without broker cookie); unpaid, unverified and signed-out customers get no session and create no Postmill user; forged, expired, replayed, alg-none, no-jti, tampered and unknown-issuer assertions are refused; logout revokes the session, refresh does not extend expiry, expired session requires a new handoff. 12 screenshots: `evidence/feature-parity-v2/screenshots/`.
- Publish: `POST /smartvideo/publish/now` without a session 401; session without approval 403 `approval_missing`; bogus approval 403 `approval_key_missing`; preview 403 `approval_key_missing` (fixture user has no host-signed key).
- `GET /public/calendar-share/:token` 404 (switch off); `POST /auth/login` and `/auth/register` 404 (SSO).
- Public API key: 200 with the key, 401 with a wrong key; a public API `type: now` Bluesky post creates a `QUEUE` row with no release and stays `QUEUE` 3 s later (workflows removed). MCP `schedule now` likewise stays `QUEUE`.
- `/mcp` and `/media-mcp` respond (section 3); the Inngest registry holds only allow-listed ids (section 5).

## 9. Idle behaviour and scale-to-zero (measured)

Setup: patched backend + frontend + broker fully booted with `SMARTVIDEO_SCALE_TO_ZERO=1 SMARTVIDEO_SSO=1`, `USE_INNGEST=true` pointing at a dead local port (so the Inngest client path is live without a server), 60 s settle, then 603 s with no inbound requests (window 00:28:32 to 00:38:40 UTC). Upstream (backend + frontend, same measurement, 602 s) for contrast. Raw data: `data/idle-patched.json`, `data/idle-upstream.json`.

| Measure | patched | upstream |
|---|---|---|
| CPU delta (whole window), backend / frontend / broker | 2.41 s (0.40 percent of a core) / 0.27 s / 0.03 s | 2.24 s (0.37 percent) / 0.23 s / n/a |
| CPU after the first 150 s (settle) | backend 0.17 s over 452 s, frontend 0 | backend 0.17 s, frontend 0 |
| Postgres (measured DB): xact_commit / tup_inserted+updated+deleted | +20 / 0 | +20 / 0 |
| Client backends | 4, all `idle` | 3, all `idle` |
| Redis commands (MONITOR, own probes excluded) | 354 (about 35 per minute) | 354 |
| `connect()` syscalls (strace, all three processes) | 0 | 0 |
| Established sockets | 4 Redis, 4 Postgres, none to the internet | 3 Postgres, 4 Redis |
| Backend RSS | about 750 MB | about 750 MB |

Where the activity comes from:
- Redis: the in-process RAG index worker: `BRPOPLPUSH rag:index:queue` (121 per 10 min, a 5 s blocking pop), `ZRANGEBYSCORE rag:index:delayed` (121), worker heartbeat `SET rag:index:worker:<id>` (60 at 10 s), orphan recovery every 60 s (SCAN, GET, EVAL, DEL, SET; 10 each). Identical on upstream.
- Postgres: the 20 commits and 26,700 tuples are not the application. Idle databases with no backend connected at all (`pm_patched_diag`, `pm_patched_run`, `pm_upstream_run`) show the same 2 commits and about 2,670 tuples per minute; that is the autovacuum launcher visiting each database. With `log_statement=all` the backend issued no statement after boot in 150 s. The four backend connections stay `idle`.
- Timers in the booted code (non-spec): `parent-process-guard.ts` (ppid check interval), `session-cleanup.service.ts` (`@Cron('0 3 * * *')`, in process), `rag.service.ts` (heartbeat, recovery, blocking-pop loop), `collaboration.gateway.ts` (60 s reauthorization, only per open WebSocket), job heartbeats in `notification-digest.service.ts`, `org-portability.service.ts` and a lease renew in `design-bulk-create.service.ts` (only while a job runs), `ai-settings.manager.ts` 60 s cache refresh (lazy, on use), and the `/media-mcp` loopback listener, which exists only when `mediaEnabled` is set (off by default, so none in the default state). Registered Inngest schedules with the switch on: the 3 daily purges above, fired by an Inngest server (inbound), never by the process.

Plain verdict: nothing in the booted service needs inbound traffic or keeps CPU busy: 0.4 percent of one core, zero outbound connection attempts, zero database writes, no scheduled work except three daily jobs that an external Inngest server triggers (and one in-process daily session cleanup at 03:00 UTC). A host that decides to sleep from inbound HTTP requests or CPU use could sleep it. What does keep running is the RAG worker's Redis polling at about 35 commands per minute over a long-lived connection (and the persistent connections themselves). Whether the target platform treats outbound Redis traffic as activity was not tested (not run on Beam), so the scale-to-zero claim is **supported for CPU, inbound traffic, database and outbound dialling; not proven for a platform that counts outbound network I/O**. Upstream behaves identically, so the patches neither add nor remove idle activity; scale-to-zero removes the scheduled functions, not the RAG worker. Two short CPU bursts of about 1 s each occur in the first 150 s of the window (about 90 and 180 s after boot) in both trees; their cause was not isolated. Cold start was not timed.

## 10. Findings and observations (none fixed here)

1. `SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS` is not an environment variable; it is a frozen constant `['bluesky']` in `libraries/nestjs-libraries/src/smartvideo/native-providers.ts`. Setting the variable has no effect. Documentation or the task brief should not describe it as a switch.
2. Shipped `openapi.yml` omits the 3 `/smartvideo/*` operations (680 vs 683 at runtime). Low.
3. `GET /public/v1/integrations` (API key) still lists an integration whose provider is unregistered (`x` in the fixture) while `/integrations/list` hides it. Minor inconsistency from provider gating.
4. MCP `initialize` still reports `serverInfo.name` "Postmill MCP" (unbranded).
5. Agent instruction text still tells the model it can schedule and publish (publishing is refused by the gate, not by the prompt).
6. RAG worker Redis polling while idle (section 9).
7. Orphan Postgres databases from earlier sessions exist in the local cluster (`ag01`, `pm_b2b`, `postmill`, ...); not created or touched by this slice.

### Resolution of findings 1 to 5 (after this report; the findings above are kept as found)

Evidence: [evidence/v2-patch-0016/README.md](evidence/v2-patch-0016/README.md). Same pristine-vs-patched method as sections 3 and 4, re-run on the patched tree with patches 0001 to 0019 and the brand script.

- **1 (`SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS`): documentation fixed.** DEPLOYMENT_CONFIGURATION, PLATFORM_COVERAGE, MUAPI_PUBLISHING_CAPABILITY_MATRIX, AGENT_CLAIMS_AUDIT and the patches README now say it is a frozen code constant, not an environment variable, and is deliberately not configurable (security decision). No code change.
- **2 (`openapi.yml`): fixed by patch 0017.** `pnpm run openapi:generate` output is now shipped (the three `/smartvideo/*` operations with request DTOs, response bodies, refusal statuses and the cookie-session/CSRF/permission note, from the two controllers); `openapi:generate -- --check` reports no drift. Runtime `/docs-json` has 681 operations and the file 681 (before: 681 vs 678, the same 3 difference; the 680 vs 683 in this report counted differently).
- **3 (`GET /public/v1/integrations`): fixed by patch 0017.** Same fixture: before, the API-key list returned `bluesky` and `x` while `/integrations/list` returned `bluesky`; now both return `bluesky`. Spec `public.integrations.list.spec.ts`.
- **4 (MCP name): fixed for `/mcp` by patch 0017**: `serverInfo.name` is `SmartSocial MCP`. `/media-mcp` was never "Postmill MCP": it reports the pinned third-party package's own `media-pipeline-mcp` 0.4.0 (identical to upstream), left as is.
- **5 (instruction text): fixed by patch 0016.** The supervisor, flat and four specialist instructions now end with a block saying calendar dates are planning only, nothing publishes automatically, and publishing happens only through the explicit approval flow (Bluesky: Publish now plus the SmartSocial publish confirmation; other networks: the host app's MuAPI flow when the host provides it). Unconditional in the patched tree (the gate it describes has no switch). Checked on the booted app for 6 request contexts x supervisor and 6 x flat (plain, web UI, MCP, chat app, chat app with a pending confirmation, current-view): the patched text is exactly pristine upstream text plus that block (36 of 36 byte-exact), tool lists, descriptions, schemas, guards, routes, providers and Inngest ids unchanged.

## 11. Roll-up per inventory item (434 entries, `data/rollup.json`)

Source status: 406 identical to upstream, 28 modified by a patch. 0 UNEXPECTED. 88 entries carry an intentional difference (60 of them on identical source: gated by provider registration, route switches or workflow removal). Highest level actually exercised:

| Level | Entries |
|---|---|
| runtime-registry (provider manifests, workflow ids; 45 social: 44 intentionally unregistered, 1 registered) | 219 |
| runtime-exercised (live HTTP probe, live MCP call, or runtime tool/agent extraction) | 84 |
| covered by the UI parity report (UI, media provider UI, media tools) | 75 |
| runtime-definition (agent or tool definition extracted, not called) | 26 |
| not-exercised (agent docs 13, platform capability items 3, API routes 4, one workflow) | 21 |
| unit-test-only | 9 |

Per category (items / identical source / intentional differences): AGENT 10/10/0, AGENTDOC 13/13/0, AGENTTOOL 37/37/1, API 72/69/5, MEDIAPROVIDERUI 35/34/1, MEDIATOOL 6/5/1, PLATFORM 6/6/1, PROV-AI 31, PROV-AUTH 10, PROV-COMMS 5, PROV-CONTENTPACK 4, PROV-EMAIL 7, PROV-MEDIA 37, PROV-PAYMENTS 4, PROV-SHORTLINK 20, PROV-SOCIAL 45 (44 unregistered), PROV-STORAGE 14, PROV-VPN 16, UI 34/15/19, WORKFLOW 28/26/14. Tracker: entry `PM-SV-feature-parity-v2` in `tracker.overrides.json`, status integration-tested (backend and service level only; not a browser or live-provider claim).

## 12. Not verified

- No live Bluesky, Clerk, Inngest server, MuAPI, Stripe or LLM was contacted: Bluesky publishing, Inngest function bodies, payments, AI generation, email sending and real Clerk sessions are untested here. SSO ran against fake host apps with the real handler, not live Clerk.
- Frontend vitest and browser parity were not run in this slice (UI parity slice follows); the screenshots are only the SSO flows.
- `/media-mcp` was checked only with `mediaEnabled` set in the fixture; the default (not mounted) state was inferred from source.
- The hook was exercised only with the mock module (B2a), not the real SmartVideo tools module.
- Calendar share with `SMARTVIDEO_CALENDAR_SHARE=1` and `/api/inngest` served with a live Inngest sync were not re-run in this slice; only the registry and the 404 state were.
- Scale-to-zero on the real host (Beam) was not run; no cold-start timing; Redis polling is not shown to be harmless to the platform's sleep rule.
- 48 of 727 routes were not probed (streaming, uploads, OAuth callbacks needing a provider, long polling); they are covered by source identity and unit tests only. Mutating routes were probed with empty bodies, so success paths of most writes were not driven.
- Tests: 47 skipped or pending in patched (22 in upstream); the 22 shared skips are identical, the extra 25 are the two patch-added real-database specs (`smartvideo-native-publish.realdb.spec.ts` 8, `smartvideo-channels.realdb.spec.ts` 17), skipped because no test database URL was set; they were not run here.
