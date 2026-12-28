# PM-18 evidence (remix-new-editor): 100 businesses through the original Postmill Bulk Create dialog (2026-12-16)

**Claim, and its limits.** In a real Chromium (Playwright 1.63.0, Chrome for Testing 158.0.8127.88, headless, persistent profile) the ORIGINAL upstream
Postmill Bulk Create dialog (v1.6.0 pinned build `21505377e1fd…`, all five carried patches applied, including the fixed
`0002-smartvideo-bulk-create-video-output.patch` with Retry-cancelled, unknown-batch handling and Download) took a **100-row business CSV**,
Output = "Personalized video (SmartVideo)", Free mode, 16:9, "Create 100 videos". A host page of THIS repo rendered **100 real, distinct,
playable H.264+AAC MP4s, one at a time**, with `exportPersonalizedVideo` (the in-browser `@remotion/web-renderer`) through the existing
`buildFactoryProjects` + `createBulkRenderQueue`, with the batch and every file persisted in IndexedDB by `bulkBatchStore`, and the ZIP export
done by the existing `bulkZipExport`. No new renderer, queue or engine was written for this run (the host engine is the one from PM-17).
**It is a local rig, not production.** Fakes are listed below. Nothing touched MuAPI, Clerk, Supabase, OpenAI, Beam or Netlify.

## Counts (projects and MP4s are separate numbers)

| What | Value |
| --- | --- |
| CSV rows uploaded in the dialog | **100** ("100 data rows loaded"); a 201-row CSV is refused by the dialog (cap confirmed, below) |
| **Editable projects** (full `PreviewInputProps` rebuilt from the persisted rows + master, each equals its row, JSON round trip unchanged) | **100** (100 distinct ids, 100 distinct names, 0 problems) |
| **Completed MP4 files** (IndexedDB items `done` with a saved output; all 100 read back and re-hashed OK) | **100** |
| MP4s in the ZIP manifest / extracted from the ZIPs / playable | 100 / 100 / **100** (ffprobe H.264 + AAC, 1920x1080, 5.013 s, **full `ffmpeg -xerror` decode of all 100 exits 0 with empty stderr**) |
| Distinct SHA-256 | **100** of 100 |
| Failed / cancelled at the end | **0 / 0** (store and manifest: `invalidRows 0`, `problems []`) |
| Paid generation requests, counted at the Playwright network level (`muapi\|openai.com\|api.beam.cloud\|/api/timeline-ai\|/api/muapi`, every page, includes the reload) | **0 of 2,045 requests** (the in-page fetch counter also 0; it resets on reload so the network count is authoritative); requests to Postmill's PNG endpoints (`/media/designs/bulk-create`, `bulk-generate`): 0 |
| Total MP4 bytes | 174,308,274 |
| Dialog final state | "Videos rendered", "**100 rendered · 0 failed · 0 waiting**", 100 "Download" + 100 "Open video" links (all 200 / `video/mp4`) |

Batch id `bhxBSy23Or2-cbNKa`. Whole batch wall clock **1,075 s (17.9 min)** from the click on "Create 100 videos" to "100 rendered", which includes the cancel,
Retry-all, host reload and the injected-failure retry below. Real render time per video
(100 successful renders, ms): **min 8,630 / median 10,489 / p90 12,100 / max 13,624 / mean 10,594**; first 10 mean 10,309, last 10 mean 10,443 (no slowdown).
The usage report says `rendersAttempted 103` = 100 completed + 1 injected failure + 1 render aborted by Cancel + 1 render interrupted by the host reload.
The machine has 4 CPUs shared with another agent (the OpenHiggsBolt twin of this run); the per-render times are wall clock under whatever contention there was
(I did not isolate it; the 15-minute load average read 3.2 afterwards).

## Scenarios, all on this one 100-row batch (screenshots in `screenshots/`, raw detail in `pm18-report.json` `scenarios`, `timeline`)

