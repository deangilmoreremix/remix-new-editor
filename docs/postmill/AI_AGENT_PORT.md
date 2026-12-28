# AI agent port

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**State: source imported; AG-01 (channel list for `integrationList`) is the one piece built (see below).** Apart from that, nothing from this area has been ported into SmartVideo code, run inside either host app, or tested. The upstream files exist unmodified in `vendor/postmill` and can run only as part of the separate Postmill service (never inside the host builds).

## Upstream source (in `vendor/postmill`)
- Agent graph and topics: `libraries/nestjs-libraries/src/agent/` (`agent.graph.service.ts`, `agent.topics.ts`, `agent.categories.ts`).
- Chat agents (Mastra): `libraries/nestjs-libraries/src/chat/` with `agents/content.agent.ts`, `media.agent.ts`, `analytics.agent.ts`, `ops.agent.ts`, `content-pipeline/`, `mastra.service.ts`, `load.tools.service.ts`.
- Frontend chat: `apps/frontend/src/components/agents/`; copilot bridges in `components/launches/copilot-bridges.tsx`.
- Inventory: 10 `AGENT`, 37 `AGENTTOOL` and 13 `AGENTDOC` entries in `docs/postmill/feature-inventory.json`.

## What exists in SmartVideo for this area today
- The existing SmartVideo agent features (for example MuAPI-side agents in OHB `packages/studio/src/muapi.js`, Video Agent studio) are separate products and are not connected to Postmill's agents.
- No SmartVideo tool (create personalized project, render, discover businesses, request approval) has been written for Postmill's agents (`PM-SV-agent-tools`: `not-started`).

## AG-01: connected channels for the original `integrationList` tool (built, not live-verified)
- The original tool (`libraries/nestjs-libraries/src/chat/tools/integration.list.tool.ts`, unmodified) lists Prisma `Integration` rows of the organisation. Patch `0008-smartvideo-channel-sync.patch` fills that table with the customer's MuAPI accounts: the host page reads them in the customer's browser (BYOK key), the Postmill frontend posts them through the existing bridge to `POST /smartvideo/channels/sync`, the backend upserts `muapi-<platform>` rows for the session's organisation. No new table, no migration, no second channel tool.
- The tool contract is unchanged; `platform` reads `muapi-youtube`, `muapi-instagram`, ... Ids are stable per host app, organisation and MuAPI account. Only `ok` / `empty` syncs reconcile; `no_key`, `unauthorized`, `rate_limited` and `provider_error` never delete.
- The list is client-asserted and as fresh as the last sync (once per page load, at most every 5 minutes). These rows are not publish destinations: no provider is registered and the publish workflows stay removed, so scheduling to such a channel answers 404 "Unknown integration".
- Tracker: `PM-AG-01-muapi-channels`. Evidence and the limits: `docs/postmill/evidence/ag-01/README.md`. Not run against live MuAPI, Clerk or a real AI key.

## Open work and honest constraints
- Postmill agents call model providers configured per organization in Postmill; routing them through MuAPI is not built (see `MUAPI_MEDIA_CAPABILITY_MATRIX.md`).
- Any tool that could publish must be proven unable to publish without SmartVideo's explicit approval at the agent/tool level (`PM-SV-publish-approval-gate`, `not-started`). The carried patch only removes Postmill's own publish workflows and unregisters social providers; it does not audit agent tools, the public SDK or MCP.
- Tests PM-11 and PM-12 (original agents, original AI tools) are not run.

## Tracker
Status is tracked in `docs/postmill/tracker.overrides.json` (acceptance tests and `PM-SV-*` rows) and verified by `scripts/postmill-tracker-verify.mjs`; run it for current values.
