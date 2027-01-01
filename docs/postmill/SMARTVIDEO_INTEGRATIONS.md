# SmartVideo integrations: what connects to what

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

| Integration | remix-new-editor | OpenHiggsBolt | State |
|---|---|---|---|
| SSO handoff (Clerk -> Postmill) | `netlify/functions/postmill-session.js` (host id `smartvid`) | same file (host id `go`) | built, unit-tested, not run against real Clerk or a deployed Postmill |
| Identity broker | `services/postmill/broker/` (shared service; same code in both repos) | same | built, 7 tests, simulated-host login against real Postmill locally |
| Database isolation | `services/postmill/db/` | same | rehearsed on a throwaway Postgres; **not applied to Supabase** |
| Publish gate patch | `services/postmill/patches/` (carried patches 0001 to 0009) | same | verified on a locally patched backend (0 social providers, 29 Inngest functions) |
| Agent channel list (`integrationList`, AG-01) | `src/lib/postmill/channelDiscovery.ts` (+ `postmillHost.ts` `discoverChannels`), `PostmillBulkBridgeHost.tsx`; shared `services/postmill/muapi/src/publish/channels.ts`, bridge `channels.request` / `channels.snapshot`, patch 0008 | `src/lib/postmill/channelDiscovery.ts`, `src/shared/personalization/PostmillBulkBridgeHost.tsx` | real Postgres + real browser with a simulated host and forged auth; host code stub-tested; not live-verified (`evidence/ag-01/`) |
| Native Bluesky publishing (PUB-02; method 2, no developer app) | patch 0009 (backend route `POST /smartvideo/publish/now`, hardened `bluesky` provider, composer "Post now" wiring); `components/modals/PostmillApprovalDialog.jsx` (`kind="native-publish"`), `PostmillBulkBridgeHost.tsx` (`requestNativePublish`), `netlify/functions/postmill-approvals*`; shared `services/postmill/{muapi/src/publish/nativeContent.ts, nativeApproval.ts, host-core, bridge/src/nativePublish.ts}` | `components/social-publishing/PostmillApprovalDialog.tsx` (native-publish kind), `src/shared/personalization/PostmillBulkBridgeHost.tsx`, `app/api/postmill/approvals` | real Chromium vs the real built frontend + backend + Postgres + Redis, **STUB Bluesky service**, simulated sign-in; **not live-verified**; backend needs `SMARTVIDEO_APPROVAL_PUBLIC_KEYS` and Redis |
| Bulk Video Factory + render queue | `src/features/personalization/shared/personalization/` | `src/shared/personalization/` | modules + tests; no UI |
| Openverse proxy | `netlify/functions/openverse.js`, `netlify.toml` route | same | unit-tested with fake upstream; one anonymous live probe recorded in `OPENVERSE_INTEGRATION.md` |
| Openverse image picker | `src/cinegen/components/edit/stock-media-popup.tsx` | stock picker (see OPENVERSE doc) | jsdom tests only; audio UI not built |
| MuAPI media / publishing | existing clients, unchanged | existing clients, unchanged | **no Postmill adapter** |
| Pexels / Pixabay | existing proxies, unchanged | unchanged | existing unit tests passed alongside Openverse; no live calls |
| Business discovery (Scrapling, Beam) | existing | existing | not connected to Bulk Create; live behaviour unverified |
| Video Outreach / Video Pages / editor | existing | existing | untouched by this work; not re-tested here |
| Notifications | existing system | existing | not connected (`PM-SV-notifications` `not-started`) |
| Entitlements | Clerk Billing feature `smartvideo_full_access` or `legacy_access` | same | checked only in the handoff function |

## Principle
Existing customers keep access with no new product or price. Postmill never publishes on its own. Adapters live outside `vendor/postmill`. All of the "not run" cells above are open work, not hidden failures.
