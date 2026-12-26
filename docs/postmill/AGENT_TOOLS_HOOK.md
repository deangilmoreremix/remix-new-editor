# SmartVideo agent-tools hook (patch 0003) on upstream Postmill v2.0.0

> Written 2026-12-22 on dev branch `claude/stoic-ramanujan-5qq1d1` (not deployed). Identical in remix-new-editor and OpenHiggsBolt. Patch: `services/postmill/patches/0003-smartvideo-agent-tools-hook.patch`. Evidence: `docs/postmill/evidence/v2-b2a/`. What was and was not run: see "Verification" at the end. This is slice B2a of `V2_MOVE_STATUS.md`.

## What it is

An **optional, off-by-default** seam that lets the host add its own agent tools (the ones in `services/postmill/agent-tools`, bound to the host's services by the host's composition root, which is **not** in this repository's patch) to Postmill's agent, to its specialists and to its `/mcp` server. With `SMARTVIDEO_AGENT_TOOLS_MODULE` unset nothing changes: `loadSmartVideoTools()` returns `{}` and touches no shared state. Measured on the booted, built tree: the introspection dump (tool map with JSON schemas, specialists, tool-name constants, agent instructions in six request contexts, routes, providers, Inngest ids) and the live `/mcp` `tools/list` are identical to a build of the same tree without patch 0003 (`data/diff-upstreamequiv-vs-patchedunset.json`: the only difference is the label).

## Why v2.0.0 needed a rewrite

v2.0.0 added `tools/tool-permissions.ts` (`TOOL_PERMISSIONS`, `resolveToolPolicy`) and `requireToolPermission` in `tool.helpers.ts`: a tool with no entry is **denied** ("no permission policy registered"). Its comms gate now parks every non-`readOnlyHint` tool for approval in the web agent (Redis record, approve route `/copilot/confirmations/:id`) and in chat apps. The 1.6.0 hook neither declared policies nor knew about parking, so every hook write tool would have been denied. The new hook adds a **policy-registration seam** and validates everything before anything is registered.

## Design decisions

| Question | Decision |
|---|---|
| Where do policies live? | `registerExternalToolPolicy(name, policy)` in `tool-permissions.ts`, into a private map beside `TOOL_PERMISSIONS` (which is not edited, so upstream's `guard-coverage.spec.ts` keeps its meaning). It cannot replace a built-in entry; registering the same policy again is a no-op (the agent and the MCP server both call `loadTools()` at boot); a different policy for a registered name throws. `resolveToolPolicy` falls back to this map. |
| Missing policy | **Load error naming the tool**, nothing registered. At run time an unregistered tool is still denied by `requireToolPermission` (fail closed twice). |
| Who enforces permissions? | The hook wraps every tool's `execute`: `checkAuth(...)` first (binds organization, user and access mode from the authenticated request: MCP auth info / async storage, never from the model or the arguments), then `requireToolPermission(...)` against the registered policy, then the tool. Same two calls upstream's own tools make first, but independent of the tool author. |
| Firewall and comms gate | `LoadToolsService.loadTools()` wraps each hook tool as `commsGate.wrap(name, firewall.wrap(name, tool))`, the order upstream uses (gate outside, firewall inside). |
| Approval | **Single approval, upstream's.** Write-class tools carry no `readOnlyHint`, so in the web agent and in chat apps the gate parks the call (RBAC checked before parking and again on the confirmed run); the user approves in upstream's card or with YES. Our own `approvals.ts` store is not a second prompt for these. Anything that publishes is out of this hook (below) and keeps the separate server-signed approval of slice B2b. |
| Publishing | **Never.** MuAPI is the exclusive social publisher. A policy `sideEffect` of `publish` (or `schedule`, `autopost`, `post`, or anything not `read`/`write`/`paid`) is a load error at boot, with a test. Because the loader cannot inspect what a handler does, a tool that declares `write` but publishes is a contract violation caught only by review; the contract below says so. |
| Over MCP | Read tools need `mcp:read`; write tools need `mcp:posts:write` (granted only to system owner/admin keys and OAuth consents clamped to them); headless runs are read-only. Upstream does not park MCP calls (the API key and its scopes are the authorization of that surface) and neither does the hook; this is the same contract as upstream's own write tools. |
| `/media-mcp` | Separate server from the `@reaatech/media-pipeline-mcp-server` package with its own tool set and its own approval handling; hook tools are not added to it. They appear in `/mcp` (and `/mcp/:id`, `/sse`), in the specialists and in the flat agent. |

## The contract a host module must satisfy

`SMARTVIDEO_AGENT_TOOLS_MODULE` names a module (absolute path or package) that exports:

```ts
export async function createSmartVideoTools({ createTool }): Promise<{
  tools: Record<string, Tool>                      // keys match ^[A-Za-z][A-Za-z0-9]{0,63}$; Tool = what createTool returns
  policies: Record<string, {                       // exactly one per tool
    sideEffect: 'read' | 'write' | 'paid'          // paid is a write (parked like one); any other value, publish included, is rejected
    permissions: ToolPermissionRequirement[]       // non-empty; { resource, action } or { anyOf: [...] }
  }>
  assignment?: { media?: string[]; ops?: string[] }   // names of THESE tools, appended to the media / ops specialist lists
}>
```

`createTool` is Mastra's, passed in so the module does not need its own copy. `permissions` use the resources upstream already uses (`channels`, `posts`, `media`, `analytics`, `comments`, `brands`) and the actions `create`, `read`, `update`, `delete` (`manage` is refused). Rules the loader enforces, each throwing `SmartVideo agent tools hook: tool "<name>" ...` at agent build time (so a bad module stops the backend from booting rather than registering half a set):

1. every tool has a policy and every policy has a tool;
2. `sideEffect` is `read`, `write` or `paid` (never a publishing class);
3. permissions are non-empty, use a known resource and action, and match the class: a read tool lists only `read` actions, a write tool lists none (a read-only role must not satisfy a write tool);
4. `tool.id === name` (the gate keys its parking exemptions and its confirmation registry by id; a tool must not borrow `commentReply` or `mediaStudioGenerate`);
5. `mcp.annotations.readOnlyHint` is `true` for a read tool and absent or `false` for a write tool (this annotation is what makes the gate park a call, so a write tool cannot opt out);
6. the name does not collide with an upstream tool (or an `Object.prototype` name);
7. `assignment` keys are only `media` and `ops`, and name only tools of this module.

Tool code must read the organization and user only through `parseOrg(context)` / `parseUser(context)` (after the hook's `checkAuth`), never from its input. Handlers must not publish, schedule or autopost. If the module fails to import or does not export `createSmartVideoTools`, loading throws.

## The SmartVideo tool bundle (`services/postmill/agent-tools`)

> Added 2026-12-23 (slice "agent-tools bundle"). `createSmartVideoToolBundle(deps)` now returns `{ tools, policies, assignment }` exactly as the contract above requires. The earlier gap (no `policies`, a `publish` class and the tool `smartvideoPostmillPublish`) is closed: **there is no publishing tool and no publishing class in the bundle**, and the bundle's own types cannot express one. Publishing stays only in the explicit-approval flow (Bluesky native Publish Now with the host-signed approval, MuAPI through the host UI).

### The 16 tools

Classes and permissions are in `SMARTVIDEO_HOOK_POLICIES` (`registry.ts`); `createSmartVideoToolBundle` refuses to build if a policy and the tool's own spec disagree. Permission names are the ones upstream already uses (`tool-permissions.ts`); a read tool lists only `read` actions, a write or paid tool none. "Adapter-backed" means the port is meant to be bound by the host to an existing, tested adapter; **no port is bound to a live service anywhere yet** (see "What is not connected").

| Tool id | Class | Permission | What it does | Host service behind the port | Status |
|---|---|---|---|---|---|
| `smartvideoBusinessProfileList` | read | `brands:read` | List/search the customer's saved business profiles (Lead Finder / Scrapling results) | SmartVideo `GET /api/personalization/business-profiles` | adapter-backed port, stub only here |
| `smartvideoBusinessProfileGet` | read | `brands:read` | One saved profile with its discovery profile | same | same |
| `smartvideoBulkCampaignStatus` | read | `brands:read` | List or read bulk discovery campaigns (progress only) | SmartVideo `GET /api/personalization/bulk-campaigns` | same |
| `smartvideoOpenverseSearch` | read | `media:read` | Openly licensed images/audio with credit lines | SmartVideo `/api/openverse/*` | same |
| `smartvideoPexelsSearch` | read | `media:read` | Pexels photos/videos | SmartVideo `/api/pexels/*` | same |
| `smartvideoPixabaySearch` | read | `media:read` | Pixabay images/videos | SmartVideo `/api/pixabay/*` | same |
| `smartvideoRenderBatchPrepare` | read | `media:read` | An ordered render PLAN (renders nothing; rendering happens in the customer's browser) | `projects.existingProjectIds` | same |
| `smartvideoBulkGenerationPlan` | read | `media:read` | Free / Hybrid / Full AI plan and price. Free answers locally with zero adapter calls; Hybrid and Full only price (job count, USD or "unknown") and start nothing | `muapi.planBatch` = `buildPlanFromRequest` (host-core `plan.ts`) over MuAPI's `planGeneration` | adapter-backed port, stub only here |
| `smartvideoMuapiJobStatus` | read | `media:read` | Status of one generation job of this tenant; result URLs without query strings, none until the job succeeded | `muapi.jobStatus` = `MuapiGenerationAdapter.getJob` (tenant-scoped store) | same |
| `smartvideoMuapiAccountList` | read | `channels:read` | Connected MuAPI accounts (id, platform, name, usable). Listing only | `muapi.listAccounts` = `discoverAccounts` (`muapi/src/publish/accounts.ts`) | same |
| `smartvideoPostmillDraftGet` | read | `posts:read` | Read one Postmill draft | `postmill.getDraft` (Postmill public posts API) | same |
| `smartvideoBulkProjectsCreate` | write | `media:create` | Free Personalization Mode: rows to editable video PROJECTS (invalid rows and duplicates reported); `paidCalls: 0`, renders nothing | `projects.buildFactoryProjects` = `bulkVideoFactory.ts`; `getMaster`, `saveFactoryProjects` | same |
| `smartvideoPostmillDraftCreate` | write | `posts:create` | A Postmill DRAFT (no date, never sent) from a finished public https video | `postmill.createDraft` (posts API, type `draft`) | same |
| `smartvideoCampaignCreate` | write | `posts:create` | A planning campaign folder | `postmill.createCampaign` | same |
| `smartvideoCalendarPlanEntry` | write | `posts:update` | A planning note on a campaign: an intended date; schedules nothing | `postmill.addPlanningEntry` | same |
| `smartvideoMuapiGenerate` | **paid** | `media:create` | ONE paid image/video/audio generation, only with the person's SpendAuthorization for that exact plan, within the hard per-call maximum | `muapi.plan` / `muapi.generate` = `MuapiGenerationAdapter` (`planner.ts`, `spend.ts`) | same |

The tools work over **ports** (`ports.ts`) so the folder imports nothing from either host app; the host binds the ports in its composition root. The ports and the adapters they are meant to wrap: `smartvideoFor(actor)` (an HTTP client acting as the signed-in customer), `projects` (bulkVideoFactory), `postmill`, `muapi` (planner, generation adapter, `discoverAccounts`), `entitlements`, and the optional `approvals` store.

### What every tool does (the guard, `permissions.ts`)

Order: trusted identity (organization, user, access from request context only; arguments naming an org, user, role, scope, approval or authorization are refused) → strict schema, 256 KiB cap, no control or direction-override characters → access mode per class (headless runs are read-only; MCP needs `mcp:read` / `mcp:posts:write`, and a paid tool is **never** reachable over MCP) → untrusted-content taint (after third-party text was read, unattended writes are refused) → entitlement → URL rules (https, no private addresses) → precheck → approval (paid only) → handler → output sanitising. Every port receives the actor from the trusted context, never from the arguments. Results are concise and carry no keys, tokens or signed URLs (job result URLs are cut to origin and path; account listings are an allow-listed set of fields; failures are reported generically).

**Paid tools.** `smartvideoMuapiGenerate` first returns `spend_authorization_required` with the plan hash and the quoted USD cost (and starts nothing). It runs only when trusted request context carries a `SpendAuthorization` that was issued by the host's approval store, is single use, was granted by the acting user, is bound to the plan hash of this exact request, is unexpired, and allows at least the quote. An unknown price is refused. A hard per-call maximum applies on top (`maxSpendUsdPerCall`, default 5 USD): a quote above it, or an authorization larger than it, is refused (`budget_cap_exceeded`). Without an approval store the tool refuses. In the web agent and in chat apps upstream's gate additionally parks the call for the member's approval (paid is a write).

**Free Personalization Mode makes zero paid calls.** `smartvideoBulkGenerationPlan` with `mode: "free"` is answered inside the tool without touching any MuAPI port; `smartvideoBulkProjectsCreate` and `smartvideoRenderBatchPrepare` have no MuAPI dependency. A unit test replaces every MuAPI port and `fetch` with a function that throws and runs the whole free flow in `user`, `comms` and `headless` modes. Hybrid and Full AI only price a plan; each paid job is a separate `smartvideoMuapiGenerate` call with its own approval.

**Descriptions tell the model the truth**: every tool's description ends with "This tool never publishes, schedules or posts anything; calendar dates are planning only", and the draft, campaign and planning tools say so in their own text.

### Not connected yet (no tested adapter exists, so no tool was added)

- Starting a Lead Finder / discovery run, or a Scrapling business-profile crawl, from the agent (the existing code is browser/route driven; only the saved results and campaign progress are readable).
- Personalization / Bulk Create **video output as a job**: rendering runs in the customer's own browser (one video at a time, `bulkRenderQueue.ts`); there is no server-side render job to create or poll, so the agent can prepare a plan but not render.
- Video Pages, Puck pages and Outreach links (no host adapter or API route to wrap).
- Entitlement checks are enforced inside every tool but are not a tool of their own.
- Starting a Hybrid or Full AI **batch** in one call (planning exists; execution is one approved job at a time through `smartvideoMuapiGenerate`).
- Publishing: deliberately never. Calendar dates are planning only.

### Host composition root (not done)

The ports must be bound inside the Postmill backend process (the module is `import()`ed by the hook). The host-core pieces are thin, but the bindings are not: `smartvideoFor` needs the customer's Clerk session or a service identity on each call, and MuAPI calls need the customer's MuAPI key, which by design (AG-01) never leaves the customer's browser and is not stored by SmartVideo. A composition root that cannot be tested without those credentials was therefore **not written**. Steps for the host: (1) a module exporting `createSmartVideoTools = ({ createTool }) => createSmartVideoToolBundle({ createTool, approvals, smartvideoFor, projects, postmill, muapi, entitlements, maxSpendUsdPerCall })`; (2) `smartvideoFor(actor)` returns an HTTP client that calls SmartVideo's own routes as that customer; (3) `muapi.planBatch` wraps `buildPlanFromRequest`, `plan`/`generate` wrap `MuapiGenerationAdapter` over a tenant-scoped store, `jobStatus` wraps `getJob`, `listAccounts` wraps `discoverAccounts`; (4) `approvals` is backed by the table the approval UI writes to with an atomic mark-used; (5) the approve route (`POST /copilot/confirmations/:id`) re-runs a parked call with a fresh request context that has no `spendAuthorization`, so a **paid tool cannot run in the patched backend until a later patch lets the host put the SpendAuthorization into that context**; until then it stays blocked after upstream's approval (this is the fail-closed state and is what the evidence shows); (6) set `SMARTVIDEO_AGENT_TOOLS_MODULE`.

## Verification (what was actually run)

Patched tree: fresh copy of `vendor/postmill` plus `SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh` (all patches apply with `patch -p1 -F0`, no offset, fuzz or reject; 0003 applies between `0002-...output` and `0004`).

- **Vitest, added by the patch**: `smartvideo.hook.spec.ts` (31 tests) and `load.tools.smartvideo.spec.ts` (5): off by default (no state touched), validation and every rejection (no policy, publishing class, unknown class, collision, id mismatch, readOnlyHint both ways, bad permissions, bad assignment, failed validation registers nothing), module loading (idempotent across repeated `loadTools()`), RBAC (read tool callable with `mcp:read` / role permission, denied without; write tool needs `mcp:posts:write`, refused headless; a viewer cannot park a write call), identity binding from the authenticated request, firewall and comms gate wrapping through the real gate and firewall classes, write tools parked (web and chat) and run once on approval with the role re-checked, org isolation (another org cannot claim a parked action, concurrent calls see their own org, arguments cannot name another org), specialist lists, the flat agent, and the `MCPServer` tool list. Mutation checks: removing the guard, allowing `publish`, dropping the readOnlyHint, id and collision checks each fails the specs.
- **Whole `src/chat` area** in the patched tree: 67 files, 641 tests pass (includes upstream's `guard-coverage`, `comms-confirmation.gate`, `start.mcp*`, `load.tools.service` specs).
- **`nest build`** (8 GB heap) exit 0, twice (before and after the identity-binding fix).
- **Booted `AppModule`** against a throwaway local Postgres 16 (migrations 0001, 0002, 0003 applied) and Redis: hook off: 37 tools, 42 on `/mcp` `tools/list`; with a MOCK module (`evidence/v2-b2a/scripts/hook-module.cjs`, one read and one write tool): 39 tools, 44 on `/mcp`; the specialists gain exactly the assigned names; the three contract violations (publishing class, no policy, name collision) make loading the tools throw with the messages above (observed in the introspection run of the built `AppModule`).
- **Live MCP over HTTP** (API keys in the throwaway DB): privileged key calls the read and the write tool; a non-privileged key calls the read tool and is refused the write tool with "mcp:posts:write scope required".

Not verified (slice B2a): the real SmartVideo tools module and composition root (host side; the bundle is covered by the next section); the approval card and the YES/NO chat path for a hook tool in a browser or a chat app (the parking is proven with the real gate class and an in-memory Redis, the live runs used `/mcp` only); any LLM run; Inngest; production data. Status in the tracker stays `unit-tested`.

## Verification of the bundle (2026-12-23, `evidence/v2-agent-tools-bundle/`)

- **Unit** (`services/postmill/agent-tools`, vitest): 277 tests. New `test/bundle.test.ts`: per-tool class and permission table; the REAL hook validation code (`smartvideo.hook.ts` and the patched `tool-permissions.ts`, produced by applying patch 0003 to copies of the two pristine vendor files; only its six Nest/Mastra imports are stubbed) accepts every tool, rejects a publishing tool or class (also `schedule`, `autopost`, `post`), a missing policy, a read tool without `readOnlyHint` and a write tool that claims it, enforces the registered permissions (a viewer cannot call a write tool, an editor can), blocks a paid tool without the approval payload and runs it once with a valid one; free mode never reaches a MuAPI port or the network (mutation check: calling a MuAPI port from the free path fails the test); tenant isolation with a two-organization fake host; schema rejection table; no secrets in outputs.
- **Live hook proof** with STUB adapters (real patched backend `patched2`, built; throwaway Postgres 16 and Redis; no LLM): `/mcp` `tools/list` shows exactly the 16 tools (58 = 42 upstream + 16) and no publish tool (`smartvideoPostmillPublish` answers "Unknown tool"); a read call works; a viewer key is refused the write and the paid tool it tried, and those refused calls never reach the adapters; an owner key's write runs (MCP is not parked upstream, see the table above); a paid call over MCP is refused (`access_denied`: MCP keys carry no paid scope). Through the real `LoadToolsService.loadTools()` chain and the real comms gate: a read runs; a write is refused for a viewer, **parked** for an editor with the stub untouched, claimable only by its own organization, run exactly once after the approve step and not again on a second approval; a paid call is parked, after approval **still blocked** without a SpendAuthorization (quote returned, nothing started), runs once with a host-minted one (the minting is SIMULATED in the script), and an authorization above the cap is refused; the free plan makes no MuAPI call. Files: `data/mcp-probe.json`, `data/mcp-stub-adapter-calls.log`, `data/gate-proof.json`.
- Not verified: any live MuAPI, Clerk, SmartVideo route or LLM; real adapters (all providers are stubs); the host composition root; a browser or the approval card; a chat app; Inngest. Status in the tracker: `PM-SV-agent-tools-bundle`, `integration-tested` at the hook seam only.

## Slice A: connecting the agents to the SmartVideo services (2026-12-26, `evidence` is the unit tests below, nothing live)

> Patch 0003 is **unchanged**; no new Postmill patch was needed (0027 to 0029 are unused). The work is in `services/postmill/agent-tools` (5 new tools, one new approved-spend lookup), `services/postmill/host-core` (`findUnused` / `findApprovedSpend`) and the new composition root `services/postmill/host-agent-tools`. All three folders are identical in remix-new-editor and OpenHiggsBolt.

**21 tools now (was 16).** New: `smartvideoBusinessDiscover` (read; the Lead Finder search `POST /api/personalization/find-businesses`, free OpenStreetMap data, saves nothing), `smartvideoProfileProjectsCreate` (write; saved profiles to editable projects through the Bulk Create factory, **free mode only**: the schema accepts only `mode: "free"`, no MuAPI port is read), `smartvideoMediaLibraryList` (read; `GET /api/assets/library`), `smartvideoVideoPagesList` (read; `GET /api/landing-pages`, no create/publish/edit), `smartvideoOutreachCampaignList` (read; `GET /api/outreach/campaigns`, no recipient data). Saved profile list/read, stock search (Pexels, Pixabay, Openverse), the Postmill draft from a finished video, and MuAPI generation were already in the bundle. `smartvideoPostmillDraftCreate` now gets a real `verifyCompletedVideo` in the root: the URL must be a file in the customer's own library or on one of their Video Pages.

**Paid tools finish after the person approved (the gap noted under "Host composition root").** Upstream's confirmation route re-runs a parked call with a fresh request context, so a `spendAuthorization` put in the context never arrived. Instead of a Postmill patch, a paid tool now asks `deps.findApprovedSpend(actor, planHash)` when the context carries none. The root binds it to host-core's `approvalStore.findApprovedSpend(userId, planHash)`: an unused, unexpired authorization the **same user** signed in the host approval UI (`approve_spend`, with a stated maximum) for **exactly this plan hash**. It then goes through every check a context document goes through (acting user, plan hash, window, quote within the authorized maximum, hard per-call cap, atomic single-use `consume`), and the MuAPI adapter validates it again before the one submit. A lookup that throws counts as no approval. MCP keys still can never spend.

**The root (`host-agent-tools`).** `createHostAgentTools(config)` returns the `createSmartVideoTools({ createTool })` function the hook calls. It binds: `smartvideoFor` (fixed https origin, fixed route allow-list, one POST, a bearer token minted per call for that exact customer, no redirects, size cap, no token in any result), `muapi` (planner and adapter over the **customer's own** MuAPI key via `transportFor`; none = a plan blocker before any approval is asked for or spent; tenant = the user id, the tenant the host signs approvals for), `approvals`, `entitlements` (no check configured = everything denied), and takes `projects` and `postmill` from the host. A bad configuration throws at module load, so the backend does not boot with half a set.

**Not connected (open):** (1) `mintActorToken` (how the Postmill backend authenticates to the host app as one customer) and `transportFor` (the customer's MuAPI key never reaches the server by design) are interfaces with no production implementation; (2) the built entry file that calls `createHostAgentTools` and the `SMARTVIDEO_AGENT_TOOLS_MODULE` value; (3) the `projects` and `postmill` ports (the host's saved-project store; Postmill's draft/campaign services); (4) a host UI that lets a person approve **an agent's** plan: `approve_spend` takes the full plan request, while the tool's `spend_authorization_required` reply carries the plan hash and summary only; (5) starting a Lead Finder bulk campaign or a Hybrid/Full AI batch in one call (still one approved job at a time); (6) publishing stays out by design. remix-new-editor's host app has Netlify functions instead of the `/api/*` routes named above, so against it the new read tools answer `service_error` or `not_found` until those routes exist.
