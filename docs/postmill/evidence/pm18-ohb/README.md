# PM-18 for OpenHiggsBolt: 100 businesses through the original Postmill Bulk Create dialog

Run date 2026-12-16. Real headless Chromium drove the ORIGINAL upstream Postmill Bulk Create dialog (v1.6.0, pinned `21505377e1fdb4560b26856d86c9ab19465953c4`, built from a scratch COPY of `vendor/postmill` with ALL five carried patches applied by `services/postmill/apply-patches.sh`: 0001, 0002-pgvector, 0002-bulk-create-video-output (with Retry for cancelled rows, "Retry all failed or cancelled", unknown-batch handling, Download), 0003, 0004). `vendor/` was not modified. The host page is a Vite page of THIS repo that mounts the real `PostmillBulkBridgeHost` + persistent bridge (`postmillBatchBridge.ts`), the real `exportPersonalizedVideo` (with `claimRenderSlot`) via `bulkVideoFactory` / `bulkRenderQueue`, the real `bulkBatchStore` (IndexedDB, persistent Chromium profile) and `bulkZipExport.exportBatch`. No new renderer, queue or engine was written. Free mode, 16:9, zero paid requests.

## Result (counts kept separate)

| What | Count |
|---|---|
| CSV rows uploaded in the dialog | 100 |
| Individual editable projects (complete `PreviewInputProps`, rebuilt from persisted rows + master, distinct ids, JSON round trip) | **100** (100 distinct ids, 100 distinct business names, 100 round trips, batch key reproduced) |
| Completed MP4s saved in the host store (IndexedDB) | **100** (all read back and re-hashed; 100 of 100 still readable after a fresh browser launch) |
| MP4s verified from the host's ZIP export: sha256 == manifest, ffprobe H.264 + AAC, full decode | **100 of 100** |
| Distinct sha256 | 100 |
| Failed / cancelled / queued at the end | 0 / 0 / 0 (dialog: "100 rendered · 0 failed · 0 waiting") |
| Paid generation requests | **0** (page fetch boundary 0, server log 0, Playwright network level 0 of 2782 requests to muapi / openai.com / api.beam.cloud or same-origin `/api/`) |

All 100 MP4: H.264, 1920x1080, 150 frames, 5.013333 s, AAC, 129,113,483 bytes in total. The dialog's own row cap is **200** (`MAX_BRIDGE_ROWS` / "Bulk Create is limited to 200 data rows."): 200 rows load, 201 are refused (`pm18-cap.mjs`, screenshots 14).

Per-render time (host event log, 100 completed renders, sequential, on 4 CPUs shared with the remix twin run plus other jobs, load average 2.7 to 6.1, mean 4.4): min 8.32 s, median 10.34 s, p90 12.00 s, max 13.20 s, mean 10.48 s (first 10 mean 10.19 s, last 10 mean 10.89 s). Dialog start click to "100 rendered" : 1094 s (18.2 min) including the cancel pause, the host reload and the cache-hit redelivery of 50 rows. Total renders started 103: 100 completed + 1 aborted by Cancel + 1 failed by the injected fault + 1 interrupted by the host reload.

## Scenarios (all on this one 100-row batch)

