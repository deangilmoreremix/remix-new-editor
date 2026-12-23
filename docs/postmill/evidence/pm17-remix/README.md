# PM-17 evidence (remix-new-editor): the original Postmill Bulk Create dialog drives the real renderer (2026-12-16)

**Claim, and its limits.** In a real Chromium (Playwright 1.63.0, Chromium 158.0.8127.88, headless, persistent profile) the ORIGINAL upstream
Postmill Bulk Create dialog (pinned build `21505377e1fd…`, v1.6.0, patched with `services/postmill/patches/0002-smartvideo-bulk-create-video-output.patch`)
took a 10-row business CSV, Output = "Personalized video (SmartVideo)", Free mode, 16:9, and a host page of THIS repo rendered **10 real,
distinct, playable H.264+AAC MP4s** with `exportPersonalizedVideo` (the in-browser `@remotion/web-renderer` path), one at a time, through the
existing `buildFactoryProjects` + `createBulkRenderQueue`, with every batch and every file persisted in IndexedDB by `bulkBatchStore`.
The dialog showed per-row progress, "10 rendered · 0 failed · 0 waiting", and 10 "Open video" links that resolve to the files.
**It is PM-17 on a local rig, not on production.** What is fake is listed in the next section. Nothing here touched MuAPI, Clerk, Supabase,
OpenAI, Beam or any production origin.

## What is fake or substituted (named, nothing hidden)

| Piece | What this run used | What production uses |
| --- | --- | --- |
| Upload | **LOCAL same-origin sink** in the QA dev server: `PUT /pm17/sink/<file>` stores the bytes under `/tmp/pm17-remix/out/sink/`, `GET` serves them (Range supported). Returned URLs look like `https://localhost:5700/pm17/sink/<batch>-row01-16x9.mp4`. | `uploadPersonalizationAsset` (MuAPI key + live storage). Not exercised. |
| Bridge token | Signed by a **throwaway in-memory Ed25519 key** held by the Vite dev server (`/pm17/token`), 600 s, bound to batchId + the Postmill origin, scope `render`. Never written to disk. | `netlify/functions/postmill-bridge-token.js` after Clerk verification. Not exercised. |
| Host origin | QA page `https://localhost:5700/tools/postmill-render-harness/pm17-host.html` served by this repo's Vite (HTTPS, throwaway self-signed cert, `ignoreHTTPSErrors`). HTTPS is needed because the runner only accepts `https` delivery URLs. | `smartvid.app` / `go.smartvid.app`. |
| Postmill | scratch copy of `vendor/postmill` at `/tmp/pm17-remix/postmill` (vendor/ untouched), 4 patches applied with `apply-patches.sh`, local Postgres 16.15 + Redis 7.0.15, `USE_INNGEST=false`, dev-only session fixture (JWT signed with a local throwaway `JWT_SECRET`; user/org/Owner-role rows inserted by hand). Frontend `:4300`, backend `:3300`. | deployed Postmill with SSO broker. Not exercised. |
| Media URL policy | `extraAllowedOrigins: ['https://localhost:5700']`, the existing QA-only option of `buildFactoryProjects`, passed only by the harness (`pm17-host-main.ts`). The production starter never passes it (a vitest proves a localhost URL makes the row invalid by default). | public https only. |
| Failure injection | row 7 ("Northwind Plumbing") is told to fail ONCE on its first attempt (`?failOnce=`); the dialog shows `INJECTED FAULT (QA harness)…`. This exists only so "retry one row" can be exercised; it is not a renderer failure. | none |
| Master / assets | synthetic master video, logos and product pictures from `tools/postmill-render-harness/gen-assets.py` (the real `businesses.csv`, sha256 `1ec64c9b…c344db5`, with `__BASE__` replaced by `https://localhost:5700/pm17-assets`; resulting `businesses-pm17.csv` is in this folder). The Postmill "design" is a throwaway vehicle for File > Bulk Create; the video path ignores its pixels. | customer's saved personalization projects |

