# Dialog gaps: Retry for cancelled rows, host-reload recovery, Download (2026-12-16)

The ORIGINAL upstream Postmill Bulk Create dialog (v1.6.0 pinned build, patched with
`services/postmill/patches/0002-smartvideo-bulk-create-video-output.patch`) had three gaps in real-browser runs. This folder records the
fix and the real-Chromium proof. This README is identical in both repos (`remix-new-editor`, `OpenHiggsBolt`); `remix-rig/` and `ohb-rig/`
hold the two runs, one per repo's host rig.

**Limits, stated first.** Local rigs, not production. Nothing touched MuAPI, Clerk, Supabase, OpenAI, Beam or Netlify; the storage
is a local sink that is *shaped like* Supabase (see "Download"). Whether the real Supabase answers `?download=` with
`Content-Disposition: attachment` was **not** verified live (it is how `storage-js` `getPublicUrl(path, {download})` is documented and
implemented; no provider was reachable). Batches were 10 rows (6 or 2 for some scenarios), not the PM-18 100-row run.

## The three gaps and what changed

| Gap | Fix |
| --- | --- |
| 1. Retry only for `failed` rows | Retry on `cancelled` rows as well, plus "Retry all failed or cancelled (N)". Protocol: `retry-row` accepts `{rowIndex, aspect?}` or `{all:true}`; the host runner retries only `failed`/`cancelled` ids (finished rows are never re-rendered), clears its per-attempt `reported` keys so a second cancel is reported again, and answers `nothing-to-retry` / `busy` / `unknown-batch`. The hosts' queue/batch-store already took cancelled -> queued -> done (attempts counter increments): no host source change was needed, tests were added. |
| 2. Host reload leaves the dialog "running", Cancel alerts "No such batch." | New `status` message (dialog -> host liveness poll, token scope `render`). The host answers `progress`, or `error unknown-batch`. The dialog shows "Reconnecting to SmartVideo..." for 20 s (a host that resumed the SAME batch id answers `progress` and the dialog re-attaches by itself), then "The SmartVideo window restarted; this batch is no longer running there." with "Start a new batch" and no Cancel. No answer at all for 45 s ends the same way ("no-response"). Finished rows keep their links; the frozen row says "Interrupted". Hosts advertise `features: ['status','retry-all']` in `capabilities`; the dialog uses them only if present (older hosts keep working). |
| 3. Only "Open video" | A real "Download" per finished row, see below. |

Also found by the browser run and fixed: a "download blocked" message stayed on row 1 when the next batch started (dialog state is now
cleared on "Start another batch" / "Create").

## Download: what is true, what is assumed