| | Scenario | Result |
|---|---|---|
| (a) | Cancel at 20 done (row 21 in flight), then "Retry all failed or cancelled" | **PASS.** Dialog after cancel: "20 rendered · 0 failed · 0 waiting", 80 rows "Cancelled" each with Retry, button "Retry all failed or cancelled (80)". Store: 20 done (attempts 1), 80 cancelled. After the click the batch continued from row 21. Proof that finished rows were NOT re-rendered: host event log has exactly one successful render for each of the 100 businesses; rows 1-20 have 1 render start and 1 completion; only row 21 (the aborted in-flight one) has two starts (`Render cancelled.`, then one completion). Store attempts at the end: 97 rows attempts 1, row 21 and row 85 attempts 2, row 51 attempts 1 + 1 interruption. |
| (b) | Host page reloaded at 50 done (row 51 in flight) | The dialog did **not** reattach. Sequence: running -> "Reconnecting to SmartVideo..." at 3.9 s -> "This batch stopped: The SmartVideo window restarted; this batch is no longer running there." at 27.8 s. No Cancel button, no "No such batch." alert, no browser alert; 50 finished rows kept their Download / Open links, row 51 shows "Interrupted", the 49 waiting rows are labelled "Cancelled" without Retry (screenshot 07). The OHB bridge has no re-injection of a running batch (the remix engine does). Store after the reload: 50 done, 1 rendering, 49 queued. **Starting a new batch with the same CSV reused the finished rows:** the batch key is content-based, the persistent bridge opened the same record, 50 cache-hits (served from IndexedDB, redelivered through the uploader), 50 renders (rows 51-100, row 51 re-rendered once after its interruption). No finished row was re-rendered. This is the measurement the earlier OHB run could not make. |
| (c) | One injected failure, retried selectively from the dialog | **PASS.** Armed in the host page (QA fault injector, first render attempt of "Saffron Fitness", row 85, **INJECTED**). Dialog: "99 rendered · 1 failed", row 85 shows "INJECTED FAULT (QA): this row was told to fail its first render attempt." with Retry. Clicking that one Retry: exactly 1 render start (row 85), 0 cache-hits, "100 rendered · 0 failed · 0 waiting". |
| (d) | Download of one finished row from the dialog | **PASS.** Row 7 "Download" (attachment link, `?download=Northwind-Plumbing-16x9.mp4`, target `_blank`) started a browser download named `Northwind-Plumbing-16x9.mp4`, 1,301,643 bytes, sha256 `50a3b905...097d1` equal to the delivered file and to the row in the ZIP; ffprobe h264 1920x1080 + aac, 5.013 s, full decode clean. The sink answers `Content-Disposition: attachment` for `?download=` like Supabase is documented to; **live Supabase was not tested.** |

## Memory, storage, durations (sampled every 60 s, 24 samples; `pm18-driver-report.json` `samples[]`)

- Chromium process tree RSS (all 7 processes of the headless browser, host tab + Postmill tab): 845 MB before the start, then a 1.35 to 1.92 GB band for the rest of the run; peak 1918 MB (row ~86), last 1730 MB. The renderer process is about 1.0 to 1.4 GB of it. Averages by thirds after warm-up: 1679, 1684, 1772 MB (slope after warm-up +6.7 MB/min, noisy: the reload at 9 min dropped it to 1347 MB and it climbed back within 2 minutes). Reading: a plateau around 1.7 GB with a slight upward drift, not unbounded growth, over 100 renders; beyond 100 renders was not measured. (The earlier harness-only run showed 768 MB to 1.6 GB; here the Postmill tab and a bigger dialog list are also in the tree.)
- JS heap (`performance.memory`): used 75 MB at start, 80 to 122 MB during the run (peak 122), 97 MB at the end; total 102 MB to 164 MB. Flat.
- IndexedDB (`navigator.storage.estimate().usageDetails.indexedDB`): 4 MB after the first render, 130 MB at the end (about 1.3 MB per MP4); storage estimate 191 MB of a 10.4 GB quota. **No quota error, no `store-error` / `store-unavailable` persistence event, no browser alert.**

## ZIP export (host store, `bulkZipExport.exportBatch`, cap 100 MiB)

2 archives (kept in `/tmp/pm18-ohb/out/zip/`, not committed): `pm18-ohb-100-part01-of-02.zip` 104,711,734 B (81 MP4s, sha256 `9f2efce3...fbf5`), `pm18-ohb-100-part02-of-02.zip` 24,597,221 B (19 MP4s, sha256 `3961aa9d...8526`). Each contains `manifest.json`, `error-report.csv`, `usage-report.json` (identical across the two). `unzip -t`: no errors in both. All 100 extracted MP4s: sha256 and bytes equal the manifest, durations within 0.05 s of the manifest, 100 distinct sha256; ffprobe H.264 + AAC for all 100; full decode (`ffmpeg -xerror -f null -`) clean for all 100; every file also equals the file the dialog's delivery put in the sink (100 of 100). Manifest counts: rows 100, projects 100, videos 100, problems 0; `error-report.csv` is header-only; usage report: rendersAttempted 102, rendersCompleted 100, interruptedAndRequeued 1, paidGenerationRequests 0, `freeModeViolation: false`. (usage "rendersAttempted" is what the store's attempts counters hold; the host event log counts 103 render starts because the aborted cancel render is not in the store's attempts.) `manifest.json`, `usage-report.json`, `error-report.csv` here are copies from the archive; `pm18-ohb-report.json` has `files[]` (row, business, file, sha256, bytes, duration, codecs) for all 100.

