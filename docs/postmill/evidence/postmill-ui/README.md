# Postmill UI evidence: Bulk Create dialog in a real browser (2026-12-16)

What this is: the ORIGINAL upstream Postmill frontend and backend (pinned `21505377e1fdb4560b26856d86c9ab19465953c4`, v1.6.0)
with SmartVideo's four carried patches applied, built and run locally, and the Designer **Bulk Create** dialog driven in a
real browser (Playwright 1.63.0, Chromium 158.0.8127.88, headless). This is PM-16 evidence for the static PNG path and
integration evidence for the video path. **It does not claim PM-17.** Nothing here touches the Supabase project, vendor/, or
the patch files. This folder is identical in remix-new-editor and OpenHiggsBolt.

## What ran

| Piece | Detail |
| --- | --- |
| Source | scratch copy of `vendor/postmill` at `/tmp/postmill-run/postmill`, patched with `services/postmill/apply-patches.sh` (0001, 0002 pgvector, 0002 bulk-create video, 0003 agent-tools hook; all four applied cleanly). The four patch files are byte-identical in both repos (sha256 compared). |
| Toolchain | Node v24.22.3 (`/opt/node24`; the default node here is v22.23.5 and upstream wants `>=24 <25`), pnpm 10.34.4, `pnpm install --frozen-lockfile` 26 s (store was warm), Next.js 16.4.2 (Turbopack) production build, `nest build` for the backend (63 s). |
| Data | local throwaway Postgres 16.15 (pgvector 0.6.0, database `postmill`, public schema, 100 tables from the earlier rehearsal) and Redis 7.0.15 on :6390. No network database. |
| Processes | backend `node dist/.../main.js` on :3000, Next `next start` on :4200 (`NODE_ENV=production`). |
| Auth | development-only fixture, no production bypass and no code change: the test script signs a session JWT for the existing local user row with the local throwaway `JWT_SECRET` and sets it as the `auth` cookie; the local organisation's `setupCompletedAt` was set so the onboarding wizard does not redirect. The SSO broker was not used in this run (earlier SSO screenshots: `docs/integrations/evidence/postmill-sso-loggedin.png`). |
| Host page | `harness/` : `server.mjs` serves a test host at `http://127.0.0.1:5600` (a different origin from Postmill at `http://localhost:4200`) and mints Ed25519 bridge tokens with a throwaway in-memory key (`/token`); `host.ts` is bundled with esbuild and runs the repo's REAL `bridge/src/runner.ts` + `verifier.ts`, REAL `createBulkRenderQueue`, `buildFactoryProjects`, `settingsForAspect` (remix-new-editor `src/features/personalization/shared/personalization/*`) with a FAKE exporter (configurable delay, failure injection) and a FAKE uploader returning `https://cdn.example.test/...` URLs. A second page at `http://localhost:5601` plays the wrong-origin sender. Postmill was built with `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=http://127.0.0.1:5600=smartvid` (this value is inlined at build time). |

## (b) PM-16: ORIGINAL static PNG path (screenshots `A-*`, data `testA.json`, script `harness/testA.cjs`)

Designer, new Instagram Post design, two text elements `{{business_name}}` and `{{headline}}`, File > Bulk Create.

