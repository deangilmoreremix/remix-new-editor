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

### Known gap in this repository's tools

`services/postmill/agent-tools` (`createSmartVideoToolBundle`) predates the contract: its bundle returns `{ tools, assignment }` with **no `policies`**, uses `sideEffect` classes `read | write | paid | publish`, and contains `smartvideoPostmillPublish` (class `publish`, assigned to ops). Hooked as it is, the loader would refuse it twice (no policies; a publishing class). The host composition root has to (a) supply a `policies` map with the permission each tool needs, and (b) leave the publish tool out of the hook module (publishing belongs to MuAPI and the B2b approval path). That is host-side work, not done here (the host module is out of scope for B2a).

## Verification (what was actually run)

Patched tree: fresh copy of `vendor/postmill` plus `SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh` (all patches apply with `patch -p1 -F0`, no offset, fuzz or reject; 0003 applies between `0002-...output` and `0004`).

- **Vitest, added by the patch**: `smartvideo.hook.spec.ts` (31 tests) and `load.tools.smartvideo.spec.ts` (5): off by default (no state touched), validation and every rejection (no policy, publishing class, unknown class, collision, id mismatch, readOnlyHint both ways, bad permissions, bad assignment, failed validation registers nothing), module loading (idempotent across repeated `loadTools()`), RBAC (read tool callable with `mcp:read` / role permission, denied without; write tool needs `mcp:posts:write`, refused headless; a viewer cannot park a write call), identity binding from the authenticated request, firewall and comms gate wrapping through the real gate and firewall classes, write tools parked (web and chat) and run once on approval with the role re-checked, org isolation (another org cannot claim a parked action, concurrent calls see their own org, arguments cannot name another org), specialist lists, the flat agent, and the `MCPServer` tool list. Mutation checks: removing the guard, allowing `publish`, dropping the readOnlyHint, id and collision checks each fails the specs.
- **Whole `src/chat` area** in the patched tree: 67 files, 641 tests pass (includes upstream's `guard-coverage`, `comms-confirmation.gate`, `start.mcp*`, `load.tools.service` specs).
- **`nest build`** (8 GB heap) exit 0, twice (before and after the identity-binding fix).
- **Booted `AppModule`** against a throwaway local Postgres 16 (migrations 0001, 0002, 0003 applied) and Redis: hook off: 37 tools, 42 on `/mcp` `tools/list`; with a MOCK module (`evidence/v2-b2a/scripts/hook-module.cjs`, one read and one write tool): 39 tools, 44 on `/mcp`; the specialists gain exactly the assigned names; the three contract violations (publishing class, no policy, name collision) make loading the tools throw with the messages above (observed in the introspection run of the built `AppModule`).
- **Live MCP over HTTP** (API keys in the throwaway DB): privileged key calls the read and the write tool; a non-privileged key calls the read tool and is refused the write tool with "mcp:posts:write scope required".

Not verified: the real SmartVideo tools module and composition root (host side); the approval card and the YES/NO chat path for a hook tool in a browser or a chat app (the parking is proven with the real gate class and an in-memory Redis, the live runs used `/mcp` only); any LLM run; Inngest; production data. Status in the tracker stays `unit-tested`.
