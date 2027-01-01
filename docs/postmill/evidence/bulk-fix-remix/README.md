# Bulk Create fixes P1-P4 (remix-new-editor, "SmartVideo AI"): local real-browser proof (2026-12-30)

**Claim and limits.** In real headless Chromium (Playwright, Chromium from /opt/pw-browsers) the ORIGINAL patched Postmill Bulk Create dialog
(vendor + patches 0001..0147, apply exit 0, 0 offset/fuzz/reject), mounted by the REAL `PostmillBulkBridgeHost` exactly as `SocialPage.js` mounts it
(`durable: true`, only `getSessionToken`), now saves one editable SmartVideo personalization project per row, renders on demand with the real
`exportPersonalizedVideo`, and resumes after a host reload. **Local rig only; not live, not production.** Nothing touched Supabase, Clerk, MuAPI,
OpenAI, Beam, Netlify or any social site.

## What is a stand-in (disclosed)

| Piece | Rig | Production |
| --- | --- | --- |
| Saved-project API `/api/personalization/project` | JSON-file stand-in route (GET list / `sourceId` / `id`, POST upsert, owner = fake cookie). Same request/response shapes as the real Netlify function; the real function and the Supabase table `personalization_saved_projects` were NOT exercised. | Netlify function + Supabase |
| Upload (rendered MP4) | local same-origin sink (`/sink/...`), URL returned like the real upload | `uploadPersonalizationAsset` (needs no key for uploads) |
| Auth | fake session cookie; real `postmill-bridge-token` signing with a throwaway key | Clerk |
| Host page | the real `PostmillBulkBridgeHost`, real `bulkProjects.ts`, real `DemoPersonalizeProvider` + `PersonalizationModal`, served by a Vite dev server (the app's own bundle could not be built in the sandbox: legacy stubs and missing optional packages). `mount.jsx` is replaced by `rig-mount.jsx` with the same provider composition; Supabase client is a stub. | built SPA |
| Assets | synthetic master video, logos and product pictures (same generator as the earlier bulk1 run) | customer media |
| Postmill | scratch copy of vendor/postmill with the 147 patches, local Postgres 16 + Redis | deployed service |

## Results (numbers from the logs in this folder)

| # | Check | Result |
| --- | --- | --- |
| 1a | 10-row CSV, "Create 10 projects", render now = 0 | dialog `{"projects":10,"rendered":0,"awaiting":10}`; store holds 10 `bulk:` projects; 0 uploads (`s1-ten-rows.log`, shot 01) |
| 1b | Open project 1 from the dialog row link | opens the real editor on step 4 "Preview and approve"; Headline layer text edited, autosaved (1.5 s debounce) to the store, page reloaded: the edit is still there (`s1-ten-rows.log` B lines, shots 02, 03). The row's business name, offer, phone, website, logo and product picture come back with the project. |
| 1c | Render all 10 | 10 MP4s, one at a time (gaps ~9-11 s); ffprobe: 10/10 h264 1920x1080 30 fps + aac 48 kHz stereo, 5.013 s, `ffmpeg -xerror` clean, 10 distinct sha256 (`ffprobe-s1-10-rows.json`); tile colour vs the row's primary colour within 3/255. Contact sheet viewed: each video shows its own business name, logo, product tile, headline/offer and CTA, aligned (`contact-sheet-s1-10-rows.jpg`) |
| 2a | 100-row CSV | 100 projects created, 100 `bulk:` rows in the store, **0 uploads / 0 renders** (`s2-hundred-rows.log` A, shot 05) |
| 2b | Render an approved 5 (row 2 has an unreachable logo) | 4 rendered + 1 failed, 95 stay "not rendered yet" |
| 2c | Fix the logo, retry only row 2 | 1 new upload (total 5 rendered, 0 failed); nothing else re-rendered |
| 2d | "Render next 10", Cancel after 2 more finish | settles in ~16 s at 7 rendered; uploads stay at 7 for 15 s after (no stray render); 85 rows remain "project only" (shot 06) |
| 3a | Reload the host page mid-batch (10 rows, "render all"), 3 done | after the reload bridge status `ready`, history shown: `10 projects created · 3 videos rendered · 7 rendering or waiting`; resumed one at a time to 10/10; **10 uploads, 10 distinct rows (1..10), no duplicate**; the 10 MP4s pass the same ffprobe/decode check (`s3-reload-midbatch.log`, `ffprobe-s3-reload-10-rows.json`, shots 07, 08) |
| 3b | Batch with "render 2 now", reload | history shows `10 projects created · 2 videos rendered · 8 not rendered yet`, nothing re-rendered; "Render next 3" from the host panel (dialog closed) renders 3 (5 uploads); `Open video` link returns HTTP 200 `video/mp4` |
| 4 | Network audit, Free mode (s1 + s2: 5,534 browser requests) | **0** requests to MuAPI, OpenAI, Beam, anthropic, elevenlabs or `/api/v1/`; the only third-party hosts were js.stripe.com, gravatar, google fonts, huggingface (model files) and `www.remotion.pro` (see below) (`network-audit.txt`) |
| 5 | Wording | strip (Free): `Bulk Create can render personalized videos here. Keep this tab open while a batch runs; if you reload it, a batch you started carries on from where it stopped.` (no MuAPI sentence); video-mode intro: `Turn a spreadsheet into personalized videos. SmartSocial saves an editable project for every row...`; the MuAPI sentence only appears when a paid mode is offered and no key is set |
| 6 | Static PNG path | **Still not finished by the rig**: the dialog's POST `/api/media/designs/bulk-create` returns 201 but the dialog stays on "Creating variations..." for 120 s (`s6-static-path.log`). The rig's Postmill has no worker that processes the design queue, so this is a rig limit, not evidence about the fix; the static path was not changed by this work. |

`www.remotion.pro`: 39 (s1) and 32 (s2) requests, blocked in the sandbox, logged by the console as `Failed to send usage event` from
`@remotion/web-renderer` (`internalRegisterUsageEvent`). That is the Remotion library's licence usage telemetry; it is inside the existing renderer
library, was left alone, and does not stop or slow a render.

## Not proven

* The real Netlify function and Supabase table (stand-in route only); live Clerk, live upload storage, real MuAPI.
* The app's production bundle (dev server used); real browsers other than headless Chromium.
* "Normal project list": the app has no standalone list page; the saved-project store list (used by the Bulk Create master picker and the customer lists) is what shows the projects. The editor was opened through `?openBulkProject=<id>` (what the dialog's Open project link uses).
* Static PNG "Create N variations" completion.
