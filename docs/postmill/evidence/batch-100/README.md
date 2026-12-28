# Batch of 100 (PM-18 / PM-26) - real run, remix-new-editor (src/features/personalization/shared/personalization)

Produced by `tools/postmill-render-harness/batch-run.mjs` (page: `batch.html` / `batch-main.ts`), which drives the REAL path
`buildFactoryProjects -> bulkBatchStore (IndexedDB) -> createBulkRenderQueue -> exportPersonalizedVideo (@remotion/web-renderer) -> bulkZipExport`
in headless Chromium (persistent profile) with 100 deterministic businesses (`gen-assets.py <dir> 100`), 16:9, `product-showcase` layout, 5 s, Free mode.
Report: `remix-batch-report.json` (per-render metrics, samples, every phase, ffprobe of every file). MP4s and ZIPs are NOT committed (they were in /tmp).

## Counts (kept separate on purpose)
| What | Count |
|---|---|
| CSV rows | 100 |
| Editable projects (complete `PreviewInputProps`, distinct, row-faithful, JSON round-trip) | 100 (distinct ids 100) |
| Completed MP4 files saved in IndexedDB | 100 |
| MP4 files that exist on disk and are playable (ffprobe: H.264 video + AAC audio, duration > 4 s, and a full `ffmpeg -f null` decode with zero errors) | 100 of 100 |
| Distinct SHA-256 | 100 |
| Video / audio / duration | h264 1920x1080 / aac / 5.013333 s |
| Total MP4 bytes | 188,705,546 |
| Paid generation requests (counted at the page's fetch boundary) | 0 |

"Editable project" means a complete project object in the editor's own shape (`PreviewInputProps`) that survives a JSON round trip. It does NOT prove the project was opened in the editor UI.

## Per-render time and memory (measured, nothing extrapolated)
- 100 successful real renders, sequential. ms per render: min 6941, median 9061, p90 10322, max 13032, mean 9171. First 10 mean 9257 ms, last 10 mean 9102 ms.
- Whole batch wall clock: 933 s (includes the cancel/reload/retry scenarios below).
- JS heap (`performance.memory.usedJSHeapSize`, precise-memory flag): peak 63 MB; mean of first 10 renders 51 MB, last 10 55 MB (flat).
- Browser process-tree RSS (`ps`, sampled every ~1 s): 764 MB at start, peak 1646 MB. It rose during the run (about 1322 MB after the first ~100 s to about 1646 MB), so a 100-video run needs roughly 1.5 GB of browser memory on this machine. Whether it keeps growing beyond 100 renders is NOT measured.
- Caveat: the remix and OpenHiggsBolt runs executed at the same time on the same 4-CPU machine, which also ran other jobs, so times are wall-clock under contention.

## Scenarios (all inside the one 100-row run)
- Cancel mid-batch: cancelled at 5 done while a render was in flight. After cancel: running=False, done 5, cancelled 95, still rendering 0; completed outputs preserved = True. Resume re-queued only the cancelled items.
- Page reload mid-batch: reloaded while "Coral Photography" was rendering with 12 done. After reload: recovery preserved 12 completed outputs, re-queued the mid-render item (qa-master:ea8bcd1c, interruptions=1), every previously completed item still done = True, re-importing the same 100 rows added 0 projects (skipped 100 duplicates by fingerprint). Remaining items then resumed and rendered.
- Selective retry: row 7 (Northwind Plumbing) was INJECTED to fail its first attempt (harness fault injection, not a renderer failure). First pass ended 99 done / 1 failed. Retrying only that row re-rendered exactly 1 item (8709 ms); other items unchanged = True; final 100 of 100. `partial-error-report.csv` / `partial-usage-report.json` come from an export taken while that row was still failed.

## ZIP (cap 100 MiB)
- 2 archives: batch-qa-remix-100-part01-of-02.zip (103,972,643 B, 55 videos), batch-qa-remix-100-part02-of-02.zip (84,926,393 B, 45 videos).
- `unzip -t` on every archive: all pass = True. Every archive contains `manifest.json`, `error-report.csv`, `usage-report.json`.
- SHA-256 of all 100 extracted MP4s equals the manifest value = True; sizes match = True; manifest duration within 0.05 s of ffprobe = True.
- Usage report: renders attempted 103 (100 completed + 1 injected failure + 1 cancelled in flight + 1 interrupted by the reload), completed 100, failed 0, paid generation requests 0 (mode free).
- The ZIP step of the first run died in the driver (a 100 MB upload through the browser-automation channel exceeded a Node string limit). The batch was already complete in IndexedDB, so the driver was fixed (8 MB chunks) and the verification/export phases were re-run with `--export-only` from a FRESH browser launch on the same profile: it recovered 100 of 100 saved outputs, re-verified them, downloaded them, ffprobed them and exported/verified the ZIPs. The MP4s and ZIPs in the report are from that second launch (`exportOnly` in the report).

## Finding: browser profile matters
`smoke-8-rows-ephemeral-browser-context-report.json` (8 rows, Playwright's default incognito-like context): after a page reload Chromium could NOT read IndexedDB blobs written before the reload (`NotFoundError`), although the batch record survived. With a persistent, disk-backed profile (used for the 100-row runs) all saved outputs read back and hash correctly. `loadAndRecoverBatch` therefore checks that each saved output is readable and of the recorded size (not merely that its key exists) and re-queues any that are not.

## Not verified
- Not run in a real user's Chrome/Edge/Safari, nor with a real browser crash/kill (the reload is a `page.reload()`); other aspect ratios (9:16, 1:1) and batches larger than 100; IndexedDB quota behaviour on a full disk.
- Provenance/credit lines in the manifest are unit-tested only: the 100 CSV rows carry no credit columns, so `credits` is `[]` here.
- Only Free mode was exercised; hybrid/full paid counts in the usage report are unit-tested with synthetic numbers.
- These pieces are not wired into the Bulk Create UI yet; they are library code plus the QA harness.
- The in-browser render pings `remotion.pro` (usage registration); that request was blocked by the sandbox proxy and rendering was unaffected.
