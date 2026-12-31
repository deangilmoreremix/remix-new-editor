# Big-batch resume and text-column layout: evidence (2026-12-31)

Local rig, real headless Chromium (Playwright build), not live. No production service, real key or paid API was touched.

## What ran, and the stand-ins (disclosed)

Real code under test, run in Chromium through a Vite dev server on a copy-free rig (one rig per host repo, same drivers): `PostmillBulkBridgeHost` (durable), the host engine, `BulkBatchPanel`, the batch store (IndexedDB), `loadMasterCatalog` / saved-project persistence, `bulkVideoFactory`, the real preview composition and the real `webExport` renderer (`@remotion/web-renderer`). The Postmill-side bridge client is the real `services/postmill/bridge/src/client.ts`.

Stand-ins: the Postmill dialog is a small iframe page that drives the real bridge client (the real Postmill frontend was NOT run); the bridge token is signed with a throwaway Ed25519 key; the saved-project route (list returns the newest 50, as the real one does), Supabase storage, the MuAPI upload route and all images and master videos are local stand-ins served over https on `*.test` host names mapped to loopback; Clerk and Postgres were not run. The OHB host ran through this Vite rig, not the Next.js route. 0 MuAPI, OpenAI or Beam requests (free mode).

Test data: the 100-row business CSV used earlier. Its row 12 has a deliberately dead logo link, so in the 100-row runs row 12 always fails (the "1 failed" below). In the layout runs row 12 uses its real logo so it renders.

## Defect 1: a batch over 50 rows resumes after a reload

Both hosts, same driver (`bigbatch-*.log`, `panel-*.jpg`): create 100 projects (the newest-50 list does not contain the master, which reproduces the defect), "Render next 15", reload after 3 videos.

| | before the fix | after the fix |
| --- | --- | --- |
| after reload | stays "3 videos rendered, 12 rendering or waiting, 85 not rendered yet"; no progress; Cancel not offered; 3 storage uploads (remix and OHB) | resumes by itself to 14 rendered + 1 failed (row 12, dead logo link); 14 storage uploads, 14 distinct video links, no duplicates (remix and OHB) |
| "Render next 5" afterwards | not reachable | 19 rendered, 19 storage uploads, 19 distinct links, 80 not rendered yet (remix and OHB) |

A deleted master (the saved video no longer exists) is covered by unit specs only (engine and panel: plain message, "N cannot continue"); it was not driven in the browser.

## Defect 2: text stays in its own column beside a product tile

`*-layout-rows-1-7-12-76-99.jpg`: left BEFORE export, middle AFTER export, right AFTER editor preview (real `PersonalizationPlayer`, frame 75) for the same row. `*-layout-control-rows-2-8-24-38-50.jpg`: short rows, which must not change. `*-layout-extreme-content.jpg`: 120-character headline, one 60-character word, Arabic, Hebrew, CJK, emoji, empty headline. All 17 rows x 4 runs rendered (68 MP4s) with no crash and no text over the tile, logo or offer.

`layout-diff-tables.txt`: control rows differ from before by mean 0.4/255 with at most 0.02 percent of pixels changed (video decode noise only); rows with long text change as intended. Preview vs export for the same row differ by mean 1.4 to 1.9/255 (video decoding, antialiasing); box positions coincide.

## Decode check (`ffprobe-summary.txt`)

68 MP4s (17 rows x before/after x two hosts): all h264 1920x1080 with AAC audio (this Chromium build has an AAC encoder, not opus), all decode clean with `ffmpeg -xerror`, no duplicate SHA-256 inside any run. MP4s are not committed.

## Specs

Run in scratch with the missing third-party packages installed outside the repo (`--ignore-scripts`, aliased by a throwaway vitest config; repo `node_modules` and lockfiles untouched).

* New or changed specs, fail before and pass after (HEAD sources restored for the failing run): host engine (2 new), masters (1 updated), panel (1 new) failed 4 before; pass after on both repos. `textColumn.test.ts` is new (fails before by construction, module absent); the `bulkVideoFactory` column tests were not run against HEAD.
* OHB `src/shared/personalization`: 5775 passed, 3 skipped; 1 suite not loadable (`bidiLevels.test.ts`, package `bidi-js` absent).
* remix personalization folder: 4685 passed, 1337 failed in 173 files with `Cannot read properties of null (reading 'useState')` (duplicate React in the scratch alias setup). The same 173 files and the same 1337 failures occur on a clean HEAD (stash run), so they are not caused by this change; my specs are in the passing set.
* `services/postmill/{bridge,host-core,host-agent-tools,muapi}`: 303, 199, 64, 470 passed in both repos (OHB bridge needed the scratch alias for two integration specs). Brand: 13/13 in both. Hook test: 7/7 in both.
* `postmill-tracker-verify --parity`: clean in both; `diff -rq services/postmill/patches`: empty (no patch added). remix `check:docs`, `check:ask-index`, `check:netlify`: pass. OHB `check-branch-scope`: OK.
* Not run: ESLint (out of memory here), production build (missing packages).

## Known limits (report only)

A text column is stamped when a row is built or its aspect reshaped; moving the product picture afterwards in the editor leaves it stale until rebuilt. "Render next N" is not offered for legacy `pm-` batches. Only the newest unfinished batch auto-resumes; a second waits for the next page load. Spend-ledger limits are unchanged.