* The dialog opens with **Output = "Static PNG (original)" checked by default** (`pngDefaultChecked: true`), the "Choose CSV or TSV file" button, and the original mapping UI ("Map spreadsheet columns", "Assign design elements").
* **CSV**: the real `/tmp/rh-assets/businesses.csv` (unchanged, sha256 `1ec64c9b…c344db5`) uploaded: "10 data rows loaded". Default mapping `business_name -> business_name`, `headline -> headline`.
* **TSV**: the same file converted to tab-separated (`csv.writer`, 11 lines), uploaded: 10 rows. Mapping changed in the UI (`headline -> offer`); the request carries the offer text, so mapping reaches the request.
* Requests made by the page to the backend, in order, for each run: `POST /media/designs/bulk-generate` (Preview first row; preview image rendered), `POST /media/designs/bulk-create`, then `GET /media/designs/bulk-create/:jobId` polls. **No bridge/video traffic.**
* `POST /media/designs/bulk-create` body keys: `doc, rows, nameBase, sourceName` (CSV run, unsaved "draft" source) and `doc, rows, nameBase, sourceDesignId, sourceName` (TSV run, saved design). Both: 10 rows, row keys exactly the variable names (`business_name`, `headline`); first row CSV `{"business_name":"Bright Smile Dental","headline":"Bright Smile Dental: New patients"}`; first row TSV (remapped) `{"business_name":"Bright Smile Dental","headline":"New patients: free whitening"}`.
* "Unchanged" is argued three ways, none of which is a side-by-side run of an unpatched build (that was not done): (1) `dialog-vs-upstream.diff`: the patch to `bulk-create-dialog.tsx` never touches the `/media/designs/bulk-create`, `bulk-generate` or poll `fetch` code or the request body construction; the PNG UI blocks are only wrapped in `png &&` conditions; (2) upstream's own `bulk-create-dialog.spec.tsx` passes on the patched copy (12/12, vitest 4.1.11); (3) the request shapes above observed in the browser.
* Result: the dialog ends in "Bulk Create complete / 10 of 10 rows processed" with a ZIP link and one "Open editable design" link per row, and 10 designs per run exist in the local DB. **Caveat:** the local rig runs with `USE_INNGEST=false`, so nothing processes the queued job (the dialog sits on "Creating variations…"). To finish it, `harness/process-bulk.cjs` boots the Nest app context and calls `DesignBulkCreateService.processBulkCreate(jobId)`, the same method the Inngest function calls. That is a harness step, not upstream behaviour in production with Inngest on.

## (c) Video output + host bridge (screenshots `B-*`, `C-*`, `D-*`; data `testB.json`, `testC.json`)