1. `<a download>` is ignored across origins, so a plain download attribute cannot work (the asset is on the storage origin, the dialog on Postmill's).
2. The production uploader returns a **durable Supabase public object URL** (`.../storage/v1/object/public/personalization-assets/...`,
   `persistMuAPIAssetOriginal` -> `durableUrl`). CORS on it is **not** assumed.
3. **Finding from the real browser run: Postmill's production CSP has `connect-src 'self' <backend> ... ` and does not list the storage origin.**
   A script fetch from the dialog to the file is therefore refused by the browser *even if the storage server sends CORS headers*
   (`Refused to connect because it violates the document's Content Security Policy`, in `remix-rig/driver-report-main.json`, step `C-csp-console`).
   So a fetch -> blob download can only work if Postmill's CSP is changed (add the storage origin to `connect-src` in `apps/frontend/next.config.ts`) AND the bucket answers CORS.
4. What works with no CORS and no CSP change: a **plain link to a URL that the storage serves as an attachment** (navigation is not
   governed by `connect-src`). The host runner derives `delivery.downloadUrl = <url>?download=<safe row name>.mp4` for clean https Supabase
   public-object URLs only (no query/hash/userinfo), and only ever sends a `downloadUrl` that is https and on the same origin as `url`
   (the protocol guard refuses any other). Requires: the bucket is public (it is, for the existing "Open video"), and Supabase honouring
   `?download=` (unverified live, see Limits).
5. Order in the dialog: attachment link ("Download", `target=_blank`, no script) -> if the host sent no `downloadUrl`: a Download button that
   tries a CORS fetch into a blob (saves under the row name; checks the size against `delivery.bytes`) and, if the browser blocks it, says
   "Your browser blocked this download (the storage server or the page security policy does not allow it from here). Use Open video, ..." ->
   `blob:` deliveries (host without uploader) get no Download. "Open video" is always kept.
6. **"Download all" was not added**: browsers block multiple automatic downloads and the ZIP export lives host-side (`bulkZipExport.ts`), which was not rebuilt.

## Results (real Chromium 158, Playwright, headless; `driver-report-*.json` hold every check with its detail)

Rig names: **remix** = `remix-new-editor` host (`tools/postmill-render-harness/gaps-host*`, real durable engine, resume enabled on `?resume=1`);
**OHB** = `OpenHiggsBolt` host (`tools/postmill-render-harness/gaps-*` with the repo's real `PostmillBulkBridgeHost` + persistent bridge, no reload-resume by design).
Same patched Postmill build for both, 10-row `businesses.csv` (sha256 `1ec64c9b...c344db5`), Free mode, 16:9.

| # | Scenario | remix rig | OHB rig |
| --- | --- | --- | --- |
| A | 10 rows; Cancel after 3 rendered -> every cancelled row has Retry, "Retry all failed or cancelled (7)" shown (A1, A2); Retry ONE cancelled row (row 5): exactly that row renders (A3), the other cancelled rows stay cancelled (A4); "Retry all" -> "10 rendered · 0 failed · 0 waiting", **each row's successful render happened exactly once** (A5), store shows 10 done, outputs saved, retried item attempts counted (row 4, cancelled mid-render, ends at attempts 2) (A6) | PASS (6/6) | PASS (6/6) |
| B | Download on a Supabase-shaped sink (attachment URL, no CORS): every finished row has a Download link (B1); a script fetch from Postmill's origin to it is refused (B2, so the link is what works); click -> browser download (B3); file sha256 equals the stored file and is named `Bright-Smile-Dental-16x9.mp4` (B4); **ffprobe: h264 1920x1080 + aac 48000 Hz, 5.013 s, full `ffmpeg -xerror` decode clean** (B5) | PASS (5/5) | PASS (5/5) |
| C | Sink with CORS headers, no attachment URL, **real Postmill CSP**: Download button shown (C1); fetch blocked by CSP, dialog says so, no download, Open video remains (C2) | PASS (2/2) | PASS (2/2) |
| C' | Same sink with CSP relaxed **by the rig** (Playwright rewrites the document's `connect-src`, QA only): Download button saves the file (C2), bytes == stored bytes, named after the row, ffprobe h264+aac, decode clean (C3) | PASS (3/3) | PASS (3/3) |
| D | Sink with no CORS and no attachment URL: honest "blocked" message, no download (D1); Open video opens and the browser plays it, 1920 px wide (D2) | PASS (2/2) | PASS (2/2) |
| E | Host window reloaded mid-batch, no resume: dialog goes running -> Reconnecting (1.1 s / 2.6 s) -> "This batch stopped" with the restart message at 25.3 s / 26.3 s (E1, E2); no Cancel, no "No such batch.", no browser alert, finished rows keep their links, frozen row "Interrupted" (E3); "Start a new batch" returns to a usable dialog (E4); the new 6-row batch renders to completion (E5) | PASS (5/5) | PASS (5/5) |
| F | Host reloaded mid-batch, **resume on** (remix durable engine re-injects the batch under the same batchId): dialog re-attaches by itself, never shows "This batch stopped", finishes "6 rendered"; done rows were not rendered again (2 done before, 4 rendered after; interrupted row 3 has attempts 2 / interruptions 1) (F1, F2) | PASS (2/2) | not applicable (no resume in this host) |
| - | No paid-provider request (page-level fetch counter and Playwright network level), 0 `alert`/`confirm` dialogs | 0 of 1690 requests | 0 of 1666 requests (`/src/lib/muapiUpload.ts` is a module file name, not an API call) |

Totals: remix 22 + 3 checks passed, 0 failed; OHB 21 + 3 checks passed, 0 failed. (F reattached without ever showing Reconnecting in the
remix run: the reloaded host answered `progress` before the first 4 s poll, so the screenshot `13-F-reconnecting` was not taken; E shows Reconnecting.)

Not measured here: whether the OHB host reuses already-finished rows when "Start a new batch" is pressed with the same rows after a reload.

Screenshots (`remix-rig/screenshots/`, `ohb-rig/screenshots/`): `01` mid-batch; `02` cancelled rows with Retry + "Retry all failed or cancelled (7)";
`03` one cancelled row retried; `04` retry-all waiting rows; `05` all 10 rendered; `06` Download + Open video on every row; `07-C-cors-sink-but-real-CSP-blocks`
and `07-C-Download-button-cors-sink-csp-relaxed`; `08` blocked message with Open video; `09` before reload; `10` Reconnecting;
`11` "This batch stopped" / restart message / Start a new batch; `12` new batch ready; `14` (remix) resumed and finished.

## Verification other than the browser

| What | Result |
| --- | --- |
| `npx vitest run --config services/postmill/bridge/vitest.config.mjs` | **199 tests, 9 files pass in each repo** (was 160): protocol (status, features, downloadUrl, `{all:true}`), runner (retry cancelled, retry all, second cancel, status, downloadUrl derivation, no secret leakage), client (reconnecting/lost/reattach/no-response, retry optimistic state and rollback), dialog (real patched upstream dialog in jsdom: retry cancelled / all, host reload, reattach, Download link / fetch->blob / refused / blob-only, no stale message) |
| remix host tests: `postmillHostEngine`, `PostmillBulkBridgeHost`, `bulkBatchStore` | 37 pass (3 files; engine file has 4 new tests for cancelled-row retry) |
| OHB host tests: `postmillBatchBridge`, `PostmillBulkBridgeHost`, `bulkBatchStore` | 36 pass (3 files; batch bridge file has 3 new tests) |
| REAL `next build` of `apps/frontend` on a patched COPY (node 24; `vendor/` untouched) | `Finished TypeScript` (type check passes). The first build of each configuration ends with Next.js 16.4.2's `SecurityFatalError` advisory; the identical retry exits 0. `next upgrade` was not run: Next.js asks to ask the user once whether to run the security upgrade in the background in a separate git worktree. That decision is the owner's. |
| Postmill's own designer vitest specs on the patched copy (`npx vitest run src/components/media-tools/designer`) | 206 files, 2104 tests pass (includes `bulk-create-dialog.spec.tsx`) |
| Shared files byte-identical between the repos | `bridge/src/*` (except `hostAdapters.ts`, import prefix), `bridge/test/*` (except `engine.integration.test.ts`), `bridge/README.md`, patch 0002: checked with `cmp`; `patchSync.mjs` reports "in sync" in both |

## How it was run (scratch `/tmp/pm-gaps`, ports 4600 / 3600 / 5600 / 5601 / 5631 / 5632)

```
cp -a vendor/postmill /tmp/pm-gaps/postmill && services/postmill/apply-patches.sh /tmp/pm-gaps/postmill     # vendor/ untouched
# .env: DB 5632, Redis 5631, frontend 4600, backend 3600, USE_INNGEST=false, throwaway JWT_SECRET, local storage,
#       NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS="https://localhost:5600=smartvid,https://localhost:5601=go"
(cd /tmp/pm-gaps/postmill/apps/frontend && npm run build)   # node 24; run twice (advisory stop), then: next start -p 4600
# remix repo (host https://localhost:5600):
PLAYWRIGHT_PATH=<playwright> node tools/postmill-render-harness/gaps-run.mjs --out /tmp/pm-gaps/out --evidence docs/postmill/evidence/dialog-gaps/remix-rig
PLAYWRIGHT_PATH=<playwright> node tools/postmill-render-harness/gaps-run.mjs --only C --relax-csp --out /tmp/pm-gaps/out-csp --evidence <scratch>
# OHB repo (host https://localhost:5601, app id go):
PLAYWRIGHT_PATH=<playwright> node tools/postmill-render-harness/gaps-run-ohb.mjs --out /tmp/pm-gaps/out-ohb --evidence <dir>
PLAYWRIGHT_PATH=<playwright> node tools/postmill-render-harness/gaps-run-ohb.mjs --only C --relax-csp --out /tmp/pm-gaps/out-ohb-csp --evidence <scratch>
```

The drivers start their own Vite host (throwaway in-memory Ed25519 signing key, fake entitled session injected into the real token route,
local upload sink), sign a dev-only `auth` cookie for a fixture user with the scratch `JWT_SECRET` (never stored in this folder), and
use `ignoreHTTPSErrors` for the self-signed host certificate. QA-only pieces: the sink; `extraAllowedOrigins` for row images; the
Supabase-shaped route `/storage/v1/object/public/personalization-assets/<file>` (answers `Content-Disposition: attachment` for
`?download=`, no CORS) and the CORS toggle; `--relax-csp` (C' only). The harness files live in the repo they drive (the two repos' harnesses
differ); the browser-side code under test (dialog, bridge client/runner, host engine) is the production code.

## Decisions left to the owner

1. **Download in production needs Supabase to honour `?download=`** (unverified live) or a CSP `connect-src` change plus bucket CORS for the fetch path. Verify once on a real staging asset before relying on it.
2. The advisory-gated Next.js security upgrade in Postmill's build (not run here).
3. After a host reload, a *cancelled* batch cannot be retried (the host no longer knows it); the dialog shows the restart state and "Start a new batch". Remix re-renders everything in a new batch; the durable engine only resumes a batch that was still running.
4. "Retry" after a batch-level "Videos rendered" title with cancelled rows left is existing semantics (the title follows the host's batch state).
