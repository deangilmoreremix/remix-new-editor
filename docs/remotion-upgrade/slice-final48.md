# Slice final48: workflow, batch and export options (Phases 17, 18, 20)

Real Chromium (`/opt/pw-browsers/chromium`, headless, software GL), the production modal (`harness/journey.html` -> `mount.jsx`) served by the repo's own vite config. Every non-local request is aborted and logged: **AI/MuAPI requests = 0 in every run**, page errors 0; the only external attempt is the Remotion licence ping (`www.remotion.pro`, blocked by the sandbox, harmless). Evidence: `evidence/final48/` (JSON, ffprobe text, PNG crops). Harness: `harness/journey/batch48.mjs` (batch, RSS from `ps`, object-URL counters), `harness/journey/export48.mjs` (Simple step 4 options -> render/still/shapes -> decode). Machine load varied a lot (4 agents shared it), so absolute times are not comparable between runs.

## A. Journey (Phase 17)
Re-run on this code: `adv-journey.mjs` (source video -> find my brand with stubbed research/discovery -> assets approved -> design added -> auto layout -> manual drag of the Headline -> Simple Mode -> preview -> approve -> Render branded video -> download). 16 of 16 steps pass. The manual edit is in the MP4: headline dragged from top 0.7353 to 0.5628 of the frame height; in the decoded 1920x1080 frame at 3.0 s the box (40,608)-(692,666) has 18.6 % near-white pixels (source clip 0.0 %), the default position (40,794)-(692,852) has 0.0 %. `analyze.py`: H.264 1920x1080, 150 frames, AAC; `evidence/final48/advanced/`. The Simple path (step 4 with preview, approve, render, download) is exercised by every `export48` run (all steps pass). No new break found in the journey itself.

## B. Batch (Phase 18), real Batch panel, 720p (1280x720), 5.0 s clips, 12 name shapes
Names cycled: short, 135-char, accented, Cyrillic, Hebrew, Arabic (RTL), Japanese, Chinese, `&`, a name without phone, a 1-letter name. Logo: the stubbed asset set; contacts carry no per-contact logo, so "missing logo" is not a state this panel has (not tested).

| Batch | Done / failed | Total | Per video (min / median / max) | Process RSS peak / end |
|---|---|---|---|---|
| 1 | 1 / 0 | 24.3 s | 23.9 s (first render, cold) | 2325 / 1480 MB |
| 10 | 10 / 0 | 335 s | 27.2 / 31.3 / 36.2 s (machine at load 13) | 2653 / 2027 MB |
| 25 | 25 / 0 | 348 s | 9.0 / 12.4 / 26.6 s | 2732 / 2105 MB |
| 50 | 50 / 0 | 480 s | 7.6 / 8.8 / 13.3 s | 2927 / 2237 MB |

RSS = sum over the browser process tree of my Playwright run (dev server, unminified), starts at about 930 MB. Growth from 10 to 50 videos was about 0.27 GB at the peak, no runaway; the heap stays 132-136 MB. Failure rate 0 of 86. 100 videos were NOT run (time); the earlier `PERFORMANCE_REPORT.md` has a 100-video harness run.
- Frames at 2.0 s of 5 of the 10 files show each recipient's own name correctly in Arabic (RTL), Japanese, Chinese, Cyrillic and the long name wrapped (`batch10-frames-sheet.png`); all ffprobe H.264 1280x720, 150 frames, AAC.
- File names (downloads): `Acme-Plumbing-promo.mp4`, `Muller-Sohne-Heizung-promo.mp4`, `Cafe-Zoe-promo.mp4`, long name cut at 80 chars, non-Latin names `promo-<hash>.mp4` (ASCII stem, because Chromium turns non-ASCII download names into `download`); never `download`.
- Concurrency: bounded at 1 by design (one renderer slot); `maxRunning` read 1 in every run.
- Cancel mid-batch (`batch4-cancel-retry.json`): cancelled after 2 done; render stopped 305 ms later, 0 running, "Cancelled, 2 of 4 done, 2 cancelled"; Retry finished 4 of 4 (27-34 s each under load). RSS did not drop at cancel (2158 -> 2179 MB); it dropped (2230 -> 1979 MB) on Clear.
- Retry failed: the failure path (a token with no value) was not hit in the browser (the stub CTA has no token); covered by `overlayVideoBatch.test.ts`. Not re-proved in Chromium.
- Network: 9 local stub API calls per run, 0 AI hosts. Font requests counted: 0 (only the embedded default font; the shared font cache is covered by `overlayVideoBatch.test.ts`, a web-font fetch count was NOT measured).

