# MuAPI publishing capability matrix

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `28dbf3bc` (v2.0.0; updated in PORT-FIX-01, the rows below were written against v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

Basis: what the **existing SmartVideo code** exposes today. "Exposed" means a function calling the MuAPI route exists in the repo. **No row below was verified against live MuAPI in this work**; the code is the only source (no MuAPI account or key was used, and publishing needs explicit owner approval). Tests that exist use mocks.

| Capability | remix-new-editor (`src/lib/socialPublishing.js`, via `muapi.proxyJson`) | OpenHiggsBolt (`src/lib/muapi.js` + `src/shared/api/publishOrchestrator.ts`) | Live-verified |
|---|---|---|---|
| YouTube publish (`youtube-publish`) | exposed | exposed | no |
| Instagram publish (`instagram-publish`) | exposed | exposed | no |
| TikTok publish (`tiktok-publish`) | exposed | exposed | no |
| Facebook publish (`facebook-publish`) | exposed | exposed | no |
| LinkedIn / Pinterest / Threads / X publish | exposed (`linkedin-publish`, `pinterest-publish`, `threads-publish`, `x-publish`) in the personalization library `src/features/personalization/lib/muapi.js` (`publishToLinkedIn`, `publishToPinterest`, `publishToThreads` and the X wrapper), used by the publish modal, whose `PLATFORM_ORDER` lists all eight. The legacy `src/lib/socialPublishing.js` still wraps only YouTube, Instagram, TikTok and Facebook. *Corrected 2026-12-23: this row previously said "not exposed", which the PUB-01 audit found wrong.* | exposed (`linkedin-publish`, `pinterest-publish`, `threads-publish`, `x-publish`) | no |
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

## Two publishing methods (approved architecture, PUB-02, 2026-12-17)
| Method | Platforms | Who holds the developer app | How the account is connected | Postmill provider registered | Status |
|---|---|---|---|---|---|
| 1. **MuAPI** | YouTube, TikTok, Instagram, Facebook, LinkedIn, X, Threads, Pinterest | MuAPI (SmartVideo registers nothing) | the customer connects in the host app; AG-01 mirrors the accounts as read-only `muapi-<platform>` rows | PORT-FIX-01 (patch 0060): eight PLANNING-ONLY `muapi-<platform>` providers are registered, so the rows reach the composer picker, the calendar, the agents and the dashboard with name, platform icon and status (avatars are not carried over the bridge). Post now validates the platform's rules, shows the existing approval dialog, and the HOST publishes through its MuAPI adapter before Postmill records the post; no analytics, comments, inbox or platform previews exist for them and the UI says so | the host adapter is unchanged; the Postmill side is the planning provider plus the record step. Not live-verified |
| 2. **Native Postmill provider** | Bluesky and the other enabled native providers (16 today, see `PLATFORM_COVERAGE.md`) | nobody: Bluesky needs no developer app, the customer signs in with handle + app password | the original Postmill connect dialog (handle + app password, service URL fixed to `https://bsky.social`) | the enabled native set of the classification table (`enabledNativeProviderIds()`), from the frozen code constant `SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS` (a TypeScript constant, **not an environment variable**: setting a variable of that name does nothing, and it is deliberately not configurable, a security decision) in patch 0009 (every provider the table does not enable stays unregistered, and so do the upstream YouTube, Instagram, TikTok, Facebook, LinkedIn, Pinterest, Threads and X providers) | enabled behind **explicit-approval Publish Now only**. Not live-verified (no authorized Bluesky account was available) |

Rules that hold for both methods:
- **Calendar dates are planning only.** "Add to Calendar", schedule dates, recurring settings and the agent's `schedulePostTool` create planning items; the publish workflows (`post-publish-*`, `autopost-process`, `missing-post-finder`) stay removed and a spec proves none is registered.
- **The only code path that can call `BlueskyProvider.post` is `SmartVideoNativePublishService`**, reached by `POST /smartvideo/publish/now`, which needs a host-signed Ed25519 approval for this exact post (signed-in person, organisation, short expiry, platform, server-recomputed content hash, single use). Without it the route answers 403 and writes an audit row. The provider itself also refuses to post, comment, reply, like, repost or plug outside the approved context.
- A `muapi-<platform>` row (PORT-FIX-01) is a planning channel. `POST /smartvideo/publish/now` accepts it only with the same host-signed, single-use native approval; it never calls a Postmill provider (`post()` of the planning provider always throws). The HOST publishes through its MuAPI adapter (the customer's own key, a usable account whose recomputed row id matches, a second host-signed MuAPI approval consumed once) BEFORE it answers the bridge with the approval, and answers `failed` otherwise. Postmill then records the post as published with release id `muapi:<approval id>` and no URL: the outcome is host-reported, which is the one trust assumption of this route.
- Bluesky media limits come from the pinned `@atproto/api` 0.19.19 lexicons, not from memory: text 300 graphemes, up to 4 images (`image/*`, at most 2,000,000 bytes each), one video (`video/mp4`, at most 100,000,000 bytes). Bluesky's own web documentation could not be reached from the build sandbox, so video length limits and the daily upload quota are **not** enforced and are marked unverified.
- Evidence: `docs/postmill/evidence/pub-02/README.md`.

## What this means for the Postmill port
- Postmill's calendar and queue assume the platform can accept a future publish time or that Postmill itself triggers publishing at that time. The carried patch **removes Postmill's own publish workflows**, and no MuAPI scheduling call exists in the code read. A "scheduled publish" feature would need either a MuAPI capability that has not been confirmed or a SmartVideo-owned scheduler that calls MuAPI only after explicit approval. Neither exists. Calendar dates are planning data only.
- The MuAPI publish adapter for Postmill's `ProviderKernel` is **not built** (`PM-SV-muapi-publish-adapter`: `not-started`). `PM-SV-publish-approval-gate` (proof at backend, SDK, MCP and agent-tool level) is also `not-started`; only the workflow-registration and provider-registration parts were observed on a patched local backend.
- Upstream `PROV-SOCIAL` provider sources are imported but intentionally unregistered.
- To confirm any "Live-verified" cell, someone with owner approval must call MuAPI with a test account. That has not happened.
