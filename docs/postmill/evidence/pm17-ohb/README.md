# PM-17 for OpenHiggsBolt: ten personalized MP4s through the original Postmill Bulk Create dialog

Run date 2026-12-16. Result: **PM-17 is met for the OpenHiggsBolt host engine**, with the local and fake pieces named in "What is fake" below. It is not a live-provider run: no MuAPI, Clerk, Supabase, OpenAI, Beam or production storage was touched.

This also covers the previously unrun case "OpenHiggsBolt host engine against the dialog".

## What was proven

- The dialog is the ORIGINAL upstream Postmill (pinned `21505377e1fdb4560b26856d86c9ab19465953c4`, v1.6.0, Next 16.4.2) built from a COPY of `vendor/postmill` in `/tmp/pm17-ohb/postmill` with `services/postmill/apply-patches.sh` (patches 0001, 0002-pgvector, 0002-bulk-create-video-output, 0003). `vendor/` was not modified.
- The host page is a Vite page of this repo (`tools/postmill-render-harness/pm17.html`, same-origin to its own assets) that mounts the real `PostmillBulkBridgeHost`, the real bridge runner, the REAL `exportPersonalizedVideo` (with its `claimRenderSlot` guard) via `bulkVideoFactory` / `bulkRenderQueue`, and the real `bulkBatchStore` in IndexedDB on a persistent Chromium profile.
- Free mode, 16:9, CSV mapped from the dialog, started from the dialog: **10 real MP4s**, rendered one after another by the browser renderer.
- ffprobe and a full decode (`ffmpeg -v error -f null -`) of every file: H.264 High + AAC 48 kHz stereo, 5.013 s, 150 frames, 0 decode errors, **10 distinct sha256** for the 10 rows (13 distinct across all 13 files).
- Paid-request counter: **0** (see "Paid requests").
- Cancel mid-batch, selective retry of one row, page reload mid-batch with recovery from the batch store, 9:16 for 2 rows, an editability round trip with one re-render, and a fresh browser launch on the same profile reading the stored outputs back: all done, details below.

## What is fake or local (named)

| Piece | What it is here | Production |
|---|---|---|
| Upload sink | Vite dev middleware `PUT/GET /__sink/<name>` on the host origin, stores the MP4 bytes on disk and serves them with Range support. It replaces ONLY the upload adapter (`uploadPersonalizationAsset`) | MuAPI-keyed uploader and live storage |
| Bridge token signing key | Throwaway Ed25519 key generated in memory when the Vite server starts, never written to disk | Real signing key |
| Session behind the token route | The REAL route logic (`src/lib/postmill/bridgeToken.ts` `handleBridgeTokenRequest`) run through `server.ssrLoadModule`, with a fixed fake signed-in session (`userId pm17-qa-fake-session`, legacy access true) instead of Clerk | Clerk |
| Media URL policy | `extraAllowedOrigins` = `https://localhost:5800` (the QA-only option, only passed by the harness `startBridge` seam; no production code path allow-lists it) | Production allow-list |
| Master videos and assets | `tools/postmill-render-harness/gen-assets.py` output (logos, product images, `businesses.csv`) served from `/assets/*` on the host origin; two local masters `qa-master-16x9` and `qa-master-9x16` | Real catalog |
| Injected sink fault | The sink refuses the first PUT for row 9 (`/__pm17/inject?row=9&count=1`) so the dialog shows its per-row failure and Retry | none |
| Postmill login | Local throwaway user registered through the backend's real `/auth/register`, real `/auth/login`, plus `Organization.setupCompletedAt` set by SQL (dev-only fixture; credentials are passed to the driver by env vars `PM17_QA_EMAIL` / `PM17_QA_PASSWORD` and are not stored in the repo) | SSO |
| Database and queue | Throwaway Postgres 16.15 + pgvector (own cluster, port 5480) and Redis 7.0.15 (port 5481); `USE_INNGEST=false` | Hosted |
| HTTPS | The host is served over HTTPS with a self-signed throwaway cert (`/tmp/pm17-ohb/cert`); Playwright uses `ignoreHTTPSErrors`. The bridge content guard requires https for Postmill to host URLs | Real cert |
| Postmill origin | `http://localhost:4400` trusted through `allowLoopbackHttp` in `buildBridgeVerifierConfig` | https origin |
| Browser | Headless Chromium, `window.open` popup path only | any |

