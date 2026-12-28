# MuAPI publishing capability matrix

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

Basis: what the **existing SmartVideo code** exposes today. "Exposed" means a function calling the MuAPI route exists in the repo. **No row below was verified against live MuAPI in this work**; the code is the only source (no MuAPI account or key was used, and publishing needs explicit owner approval). Tests that exist use mocks.

| Capability | remix-new-editor (`src/lib/socialPublishing.js`, via `muapi.proxyJson`) | OpenHiggsBolt (`src/lib/muapi.js` + `src/shared/api/publishOrchestrator.ts`) | Live-verified |
|---|---|---|---|
| YouTube publish (`youtube-publish`) | exposed | exposed | no |
| Instagram publish (`instagram-publish`) | exposed | exposed | no |
| TikTok publish (`tiktok-publish`) | exposed | exposed | no |
| Facebook publish (`facebook-publish`) | exposed | exposed | no |
| LinkedIn / Pinterest / Threads / X publish | **not exposed** (listed as dashboard-connected only) | exposed (`linkedin-publish`, `pinterest-publish`, `threads-publish`, `x-publish`) | no |
| Connect account by OAuth URL (`social/<platform>/connect-url`) | exposed for the four platforms above | exposed; list of platforms without connect URL in `SOCIAL_CONNECT_UNAVAILABLE` (linkedin, pinterest, threads, x) | no |
| List connected accounts (`social/ext/accounts?external_user_id=`) | exposed | exposed | no |
| Disconnect account (`social/ext/accounts/<id>`) | exposed | exposed | no |
| Poll result (request id) | `publishAndPoll`, 2 s interval, 90 attempts | `pollSocialResult`, 120 attempts at 2 s | no |
| YouTube set thumbnail (`youtube-set-thumbnail`) | exposed | exposed | no |
| YouTube update metadata (`youtube-update-metadata`) | exposed | not found in OHB source | no |
| Upload local media to a public URL (needed for publishing) | via `muapi.uploadFile` | `uploadPublishMedia` | no |
| **Scheduling** (publish at a future time chosen in Postmill's calendar) | **not exposed**; no schedule parameter was found in either wrapper | same | no |
| Draft / approval state held by MuAPI | not exposed | not exposed | no |
| Delete or edit a published post | not exposed (except YouTube metadata/thumbnail above) | not exposed | no |

## What this means for the Postmill port
- Postmill's calendar and queue assume the platform can accept a future publish time or that Postmill itself triggers publishing at that time. The carried patch **removes Postmill's own publish workflows**, and no MuAPI scheduling call exists in the code read. A "scheduled publish" feature would need either a MuAPI capability that has not been confirmed or a SmartVideo-owned scheduler that calls MuAPI only after explicit approval. Neither exists. Calendar dates are planning data only.
- The MuAPI publish adapter for Postmill's `ProviderKernel` is **not built** (`PM-SV-muapi-publish-adapter`: `not-started`). `PM-SV-publish-approval-gate` (proof at backend, SDK, MCP and agent-tool level) is also `not-started`; only the workflow-registration and provider-registration parts were observed on a patched local backend.
- Upstream `PROV-SOCIAL` provider sources are imported but intentionally unregistered.
- To confirm any "Live-verified" cell, someone with owner approval must call MuAPI with a test account. That has not happened.
