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

## Update 2026-12-30 (later): the real OpenHiggsBolt `/social` route, three defects

The REAL Next route `app/social/page.tsx` was run under `next dev` in headless Chrome with the real Clerk provider and middleware, the real `postmill-session` handler and the real saved-project route over the repo's own table and CHECK constraints (stand-ins at the network boundary: fake Clerk, edge proxy, PostgREST-style mock over a throwaway Postgres, MuAPI upload mock; not live, not a production build). Evidence: `docs/postmill/evidence/ohb-real-page/README.md`.

| Found | Where | Fix |
| --- | --- | --- |
| "Unlock Social" and the preview tiles did nothing for an unpaid customer (the upgrade dialog was mounted only in `StandaloneShell`) | OpenHiggsBolt `app/social/page.tsx` | the page renders `UpgradeModal`; the dialog now names Social; the button still goes to the existing `/#pricing` checkout |
| `app/api/v1/[...slug]/route.ts` read `params.slug` synchronously (Next 15 "params should be awaited") | OpenHiggsBolt | `params` is a Promise and is awaited in every handler |
| "Open project" from the history panel opened an empty step 1 (the lazy modal's mount reset ended the fresh start before the saved project loaded, so `resume: true` was skipped) | OpenHiggsBolt `DemoPersonalizeProvider.tsx` (remix mounts its modal in the same commit and has no such race) | clearing the mode no longer counts as starting work; an open that asked to resume is honoured |
| Every save of a restored project was refused (HTTP 500) by `personalization_saved_projects_status_check`: the editor saves status `draft` | both hosts, the project route | any status outside `idle`, `generating`, `complete`, `failed`, `error` is saved as `idle` (unit-tested in both; browser-proved on OpenHiggsBolt only) |

Proven on that run (OpenHiggsBolt): 3 projects created and rendered, Open project from the dialog link and from the panel opens the saved row on step 4 with business details, logo and product picture, an edited headline survives a reload, a reload mid-batch resumes to 3 of 3 with exactly 3 uploads, 0 browser requests to MuAPI, OpenAI or Beam. Not run: a production build, real Clerk, Supabase, Netlify or Stripe, paid generation modes, the remix host on a real-page rig. Not changed: Free mode still reads the connected-account list from MuAPI on load (a product decision), the dev-only "1 Issue" badge, the generic host title.

## Update 2026-12-31: batches over 50 rows resume, and text stays beside the product picture

Found by a real-browser 100-row run and fixed in the shared host layer of both repos (evidence: `docs/postmill/evidence/fix-bigbatch-layout/README.md`, local rig with stand-ins, not live). No Postmill patch is involved: both fixes are host-side.

* **Resume beyond 50 rows.** The saved-project list returns at most 50 projects and the master catalog is capped at 50, so a 100-row batch (100 newer projects) pushed its own master out of the list; after a reload the runner answered `unknown-master`, the panel read "N rendering or waiting" and nothing ran. Now the engine accepts the stored batch's master id while re-opening it (`resumingMaster` in `postmillHostEngine.ts`) and `catalog.resolve` loads a valid project id directly instead of requiring it to be in the first 50 (`postmillMasters.ts`; the server still scopes the load to the signed-in user and `projectToMaster` still validates it).
* **Deleted master.** If the saved video the batch was made from no longer exists, the panel now says so in plain words ("The saved video this batch was made from has been deleted, so its remaining videos cannot be rendered. The projects and videos already made are kept.") and shows "N cannot continue" instead of a dead "N rendering or waiting".
* **Text column.** With a product or service picture on the right (or left), headline, offer, call to action, tagline and business name that sit beside it are given a column that ends before the picture (`preview/textColumn.ts`, stamped as `layer.column` when a row is applied or an aspect is reshaped). `toBox` / `layerTextLayout` in `preview/presets.ts` honour the column for width and height, so the existing wrap-and-shrink (`layoutText`, minimum 0.55 of the size) keeps the text inside it. Preview, the editor selection box and the export all read the same box. Layers with no picture beside them keep their old wide layout.