## Environment and versions

Node v24.22.3 (`/opt/node24`) for Postmill; Node v22.23.5 for this repo and Vite 5.4.21; pnpm 10.34.4; Playwright 1.63.0 with Chromium 158.0.8127.88 (headless, persistent profile `/tmp/pm17-ohb/out/profile`); Postgres 16.15 + pgvector; Redis 7.0.15; ffmpeg 6.1.1; 4 CPUs shared with another agent's jobs (render times are measured under contention). Ports: host 5800, Postmill frontend 4400, backend 3400, Postgres 5480, Redis 5481.

## Exact commands

All scratch state is under `/tmp/pm17-ohb` (not in the repo).

```bash
# 1. Postgres 16 + pgvector (own cluster) and Redis
su postgres -c "/usr/lib/postgresql/16/bin/initdb -D /tmp/pm17-ohb/pg/data"
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pm17-ohb/pg/data -o '-p 5480 -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp/pm17-ohb/pg' start"
# create role/db postmill, schemas postmill and extensions (vector created in extensions), then apply
#   services/postmill/db/migrations/0001*.sql and 0002*.sql  (100 tables)
redis-server --port 5481 --bind 127.0.0.1 --daemonize yes

# 2. Upstream Postmill: COPY then patch the copy
cp -r vendor/postmill /tmp/pm17-ohb/postmill
services/postmill/apply-patches.sh /tmp/pm17-ohb/postmill
# .env (non-secret values + a random JWT_SECRET): DATABASE_URL=...:5480/postmill?schema=postmill, REDIS_URL=redis://127.0.0.1:5481,
#   FRONTEND_URL=http://localhost:4400, NEXT_PUBLIC_BACKEND_URL=http://localhost:3400, PORT=3400, USE_INNGEST=false,
#   STORAGE_PROVIDER=local, NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS="https://localhost:5800=go"

# 3. Build and start Postmill (node 24)
export PATH=/opt/node24/bin:$PATH
cd /tmp/pm17-ohb/postmill && pnpm install --frozen-lockfile --offline
pnpm --filter ./apps/backend run build
set -a; . ./.env; set +a; pnpm --filter ./apps/frontend run build      # first attempt, see "Injected text" below; retry exit 0
(cd apps/backend && node --experimental-require-module ./dist/apps/backend/src/main.js) &      # PORT 3400
(cd apps/frontend && ../../node_modules/.bin/next start -p 4400) &

# 4. Test user and org (real /auth/register), then setup flag by SQL
curl -s -X POST http://localhost:3400/auth/register -H 'content-type: application/json' -H 'origin: http://localhost:4400' \
  -d '{"provider":"LOCAL","email":"<throwaway>","password":"<throwaway>","name":"PM17 QA"}'   # org named "PM17 QA Org"; field list approximate, check the backend DTO
# psql ... -c 'UPDATE postmill."Organization" SET "setupCompletedAt" = now()'

# 5. Assets: 10-row businesses CSV, logos, product images
python3 tools/postmill-render-harness/gen-assets.py ...   # output /tmp/pm17-ohb/assets-src
# the host-served copy replaces __BASE__ with https://localhost:5800/assets  -> /tmp/pm17-ohb/assets
#   original businesses.csv sha256 1ec64c9b67ef331801fb3cd5e1f3c76ffa4df6826b5c034aed36a5572c344db5 (same as the earlier evidence)
#   uploaded CSV sha256 fca8308e57369e15d3837b291cb7c9b813a3628f4b3be94915c052a10cb8e1cf

# 6. Throwaway TLS cert and the QA host
openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1 \
  -keyout /tmp/pm17-ohb/cert/key.pem -out /tmp/pm17-ohb/cert/cert.pem
cd tools/postmill-render-harness
PM17_HOST_PORT=5800 PM17_POSTMILL_ORIGIN=http://localhost:4400 PM17_ASSETS_DIR=/tmp/pm17-ohb/assets \
  PM17_SINK_DIR=/tmp/pm17-ohb/out/sink PM17_LOG_FILE=/tmp/pm17-ohb/out/host-log.jsonl PM17_CERT_DIR=/tmp/pm17-ohb/cert \
  node ../../node_modules/vite/bin/vite.js --config pm17-vite.config.mjs &

# 7. The browser run (about 3.5 minutes) and the verification
PM17_QA_EMAIL=<throwaway> PM17_QA_PASSWORD=<throwaway> PLAYWRIGHT_PATH=/home/user/OpenHiggsBolt/node_modules/playwright \
  node pm17-run.mjs --out /tmp/pm17-ohb/out --assets /tmp/pm17-ohb/assets --evidence <this folder>
node pm17-verify.mjs --out /tmp/pm17-ohb/out --evidence <this folder>
```

