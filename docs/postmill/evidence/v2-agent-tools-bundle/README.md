# Agent-tools bundle against the Postmill hook (patch 0003): evidence

Report: `docs/postmill/AGENT_TOOLS_HOOK.md` ("The SmartVideo tool bundle", "Verification of the bundle"). Identical folder in remix-new-editor and OpenHiggsBolt. Written 2026-12-23, dev branch, nothing deployed.

## What was run
- **Unit**: `services/postmill/agent-tools` vitest, 277 tests (`test/bundle.test.ts` is new). Loads the REAL hook validation code by applying patch 0003 to copies of two pristine vendor files (`test/hookLoader.ts`); its six Nest/Mastra imports point at small stand-ins (`test/hookStubs.ts`).
- **Live, with STUB adapters** (`scripts/stub-module.ts` is the real bundle over canned in-memory adapters, no network): the built patched backend (`patched2`, patches 0001 to 0015) on a throwaway local Postgres 16 (scratch copy of the seeded template, dropped afterwards) and Redis :6390 (db 7, flushed afterwards), Node 24, no LLM.
  - `scripts/mcp-probe.cjs` -> `data/mcp-probe.json`, `data/mcp-stub-adapter-calls.log`: `/mcp` `tools/list` (58 tools = 42 upstream + the 16 policy-approved ones; no publish tool; `smartvideoPostmillPublish` is "Unknown tool"), a read call, the free plan, a write and a paid call with an owner key and a viewer key.
  - `scripts/gate-proof.cjs` -> `data/gate-proof.json`: the real `LoadToolsService.loadTools()` chain and the real comms gate: read runs; write parked (stub untouched), refused for a viewer, not claimable by another organization, runs once after approval and not twice; paid parked, blocked after approval without a SpendAuthorization, runs once with a (simulated) host-minted one, refused above the per-call maximum; free plan makes no MuAPI call.
  - How: `scripts/build-and-run.md`.

## Not verified
- No live MuAPI, Clerk, SmartVideo route, Postmill service or LLM. **Every adapter is a stub**: the data in the outputs ("Stub Bakery", `stub_job_1`) is canned.
- The host composition root is not written in either app (needs the customer's Clerk session and MuAPI key); the real adapters have not been bound to the ports. Wiring steps are in `AGENT_TOOLS_HOOK.md`.
- The minting of a SpendAuthorization by the host's approval UI is SIMULATED in `gate-proof.cjs` (the patched approve route does not put one in the request context, so in the patched backend a paid tool stays blocked after upstream's approval; that is the fail-closed state).
- Over `/mcp` upstream does not park write calls (an API key and its scopes authorize); the owner key's write ran. Parking was shown through the gate, not over HTTP.
- No browser, approval card, chat app (YES/NO), Inngest, or production data. The tool list in a real agent conversation (what a model chooses to call) was not run.
- Not connected for lack of a tested adapter: Lead Finder / Scrapling run starts, a server-side render job, Video Pages / landing-page editor / Outreach links.
