# Designer and AI Designer port

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**State: source imported only.** Nothing from this area has been ported into SmartVideo code, run inside either host app, or tested. The upstream files exist unmodified in `vendor/postmill` and can run only as part of the separate Postmill service (never inside the host builds).

## Upstream source (in `vendor/postmill`)
- Frontend: `apps/frontend/src/components/media-tools/designer/` (including `bulk-create-dialog.tsx`) and `media-tools/ai-designer/`.
- Backend: `libraries/nestjs-libraries/src/ai-designer/`, `database/prisma/design`, `database/prisma/ai-designer`, `dtos/design`, `dtos/ai-designer`, `media/designer-doc/` (document model, `bulk-variables.ts`, caption styles, alignment helpers), `media/designer-assistant/`, `media/design-render/` (frame capture with Chromium, ffmpeg encoder, video conversion, bulk zip), `media/design-export/`.

## What exists in SmartVideo for this area today
- The only SmartVideo code that touches the Designer's data model is the Bulk Video Factory adapter, which reuses the Bulk Create idea (rows plus a column-to-variable map) but **does not read Postmill design documents**. It works on SmartVideo's own `PreviewInputProps` (personalization renderer input).
- SmartVideo has its own editors (personalization preview/renderer, Timeline, Cinegen). None is the Postmill Designer.

## Open work and honest constraints
- Running the original Designer needs the whole Postmill service (database, Redis, Inngest, Chromium for server renders). Not deployed.
- Tests PM-13 (original Designer) and PM-14 (original AI Designer) are `not-started`.
- Text alignment and font parity between Designer and SmartVideo's renderer is a separate, unproven item (`PM-SV-render-alignment`).

## Tracker
Status is tracked in `docs/postmill/tracker.overrides.json` (acceptance tests and `PM-SV-*` rows) and verified by `scripts/postmill-tracker-verify.mjs`; run it for current values.
