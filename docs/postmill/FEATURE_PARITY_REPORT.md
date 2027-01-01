# Feature, function and agent-logic parity: shipped Postmill backend vs pristine upstream

Scope: the backend we ship (`vendor/postmill` + patches `0001`..`0009` + brand layer, applied to a copy by `services/postmill/apply-patches.sh`) against the pristine upstream tree (`postmill-ai/postmill-app` @ `21505377e1fdb4560b26856d86c9ab19465953c4`, `git archive`). The frontend was compared separately in a real browser: see `UI_PARITY_REPORT.md` (not redone here). Nothing in `vendor/`, the patches or the brand layer was changed. Evidence: `docs/postmill/evidence/feature-parity/` (identical in both repositories).

## 1. Result in one paragraph

No UNEXPECTED difference was found. Every difference between the two builds traces to a carried patch (0001 publish gate and 0009 native Bluesky for provider registration, 0005 for schedules, 0008 for the three new `/smartvideo/*` routes, 0003 hook which is inert when unset). The strongest proof: with `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` set to all 45 upstream social providers, the patched build's agent tool map, specialists, instructions, MCP surface and provider registry are byte-identical to upstream (section 3.4), and its live HTTP probe differs only on the 3 new routes and on Bluesky's removed "Service" field (section 4.2). Things that were NOT exercised are in section 10. Source identity alone was never counted as runtime verification.

## 2. Method and rig

| Item | Value |
|---|---|
| Trees | `upstream/` (git archive of the pinned commit) and `patched/` (vendor + patches + brand layer), both at the same pin; same `package.json` and `pnpm-lock.yaml` (cmp) |
| Toolchain | Node v24.22.3 (`/opt/node24`), pnpm 10.34.4 (frozen lockfile, offline store), vitest 4.1.11, `nest build` (backend only, one tree at a time) |
| Services | local throwaway PostgreSQL 16 (pgvector; DB copied from a template for each run) and Redis 7 on :6390. No Docker, no network database, no production Supabase |
| Auth | dev-only fixture: JWT signed with the local throwaway secret for the local fixture user (see `evidence/postmill-ui/README.md`); a local test API key row (sha256 of a fixed throwaway string) inserted into the throwaway DB copy for the MCP probe |
| Deployment env | "deploy": `SMARTVIDEO_SCALE_TO_ZERO=1 SMARTVIDEO_SSO=1`, `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` empty, `SMARTVIDEO_AGENT_TOOLS_MODULE` unset (per `DEPLOYMENT_CONFIGURATION.md`). "unset": none of these. Extra patched runs: all social providers allowed ("allsocial"), a MOCK hook module ("hookstub", `scripts/hook-stub-module.cjs`, one fake tool, labelled mock), supervisor off (`AGENT_SUPERVISOR_ENABLED=false`, "flat") |
| LLM / paid calls | none. No AI keys, no provider credentials. Tool calls hit only the local DB |

Scripts (all in `evidence/feature-parity/scripts/`): `introspect.cjs` (boots the real built `AppModule` without a listener and dumps routes, `ProviderKernel.listManifests()`, Inngest function configs, `LoadToolsService.loadTools()`, the supervisor and the four specialists built by the real builders, instructions under 6 request contexts, tool schemas via `z.toJSONSchema`), `diff-introspect.py`, `static-routes.cjs` (TypeScript-AST decorator extraction, static), `run-live.sh` + `probe.cjs` + `mcp-probe.cjs` (live backend on :3000), `run-tests.sh` + `compare-tests.py`, `rollup.py`.

Runtime vs static: agent logic, routes, providers and workflows below are RUNTIME extractions from built apps unless labelled static. `static-routes.cjs` is static and is used only as a cross-check and to map routes to controller files.

## 3. Agent logic (most important)

### 3.1 Agents (runtime, `LoadToolsService.agent()` and each builder; 3 env sets x 6 request contexts)

Compared for upstream vs patched under "unset", "deploy" and "flat" (supervisor off): agent id/name/description, tool names per agent, `hasModel`/`hasMemory`, the full instruction text under contexts plain, ui=true user, mcp, comms, comms with a pending confirmation, and an ag-ui view. Date lines normalised to `<now>`.

