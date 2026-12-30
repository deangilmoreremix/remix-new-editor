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

## Update 2026-12-30: editable projects, approval, recovery (patch 0147)

Found by a real-browser run and fixed in the remix host layer (evidence: `docs/postmill/evidence/bulk-fix-remix/README.md`, local rig, not live):

* **Editable projects.** Video mode now saves one SmartVideo personalization project per row through the existing saved-project route (`bulkProjects.ts`, idempotent per batch and row, 3 at a time) before any render. The dialog counts `N projects created` apart from `M videos rendered`, offers `Rendering: all now / first N`, `Render next N` and a per-row `Render`, and links `Open project`. The link opens `/social?openBulkProject=<id>`; `SocialPage` loads the project with the existing `loadProject` and opens the real editor on step 4. Rendering stays the bounded, sequential, cancelable queue; unapproved rows are never rendered by a cancel or retry.
* **Recovery.** `SocialPage` now mounts the bridge with `durable: true` and a `reattach` (the cause of "nothing resumed": the durable starter only resumes a batch when a `reattach` is supplied, and none ever was, nor was the delivery URL stored). A reload keeps finished rows, re-queues the unfinished ones sequentially, never renders a finished row again, and the batch history panel (`BulkBatchPanel`) shows the rows with Open project / Open video / Retry / Render / Cancel.
* **Wording.** The strip no longer says a MuAPI key is needed to deliver finished videos (uploads need none); the key is mentioned only when a paid mode is offered. The video-mode intro no longer says "editable design variations".
* No schema change: the project is an ordinary `personalization_saved_projects` row (`originStudio: bulk-create-agent`, `source.id: bulk:<batch>`), with the business details in its existing `client` JSON.

Per host (the code differs, the dialog patch and the bridge are shared byte for byte):

| Host | Projects, approval, wording | Recovery after a reload | Proof |
| --- | --- | --- | --- |
| remix-new-editor (SmartVideo AI) | `PostmillBulkBridgeHost` + `postmillHostEngine.ts`, `SocialPage.js` | durable engine re-attaches and resumes unfinished approved rows headlessly | real headless Chromium on a local rig: `docs/postmill/evidence/bulk-fix-remix/README.md` |
| OpenHiggsBolt (SmartVideo GO AI) | `PostmillBulkBridgeHost` + the shared `postmillHostEngine.ts` / `postmillDurableBridge.ts` (same design as remix), `app/social/page.tsx` + `SocialBridge.tsx` (mounts it `durable`) | durable engine re-attaches and resumes unfinished approved rows one at a time through `webExport.ts`; the history panel has live Open project, Open video, Retry, Render and Cancel; old `pm-<hash>` batches are still read and resume (unit-tested only); `postmillBatchBridge.ts` is no longer used by the app | real headless Chromium on a local rig with stand-ins for Next/Clerk/Supabase/storage (the full Next app was not run): `docs/postmill/evidence/bulk-fix-ohb/README.md`. Not live. |

