# Slice export2 report

Branch `worktree-agent-a99f2d4674b680d1b`, Remotion 4.0.540 (not bumped). All numbers below come from runs in real Chromium (harness `docs/remotion-upgrade/harness/export2/`, production `exportPersonalizedVideo`), decoded with ffprobe/ffmpeg. Raw files are in `docs/remotion-upgrade/evidence/export2/` (`ffprobe.txt`, GIFs, frames, JSON metrics). Synthetic source footage only; Chromium 158 only; no Firefox/Safari.

## 1. Animated GIF (done, verified by decoding; not verified through the real UI)
- `@remotion/web-renderer` 4.0.540 containers are mp4, webm, mkv, mov, wav, mp3, aac, ogg, flac. There is no GIF container.
- Implemented with `renderFramesOnWeb` (16-frame chunks) plus the `gifenc` dependency already in the repo: `gifExport.ts`, `gifPlan.ts`, `src/lib/playback/gifStream.js`; format choice in `exportPrefs.ts` and `ExportSettingsPanel.tsx`; branch in `webExport.ts`; result typing in `DemoPersonalizeProvider.tsx`.
- Limits: 480 px wide, 12.5 fps (80 ms delay), max 400 frames (32 s), no audio, no library-animation projects (button disabled with a reason).
- Decoded: 16:9, 6 s -> 480x270 GIF89a, 75 frames, 6.000 s, 271,846 B. 9:16 at 24 fps, 4 s -> 480x853, 50 frames, 4.000 s. White-box region luma 209 at 1.5 s and 0 at 3.5 s, so the video frames are drawn.

## 2. FPS keeps clip duration (done)
`preview/fpsRetime.ts` `convertFrameRate`, applied in `updatePreviewComposition`. Frame-based fields scale by new/old fps; second-based fields are untouched. Exported 5 s clip: 24 fps 120 frames 5.000 s; 30 fps 150 frames 5.000 s; 60 fps 300 frames 5.000 s (ffprobe).

## 3. Library animations honour resolution and quality (done)
Second pass gets `scale` and `videoQuality` (`webExport.ts`, `libraryAnimations.ts`, `exportClient.js`, `src/export-runner/main.jsx`). HyperFrames lt-clean-bar, 4 s: default 1920x1080 355,738 bps; 720p very low 1280x720 131,438 bps; 720p very high 1280x720 301,346 bps. Overlay visible in the 720p frame.

## 4. Long export, A/V sync, aspect ratios (done)
- 20 s 1080p (600 frames): 40-48 s wall time, JS heap peak about 52 MB; 20 s 720p 60 fps (1200 frames): 63 s, heap 66 MB. Only JS heap is reported: process RSS/PSS sampling was unreliable on the shared machine.
- Speech-like audio synthesized by ffmpeg (harmonic bursts, 4 Hz syllable envelope; no espeak/flite). Onset offsets audio vs video: 0 ms at all 4 onsets in both exports (and at the 4:3 and 21:9 onsets); the off-edge offset is -33 ms, identical to the source file's own pattern. Container 20.0107 s (AAC tail). See `avsync-long.txt`.
- 4:3 -> 1440x1080 (720p 960x720); 21:9 -> 2520x1080 (720p 1680x720). All decode.

## 5. FX-007 rim glow (fixed)
Cause: web-renderer's box-shadow drawer parses only x, y and blur and ignores the spread, while the preview honoured `0.008H` spread. Fix in `preview/imageStyle.ts`: two stacked spread-free shadows. Changed-pixel count vs neutral: before preview 25,972 (mean excess 90.5) vs export 20,135 (66.1); after preview 21,340 (93.4) vs export 21,097 (89.2). Preview-vs-export mean abs diff 0.54 against a 0.49 noise floor. Caveat: the preview glow is slightly narrower than before the change.

## 6. FX-010 official lightLeak() (done)
Optional `look.lightLeak.engine: 'effects'` (absent = classic, back-compatible), "Style" select in `LookPanel.tsx`, `EffectsLeak` in `LookLayers.tsx` using `@remotion/effects/light-leak`. It is a different renderer from the classic leak (mean abs diff 3-6 between them). Parity preview vs export 0.41 (floor 0.49), hue variant 0.38; frames 12/48/58 diff 0.50/0.42/0.51. Real 3 s MP4 exports: frame at 1.5 s differs from no-leak by 88.04 (effects) vs 88.01 (classic). Render time 15.8 s vs 14.1 s vs 4.8 s with no leak.

## 7. LOT-003 Lottie (done: tested and honest labelling)
Real files from raw.githubusercontent.com, rendered through the product, preview vs export (`lot-metrics.json`, sheets). Parity everywhere (diff 0.23-0.51, noise floor 0.26). Rendered correctly: lottie-docs gradient (linear gradient fill), mask, matte (alpha matte), airbnb/lottie-ios FirstText (text with embedded glyphs), TypeFace/B (mask, blend mode 10, merge paths), LottieLogo1 and Boat_Loader and TwitterHeart (trim paths), lottie-web adrock and happy2016 (masks, merge paths, precomps, time remap), rlottie mask. Broken in both preview and export: lottie-docs text (font "sans", no embedded glyphs; plain lottie-web svg and canvas also draw it wrongly). Refused by validator for size (400 KB cap): navidad 1.73 MB, bodymovin 1.96 MB.
New `lottieCompat()` in `preview/lottie.ts`; `LottiePanel.tsx` shows an amber "Not checked in a downloaded video: ..." message on import and in the inspector for any file using: radial gradients, gradient strokes, matte modes 2-4, non-add or inverted masks, layer effects, 3D layers, embedded pictures, blend modes other than normal/10, text without embedded glyphs. These were not tested, so they are never labelled compatible.

## Not done / limits
- GIF: no library-animation projects, 32 s max, no audio, verified by harness and decode, not by clicking the real UI. A GIF result is typed as an image in the result view.
- Memory: JS heap only.
- Not tested: radial gradients, gradient strokes, matte modes 2-4, effects, 3D, images, dotLottie.
- No Firefox/Safari, no real footage of people.

## Proposed matrix row changes (coordinator applies)
- FX-007: implemented/verified (spread-free stacked shadows; parity 0.54 vs floor 0.49).
- FX-010: implemented/verified as `engine: 'effects'` option.
- LOT-003: tested on 12 real files; compat classifier plus UI warning added; mark partial (untested features listed above).
- Export rows: GIF format (partial, limits above), fps keeps duration (done), library animations size/quality (done), long export 20 s and 4:3/21:9 (verified).