| Agent | id | tools (same in both) | instructions upstream vs patched |
|---|---|---|---|
| supervisor | `postmill` | `integrationList` (+ sub-agents content, media, analytics, ops) | identical in all 6 contexts |
| content | `content` | 7: brandMemoryReindex, brandMemorySearch, brandProfile, generatePostContent, ragSearch, runContentPipeline, runGenerator | identical |
| media | `media` | 10: designerDesign, filesSearch, generateImageTool, generateVideoTool, listMediaModels, listMediaProviders, mediaJobStatus, mediaStudioGenerate, stockSearch, uploadFromUrlTool | identical |
| analytics | `analytics` | 5: analyticsOverview, analyticsPost, bestTime, recommendations, watchlist | identical |
| ops | `ops` | 14: approveDraft, campaignCreate/Dashboard/Tag/Update, commentReply, commentsInbox, deletePost, getPost, integrationSchedulePostTool, integrationSchema, listPosts, reschedulePost, triggerTool | identical |
| flat agent (`AGENT_SUPERVISOR_ENABLED=false`) | `postmill` | all 37 | identical |

The tool-name arrays (`OPS_TOOL_NAMES`, `MEDIA_TOOL_NAMES` etc.) and `SUPERVISOR_TOOL_NAMES` are equal. The greeting string is frontend (`agent.chat.tsx`, patch 0007 brand) and is covered by the UI report, not here. There are NO instruction-text differences to quote verbatim: the backend instruction strings are byte-for-byte equal (the supervisor/flat templates live in the identical `load.tools.service.ts` except for the hook).

### 3.2 Tools (runtime): 37 tools in both builds

Compared per tool: key, id, description, input schema, output schema, `mcp` annotations, `execute` present. 36 of 37 are identical. The single difference (`data/diff-unset.json`):

```
tool integrationSchema, inputSchema.platform.description
- platform identifier (akkoma, bluesky, devto, discord, discourse, dribbble, facebook, friendica, gmb, gotosocial, hashnode, instagram, instagram-standalone, kick, lemmy, line, linkedin, linkedin-page, listmonk, mastodon, matrix, medium, mewe, misskey, moltbook, nostr, odysee, peertube, pinterest, pixelfed, reddit, sharkey, skool, slack, telegram, threads, tiktok, tumblr, twitch, vk, whop, wordpress, wrapcast, x, youtube)
+ platform identifier (bluesky)
```

Classification: INTENDED (patches 0001 and 0009): the tool interpolates `IntegrationManager.getAllowedSocialsIntegrations()`, i.e. the registered social providers. Only Bluesky is registered in our build. This is the only tool whose definition depends on provider registration.

### 3.3 Firewall, comms gate, permissions

`ToolFirewallService` and `CommsConfirmationGate` source hashes are identical in both trees. Runtime: the same 37 tools are wrapped in the same order (gate outside, firewall inside; read-only tools, i.e. `mcp.annotations.readOnlyHint === true`, are not gated). The lists of outward (gated) and read-only tools are equal (`data/introspect-*.json`, `agentLogic.guards`). Firewall defaults were exercised on the live service object: clean input allowed; control characters blocked; 300000-byte input blocked (limit 262144); `deniedTools` empty in both. The comms-gate and firewall behaviour under test is covered by the upstream specs (section 7). Not exercised end-to-end: a real comms (chat-app) turn parking a tool call (needs a chat provider and a model).

### 3.4 Hook proof (patch 0003)

* Hook unset: the tool maps differ only by the `integrationSchema` string above. To remove that cause, the patched build was started with all 45 upstream social providers allowed (`patched-allsocial`): `toolMapIdentical = true` (37 tools, ids, descriptions, input and output schemas, mcp annotations), identical specialists and supervisor, identical provider registry (193 = 193), identical MCP `tools/list` and 20 identical MCP calls, identical live HTTP probe except the 3 new routes and Bluesky's field (4.2). So with the hook unset `loadTools` returns exactly what upstream returns.
* Hook set to a MOCK module (one fake tool `svStub` assigned to media): the only changes are the new tool key (38 tools) and `svStub` appended to the media specialist's tool list; nothing else moves (`data/diff-hookstub-vs-unset.json`). This is a mock, not the real SmartVideo tools.

