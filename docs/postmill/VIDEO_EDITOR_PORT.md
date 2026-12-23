# Video editor port

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**State: source imported only.** Nothing from this area has been ported into SmartVideo code, run inside either host app, or tested. The upstream files exist unmodified in `vendor/postmill` and can run only as part of the separate Postmill service (never inside the host builds).

## Upstream source (in `vendor/postmill`)
- The Designer has a `mode: 'video'` document type; server-side video rendering is in `libraries/nestjs-libraries/src/media/design-render/video-render.service.ts`, `design-video-conversion.service.ts`, `ffmpeg-video-encoder.service.ts`, with a separate render worker image recipe `docker/Containerfile.render` and `apps/backend/src/media-render-worker.ts`.
- Beat detection and caption styling helpers: `media/designer-doc/beat-detect.ts`, `caption-styles.ts`.
- No component with the exact name "video editor" was found by name search of the frontend; the video editing surface is the Designer's video mode.

## What exists in SmartVideo for this area today
- SmartVideo renders **in the browser**: `exportPersonalizedVideo` (`@remotion/web-renderer`) in `webExport.ts`, one render at a time (returns `busy` otherwise). H.264 + AAC MP4 output was observed from it (remix harness, headless Chromium, ten files; see `docs/postmill/evidence/render-remix/`).
- SmartVideo's Timeline editor and Cinegen are separate editors, not ports of Postmill's.

## Open work and honest constraints
- Two renderers exist (Postmill server-side ffmpeg/Chromium; SmartVideo browser-side). The plan chosen is that **bulk video output uses SmartVideo's renderer**, not Postmill's. Reconciling the two document models was not attempted.
- Postmill's server renderer is not run anywhere; its resource needs are unmeasured (`COST_AND_INFRASTRUCTURE_REPORT.md`).
- Test PM-15 is `not-started`.

## Tracker
Status is tracked in `docs/postmill/tracker.overrides.json` (acceptance tests and `PM-SV-*` rows) and verified by `scripts/postmill-tracker-verify.mjs`; run it for current values.