Note: the run reported here used a driver that had the throwaway login as a literal; before this evidence was finalized the driver was changed to read `PM17_QA_EMAIL` / `PM17_QA_PASSWORD` from the environment (a two-line change, `node --check` clean, not re-run).

## Results

### Dialog (original Postmill, patched)

- Options step: "10 data rows loaded", both QA masters listed, Free checked, Hybrid and Full disabled, 16:9 checked, 15 mapping selects auto-mapped, button "Create 10 videos".
- Per-row progress (percent) and the counter "N rendered · F failed · W waiting" were read from the dialog during the run (`pm17-driver-report.json`, timeline arrays). Each finished row shows an "Open video" link (target `_blank`). The dialog has NO separate Download link; the Open link serves the MP4 (200, playable in a new tab: 1920x1080, 5.013 s, readyState 4). The 10 MP4s were downloaded through those exact hrefs.
- Screenshots in `screenshots/`: 01 options before start, 02 mid-run, 03 cancelled, 04 restarted before host reload, 05 and 05b after host reload, 06 recovered with one failed row and Retry, 07a/07b final 10 rendered, 08 Open-video link in a viewer, 09 and 10 the 9:16 run.

### The ten MP4s (`/tmp/pm17-ohb/out/mp4/`, not committed)

| file | size | seconds | bytes | sha256 |
|---|---|---|---|---|
| 16x9/row01-16x9.mp4 | 1920x1080 | 5.013333 | 1875247 | `3fbc94b2dfae4a9d9280e8427060d2b5dabb3ba132ed21329756b23dd0e08f1d` |
| 16x9/row02-16x9.mp4 | 1920x1080 | 5.013333 | 1882481 | `6acf728a15e0a11a45b25136244e03b1d308108193e672ef0cafe931be007266` |
| 16x9/row03-16x9.mp4 | 1920x1080 | 5.013333 | 1868236 | `cad9eabeac40fd59cf66cc7772374fed82cd947687bec55390c9d32b5eb4ecdb` |
| 16x9/row04-16x9.mp4 | 1920x1080 | 5.013333 | 1878668 | `f7f83edccf3612d630c3dfc493314fd934bf89e638182bd564ed624244a9a1ff` |
| 16x9/row05-16x9.mp4 | 1920x1080 | 5.013333 | 1871731 | `46a73070786121c457d8c36241e93d2a2dee678aeeb59f03065ce77acc229da9` |
| 16x9/row06-16x9.mp4 | 1920x1080 | 5.013333 | 1874570 | `4d697f3b617daeae09cc6feed6690b787fe1bbc3f9f70b0d985c231fb2817471` |
| 16x9/row07-16x9.mp4 | 1920x1080 | 5.013333 | 1890494 | `0bf8a94b6e930317a1944af618221b1540031f8e991dae69883f38a6d2d5ae1b` |
| 16x9/row08-16x9.mp4 | 1920x1080 | 5.013333 | 1857298 | `af3a3b2170f810bec371421dc1c745fa0b705f4dc57ebe0a2dc41e03ad15a6c0` |
| 16x9/row09-16x9.mp4 | 1920x1080 | 5.013333 | 1859576 | `0a1ba3918cea6fef3544bcdc5462711c844d06c5fafad322482ae7e0896b4e19` |
| 16x9/row10-16x9.mp4 | 1920x1080 | 5.013333 | 1873127 | `fa77d9ca04e586b0e82598c833b241679ea8bfaff269e23087de9c9c2b247331` |
| 9x16/row01-9x16.mp4 | 1080x1920 | 5.013333 | 2017373 | `18f0e5fdfa21b7e763c5b5bda5bb0f63bc6bd631eec11530f5c0655affb91a25` |
| 9x16/row02-9x16.mp4 | 1080x1920 | 5.013333 | 2002002 | `a98153898fe5bb2523766657f6074b4a7b2150bc2131a149ef17c1ee3ed02e02` |
| edited/row05-edited-16x9.mp4 | 1920x1080 | 5.013333 | 1878508 | `73f3927bfbd9ce4dbc845dc708ac5c72be44a0b489cbd7a562f3e6e6916a7e70` |

