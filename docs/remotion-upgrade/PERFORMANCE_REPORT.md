# Performance (real Chromium 158 headless, this container: 4 vCPU, no GPU; `harness/perf.mjs`, `harness/batch-run.mjs`, `evidence/perf/`)

All numbers are from ONE run each on a shared machine, so treat them as indicative, not as a benchmark. JS heap comes from `performance.memory` (Chromium started with `--enable-precise-memory-info --js-flags=--expose-gc`); it does not include GPU, encoder or Blob memory.

## Text measurement (shared layout engine)
| Measure | Result |
|---|---|
| 200 distinct 75-char layouts, cold (cache cleared) | 103.9 ms total, **0.52 ms each** (`evidence/perf.json`, earlier run) |
| Same 200, cached | 0.7 ms total, **3.5 us each** |
| 300 business names (6 real-looking names incl. the 130-char one), 1920x1080, cold / cached | **0.175 ms / 0.0017 ms** each (`evidence/perf/text-measure.json`) |
| Same, 1080x1920 | **0.139 ms / 0.0013 ms** each |
| 300 `toBox` calls on one layer (per-frame use) | 1.5 ms total |

So an uncached layout is 0.14-0.5 ms and a cached one is about 100x cheaper. Per recipient the batch spends 10-19 ms on token resolution + measured layout + collision reflow combined (average over each run, below); that was not broken down further.

## Batch of finished videos (new `overlayVideoBatch` on the existing `BatchPersonalizationQueue`, real `exportPersonalizedVideo`)
Setup: 16:9 project, 2 s clips at 30 fps, headline/name/offer/CTA text with `{{business_name}}` / `{{location}}` tokens, one recipient name 130 characters long every 6th, queue `concurrency: 2` (renders are still one at a time), 720p output (scale 2/3 -> 1280x720) unless stated, `maxRetries: 0`.

| Videos | Wall time | Per video (wall) | Render avg / max | Layout+tokens avg | Failures | Heap start / peak / end after GC | Output |
|---|---|---|---|---|---|---|---|
| 1 | 3.0 s | 3.0 s | 2.9 s / 2.9 s | 15.6 ms | 0 | 23.3 / 39.5 / 30.9 MB | 0.1 MB |
| 10 | 38.4 s | 3.8 s | 3.8 s / 5.8 s | 18.9 ms | 0 | 23.3 / 58.6 / 34.1 MB | 1.3 MB |
| 25 | 61.9 s | 2.5 s | 2.5 s / 4.3 s | 11.4 ms | 0 | 23.3 / 61.7 / 34.9 MB | 3.2 MB |
| 50 | 137.1 s | 2.7 s | 2.7 s / 4.8 s | 10.1 ms | 0 | 23.1 / 64.3 / 35.7 MB | 6.5 MB |
| 100 | 334.7 s | 3.3 s | 3.3 s / 5.4 s | 12.3 ms | 0 | 23.1 / 64.8 / 36.4 MB | 13.3 MB |
| 10 at 1080p | 39.6 s | 4.0 s | 3.9 s / 7.0 s | 14.1 ms | 0 | 23.3 / 66.5 / 34.1 MB | 2.2 MB |

