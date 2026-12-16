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
- Ten MP4s through the original Bulk Create dialog (PM-17): met on a local rig in both repos (`evidence/pm17-remix/`, `evidence/pm17-ohb/`); upload sink, signing key and Postmill login are throwaway, so this is not production proof. 100-project creation through the dialog (PM-18): met on a local rig in both repos (`evidence/pm18-remix/`, `evidence/pm18-ohb/`: 100 projects, 100 distinct playable MP4s, 0 paid requests); same fakes as PM-17. The earlier `evidence/batch-100` run used the harness, not the dialog. The ten-MP4 render in `evidence/render-remix` bypasses the dialog and says so.