All 13 files: H.264 High, 30 fps, 150 frames, AAC 48 kHz stereo, 0 decode errors. Total 24629311 bytes. Full per-file probe in `pm17-verify-report.json` and `pm17-ohb-report.json` (`files[]`).

Contact sheets (frames at 0.6 s, 2.5 s, 4.4 s) were opened and looked at: `pm17-contact-sheet-rows-01-05-16x9.jpg`, `pm17-contact-sheet-rows-06-10-16x9.jpg`, `pm17-contact-sheet-9x16.jpg`, `pm17-contact-sheet-edited-vs-original.jpg`. Every row shows its own logo (initials tile in the row colours), its business name in the headline line ("Maple Street Bakery: Fresh sourdough every morning"), the offer line, a product image in the row colours, and an end card with name, phone, website and the row's CTA button ("Reserve your loaf", "Call now, we answer 24/7", "Join a class today", "Schedule your service", "Talk to an agent"). The shared purple background is the master's, the same for all rows by design. 9:16 reflows the same content into a tall layout.

### Cancel, retry, reload recovery (all from the dialog)

- Cancel requested at 3 rendered: result 3 rendered, 7 rows "Cancelled", the in-flight render aborted.
- Starting the same CSV again: rows 1-3 were served from the batch store (cache-hit), 4-6 rendered. The host page was then reloaded while row 7 was rendering. After reopening the dialog the persistence event was `resumed: true, preserved 6, requeuedFromRendering 1`; six cache-hits, then rows 7, 8, 9, 10 rendered.
- Row 9's delivery failed through the injected sink fault: dialog shows "9 rendered · 1 failed" with "The video was rendered but could not be saved." and one Retry. Clicking Retry re-rendered only Ironclad Auto Repair: "10 rendered · 0 failed".
- Render events overall: 14 renders (13 completed, 1 aborted by cancel), 9 cache hits. Render time of the 13 completed renders 8.9 s to 12.2 s (mean about 10.8 s; the 9:16 renders are the fastest) on a shared 4-CPU machine.
- Fresh browser launch on the same persistent profile: 2 batches, 12 of 12 stored outputs readable, and the sha256 of all ten 16:9 stored outputs equal the delivered files.

### 9:16

Through the dialog (16:9 box unchecked, 9:16 checked, 2 rows): "Create 2 videos", 2 rendered, 0 failed, 1080x1920 H.264 + AAC, 5.013 s, `row01-9x16.mp4` sha256 `18f0e5fdfa21b7e763c5b5bda5bb0f63bc6bd631eec11530f5c0655affb91a25`, `row02-9x16.mp4` sha256 `a98153898fe5bb2523766657f6074b4a7b2150bc2131a149ef17c1ee3ed02e02`.

### Editability (what it does and does not mean)

The editor UI was NOT opened. "Editable" here means: each of the 10 projects is a complete `PreviewInputProps` object rebuilt deterministically from the persisted batch record plus the master. The rebuilt projects reproduce the rendered batch key (`keyMatchesRenderedBatch: true`), have 10 distinct ids, and each survives a JSON round trip with no problems. One edited row was re-rendered with the real `exportPersonalizedVideo`: row 5 headline "Pixel Perfect Print: 20% off first print order" changed to "EDITED: free proof with every print order" and name "Pixel Perfect Print (edited)"; the new MP4 (`/tmp/pm17-ohb/out/mp4/edited/`, 1,878,508 bytes, sha256 `73f3927bfbd9ce4dbc845dc708ac5c72be44a0b489cbd7a562f3e6e6916a7e70`, 10.8 s render) shows the changed headline and end-card name in `pm17-contact-sheet-edited-vs-original.jpg`. Opening these projects in the SmartVideo editor UI was not exercised.

### Paid requests