### 3.5 MCP surface (live)

`/mcp/<local test key>` (streamable HTTP) on both live backends: `tools/list` returns 42 entries in both: the 37 tools plus `ask_postmill`, `ask_content`, `ask_media`, `ask_ops`, `ask_analytics`; lists are equal (`data/mcp-*.json`). 20 `tools/call` runs of read-only tools with minimal arguments (integrationList, integrationSchema bluesky/x/youtube, listPosts, listMediaProviders, listMediaModels, analyticsOverview, bestTime, recommendations, watchlist, commentsInbox, filesSearch, brandProfile, campaignDashboard, mediaJobStatus, getPost, ragSearch, brandMemorySearch, analyticsPost): 18 identical (several return an identical error or empty result because the rig has no AI, no data and RAG is off: e.g. `ragSearch` "RAG is not enabled for this organization", `listMediaProviders` an MCP output-validation error that is upstream's own behaviour in both); 2 differ as intended: `integrationSchema` for `x` and `youtube` returns the real schema upstream and `settings: {}` patched (providers unregistered, patch 0001). With all social providers allowed these two are identical too.

## 4. Routes

### 4.1 Route table (runtime, express router of the booted app; static cross-check)

| | upstream | patched |
|---|---|---|
| runtime routes (method + path, incl. 1 `all` route expanded to 30 methods) | 702 | 705 |
| common | 702 | 702 |
| only in patched | | `GET /smartvideo/publish/preview`, `POST /smartvideo/channels/sync`, `POST /smartvideo/publish/now` (patch 0008 and 0009; `smartvideo-channels.controller.ts`, `smartvideo-publish.controller.ts`) |
| only in upstream | none | |
| static decorator handlers | 626 | 629 (same 3) |

Deploy env and unset env give the same route tables. `openapi.yml`: generated from the running app (`openapi-dump`) 632 operations upstream and equal to the tree's `openapi.yml` (zero drift); patched generates 635 and the shipped `openapi.yml` (verbatim upstream) lists 632: the 3 new routes are not in it. Classification: INTENDED consequence of 0008/0009 (low severity documentation drift; upstream's CI drift gate would flag it, but we do not run it).

### 4.2 Live HTTP probe (both builds on :3000, deploy env, same DB template, one at a time)

675 union routes. 42 skipped (stream/oauth-connect/MCP/destructive/auth/payment). Every GET without auth and with auth; every non-GET without auth and with auth and an empty JSON body (GETs first so the fixture user survives). Authenticated status distribution (patched): 200 x189, 201 x15, 302 x2, 400 x283, 401 x2, 403 x21, 404 x110, 409 x2, 500 x8, 503 x1 (500/503 are identical on both: routes needing AI, storage or providers the rig lacks). Compared status code and JSON key shape (not values): 1255 comparisons identical, 11 differ:

| Route | upstream / patched | Class |
|---|---|---|
| `GET /integrations`, `GET /integrations/`, `GET /channels/config/providers` (auth) | key shape: upstream providers carry `customFields[].defaultValue`; patched lists only the registered providers and Bluesky has no `service` custom field | INTENDED: 0001 (registration) and 0009 (service fixed to bsky.social; `libraries/providers/bluesky/src/v1/social.adapter.ts`). With all social providers allowed only the Bluesky field remains |
| `GET /integrations/:identifier/internal-plugs` (identifier `x`) | 404 / 200 `{internalPlugs: []}` | INTENDED: 0001; `x` is registered but not enabled upstream (404), unregistered in patched (unknown provider branch) |
| `GET /public/v1/social/:integration` (`x`) | 404 / 400 `{msg}` | INTENDED: 0001, same cause |
| the 3 `/smartvideo/*` routes | 404 / 401 (no auth) and 400 (auth fixture, validation) | INTENDED: new routes 0008/0009 with their own service-to-service auth |

Side effects: after the mutating subset, exact row counts of all 138 public tables are identical between upstream and patched (`data/rowcounts-*.csv`). Re-run of patched with all social providers allowed: 1257 identical, the same 9 listed above remain (Bluesky field + 3 new routes).