Host page opens Postmill with `window.open` (Postmill's `window.opener` is the host). In the dialog, Output switched to "Personalized video (SmartVideo)".

* **Options UI** (`B-1`): connects (host replied `capabilities` + a token minted by the host backend), then shows Master video select ("Current project (test master)"), Generation mode Free (checked) / Hybrid and Full **disabled** (no spend authorization), Aspect ratios 16:9 (checked) / 9:16 / 1:1, and "Map spreadsheet columns to video fields" with 15 selects auto-mapped from the headers (business_name, headline, offer, cta, phone, website, logo, product image, colours; unmapped ones "Do not assign"). The upload used `https://assets.example.test/...` URLs (the bridge content guard allows only https; the original `__BASE__/...` placeholders would not pass it, so the video run used a copy with that base substituted).
* **start-batch over real cross-origin postMessage** (`testB.json`): the host (origin `http://127.0.0.1:5600`) received `hello`, then `start-batch` from origin `http://localhost:4200` with a token, `mode: free`, `masterId: default`, aspects `["16:9","9:16"]`, 10 rows, and the 10-entry fieldMap; rows re-keyed by video field (`businessName`, `logoUrl`, ...). The page made **no** `/media/designs/bulk-create` request in this mode.
* **Per-row progress** (`B-3`, `B-4`): "Rendering videos one at a time…", "3 rendered · 1 failed · 16 waiting", each row "Row N · 16:9 · <business>" with progress or "Open video". The host recorded a peak of 1 concurrent render and the order Bright Smile 16:9, 9:16, Harbor 16:9, ... (row order, then aspect order); 20 renders for 10 rows x 2 aspects.
* **Failure + retry** (`B-4`, `B-5`): one render was made to fail once ("fake encoder crashed"); the dialog showed "19 rendered · 1 failed" and a **Retry** link on that row only. Clicking it sent `retry-row` (host received `hello, start-batch, retry-row`), only that row/aspect re-rendered, and the dialog went to "20 rendered · 0 failed · 0 waiting" with no Retry buttons left.
* **Cancel** (`B-6`, `B-7`): a second batch (2 s per render) was cancelled from the dialog: the host received `cancel` with a token, the dialog showed "Rendering cancelled", "1 rendered · 0 failed · 0 waiting" and 19 rows "Cancelled"; the host started 2 renders in total (the second was aborted).
* **Wrong origin rejected** (`C-1`, `testC.json`): a page at `http://localhost:5601` opened the host and posted `hello`, `start-batch` (carrying a token that was legitimately minted for Postmill's origin) and `cancel`. The host's spy listener saw all three; the bridge rejected all three with `bad-origin`, started 0 renders, sent 0 messages, and the attacker page received 0 replies.
* **Postmill with no/wrong host** (`C-2*`, `C-3`): opened by the wrong-origin page, or standalone with no opener, the dialog shows "SmartVideo is not connected. Open Bulk Create from SmartVideo to render personalized videos." and the wrong-origin opener receives nothing (the hello is only addressed to the configured host origin).

## Failures and findings (exact)

1. **The patched frontend does not pass `next build`'s type check as shipped (real defect in patch `0002-smartvideo-bulk-create-video-output`).** Postmill's `tsconfig.base.json` sets `strictNullChecks: false`, so `if (!x.ok)` does not narrow a `{ok:true}|{ok:false,...}` union. Exact errors:
   `bulk-create-dialog.tsx(347,39): TS2339: Property 'error' does not exist on type 'StartResult'`;
   `bulk-video/client.ts(173,40)` and `(175,47)`: `TS2339: Property 'code' does not exist on type 'ParseResult'`.
   The repo's vitest suites (which use the root strict tsconfig) do not see this. In the scratch copy only, the three lines were changed to `result.ok === false` / `check.ok === false` (`strictnull-fix.diff`); that copy then built (`Compiled successfully`) and is what ran. **The patch files in the repos were NOT changed.** The patch and the byte-copied `bridge/src/{client,...}.ts` need this fix (plus the patchSync drift test) before anyone builds the patched Postmill for deployment.
2. **Postmill cannot be iframed by default.** Upstream `next.config.ts` sends `Content-Security-Policy: ... frame-ancestors 'none'`. An iframe test (`D-iframe-blocked-by-frame-ancestors.png`) shows Chromium blocking it ("Framing 'http://localhost:4200/' violates ... frame-ancestors 'none'"). Only the `window.open` popup path was verified. Using an iframe in production would need a CSP change that is not in any carried patch.
3. `USE_INNGEST=false` leaves bulk-create jobs unprocessed (see above); the harness was needed to finish them. Not a patch defect.
4. Rig gotcha: setting `NOT_SECURED=true` in a production build makes the app's fetch omit `credentials: 'include'` (every API call 401 with the cookie auth). It was removed; not a defect.
5. The host bundle imports `webExport.ts` through the repo's personalization modules, which pulls Remotion into the page bundle (12 MB); it tries to reach `www.remotion.pro` (blocked by this sandbox; harmless here). Not Postmill-related.
6. First CSV run showed no `sourceDesignId` and the TSV run did: upstream's draft vs saved-design source logic, unchanged.

## Not verified (do not read this as passed)

* PM-17, and anything on the production Postmill/hosts: no production origins, real SSO broker handoff, `postmill-session` function, or Supabase.
* The real renderer (`exportPersonalizedVideo`), real storage upload (`uploadPersonalizationAsset`), `hostAdapters.ts` itself, and the OpenHiggsBolt host engine: the host used remix-new-editor's queue/factory with a fake exporter and a fake https URL (the "Open video" links do not resolve). OpenHiggsBolt carries the byte-identical bridge sources and patches (sha256 compared), but its engine was not run.
* Hybrid/Full (spend authorization paths), expired/forged/replayed tokens and oversized/odd payloads in a real browser (covered by the repo's vitest `verifier`/`token`/`protocol` tests, not re-run here).
* A side-by-side run of an unpatched upstream build for the PNG request comparison (see the three arguments above).
* The Postmill-side NEXT_PUBLIC host list is a build-time value; production values for `smartvid.app` / `go.smartvid.app` were not built or tested.

## Reproduce

`harness/lib.cjs` (cookie fixture), `lib2.cjs` (new design, add text, open Bulk Create), `testA.cjs` (PNG), `testB.cjs` (video bridge), `testC.cjs` (wrong origin), `testD.cjs` (iframe). Start Postgres (`pg_ctlcluster 16 main start`), Redis on :6390, the backend and frontend as above, `node harness/server.mjs` (after bundling `host.ts` to `dist/host.js` with esbuild), then `PLAYWRIGHT_PATH=<global playwright> node testX.cjs`. Paths inside the scripts point at `/tmp/postmill-run` and `/tmp/rh-assets`.

## Follow-up (strict-null defect fixed)

The three `!x.ok` narrowing errors above are fixed in `services/postmill/bridge/src/client.ts` and in the dialog hunk of patch 0002 (`=== false`). The patch applies cleanly to a fresh copy of `vendor/postmill`. The Postmill `next build` itself was not re-run after the repo fix; the scratch build used the same three lines.