Real, not substituted: the dialog and its bridge client, the bridge `runner.ts` + `verifier.ts` + token verification (Ed25519), `buildFactoryProjects`,
`createBulkRenderQueue`, `exportPersonalizedVideo`, `settingsForAspect`, `bulkBatchStore` on the browser's real IndexedDB, `createBatchPersistence`.

## Counts (from `pm17-report.json` / `verify-report.json`)

| What | Value |
| --- | --- |
| CSV rows uploaded in the dialog | 10 ("10 data rows loaded") |
| Dialog final state | "Videos rendered", "10 rendered · 0 failed · 0 waiting", 10 "Open video" links |
| MP4 files fetched from the dialog's links | 10 (HTTP 200, `video/mp4`) |
| Playable: ffprobe H.264 + AAC, duration > 4 s, **full decode `ffmpeg -xerror -f null` exit 0 with empty stderr** | 10 of 10 |
| Video / audio / duration | h264 1920x1080 / aac 48 kHz stereo (mean volume -21.1 dB, not silent) / 5.013333 s |
| Distinct SHA-256 | 10 of 10 |
| Same bytes in all three places (local sink file = file served by the Open link = blob read back from IndexedDB, hashes recorded when saved) | 10 of 10 |
| Total bytes | 18,854,839 |
| IndexedDB: items done / saved outputs read back and re-hashed | 10 / 10, all match |
| Paid requests (Playwright network level, every page, includes the reload; regex `muapi\|openai.com\|api.beam.cloud\|/api/timeline-ai\|/api/muapi`) | **0** of 1509 requests (the in-page fetch counter also read 0; it resets on reload, so the network count is the authoritative one) |
| Requests to Postmill's PNG endpoints (`/media/designs/bulk-create`, `bulk-generate`) in video mode | 0 |
| Real render time per video (successful renders, ms, 4 CPUs shared with another agent's run) | min 10,279 / median 11,985 / max 13,485 / mean 11,741 (12 successful: 10 + 2 from the cancel batch) |

Files (full list with hashes in `pm17-report.json` `files[]`; MP4s are NOT committed, they are under `/tmp/pm17-remix/out/mp4/`, batch id `bAvilWEskBhT0qi8N`):

| row | business | sha256 | bytes |
| --- | --- | --- | --- |
| 1 | Bright Smile Dental | `c94ded6e0eb7d69330ec59622a25730c683ae8a97a7b6e84bce5d4c8aefd65c9` | 1,889,218 |
| 2 | Harbor Coffee Roasters | `60ef077e17c77a24454db96d3e0b09073a6150f0ffc0f7952e90c3da8d3e1829` | 1,893,291 |
| 3 | Summit Roofing Co | `0ea19cad3a833c11428b0dea576251142a3c545989b1f1b315823129db0ad116` | 1,892,313 |
| 4 | Green Leaf Landscaping | `3483a159a49d357294236db286ebcffda06029dbd513e7b94c5d1d2574c411a9` | 1,889,783 |
| 5 | Pixel Perfect Print | `144f89dc60644994e80fd034849f13911f5bdc6d21c0ce8a07dcc5e316064b42` | 1,873,139 |
| 6 | Maple Street Bakery | `339e829f4215eeb5eb3a06708a39cf785a5a35c45eeb5490fd4afccc7e8aa7c3` | 1,905,252 |
| 7 | Northwind Plumbing | `1790f6cfebb17969b452f6fb852cdbb83c2e7054a7fdce2db6840c9a9ddaef9e` | 1,885,234 |
| 8 | Lotus Yoga Studio | `88c65b216406fc928eb7771aefdb78449e31d8f268a1513fbe4c6e777451eb43` | 1,867,298 |
| 9 | Ironclad Auto Repair | `9f1fa5abc1513eb28d0a20198f33fe84e5321ec85979a6c5e50312946a430141` | 1,873,195 |
| 10 | Sunrise Realty Group | `3576de97e3292d636bb13a30b92a227ea919c983e2c0fec7abb21c57b49ab033` | 1,886,116 |

## What I looked at (contact sheets, frames at 0.6 / 2.2 / 3.6 / 4.7 s, 640x360)

`contact-sheet.jpg` (one frame per video), `contact-sheet-rows01-05.jpg`, `contact-sheet-rows06-10.jpg`. Checked by eye, all 10 rows:
the business name and the "<name>: <headline>" line are the row's own; the offer line is the row's own; the logo tile (initials + the row's
primary/accent colours) and the product picture are the row's own; the colour of the product block and of the end card follows the row's primary
colour; the end card carries logo, name, phone, website and the row's CTA pill ("Book your first visit", "Order beans online", "Call for a free quote", ...).
No frame shows another row's text. Caveats from looking: the background is a synthetic gradient with a horizontal blur band (the generated master), the
text in the 640 px thumbnails is small, and rows 3 ("Summit Roofing Co") and 10 ("Sunrise Realty Group") both have the generated initials "SR" (different colours).
Headline/offer both appear (headline top, offer bottom) because the CSV has both columns.

## Scenarios exercised from the dialog (all in the one run; screenshots in `screenshots/`)

1. **Start** (`01`, `02`): Output radios `png` (default, checked) / `video`; after selecting video: Master "QA master (product showcase, 16:9)", Free checked, Hybrid and Full **disabled** (no spend authorization), aspect 16:9 checked, 9:16 and 1:1 unchecked, 15 mapping selects auto-filled from the CSV headers. Button "Create 10 videos". Mid-run: "2 rendered · 0 failed · 8 waiting", rows with "Open video", the running row at "6%".
2. **Page reload of the host mid-batch** (`03`, `04`): after "4 rendered · 0 failed · 6 waiting" the host page was reloaded while row 5 ("Pixel Perfect Print") was rendering. The new host engine found the batch in IndexedDB, kept the 4 saved files (`preserved: 4`, not rendered again), put row 5 back in the queue (`requeuedFromRendering`, row 5 `attempts: 2, interruptions: 1`), re-attached to the still-open Postmill window and carried on; the dialog kept updating. Resume report: `{doneItems: 4, pendingItems: 6}`.
3. **Failure + selective retry** (`05`): the injected failure left "9 rendered · 1 failed" and a **Retry** on row 7 only. One click sent `retry-row` for row index 6; only that row rendered (successful renders 9 -> 10), other rows untouched. Final `06-*`: "10 rendered · 0 failed · 0 waiting".
4. **Open link** (`07`): the first "Open video" link opened in a browser tab; Chromium's player reached readyState 4, 1920x1080, duration 5.013 s, no error.
5. **Cancel mid-batch** (`08`, `09`, `10`): second batch from the same CSV ("Start another batch"); after 2 videos, Cancel from the dialog: "Rendering cancelled · 2 rendered · 0 failed · 0 waiting", 8 rows "Cancelled", completed 2 keep their links; the in-flight render was aborted within 2.6 s. Store: 2 done + 8 cancelled. A host reload afterwards did NOT resurrect that batch (`resumed: null`).
6. **"Editable"** — see next section.

## What "editable" means here (and what it does not)

I did NOT open the editor UI. The editor's own project shape is `PreviewInputProps`. The batch record in IndexedDB keeps the 10 rows, the field map and the
master id; from them the same factory rebuilds each project. Checked in the browser (`editable-check`): 10 of 10 projects rebuilt, each equals its row
(name, headline, offer, CTA, logo URL, primary colour, master video), 10 distinct ids, 10 distinct names, and each `inputProps` survives `JSON.parse(JSON.stringify())` unchanged.
**One re-render after editing text** (`contact-sheet-edited-vs-original.jpg`): row 3's project was edited (headline "EDITED headline: spring special", offer "EDITED offer: 30% off this week", CTA "EDITED call to action"), rendered again by the same real renderer (10.7 s, 1,877,127 B, ffprobe h264/aac 5.013 s) and the frames show the new text on the same logo/colours, while the original row-3 video still has the old text.
Not shown: opening one of the 10 in the SmartVideo editor, saving them as editor projects in Supabase (the engine stores batches in the browser batch store, not in the saved-projects table), or the editor re-opening a stored project.

## Commands (exact)

```
# once
export PATH=/opt/node24/bin:/opt/node22/bin:$PATH
cp -a vendor/postmill /tmp/pm17-remix/postmill && services/postmill/apply-patches.sh /tmp/pm17-remix/postmill     # vendor/ untouched
cd /tmp/pm17-remix/postmill && pnpm install --frozen-lockfile                                                         # 19.8 s, warm store
initdb -D /tmp/pm17-remix/pg/data ... ; pg_ctl start -o '-p 5732'                                                      # Postgres 16.15, db postmill, role postmill
psql ... -f <services/postmill/db/migrations/0001_postmill_baseline.sql with search_path -> public>  + 0002 (pgvector) # 100 tables
redis-server --port 5731 --daemonize yes
# .env (local throwaway): DATABASE_URL=...:5732, REDIS_URL=...:5731, FRONTEND_URL=http://localhost:4300, NEXT_PUBLIC_BACKEND_URL=http://localhost:3300,
#   USE_INNGEST=false, NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=https://localhost:5700=smartvid, random JWT_SECRET (not committed)
pnpm --filter ./apps/backend run build        # 59 s
pnpm --filter ./apps/frontend run build       # 3 m 42 s; see "Postmill next build" below
PORT=3300 pnpm exec dotenv -e ../../.env -- node --experimental-require-module ./dist/apps/backend/src/main.js
pnpm exec dotenv -e ../../.env -- next start -p 4300
# local Postmill user + organisation + Owner role rows (SQL), then:
python3 tools/postmill-render-harness/gen-assets.py /tmp/pm17-remix/assets 10
openssl req -x509 -newkey rsa:2048 -nodes -keyout /tmp/pm17-remix/tls-key.pem -out /tmp/pm17-remix/tls-cert.pem -days 3 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1
# the run (starts and stops its own Vite on :5700)
PLAYWRIGHT_PATH=/opt/node-tools/node_modules/playwright node tools/postmill-render-harness/pm17-run.mjs --out /tmp/pm17-remix/out --evidence docs/postmill/evidence/pm17-remix
node tools/postmill-render-harness/pm17-verify.mjs --out /tmp/pm17-remix/out --evidence docs/postmill/evidence/pm17-remix
```

Versions: Node v24.22.3 (Postmill) / v22.23.5 (this repo's Vite and the driver), pnpm 10.34.4, Vite 5.4.21, Next.js 16.4.2, Playwright 1.63.0, Chromium 158.0.8127.88, ffmpeg/ffprobe 6.1.1, Postgres 16.15, Redis 7.0.15. Ports used: 5700 (host), 4300 (Postmill frontend), 3300 (backend), 5731 (Redis), 5732 (Postgres).
Patches applied to the scratch copy (sha256 prefixes): 0001-smartvideo-publish-gate e6f3a6d5…, 0002-postmill-pgvector-qualified 6c6dbaa6…, 0002-smartvideo-bulk-create-video-output 1c2768b6…, 0003-smartvideo-agent-tools-hook 618dedb1….
(A fifth file, `0004-smartvideo-frame-ancestors.patch`, appeared untracked in `services/postmill/patches/` at about 07:04 while this run was in progress. It was not written by this task and was NOT part of this build.)

## Postmill `next build` (open item "re-run after the type fix")

With the carried 0002 patch as it is now (`=== false` narrowing) Postmill's own `next build` passes its TypeScript phase (`Finished TypeScript in 49 s`) and produces the routes. The first build stopped at the very end with a `SecurityFatalError`: Next.js 16.4.2 prints "Your version of Next.js is affected by a known security vulnerability… This command stopped to show the upgrade recommendation. Retry the same command" (it queries the npm advisory API). The identical retry completed (`Compiled successfully`, 18 s with the cache) and is the build that ran. The pinned Next version being flagged is upstream's pin; I did not change it.

## Code changes in this repo (host files only; `bridge/src`, `patches/`, `vendor/`, `muapi`, `agent-tools` untouched)

* `src/features/personalization/shared/personalization/postmillHostEngine.ts` (new): the missing connection between the bridge runner and the batch store. Composes the SAME `createRenderBridgeHost` with the SAME real collaborators as `hostAdapters.ts` and adds: every started batch is written to a `BatchStore` (one item per row and aspect, ids `<project>@<aspect>`), every finished MP4 is saved through `createBatchPersistence`, and `resumeUnfinished({reattach})` recovers the newest unfinished Free-mode batch after a reload (finished files kept and not re-rendered; in-flight row re-queued; reports to the dialog window `reattach` returns; progress counts include the files finished before the reload). `upload` is injected; `extraAllowedOrigins` is QA-only. It cannot be spoofed by a window message (internal resume messages are matched by object identity in a WeakMap).
* `postmillDurableBridge.ts` (new) + `PostmillBulkBridgeHost.tsx`: opt-in prop `durable` that starts the engine with the production uploader instead of `startHostBridge`. **Off by default; `SocialPage.js` does not enable it** (see the decisions below).
* `bulkBatchStore.ts`: optional `bridge` meta on `BatchRecord` (`appId`, Postmill `origin`, `aspects`) so a reloaded page knows where to report. Backwards compatible.
* Tests: `__tests__/postmillHostEngine.test.ts` (8: storing, failed row + retry only that row, reload resume without re-rendering finished rows, cancelled/finished batch not resurrected, no window -> left alone, spoof attempt, media-URL policy default and QA option) and one new case in `__tests__/PostmillBulkBridgeHost.test.tsx`. Results: engine + host tests 19/19, bridge suite 160/160, `__tests__/bulk*` 194/194, host-core 28/28; eslint (the repo's lint rules) clean on the changed files.
* Harness (QA only, not in the app build): `tools/postmill-render-harness/{pm17-host.html,pm17-host-main.ts,vite.pm17.config.mjs,pm17-run.mjs,pm17-verify.mjs}`.

## Not verified / failures / findings (exact)

* **Local rig only.** No production origins, no real upload (`uploadPersonalizationAsset`), no real token endpoint, no Clerk/Supabase/MuAPI. The 10 videos exist because the local sink stored them; production URLs would be whatever the uploader returns.
* **Only the `window.open` popup path was exercised**, as in the earlier evidence. `SocialPage.js` embeds Postmill in an **iframe**; there a host reload reloads the dialog too, so the dialog's batch state is gone and `resumeUnfinished` has no window to report to (it leaves the batch in the store). Resume as shown here helps only when the dialog survives the host reload. Postmill also still refuses framing by default (`frame-ancestors 'none'`).
* **The dialog has no Download link**, only "Open video" (the patch renders an `<a href target=_blank>`); and it offers **Retry only for failed rows**, not for cancelled ones (cancelled rows cannot be resumed from the dialog; the host can re-queue them with `retry-row` if a UI sends it). Both are in the patch, which I may not edit.
* The batch is Free mode and 16:9 only. 9:16 / 1:1, Hybrid/Full and batches larger than 10 were not run here (100-row and aspect evidence is in `../batch-100`; the engine's multi-aspect store path is covered only by the vitest).
* Renders ran on a 4-CPU machine shared with another agent's run: times are wall clock under contention. The renderer's usage ping to `www.remotion.pro` is blocked by the sandbox proxy (harmless; it is the only non-local host the host page tried, besides Postmill's own Google Fonts/Stripe/gravatar loads that the sandbox also blocks). Console errors in `driver-report.json` are those blocked loads.
* One non-injected `ok:false` entry in the timing metrics is the render aborted by Cancel in the second batch.
* The Postmill "design" in the dialog was created by clicking coordinates (as the earlier harness did) and is not meaningful for the video output.
* The in-page paid counter resets when the host page reloads, so the 0 above rests on the network-level count.
* Postmill's `next build` required a retry because of the Next.js advisory stop (see above).

## Reproduce / re-verify without the browser

`pm17-report.json` has per-file ffprobe results and hashes; `verify-report.json` the same plus the edited render; `driver-report.json` is the raw driver log (dialog text at each step, host/Postmill request lists, bridge traffic after the last reload, metrics, IndexedDB items). `sink-log.json` is the local sink's own record (name, bytes, sha256) of every upload.