| # | Scenario | Result |
| --- | --- | --- |
| a | Cancel at 20 rendered (row 21, "Prairie Fitness", was rendering at 5%), then the dialog's **"Retry all failed or cancelled"** | **PASS.** Cancel -> "Rendering cancelled · 20 rendered · 0 failed · 0 waiting" in 2.1 s, 80 rows "Cancelled" each with its own Retry, button text "Retry all failed or cancelled (80)", store 20 done / 80 cancelled. One click -> "20 rendered · 0 failed · 80 waiting" and the batch continued. **No finished row was rendered again**: the 20 finished rows had `attempts 1` at cancel and still `attempts 1` at the end; across the whole run every one of the 100 labels has exactly one successful render in the host's render log (`checks.everyRowRenderedSuccessfullyExactlyOnce: true`). Only the cancelled in-flight row 21 has `attempts 2` (aborted once, then rendered). Screenshots `02`, `03`. |
| b | Host page reload at 45 rendered (row 46, "Meadow Photography", rendering at 11%), resume on | **PASS.** The host came back in 1.35 s; `resumeUnfinished` reported `{doneItems 45, pendingItems 55, recovery: {preserved 45, requeuedFromRendering 1}}`; the dialog never left the batch (it did not show "Reconnecting" or the "restarted" message within the 20 s I watched: the reloaded host answered the status poll first), went on from "46 rendered · 0 failed · 54 waiting" and finished. The 45 finished rows were not rendered again (render log: each still exactly one successful render); row 46 ends `attempts 2, interruptions 1`. Screenshots `04`, `05`. Popup (`window.open`) path only, see limits. |
| c | One injected failure, retried selectively from the dialog | **PASS.** Row 70 "Sunrise Bikes" was told to fail on its first attempt: row line "Row 70 · 16:9 · Sunrise Bikes **INJECTED FAULT (QA harness): this row was told to fail on its first attempt.** Retry", counts "99 rendered · 1 failed · 0 waiting", exactly 1 Retry button. One click sent `retry-row` for row index 69; successful renders went 99 -> 100 (only that row was rendered), final "100 rendered · 0 failed · 0 waiting". The failure is harness fault injection, not a renderer failure. Screenshot `06` shows the counts but the list is scrolled to rows 94-100, so the failed row's own line is only in the JSON (`scenarios.c.failedRowLine`). |
| d | Download of a finished row from the dialog | **PASS** (on the Supabase-shaped sink, see "Download" below). Clicking "Download" on row 50 started a browser download named `Onyx-Legal-16x9.mp4` (1,730,369 B, sha256 `9847995b…a5897`): equals the manifest hash of row 50 and the file from its "Open video" link; **ffprobe h264 1920x1080 + aac 48000 Hz, 5.013333 s, full decode clean.** Screenshot `08`. |
| - | Dialog row cap | The dialog refused a 201-row CSV ("Bulk Create is limited to 200 data rows.", no Create button; screenshot `00`). Source: upstream `bulk-create-dialog.tsx` (`parsed.length - 1 > 200`) and the patch (`MAX_BRIDGE_ROWS = 200`). |

## ZIP export (host side, real `bulkZipExport`, cap 100 MiB)

`bulkZipExport.exportBatch` on the host's store (not reachable from the dialog, which has no "Download all"): **2 archives**,
`batch-pm18-remix-bhxBSy23Or2-cbNKa-part01-of-02.zip` (103,065,684 B, 59 videos) and `...part02-of-02.zip` (71,441,468 B, 41 videos).
Checked outside the browser (`pm18-verify.mjs`, results in `pm18-report.json` `checks`): `unzip -t` "No errors detected" on both; **each archive contains
`manifest.json`, `error-report.csv`, `usage-report.json`, identical in both and identical to the copies in this folder**; sha256 of all 100 extracted MP4s equals the
manifest; sizes equal; manifest duration within 50 ms of ffprobe; the same bytes as the file fetched from the dialog's link, as the local sink's own record and as
the hash IndexedDB recorded (100 of 100 in each comparison). Manifest counts `{rows 100, projects 100, videosInManifest 100, problems 0}`; `error-report.csv` has only
its header (nothing failed at the end). Usage report: `rendersCompleted 100, rendersFailed 0, paidGenerationRequests 0, freeModeViolation false`
(`paidGenerationRequests` is the network-level count the driver passed in). The 100 MiB cap was chosen to exercise the split (the default is 500 MB, which would be one archive).

## What I looked at (frames at 0.6 / 2.2 / 3.6 / 4.7 s, 640x360)

* `contact-sheet-20-of-100.jpg` (rows 1, 6, 11, ... 96, the 2.2 s frame) and `contact-sheet-20-of-100-end-cards.jpg` (the same 20 at 4.7 s).
* `contact-sheet-first-last-random.jpg`: row 1, row 100 and row 26 (seeded random), four frames each.
* `contact-sheet-all-100.jpg`: one small frame per video, labelled with the CSV name.

