# Bulk Create reload auto-resume and batch-history controls in OpenHiggsBolt ("SmartVideo GO AI"): browser run on a local rig (2026-12-30)

Everything here ran locally in headless Chromium with fake credentials on loopback. **Nothing is live**: no Supabase, Netlify, Clerk, MuAPI, OpenAI, Beam
or social site was contacted (see `network-audit.txt`). The earlier pass for this repo (`ec6f6c419`) was unit-tested only; this pass changes the host
layer and runs it.

## What changed in the host layer

* `/social` (`SocialBridge`) now mounts `PostmillBulkBridgeHost` with `durable`. The bridge is the **shared durable engine** that remix-new-editor
  already uses (`postmillHostEngine.ts` + `postmillDurableBridge.ts`, same code, only import paths differ): the batch is keyed by the bridge's own batch
  id and its record stores which Postmill origin and shapes opened it, so a reloaded page re-attaches (headless, no dialog) and resumes the **approved,
  unfinished** rows one at a time through the existing `webExport.ts` renderer and its busy status. Finished rows are never rendered or uploaded again;
  cancelled and failed rows wait for Retry; rows that only have a project wait for Render.
* The batch history panel (`BulkBatchPanel`) now gets the live engine, so Open project, Open video, Retry, Render and Cancel all work, also for a batch
  that was started before a reload (the engine adopts the stored batch).
* `bulkBatchStore.ts` gains the optional `bridge` field (byte-identical to remix's file); no schema change, no migration.
* **Old batch keys.** Batches written by the earlier hash-keyed bridge (`postmillBatchBridge.ts`, ids `pm-<hash>`, no `bridge` meta) are read through a
  view that fills in the missing origin and shapes in memory, so they resume like any other batch. Nothing is migrated up front and nothing is deleted;
  a stored record is rewritten only when that batch is actually resumed. This path is **unit-tested only** (`postmillHostEngine.test.ts`), not run in the browser.
  `postmillBatchBridge.ts` is no longer imported by the app (the PM-17/PM-18/scale QA harnesses still drive it).
* Free mode stays free: no MuAPI, OpenAI or Beam request in any run; no fallback to cloud rendering exists in this path.
* The bridge (`services/postmill/bridge`) and the dialog patch (0147, no new patch) are unchanged and byte-identical with remix-new-editor.

## What ran (real headless Chromium, patched Postmill = vendor + patches 0001..0147 applied with `apply-patches.sh`, zero offset/fuzz/rejects)

The real pieces: this repo's `SocialBridge` (own `DemoPersonalizeProvider`), `PostmillBulkBridgeHost`, `postmillHostEngine`, `BulkBatchPanel`,
`bulkProjects`, `webExport.ts` renderer, `bridgeToken.ts` route logic, `netlify/functions/postmill-session.mjs` handler, the patched Postmill dialog,
backend and frontend (Postgres 16 with migrations 0001-0006, Redis, the broker).

| Stand-in (disclosed) | What it replaces |
| --- | --- |
| `host-ohb.mjs` fake host page on `https://go.smartvid.test:8603` with a cookie session | Next.js app + Clerk (the full app cannot run here: root layout wraps `ClerkProvider`, which talks to Clerk's own hosts, and `packages/Open-Poe-AI` is an empty submodule) |
| vite dev server with aliases and an entry that mounts the real `SocialBridge` | Next.js build; `next/navigation` is a stand-in (no router) |
| JSON-file route at `/api/personalization/project` (same URL, query shapes and JSON) | the Supabase-backed route handler |
| `assetUploadService` replaced by a PUT to the local `/sink/` | live storage upload |
| throwaway Ed25519 bridge key, `*.test` names resolved to loopback, DNS-only shim (no public provider name resolves) | production keys and DNS |
| synthetic master video, logos and product pictures | customer media |

`next dev` was not tried on the real page for the reason in the first row.

## Results

| Run | Numbers | Evidence |
| --- | --- | --- |
| **Reload in the middle of "render all"** (10-row CSV, 10 projects) | 3 uploaded before the reload; history right after the reload: `10 projects created · 3 videos rendered · 7 rendering or waiting` with 10 rows; resumed by itself, one at a time (gaps between uploads 9, 9, 13, 8, 8, 8, 7, 8, 8 s); **10 of 10, exactly 10 uploads, rows 1..10 once each**; a first run gave the same (10 uploads, gaps 11, 9, 12, 8, 7, 8, 8, 8, 8 s) | `01`, `02`, `s3-reload-midbatch.log`, `contact-sheet-s3-reload-10-rows.jpg` |
| **Render 3 now, reload, finish from the panel** | `3 videos rendered · 7 not rendered yet` before and after the reload, 3 uploads (nothing renders by itself for unapproved rows); panel "Render next 7": 10 rendered, **10 uploads, rows 1..10 once each**; Open video link answers 200 `video/mp4`; Open project on row 1 fetches that saved row (`GET ?id=` of the "Bright Smile Dental" project) and opens the real editor on step 4 | `03`, `04`, `05`, `s3b-render3-reload-render7.log`, `contact-sheet-s3b-render3-reload-render7.jpg` |
| **Bad logo, retry one row, cancel mid-batch, reload, panel Retry** | render next 5: 4 rendered, row 2 failed (missing logo file), 4 uploads; after the file exists, Retry on row 2 only: exactly 1 new upload; render next 5 then Cancel at 7 rendered: settled in about 16 s, 7 uploads at settle and 7 uploads 15 s later; reload: `7 videos rendered · 3 cancelled`, rows 8-10 Cancelled with Retry; 25 s after the reload still 7 uploads (cancelled rows do not resume by themselves); panel "Retry failed or cancelled (3)": 10 rendered, **10 uploads, rows 1..10 once each**; Open video 200 `video/mp4` (1,843,653 bytes); Open project opens the editor | `06`-`10`, `s6-cancel-retry-open.log`, `contact-sheet-s6-cancel-retry.jpg` |

Every final MP4 (40 files over the four runs, kept in the scratch folder and not committed; the committed sheets and JSON cover 30 of them): `ffprobe` h264 1920x1080 30 fps + aac 48 kHz stereo, 5.013 s,
`ffmpeg -xerror` decodes clean, mean volume -21.1 dB, and the colour of the product tile and the accent corner within 4/255 of that row's CSV colours
(`ffprobe-*.json`). The contact sheets (two frames per file, labelled) were looked at: on every row the business name, logo initials, brand colour,
headline, offer, CTA, phone and website match that row and no other, and no two rows share a logo or colour.

## Network audit (`network-audit.txt`)

Browser requests per run: 2390 / 2774 / 2796, of which about 70 % are the dev server's module loads of local files. Requests to MuAPI, OpenAI, Beam,
Anthropic or ElevenLabs hosts or API paths: **0** in all three. Other hosts seen: the rig itself, `www.remotion.pro` (36-44 attempts per run, the
renderer's usage ping, which cannot resolve offline; it is the same in remix-new-editor's run), and three Postmill-frame fetches (`js.stripe.com`,
`www.gravatar.com`, Google Fonts) that cannot resolve offline.

## Not proven

* The real Next.js page, Clerk, the Netlify/Next route handlers, the Supabase table and storage: not exercised (stand-ins above). The first row's reason is why `next dev` was not run.
* The `pm-<hash>` legacy-batch resume: unit test only.
* Hybrid / Full (paid) modes were not run; the engine is the same one remix tests with a fake provider (`postmillHostEngine.test.ts`).
* The static (PNG) Bulk Create path, and 100-row batches, were not re-run here (remix evidence covers the shared dialog).