Limits: mutating routes got an empty body, so deeper handler logic behind validation (400) was not exercised; status/shape only, not values.

## 5. Inngest function registry (runtime, `InngestService.getFunctions()` with `getConfig`)

| Env | upstream | patched | only upstream | only patched | changed triggers |
|---|---|---|---|---|---|
| unset | 74 | 29 | 45: `autopost-process`, `missing-post-finder`, 43 x `post-publish-<provider>` (patch 0001) | 0 | 0 |
| deploy (`SCALE_TO_ZERO=1`) | 74 | 22 | the 45 above + 7 removed by patch 0005: `agent-digest`, `analytics-collection`, `comments-collection`, `comms-matrix-sync`, `digest-email-daily`, `digest-email-weekly`, `payments-expire-canceled` | 0 | `media-jobs-poll` cron `* * * * *` -> event `media/sweep`; `org-portability-expiry` cron `17 * * * *` -> `45 3 * * *` (patch 0005) |

All other 22 functions are registered with identical triggers. All differences INTENDED. Function bodies were not executed (USE_INNGEST false, no Inngest server): this is registry verification only, plus the specs in section 7.

## 6. Provider registry (runtime, `ProviderKernel.listManifests()`)

upstream 193 registrations, patched 149 (unset and deploy env alike; allsocial = 193). The 44 missing are exactly the 44 social providers other than `bluesky`; zero non-social providers differ (AI, media, storage, payments, comms, email, shortlink, VPN, auth and content packs are all present in both). Inventory items marked `excluded` in `tracker.overrides.json`: 39 `PM-PROV-SOCIAL-*` (45 minus bluesky and the 5 MuAPI candidates youtube, tiktok, instagram, instagram-standalone, facebook) plus the 3 workflow items (`post-publish`, `autopost-process`, `missing-post-finder`) = 42. All 42 verified unregistered in the patched build (the 5 candidates are unregistered too: 44 social registrations absent in total). Nothing else vanished. Bluesky (browser-verified rule) is registered in both.

## 7. Tests (vitest, both trees, one tree at a time, same env)

Roots run: `libraries/helpers`, `libraries/providers`, `libraries/nestjs-libraries`, `apps/backend`, `apps/commands`, `apps/sdk`. Not run: `apps/frontend` (4012 upstream / 4099 patched pass, per `UI_PARITY_REPORT.md`), `apps/extension` (no vitest target run), `e2e` and the `test:int` integration config (need browsers or a full stack).

| Root | upstream tests (pass/fail/skip) | patched tests (pass/fail/skip) |
|---|---|---|
| libraries/helpers | 81 / 0 / 0 | 81 / 0 / 0 |
| libraries/providers | 3939 / 0 / 10 | 4040 / 0 / 10 |
| libraries/nestjs-libraries | 8389 / 2 / 12 | 8470 / 2 / 37 |
| apps/backend | 1278 / 0 / 0 | 1319 / 0 / 0 |
| apps/commands | 22 / 0 / 0 | 22 / 0 / 0 |
| apps/sdk | 15 / 0 / 0 | 15 / 0 / 0 |
| total | 13743 tests | 13991 tests |

Per-test comparison (matched on file + full name): 13736 in both: 13712 passed/passed, 22 skipped/skipped, 2 failed/failed, 0 pass-upstream-fail-patched, 0 fail-upstream-pass-patched. The 2 failures are the same on both: `ai-designer-conductor.service.spec.ts` `_generateSceneVideos` (2 tests expect a relative `/uploads/..` URL but the rig `.env` sets `FRONTEND_URL`); both pass on both trees when `FRONTEND_URL`/`MAIN_URL` are unset (rerun, 198/198). Rig artefact, not a defect. 7 upstream tests have no counterpart: 5 `ai-rag.repository.spec.ts` tests rewritten by patch 0002 (pgvector qualification) and 2 `design-share` tests whose names embed a timestamp. 255 tests exist only in patched (patch specs: Bluesky security, native publish, channel sync, scale-to-zero, native gate, etc.), all passed. All upstream agent-related specs (`chat/**/*.spec.ts`, firewall, specialist builders, comms) pass on both. Frontend component specs excluded (see above). These are mostly unit specs with mocked services (labelled mocks); specs that need Postgres or Redis used the local throwaway services.