By eye, in every sheet: each video carries its own business name and "<name>: <headline>" line, its own offer line, its own logo shape and initials
(circle, rounded square, hexagon, diamond, shield vary per row), its own primary colour on the logo tile / product block / end card and its own accent dot and CTA pill
(e.g. "Book your first visit", "Reserve your loaf", "Get a free quote", "Book online", "Claim the offer"), plus phone and website on the end card. No frame I looked at shows another row's text.
Programmatic cross-check: the hue of each video's product block against the hues of **all 100** CSV primary colours: own hue within **1.47 degrees** for all 100; the own row is the single nearest
colour in 95 of 100 and second nearest in the other 5 (rows 2, 4, 27, 65, 82, whose generated palettes have almost the same hue as another row). That is colour only; names, headlines and CTAs were checked by eye on the sheets above (not every one of the 100 at full size, no OCR was available).
Caveats from looking: the background is the synthetic gradient master with a blur band; small text in thumbnails is small; several rows share generated initials (for example "MP"), distinguished by name and colours.

## "Editable", and the one re-render after an edit (the editor UI was NOT opened)

The batch record in IndexedDB keeps the 100 rows, the field map and the master id; from them the same factory rebuilds each project. In the browser (`editable-check`):
**100 of 100 projects rebuilt**, each equal to its row (name, headline, offer, CTA, logo URL, primary colour, master video), 100 distinct ids, 100 distinct names, each `inputProps` unchanged by `JSON.parse(JSON.stringify())`.
**Edit test** (`contact-sheet-edited-vs-original.jpg`): row 42's project ("Willow Electric") was edited (headline "EDITED headline: spring special", offer "EDITED offer: 30% off this week", CTA "EDITED call to action"), rendered again with the same real renderer
(10.9 s, 1,759,370 B), and the frames show the new text on the same logo and colours while the original row-42 video from the batch still shows the old text. I did **not** open the SmartVideo editor, did not save these as editor projects in Supabase (the engine keeps batches in the browser store), and did not open a stored project in the editor.

## Memory, storage and quota (sampled every 60 s; `pm18-report.json` `memorySamples`)