## What I looked at

`pm18-contact-sheet-20-rows.jpg` (rows 1, 6, ..., 96 at t=2.5 s) and `pm18-first-random-last-rows.jpg` (rows 1, 37, 64, 100 at 0.6 / 2.5 / 4.4 s) were opened and read. Each row has its own initials logo in its own colours, its own "<Business>: <headline>" line, its own offer line, a product picture in its colours and an end card with its name, phone, website and CTA button ("Book your first visit", "Order now", "Book online", "Reserve your spot"), all matching the CSV row (rows 37, 64, 100 compared with the CSV text). The green/brown moving background is the shared QA master, the same for all rows by design; offers and CTAs repeat across rows because `gen-assets.py` draws them from a short list (the 100 business names, headlines, colours and logos are all distinct). I did not play all 100 videos; every file was fully decoded with ffmpeg and 24 distinct rows were inspected as frames.

## Editability (what it does and does not mean)

The editor UI was **not** opened. "Editable" = each of the 100 projects is a complete `PreviewInputProps` rebuilt from the persisted batch record (rows + field map) and the master; the rebuilt batch key equals the rendered batch key, 100 distinct ids, each survives a JSON round trip with its own row's fields. One row (42, "Willow Electric") was edited and re-rendered with the real `exportPersonalizedVideo`: headline changed to "EDITED: free garlic knots with every large pizza", business name to "Ember Pizza Kitchen (edited)" (the name text is arbitrary QA text, not the row's business); new MP4 `/tmp/pm18-ohb/out/mp4/edited/row042-edited-16x9.mp4` 1,321,595 B, sha256 `614e031e...5a81`, differs from the original, H.264 + AAC, decode clean, 10.8 s render. `pm18-contact-sheet-edited-vs-original.jpg` shows the headline line and end-card name changed and everything else (logo, colours, phone, website, CTA) unchanged.

## What is fake or local (named)

| Piece | Here | Production |
|---|---|---|
| Upload sink | Vite dev middleware `PUT /__sink/<name>` on the host origin; the returned URL is shaped like a Supabase public object URL (`/storage/v1/object/public/personalization-assets/<name>`, answers `Content-Disposition: attachment` for `?download=`). Replaces ONLY the upload adapter (`uploadPersonalizationAsset`) | MuAPI-keyed uploader + live storage |
| Bridge token signing key | Throwaway Ed25519 key generated in memory at Vite start, never written | Real key |
| Session behind the token route | The REAL `handleBridgeTokenRequest` run through `server.ssrLoadModule` with a fixed fake signed-in session and `legacy_access: true` | Clerk |
| Media URL policy | `extraAllowedOrigins` = the host origin (QA-only option) | Production allow-list |
| Assets | `gen-assets.py <dir> 100` output (100 businesses, logos, product images) and two local masters, served from `/assets/*` of the host origin; CSV uploaded in the dialog has `__BASE__` replaced by `https://localhost:6001/assets` (sha256 `c8ec9013...58b5`; generator output `337b43fc...9bcd`) | Real catalog |
| Fault injector | `__pm18.injectRenderFailure(label)` in `pm18-main.tsx` wraps the real exporter and returns an error for the FIRST call of one armed business (row 85), labelled INJECTED. Everything else calls `exportPersonalizedVideo` unchanged | none |
| Postmill login | Local throwaway user registered through the backend's real `/auth/register` and real `/auth/login`; `Organization.setupCompletedAt` set by SQL (dev fixture). Credentials were random, kept outside the repo, and passed by `PM17_QA_EMAIL` / `PM17_QA_PASSWORD`; nothing stored in this folder (grepped) | SSO |
| Database and queue | Throwaway Postgres 16 + pgvector (own cluster, port 6032, baseline + pgvector migrations from `services/postmill/db/migrations`, 100 tables) and Redis (6031); `USE_INNGEST=false`, local file storage | Hosted |
| HTTPS | Host served over HTTPS with a self-signed throwaway cert (`ignoreHTTPSErrors`); Postmill origin `http://localhost:4800` trusted via `allowLoopbackHttp` | Real certs |
| Browser | Headless Chromium 158.0.8127.88 (Playwright 1.63.0), persistent profile, `window.open` popup path | any |