## 8. Roll-up per inventory category (428 entries)

Each entry is counted once at the highest verification actually exercised ("Runtime-exercised": API entries are counted when at least one of their routes was probed with identical status and shape, with the caveats of 4.2; agent tools when called over live MCP; AGENT mcp-server and mastra-service via the live MCP server). "Runtime definition/registry only" = extracted from the running app (agent/tool definitions, registered provider, registered Inngest function) but not executed. "Intentionally different" counts entries whose source or runtime registration differs because of a patch.

| Category | Items | Identical source | Modified source | Runtime-exercised (live HTTP/MCP) | Runtime definition/registry only | Unit-test only (mocks) | UI parity report (not redone) | Intentionally different (patch) | UNEXPECTED | Not exercised |
|---|---|---|---|---|---|---|---|---|---|---|
| AGENT | 10 | 10 | 0 | 2 | 7 | 1 | 0 | 0 | 0 | 0 |
| AGENTDOC | 13 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 13 |
| AGENTTOOL | 37 | 37 | 0 | 18 | 19 | 0 | 0 | 1 | 0 | 0 |
| API | 69 | 68 | 1 | 61 | 0 | 3 | 0 | 3 | 0 | 5 |
| MEDIAPROVIDERUI | 35 | 35 | 0 | 0 | 0 | 0 | 35 | 0 | 0 | 0 |
| MEDIATOOL | 6 | 5 | 1 | 0 | 0 | 0 | 6 | 1 | 0 | 0 |
| PLATFORM | 6 | 6 | 0 | 1 | 0 | 2 | 0 | 1 | 0 | 3 |
| PROV-AI | 31 | 31 | 0 | 0 | 31 | 0 | 0 | 0 | 0 | 0 |
| PROV-AUTH | 10 | 9 | 1 | 0 | 10 | 0 | 0 | 1 | 0 | 0 |
| PROV-COMMS | 5 | 5 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| PROV-CONTENTPACK | 4 | 4 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| PROV-EMAIL | 7 | 7 | 0 | 0 | 7 | 0 | 0 | 0 | 0 | 0 |
| PROV-MEDIA | 37 | 37 | 0 | 0 | 37 | 0 | 0 | 0 | 0 | 0 |
| PROV-PAYMENTS | 4 | 4 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| PROV-SHORTLINK | 20 | 20 | 0 | 0 | 20 | 0 | 0 | 0 | 0 | 0 |
| PROV-SOCIAL | 45 | 44 | 1 | 0 | 45 | 0 | 0 | 45 | 0 | 0 |
| PROV-STORAGE | 14 | 14 | 0 | 0 | 14 | 0 | 0 | 0 | 0 | 0 |
| PROV-VPN | 16 | 16 | 0 | 0 | 16 | 0 | 0 | 0 | 0 | 0 |
| UI | 33 | 20 | 13 | 0 | 0 | 0 | 33 | 13 | 0 | 0 |
| WORKFLOW | 26 | 24 | 2 | 0 | 25 | 0 | 0 | 12 | 0 | 1 |
| **Total** | **428** | **409** | **19** | **82** | **244** | **6** | **74** | **77** | **0** | **22** |

Notes. Source-identical 409, modified 19 (as in `inv-vs-patched.json`; modified: auth controller, designer, generic auth provider, bluesky, 13 UI components, 2 workflows). AGENTDOC (13) are Markdown notes in `agents/`: byte-identical, not runtime artefacts, hence "not exercised". PLATFORM not exercised: browser extension, e2e tests, i18n (locale JSON is modified by the brand layer; checked by UI parity only). `PM-WORKFLOW-track-run` is not an Inngest function. UI, MEDIATOOL and MEDIAPROVIDERUI (74) are covered by the browser A/B and frontend vitest in `UI_PARITY_REPORT.md`, not per item. The per-entry file is `data/rollup.json`. 82 "runtime-exercised" entries are 61 API controllers, 18 agent tools, 2 agent infrastructure files and openapi; PROV-* entries are registry-verified only (no provider was called: no credentials).

