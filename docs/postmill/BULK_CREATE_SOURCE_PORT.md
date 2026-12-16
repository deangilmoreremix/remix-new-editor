# Bulk Create source port

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**State: upstream Bulk Create is source-imported only; it is not running inside SmartVideo.** The SmartVideo-side video adapter is documented in `BULK_VIDEO_FACTORY.md`.

## What upstream Bulk Create does (read from source)
| Fact | Where |
|---|---|
| Dialog with CSV/TSV import and a column-to-variable mapping | `apps/frontend/src/components/media-tools/designer/bulk-create-dialog.tsx`; shared helpers `libraries/nestjs-libraries/src/media/designer-doc/bulk-variables.ts` |
| Server service that renders one design per row and zips the results | `libraries/nestjs-libraries/src/media/design-render/design-bulk-create.service.ts`, `design-bulk.service.ts`, `design-bulk-zip.ts` |
| Row cap | `MAX_BULK_ROWS = 200` (`design-bulk.service.ts`); 100 columns per row; cell values must be strings up to 10,000 characters |
| **Video designs are refused** | `design-bulk-create.service.ts`: `Bulk Create currently supports static image designs only.` when the source design or template has `mode === 'video'` |
| Media import into the composer (separate feature) | `apps/frontend/src/components/composer/bulk/` |

So the video requirement cannot be met by running upstream unchanged: it needs either lifting that restriction (a modified copy of upstream code, which the project rule forbids inside `vendor/postmill`) or an adapter outside it. The project chose the adapter.

## Status
- Original dialog wired to a video output: **not done** (`PM-SV-bulk-create-ui`: `not-started`).
- Static Bulk Create (CSV/TSV import, PNG export, rerun) inside the running Postmill service: **not run** (PM-16: `not-started`).
- Ten MP4s and 100-project creation through Bulk Create (PM-17, PM-18): not run. The ten-MP4 render in `evidence/render-remix` came from a test harness that **bypasses** the Bulk Create dialog and says so.