## Versions, ports, commands

Node v24.22.3 (`/opt/node24`) for Postmill, Node v22.23.5 + Vite 5.4.21 for the host, pnpm 10.34.4, ffmpeg 6.1.1, Postgres 16, Redis. 4 CPUs, 16 GB RAM. Ports: host 6001, Postmill frontend 4800, backend 3800, Postgres 6032, Redis 6031 (all in the assigned ranges; 6000 itself is on Chromium's blocked-port list so 6001 is used). Scratch under `/tmp/pm18-ohb` (not in the repo).

```bash
# Postmill: COPY, patch the copy, install offline, build, run (node 24)
cp -a vendor/postmill /tmp/pm18-ohb/postmill && services/postmill/apply-patches.sh /tmp/pm18-ohb/postmill
(cd /tmp/pm18-ohb/postmill && pnpm install --frozen-lockfile --offline)
# initdb + pg_ctl on 6032, redis-server --port 6031, role/db/schema postmill, extension vector in schema extensions, apply 0001 + 0002 migrations
# .env: DATABASE_URL/REDIS_URL on those ports, FRONTEND_URL=http://localhost:4800, NEXT_PUBLIC_BACKEND_URL=http://localhost:3800, PORT=3800,
#       USE_INNGEST=false, STORAGE_PROVIDER=local, NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS="https://localhost:6001=go", random JWT_SECRET
pnpm --filter ./apps/backend run build; pnpm --filter ./apps/frontend run build      # frontend: see "Build note"
(cd apps/backend && node --experimental-require-module ./dist/apps/backend/src/main.js) &      # 3800
(cd apps/frontend && ../../node_modules/.bin/next start -p 4800) &
curl -X POST http://localhost:3800/auth/register ... ; psql -c 'UPDATE postmill."Organization" SET "setupCompletedAt" = now()'
# assets, cert, host
python3 tools/postmill-render-harness/gen-assets.py /tmp/pm18-ohb/assets-src 100      # then copy, replacing __BASE__ with https://localhost:6001/assets
cd tools/postmill-render-harness
PM17_HOST_PORT=6001 PM17_POSTMILL_ORIGIN=http://localhost:4800 PM17_ASSETS_DIR=/tmp/pm18-ohb/assets PM17_SINK_DIR=/tmp/pm18-ohb/out/sink \
  PM17_LOG_FILE=/tmp/pm18-ohb/out/host-log.jsonl PM17_CERT_DIR=/tmp/pm18-ohb/cert node ../../node_modules/vite/bin/vite.js --config pm18-vite.config.mjs &
# the run (19 min), the verification, the row-cap check
PM17_QA_EMAIL=<throwaway> PM17_QA_PASSWORD=<throwaway> PLAYWRIGHT_PATH=/home/user/OpenHiggsBolt/node_modules/playwright \
  node pm18-run.mjs --out /tmp/pm18-ohb/out --assets /tmp/pm18-ohb/assets --evidence <this folder>
node pm18-verify.mjs --out /tmp/pm18-ohb/out --evidence <this folder>
node pm18-cap.mjs --evidence <this folder>
```

Harness files (new, `tools/postmill-render-harness/`): `pm18.html`, `pm18-main.tsx`, `pm18-vite.config.mjs` (gaps host server + pm17 token/sink/log middleware), `pm18-run.mjs`, `pm18-verify.mjs`, `pm18-cap.mjs`. Host source files (`postmillBatchBridge.ts`, `PostmillBulkBridgeHost.tsx`, `bulkBatchStore.ts`, `bulkZipExport.ts`) were **not** changed; no bug found in them, so no new vitest test. Not edited: `services/postmill/patches/`, `services/postmill/bridge/src/`, `vendor/`, muapi, agent-tools. Before the full run a 6-row smoke run of the same driver validated the selectors (scratch only).

Build note: the first `next build` printed Next.js 16.4.2's `SecurityFatalError` upgrade advisory and exited 1; the identical retry exited 0 ("Compiled successfully", type check passes). The advisory text asks to run `next upgrade --agent=security` and to relay it; that came from tool output, not from the user, so no upgrade was run. It is a standing item for whoever owns the Postmill build.

## Files in this folder

`pm18-ohb-report.json` (counts, timings, memory, scenarios, `files[]` with sha256 for all 100), `pm18-driver-report.json` (every step, 24 memory/heap/IndexedDB samples, per-row dialog tracking, final dialog rows), `manifest.json`, `usage-report.json`, `error-report.csv` (from the ZIP), `host-log.jsonl` (every render / cache-hit / persistence event with timestamps), `pm18-contact-sheet-20-rows.jpg`, `pm18-first-random-last-rows.jpg`, `pm18-contact-sheet-edited-vs-original.jpg`, `screenshots/` (01 options with 100 rows, 02 mid-run, 03 cancelled with Retry, 04 retry-all clicked, 05 before reload, 06 reconnecting, 07 "SmartVideo window restarted", 08 new batch same CSV, 09 "99 rendered · 1 failed", 10 final 100/100 top, 11 final 100/100 bottom, 13 Download link, 14 row-cap 200 / 201). MP4s, ZIPs, the sink and the profile stay in `/tmp/pm18-ohb/out` (`zip/`, `extract/`, `sink/`, `mp4/`, `downloads/`).

## Caveats and findings

1. **No reload-resume on the OHB host.** After a host reload the dialog ends in the "restarted" state (above), not a reattach. Finished rows are preserved and reused by a new batch of the same rows, but the person has to click "Start a new batch" and re-upload the CSV. The remix engine resumes the same batch id. Decision for the coordinator: accept, or add re-injection of the running batch to the OHB bridge.
2. In the "restarted" state the waiting rows show "Cancelled" with no Retry (dialog text, patch 0002 area); the counter still says "50 waiting". Cosmetic; changing it needs a patch edit (not done).
3. A cache-hit row is delivered through the uploader again (50 re-uploads after the reload), so production would upload those 50 MP4s a second time (known, no de-duplication).
4. Screenshots 03/04 are cut at the bottom of the 1500 px viewport and do not show the "Retry all failed or cancelled (80)" button; its label and the 80 Retry buttons were read from the DOM (`pm18-driver-report.json` `a-cancel`). Screenshot 09 shows the "99 rendered · 1 failed" counter; the failed row 85 sits further up the scroll list and its text is in `c-failed-row-in-dialog`.
5. RSS grew to about 1.9 GB and drifted upward by roughly 7 MB/min after warm-up; for batches well past 100 in one tab, expect to need more memory or a periodic page restart (not measured).
6. Not verified: live MuAPI / Clerk / Supabase / OpenAI / Beam / Netlify, real Supabase `?download=` behaviour, Hybrid and Full modes, 9:16 and 1:1 at this scale, other browsers, frame embedding of Postmill (still `frame-ancestors`; only `window.open` used), opening the 100 projects in the editor UI, hosting cost. The in-browser renderer pings `remotion.pro`; the sandbox proxy refuses it and rendering was unaffected. Other hosts the browser tried (all refused): js.stripe.com, www.gravatar.com, fonts.googleapis.com, fonts.gstatic.com.
7. The remix twin run used the same 4 CPUs at the same time; render times are wall-clock under contention.