## 9. UNEXPECTED differences

None found among: 36 identical tool definitions + 5 agents x 6 contexts x 3 env sets, 702 common routes, 1255 identical live probe comparisons, 18 identical MCP calls, 13736 per-test results, 22 identical-trigger Inngest functions and 149 identical provider registrations. Findings worth fixing later (not defects of parity, no patch changed in this task):

1. Low: `openapi.yml` in the shipped tree does not list `GET /smartvideo/publish/preview`, `POST /smartvideo/channels/sync`, `POST /smartvideo/publish/now`. Proposed fix: have patch 0008/0009 regenerate `openapi.yml` (`tools/codegen/generate-openapi.mjs`) or document the exclusion.
2. Low (rig, not product): the rig `.env` sets `FRONTEND_URL`, which fails 2 upstream `ai-designer-conductor` tests on both trees; unset it when running the suite.

## 10. Overpromise under our deployment (recorded only, nothing changed)

The instruction texts and tool descriptions are upstream's and assume every channel is registered and publishable. Under deployment (only Bluesky registered, publish workflows removed, `SCALE_TO_ZERO=1`):

| Where | Text | Why it overpromises |
|---|---|---|
| supervisor and flat instructions | "Schedule posts to connected channels now or in the future" | `integrationSchedulePostTool` (`type` `draft` / `schedule` / `now`) stores the post and emits `post/publish`, but no function handles it (`post-publish-*`, `autopost-process` and `missing-post-finder` are not registered, patch 0001). Nothing is published; Bluesky Publish Now needs the signed approval flow (0009) which the agent does not drive |
| flat instructions | "We schedule posts to channels (facebook, instagram, x, linkedin, etc.)" and the thread rules for Threads/Bluesky/X/LinkedIn/Facebook | those providers are unregistered; `integrationSchema` accepts only `bluesky` |
| ops instructions, `integrationSchedulePostTool`, `approveDraft` ("so it can be scheduled/published"), `reschedulePost` ("new publish date") | publish semantics | same cause: dates are planning only |
| `integrationSchema` / `triggerTool` descriptions | generic "social media post" schema and provider tools | only Bluesky returns a schema, `settings: {}` for the rest; provider helper tools absent |
| analytics specialist and tools (`analyticsOverview`, `bestTime`, `recommendations`, `analyticsPost`, `watchlist`) | "how are my channels doing", competitor tracking | `analytics-collection` is removed under scale-to-zero and no social provider supplies metrics: empty overviews (verified: empty results on both builds in the rig) |
| comments (`commentsInbox`, `commentReply`) | "synced social comments", "reply ... on a published post" | `comments-collection` removed (0005) and providers absent: inbox stays empty, replies cannot reach a network |
| `campaignDashboard` | "engagement KPIs" | depends on analytics collection |
| media tools (`generateImageTool`, `generateVideoTool`, `mediaStudioGenerate`, `listMediaProviders`) | generation via configured providers | work only when an AI/media key is configured in the deployment; the instructions do not say so |
| content `runContentPipeline` | "multi-platform copy" | copy for platforms that cannot be published from this build |

## 11. Not verified

* Any live provider (social, AI, media, storage, payments, comms, email), real credentials, real Inngest server execution of any function body.
* Any live LLM run: agent turns, delegation between supervisor and specialists, the comms (chat-app) confirmation parking path with a real thread, brand voice injection from a real brand row, tool selection quality.
* Stripe and billing paths (probe skipped them); signed-in SmartVideo host pages and the SSO success path; the Publish Now approval flow end to end; hook with the real SmartVideo tool module (only a mock was used).
* Production: no deployed build, no Supabase, no production environment values; `SMARTVIDEO_SSO=1` set but the broker not exercised.
* Mutating routes were called with empty bodies only; status and key shape were compared, values were not.
* Frontend, e2e (Playwright), browser extension, i18n correctness beyond the UI report, the `test:int` integration config and `apps/extension` tests.
* Static vs runtime: `static-routes.cjs` output is static; everything else listed as runtime ran against built code.
