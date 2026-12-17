# Creative suite port

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**State: source imported only.** Nothing from this area has been ported into SmartVideo code, run inside either host app, or tested. The upstream files exist unmodified in `vendor/postmill` and can run only as part of the separate Postmill service (never inside the host builds).

## Upstream source (in `vendor/postmill`)
- Media/generation providers: 37 `PROV-MEDIA` entries and 35 `MEDIAPROVIDERUI` entries in the inventory; frontend under `apps/frontend/src/components/media-tools/*` (one folder per provider such as `fal`, `heygen`, `kling-ai`, `elevenlabs`, `ideogram`, `leonardo`, `higgsfield`, `did`, `hedra`); backend under `libraries/nestjs-libraries/src/media/` (`studio/`, `replicate-studio/`, `design-export/`, `heygen/`, `deepgram/`, `caption/`, `slide/`, `segment/`, `stock/`).
- Media job tokens, video artifact and thumbnail services in the same `media/` folder.

## What exists in SmartVideo for this area today
- SmartVideo's own generation studios (image, video, audio, lip sync, templates) run on MuAPI and are independent of Postmill. No bridge exists between the two catalogues.
- Openverse was added to SmartVideo's own pickers, not to Postmill's media library (`OPENVERSE_INTEGRATION.md`).

## Open work and honest constraints
- Postmill's per-organization provider keys and credit logic (`NO_CREDIT`, billing) would have to be reconciled with SmartVideo's entitlements and spend controls. Not designed.
- Test PM-15 (native video editor and Creative Suite) and PM-24 (universal media library) are `not-started`.
- "Creative suite" is used here to mean the imported media-provider and studio code; upstream does not name a single module that way.

## Tracker
Status is tracked in `docs/postmill/tracker.overrides.json` (acceptance tests and `PM-SV-*` rows) and verified by `scripts/postmill-tracker-verify.mjs`; run it for current values.