### Defects found and fixed in B
1. **Batch ignored the export settings.** `overlayVideoBatch.defaultRender` and `bulkRenderQueue.defaultRender` forwarded only GIF/WebP; the size (720p/1080p), codec (MP4/WebM) and quality of the Export settings panel were silently dropped, so a batch was always source size and default codec. Both now use `resolveExportOptions(getExportPrefs(), settings)` (the same call a single render uses). Proof: batch with 720p chosen gives 1280x720 files (before the fix it rendered 1920x1080). Unit test `batchRenderPrefs.test.ts`.
2. **One leaked blob URL per rendered video.** The renderer's AAC encoder (`@mediabunny/aac-encoder`) creates a blob URL that holds the worker script (with embedded wasm) and never revokes it: live blob URLs after clearing a batch were 5 / 11 / 26 / 51 for 4 / 10 / 25 / 50 videos. New `workerBlobCleanup.ts` revokes the JavaScript blob URLs created during a render once it settled (only `text/javascript` blobs made inside the render, `createObjectURL` always restored). After: 5 videos left 1 live URL (the uploaded source clip); the files still have AAC audio. Unit test `workerBlobCleanup.test.ts`.

## C. Export options (Phase 20), Simple step 4 in the real UI, ffprobe/ffmpeg decode (`export-matrix-ffprobe.txt`)
| Option | UI | Requested -> decoded |
|---|---|---|
| MP4 H.264, 720p, 60 fps, quality high | yes | h264 1280x720 60/1, 300 frames, 5.013 s, AAC 48 kHz |
| MP4 1080p 60 fps very-high | yes | h264 1920x1080 60/1, 300 frames, 6.3 MB |
| WebM VP9, 720p, 24 fps, quality low | yes | vp9 1280x720 24/1, 5.02 s, Opus 48 kHz, 320 KB |
| Animated GIF | yes | gif 480x270, 63 frames, 12.5 fps, 5.04 s, no audio |
| Animated WebP | yes | 480x270, 63 frames, 5040 ms, loop 0 (ANMF parsed; ffmpeg cannot demux animated WebP) |
| Aspect 4:3 / 21:9 / 9:16 (Video shape select, 720p) | yes, 6 shapes | 960x720 / 1680x720 / 720x1280 |
| "Also export other shapes" 9:16, 1:1, 4:5, 4:3, 21:9 | yes | 720x1280, 720x720, 720x900, 960x720, 1680x720, all 150 frames, AAC |
| PNG still / JPEG still / thumbnail | yes (still panel) | PNG 1280x720 RGBA 265 KB; JPEG 1920x1080 133 KB; thumbnail shown in the panel |
| Transparent background (new) | yes, new checkbox | vp9 WebM, `alpha_mode=1`; alpha plane at 0.5 s and 2.0 s: 72.8 % fully transparent, 3.5 % opaque, 23.7 % partial (scrim); composite over green shows only logo, name, headline and the scrim band (`transparent-webm-frame2s-over-green.png`); at 4.8 s the end card is opaque (it keeps its own background, documented in the UI) |
| Progress, error messages, capability detection | yes | `canRenderMediaOnWeb` + `getEncodableVideoCodecs` drive the disabled buttons and messages (this Chromium supports all, so the disabled state was not seen) |

### Defects found and fixed in C
3. **4:3 and 21:9 missing from "Also export other shapes"** although the composition, the Video shape select and the export support them (chips offered 4 shapes). Added to `EXPORT_FORMATS`; verified 5 files above. The one-click "Export all shapes" keeps the four social shapes on purpose.
4. **Transparent output did not exist.** Added: optional `PreviewInputProps.transparent` (composition leaves footage, backdrop and dim out), `WebExportOptions.transparent` (VP9 WebM, passes `transparent` to `canRenderMediaOnWeb` and the renderer, refuses H.264 and library animations with a clear message), optional `ExportPrefs.transparent`, checkbox in the Export settings panel (enabled for Automatic and WebM only, with the reason otherwise). Tests: `webExport.transparent.test.ts`, `exportPrefs.test.ts`.
5. **Animated GIF/WebP result was invisible in Simple step 4** (only the automatic download; the video block needs a video result). Added a picture preview, the saved file name and a "Download again" button (`finished-animated-image`, screenshot `animated-image-result-webp2.png`).

## Not done / unsupported
- **Cancel of a single render was not re-proved here.** A 1080p 60 fps 300-frame render finished in under 3 s on the idle machine, before Playwright's click returned, so no cancel could be placed (three attempts). Earlier proofs stand: Advanced panel cancel at 10 % (`slice-exportui.md`), batch cancel (above).
- Unsupported, with the reason: transparent MP4 / GIF / WebP (H.264 has no alpha, the GIF/WebP encoders here write no alpha); transparent with library animations (second pass has no alpha); footage sound in a transparent file; AV1/HEVC, MKV/MOV and audio-only exports (the renderer offers them, the product does not expose them); bitrate in kbps (only the five presets).
- Batch of 100 not run now; per-recipient logo missing state absent from this panel; web-font fetch count not measured; Firefox/Safari not run; process RSS is the dev-server build, not a production bundle.
- 4:3/21:9 in the one-click "Export all shapes" not added.

## Matrix rows to add/update (coordinator applies, matrix-rows.json untouched)
- Batch uses export settings (size/codec/quality): fixed, verified (1280x720 batch).
- Batch memory/blob URL cleanup: fixed for the AAC worker URL; 1/10/25/50 measured (table above).
- Export: transparent WebM (new, verified by alpha decode); 4:3 and 21:9 extra shapes (verified); animated GIF/WebP via the UI (verified); animated-image result view (new).