| | first sample (t = 61 s) | peak | last (t = 1,075 s) | slope |
| --- | --- | --- | --- | --- |
| Chromium process-tree RSS (host page + Postmill tab + GPU/utility, 7 processes) | 1,685 MB | 2,032 MB | 1,795 MB | +0.07 MB/min whole run, -0.59 MB/min second half |
| same, PSS (shared pages counted once) | 1,269 MB | 1,618 MB | 1,362 MB | -0.45 / -1.84 MB/min |
| JS heap used, host page | 105 MB | 122 MB | 108 MB | flat (-1.9 MB/min in the second half) |
| IndexedDB usage (browser's `storage.estimate`) | 9 MB | - | 170 MB | grows with the saved MP4s (about 1.7 MB per video), quota 10,501 MB |

**RSS did not grow: it oscillated between about 1.6 and 2.0 GB for the whole 18 minutes and the last sample is not above the first.** That is for 100 renders; I did not run longer.
The first sample is after 61 s, so there is no t=0 baseline in this run (the earlier harness-only 100-run in `../batch-100` started at 764 MB with no Postmill tab, so its numbers are not comparable). The host and dialog pages report nearly the same heap number
(`dialogHeapMB`), probably because they share a renderer process; I did not confirm that. **No IndexedDB or quota error**: `storeErrors []`, `persistenceErrors []`, no console error other than the blocked third-party loads.

## What is fake or substituted (named, nothing hidden)

| Piece | What this run used | What production uses |
| --- | --- | --- |
| Upload | **LOCAL same-origin sink**: `PUT /pm18/sink/<file>` stores bytes under `/tmp/pm18-remix/out/sink/`; it is **shaped like a Supabase public object URL** (`/storage/v1/object/public/personalization-assets/<file>`, no CORS, `?download=` answers `Content-Disposition: attachment`) so the runner derives the dialog's Download link. | `uploadPersonalizationAsset` (MuAPI key + live Supabase storage). Not exercised; whether real Supabase answers `?download=` as an attachment is **unverified**. |
| Bridge token | Signed by a **throwaway in-memory Ed25519 key** held by this repo's Vite dev server (`/pm18/token`), 600 s, bound to batch id + the Postmill origin, scope `render`. Never written to disk. | `netlify/functions/postmill-bridge-token.js` after Clerk verification. Not exercised. |
| Host origin | QA page `https://localhost:5900/tools/postmill-render-harness/pm18-host.html`, this repo's Vite, throwaway self-signed certificate (`ignoreHTTPSErrors`). | `smartvid.app` / `go.smartvid.app`. |
| Postmill | Scratch COPY of `vendor/postmill` at `/tmp/pm18-remix/postmill` (vendor/ untouched), **all 5 patches** applied by `services/postmill/apply-patches.sh`, local Postgres 16.15 (port 5932) + Redis 7.0.15 (5931), `USE_INNGEST=false`. Frontend :4700, backend :3700. | deployed Postmill with SSO broker. |
| Session | **Dev-only session fixture**: user, organization and Owner membership rows inserted by hand in the throwaway DB; an `auth` cookie JWT signed with a local throwaway `JWT_SECRET` (random, in the scratch `.env`, never committed). | SSO broker. Not exercised. |
| Media URL policy | `extraAllowedOrigins: ['https://localhost:5900']`, the existing QA-only option of `buildFactoryProjects`, passed only by the harness. | public https only. |
| Failure injection | Row 70 ("Sunrise Bikes") fails ONCE on its first attempt (`?failOnce=`); message starts `INJECTED FAULT (QA harness)`. | none |
| Master / assets | Synthetic master video, logos and product pictures from `tools/postmill-render-harness/gen-assets.py <dir> 100` (the 100 businesses CSV, source sha256 `337b43fc…9bcd`, with `__BASE__` replaced by `https://localhost:5900/pm18-assets` -> `businesses-pm18.csv`, sha256 `ef9cf943…6f8a`, in this folder). The Postmill design in the dialog is a throwaway vehicle for File > Bulk Create; the video path ignores its pixels. | customers' saved personalization projects. |

Real, not substituted: the dialog and its bridge client, the bridge `runner.ts` + `verifier.ts` + Ed25519 verification, `postmillHostEngine.ts`, `buildFactoryProjects`, `createBulkRenderQueue`, `exportPersonalizedVideo`,
`settingsForAspect`, `bulkBatchStore` on the browser's real IndexedDB, `createBatchPersistence`, `bulkZipExport`.

## Commands (exact)

```
export PATH=/opt/node24/bin:/opt/node22/bin:$PATH
mkdir -p /tmp/pm18-remix && cp -a vendor/postmill /tmp/pm18-remix/postmill && services/postmill/apply-patches.sh /tmp/pm18-remix/postmill   # vendor/ untouched
cd /tmp/pm18-remix/postmill && pnpm install --frozen-lockfile                                  # 16.7 s
initdb -D /tmp/pm18-remix/pg/data ... ; pg_ctl start -o '-p 5932 ...'                          # Postgres 16.15, db postmill, role postmill
psql ... -f <0001_postmill_baseline.sql with search_path -> public> ; create extension vector ; <0002 pgvector with extensions.vector -> vector>   # 100 tables
redis-server --port 5931 --daemonize yes
# .env (local throwaway): DATABASE_URL=...:5932, REDIS_URL=...:5931, FRONTEND_URL=http://localhost:4700, NEXT_PUBLIC_BACKEND_URL=http://localhost:3700,
#   USE_INNGEST=false, NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=https://localhost:5900=smartvid, random JWT_SECRET (not committed)
pnpm --filter ./apps/backend run build                                                          # then start: PORT=3700 pnpm exec dotenv -e ../../.env -- node --experimental-require-module ./dist/apps/backend/src/main.js
cd apps/frontend && pnpm exec dotenv -e ../../.env -- next build                                # needs the env loaded (CSP connect-src); try 1 stopped at the end, see below; try 2 passed
pnpm exec dotenv -e ../../.env -- next start -p 4700
# fixture rows (User, Organization, UserOrganization with the Owner AppRole id the backend seeded) inserted with psql
python3 tools/postmill-render-harness/gen-assets.py /tmp/pm18-remix/assets 100
openssl req -x509 -newkey rsa:2048 -nodes -keyout /tmp/pm18-remix/tls-key.pem -out /tmp/pm18-remix/tls-cert.pem -days 3 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1
# the run (starts and stops its own Vite on :5900); 1,075 s
PLAYWRIGHT_PATH=/opt/node-tools/node_modules/playwright node tools/postmill-render-harness/pm18-run.mjs --out /tmp/pm18-remix/out --evidence docs/postmill/evidence/pm18-remix
node tools/postmill-render-harness/pm18-verify.mjs --out /tmp/pm18-remix/out --evidence docs/postmill/evidence/pm18-remix --assets /tmp/pm18-remix/assets
```

Defaults used: `--cancel-at 20 --reload-at 45 --inject-row 70 --cap-mb 100 --sample-ms 60000`. A smoke run with 8 rows (cancel at 2, reload at 4, inject row 6) was done first to debug the driver; its output was discarded.
Versions: Node v24.22.3 (Postmill) / v22.23.5 (this repo's Vite and the drivers), pnpm 10.34.4, Vite 5.4.21, Next.js 16.4.2, Playwright 1.63.0, Chrome for Testing 158.0.8127.88, ffmpeg/ffprobe 6.1.1, Postgres 16.15, Redis 7.0.15.
Patches applied (sha256 prefixes): 0001-smartvideo-publish-gate e6f3a6d5, 0002-postmill-pgvector-qualified 6c6dbaa6, 0002-smartvideo-bulk-create-video-output 757962f2, 0003-smartvideo-agent-tools-hook 618dedb1, 0004-smartvideo-frame-ancestors (all five applied cleanly).
Postmill `next build`: the first try compiled and type-checked (`Finished TypeScript`) and then stopped with Next.js 16.4.2's `SecurityFatalError` ("affected by a known security vulnerability", it queries the npm advisory API); the identical retry passed. The pinned Next version is upstream's; I did not change it.

## Files in this folder

`pm18-report.json` (counts, checks, per-file results `files[]` with sha256/bytes/ffprobe/decode/attempts/renderMs, timing, memory samples, timeline, scenarios, ZIP and usage detail),
`driver-report.json` (raw driver log: dialog text at each step, host events, traffic, metrics, IndexedDB items), `manifest.json`, `usage-report.json`, `error-report.csv` (copies of the ZIP contents),
`businesses-pm18.csv`, `sink-log.json` (the local sink's own record of every upload), `screenshots/` (11 PNGs: `00` 201-row refusal, `01` 100 rows loaded + options, `02` mid-batch, `03` cancelled + Retry all, `04`/`05` around the host reload,
`06` 99 rendered / 1 failed, `07-*` final **100 rendered · 0 failed · 0 waiting** (first rows, middle, last rows), `08` after clicking Download), and the contact sheets.
**Not committed (too big), kept in `/tmp/pm18-remix/out`:** the 100 MP4s (`mp4/` = files fetched from the dialog's links, `zip/x-0`, `zip/x-1` = extracted from the ZIPs, `sink/`), the two ZIPs (`zip/*.zip`), the Download from the dialog (`downloads/Onyx-Legal-16x9.mp4`), the extracted frames, the browser profile.

## Not verified / limits / findings (exact)

* **Local rig only.** No production origins, no real upload, token endpoint, Clerk, Supabase or MuAPI. The 100 URLs in the dialog are the local sink's.
* **Download is verified only against the Supabase-SHAPED sink.** Whether the real Supabase honours `?download=` is not verified; the fetch->blob fallback is blocked by Postmill's CSP (see `../dialog-gaps`).
* **Only the `window.open` popup path** was exercised. `SocialPage.js` embeds Postmill in an iframe, where a host reload reloads the dialog too (the batch state is gone and the resume has no window to report to); and the production `PostmillBulkBridgeHost` has the `durable` engine **off by default** (`SocialPage.js` does not enable it). So scenario (b) shows the engine and the dialog, not what a production user gets today. Postmill still refuses framing by default (patch 0004 is applied here; it changes `frame-ancestors`, not tested for framing in this run).
* **The ZIP export is not reachable from the dialog** (no "Download all", on purpose: browsers block multiple downloads); it ran from the host page's store through `bulkZipExport` in the harness.
* Free mode and 16:9 only: no 9:16 / 1:1 and no Hybrid/Full in this run. One batch of 100; no run above 100 rows (the dialog caps at 200), no real browser crash or kill (the reload is `page.reload()`), no disk-full / quota-exceeded behaviour (the quota was 10.5 GB and 261 MB was used).
* Memory: RSS is sampled every 60 s (18 samples), first at t = 61 s; plateau is concluded from those samples only.
* The renderer's usage ping to `www.remotion.pro` and Postmill's Google Fonts / Stripe / gravatar loads are blocked by the sandbox proxy (`ERR_TUNNEL_CONNECTION_FAILED` in the console list); harmless, rendering was unaffected. `www.remotion.pro` is not a paid generation endpoint and does not match the paid-request filter.
* The single render aborted by Cancel (row 21, 1.8 s) and the injected failure (row 70) are in the render log as `ok:false`; the render lost to the host reload (row 46) leaves no log entry because the page that held it was reloaded (it shows as `interruptions 1`, `attempts 2` in the store).
* "Editable" means the project shape is complete and re-renders after an edit (shown for one row); the editor UI was not opened.