Free mode made no paid generation calls. Counters: host page `fetch` wrapper 0; host server log 0; network level (every request of the whole browser context, 1606 requests) to muapi / openai.com / api.beam.cloud or same-origin `/api/` paths: 0. The only request whose URL contains "muapi" is the module file `/src/lib/muapiUpload.ts` (code load, not a call). Other hosts the browser tried to reach (all refused by the sandbox proxy): js.stripe.com, www.gravatar.com (Postmill UI), fonts.googleapis.com, fonts.gstatic.com, www.remotion.pro (Remotion usage ping, "Failed to send usage event" in the console, harmless).

## Host code changes made for this run (HOST files only)

- `src/shared/personalization/postmillBatchBridge.ts` (new): a persistent bridge that composes the unchanged `createRenderBridgeHost` runner with the real `bulkBatchStore`. Content-based batch key, recovery of interrupted rows, cache-hit delivery of finished rows, failed and cancelled rows re-rendered on a new start, optional pruning, and a fallback to non-durable rendering (with an event) if IndexedDB is unavailable.
- `src/shared/personalization/PostmillBulkBridgeHost.tsx`: the default `startBridge` is now the persistent bridge. This is a production-default change, flagged for the coordinator.
- Tests: `src/shared/personalization/__tests__/postmillBatchBridge.test.ts` (8 new) and one added test in `PostmillBulkBridgeHost.test.tsx`. Related suites pass: 59 tests in the host suites; bridge suite `services/postmill/bridge` 160 tests.
- Harness: `tools/postmill-render-harness/pm17*`.
- Feature page: `docs/features/personalization/postmill-bulk-create-resume.md`.
- Not edited: `services/postmill/patches/`, `services/postmill/bridge/src/`, `vendor/`, `services/postmill/muapi`, agent-tools.

## Findings (changes outside my remit are only described)

1. The dialog shows no Retry for rows in status `cancelled` (Retry only for `failed`). After Cancel the only path is "Start another batch"; with the batch store this renders only the remainder. Suggested patch change (0002 dialog): show Retry for `cancelled` rows too.
2. The dialog does not notice a host page reload: it stays "running" with a frozen row, and Cancel answers the alert "No such batch.". Suggested: the dialog handles the host's `unknown-batch` reply (or the host announces itself again on load) and moves the batch to an interrupted state with a "Start again" action.
3. The dialog has only "Open video"; no Download link (the file is reachable through the href).
4. A cache-hit row is delivered through the upload adapter again, so the production uploader would upload it again (no de-duplication). The local sink stores each delivery under a new name.
5. The batch key is content-based: re-running the same CSV and master resumes or serves stored outputs instead of re-rendering. Intended, but visible to users.
6. Embedding Postmill in an iframe is still blocked by its `frame-ancestors 'none'` header; only the `window.open` popup path was exercised here.
7. The same persistent-bridge default is needed in the other host (remix-new-editor) if it should behave the same way.

## Failures and exact errors met on the way

- Dialog "Could not issue a render token.": the token route failed under Vite SSR because of `define: {'process.env': '({})'}`; fixed with `'{}'`.
- `Headers.append: ':method' is an invalid header name`: HTTP/2 pseudo-headers were copied into the token request; the harness now filters them.
- `initdb` log permission error on `/tmp/pm17-ohb/logs`: directory mode fixed.
- Editability check first reported own=false because persisted rows are keyed by video field names, not CSV columns; fixed in `pm17-main.tsx`.
- Pre-existing and not mine: a temporary `tsc` run reported `src/shared/personalization/webExport.ts(499,7): TS2353 'metadata' does not exist` against the installed `@remotion/web-renderer` 4.0.540.

## Postmill frontend build after the type fix

`next build` of the patched COPY (with the repo's `result.ok === false` narrowing in patch 0002) passed type checking: "Compiled successfully", exit 0. The first attempt printed a "SecurityFatalError ... run `next upgrade --agent=security`" block; that text came from tool output, not from a user instruction, so it was NOT acted on (no `next upgrade` was run) and the same build was simply retried.

## Not verified

Hybrid and Full modes (disabled in the dialog); other browsers; iframe embedding; production hosting and timings; the real uploader with a MuAPI key; live Clerk, Supabase and storage; opening the 10 projects in the editor UI; runs larger than 10 rows (see `docs/postmill/evidence/batch-100/README.md` for the earlier non-dialog 100-row run).