- 0 failures in 186 real renders. The first output of each run was decoded with ffmpeg (`-f null`) and probed (1280x720 or 1920x1080, 60 frames, H.264 + AAC). Only that first file per run was decoded, not all 186.
- Time per video is flat from 25 to 100 videos (2.5-3.3 s for 2 s of video): no growth with batch size was seen. Peak heap stops at ~65 MB and returns to ~35 MB after GC (about +12 MB over the start; the cause was not investigated); no unbounded growth was seen up to 100. Render time is not much different between 720p and 1080p for these simple frames (3.8 vs 4.0 s, single run each).
- The brand font cache works: `fontCacheHits` = videos - 1 in every run (the font set is loaded once for the whole batch). Only the embedded default font was in play, so the fontMs saving is ~0.2-0.4 ms here; a real web-font load would save much more but was not measured.
- Collision reflow ran for 16 of 50 recipients (the long names), moving only the colliding layers; see `evidence/perf/batch-3-916-720p-frames.png` (three recipients, each with their own resolved text, the long names wrapped inside the 9:16 frame and the middle recipient's headline moved off its name).
- Injected failures: with renders 3 and 7 forced to fail (`evidence/perf/batch-10-720p-injected-failures.json`) 8 of 10 completed, `retryFailed()` re-queued exactly the 2 failures and all 10 were done after 5.4 s more.
- **Object URLs.** The new `BatchObjectUrls` helper creates one URL per finished video on demand and `revokeAll()` revokes every one (verified: created = revoked for those). Separately, each *render* leaks one blob URL created inside `mediabunny` (`mediabunny-aac-encoder` inline worker, a dependency of `@remotion/web-renderer`): 1 per video, i.e. 100 after a 100-video batch. That is third-party code, not changed here; its size is the worker script, small, but it is a real per-render leak until the page is reloaded.
- **Cancel mid-render** (`evidence/export/cancel-mid-render.json`): batch of 4 x 8 s, cancelled 1.5 s into the first render: the renderer slot was released 32 ms after `cancelActiveExport()`, all 4 jobs ended `cancelled`, no file stored, `isExportActive()` false, and a following render succeeded. Heap after: 35.9 MB.
- **Concurrency.** `overlayVideoProcessor` prepares recipients (tokens, fonts, layout) concurrently up to the queue's `concurrency`, but the web renderer owns a single slot, so renders are serialised by a gate (peak simultaneous renders = 1, asserted in a unit test). More concurrency therefore only overlaps the 10-19 ms of preparation, not the render. It was not tuned.
- **No paid AI / network calls**: unit test `overlayVideoBatch.test.ts` stubs `fetch`, `XMLHttpRequest` and `WebSocket`, runs a 3-recipient batch and asserts zero calls; a static test asserts the module imports no MuAPI / generation router / model client and contains no `fetch(`. In Chromium the only blocked request seen was the Remotion licence endpoint (`www.remotion.pro`), which the sandbox proxy refuses; renders still complete.

## Preview responsiveness (`evidence/perf/preview-169.json`, `preview-916.json`)
Live `Player`, 60 edits of the business name / headline text (re-render + two animation frames) and 60 playhead seeks:
| Shape | Edit p50 / p95 / max | Seek p50 / p95 / max | Long tasks (>50 ms) |
|---|---|---|---|
| 16:9 | 33.3 / 36.2 / 38.9 ms | 33.3 / 36.5 / 39.3 ms | 0 |
| 9:16 | 33.4 / 40.3 / 58.1 ms | 33.3 / 35.2 / 36.6 ms | 0 |

33 ms is the floor of this measurement (two `requestAnimationFrame` ticks at 60 Hz), so the preview kept up with the display in this headless run; the single 58 ms outlier in 9:16 is one slow edit. Headless Chromium has no real GPU compositing, and this is a simple composition (default layout, no video); a busy design with real video was not measured.

## Long exports (slice export2, `harness/export2/`, `evidence/export2/avsync-long.txt`, `ffprobe.txt`)

Same machine class (4 vCPU, no GPU), one run each, production `exportPersonalizedVideo`, synthetic source footage, only JS heap reported (process RSS/PSS sampling was unreliable on the shared machine).

| Export | Frames | Wall time | JS heap peak | Decoded |
|---|---|---|---|---|
| 20 s, 1920x1080, 30 fps | 600 | 40-48 s | about 52 MB | h264 1920x1080 600 frames, container 20.0107 s, A/V onset offsets 0 ms |
| 20 s, 1280x720, 60 fps | 1200 | 63 s | 66 MB | h264 1280x720 60/1 1200 frames, container 20.0107 s, A/V onset offsets 0 ms |
| 4 s GIF 9:16, 24 fps, 480 px | 50 | not timed | not measured | 480x853 GIF89a, 4.000 s |
| 3 s light-leak look: effects engine / classic / none | 90 | 15.8 s / 14.1 s / 4.8 s | not measured | frame differs from no-leak by 88.04 / 88.01 |

JS heap peaks were 52 MB (20 s 1080p) and 66 MB (20 s 720p 60 fps), the same range as the 65 MB peak of the 100-video batch above; only two long runs exist, so no scaling claim is made. Library-animation sweep (slice ui3): 147 items at 3 s 1080p, timing not recorded per item; the exporter stalled on some items in three runs (a 100 s timeout and fresh page were added; cause not found).

## Same export in three engines (slice browsers, `evidence/browsers/`)

One 5 s, 1080p, 30 fps, 150-frame project, production `exportPersonalizedVideo` to MP4 (H.264 + AAC), single run each, same 4 vCPU machine, no GPU (software GL: Chromium SwiftShader, Firefox and WebKitGTK Mesa llvmpipe in Xvfb). Indicative only, not a statement about these browsers on real hardware.

| Engine | Wall time | Output |
|---|---|---|
| Chromium 158 | **8.5 s** | 313 KB |
| WebKitGTK 2.52.6 (not Safari; needs `AllowWebGLInWorkers`) | 29.0 s | 370 KB |
| Firefox 162.0.1 (headed in Xvfb) | **61.8 s** (about 7 times Chromium) | 264 KB |

## Library sweep (slice libanim)
665 ids, 3 s 1080p export each through the production path; 3 heavy `mg:` items did not finish within the 150-420 s per-item test limit on this shared 4-core box (they are among the 7 FAIL ids); per-item timing was not recorded.

## Not measured
Memory of a real source video / audio in a batch (the batch used an image poster as the source), process memory (RSS) of long exports, exports longer than 20 s, Safari timings, Firefox/WebKit batches or other aspect ratios, a GPU-backed browser, and batches above 100.
