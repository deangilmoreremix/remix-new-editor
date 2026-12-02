# SmartVideo JVZoo funnel

Source of truth for copy and structure: `src/data/funnelOffers.js`. Pages render at `/offer/<slug>/`. Each product is one group of the app's side menu (`NAV_GROUPS` in `src/lib/studioRoutes.js`). Price rises at every step.

## Positioning

Old: "an all-in-one AI video studio."
New: **make a video about any business, with their own brand, in minutes, and most of it needs no AI.** Paste a business URL, pull its logo, colors and photos, drop them into templates, lower thirds and captions, and export. Personalization (their name, their website on screen) is the premium step.

Every page carries three lines: what it makes, what runs free in the browser with no AI, and what needs your own AI key.

## Funnel

| Step | Page | Menu group | Price |
|---|---|---|---|
| Front end | `/offer/create/` | Video + Editors | $47 |
| Upgrade 1 | `/offer/image/` | Image | $67 |
| Upgrade 2 | `/offer/audio-avatars/` | Audio & Avatars | $97 |
| Upgrade 3 | `/offer/agents/` | AI Agents | $147 |
| Premium | `/offer/marketing/` | Marketing & Outreach | $297 |
| Bundle | `/offer/bundle/` | all five + bonuses | $497 |

Bonuses and order bump: Viral and SmartVidDownloader (Utilities), Smart Video Studio, Academy (15 tracks, 66 lessons).

## Claims that were checked against the code

- The free path (Find My Brand, Brand Kit scan, Lead Finder via OpenStreetMap, recording, captions with local Whisper, lower thirds, Video Pages, analytics) needs no AI key. Paid steps are AI voice, lip sync, AI copywriting and the Brand Studio analysis (user's own MuAPI key).
- Video Outreach delivers by link, mail-merge CSV, ZIP and thumbnails. It does not send email from the server.
- Per-contact videos render in the browser tab, so large batches are slow.
- Some timeline exports are gated by the paid-access check today. Confirm the "free" wording on the Create page against the app before launch.

## Needs the owner's decision before launch

1. Final prices and the five JVZoo product IDs. Set the buy links as environment variables: `VITE_JVZOO_CREATE`, `VITE_JVZOO_IMAGE`, `VITE_JVZOO_AUDIO`, `VITE_JVZOO_AGENTS`, `VITE_JVZOO_MARKETING`, `VITE_JVZOO_BUNDLE`. A page with no link shows a disabled button.
2. **SmartWarmupAI.** It is a rebranded copy of the open-source Warmbly project and runs as a demo from recorded data. There is no live sending backend or mailbox pool, so the Marketing page calls it early access. Do not sell it as a working warmup network until that backend is deployed.
3. OpenChatCut (`apps/video-agent-studio`) is not a finished studio, so no page sells it. Its templates appear only as template content.
4. Access control: purchases do not unlock individual products yet. Access is one flag (`smartvideo_full_access` / `legacy_access`). Per-product flags and a JVZoo IPN handler are the next piece.
