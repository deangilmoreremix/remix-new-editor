# Slice `vlayers`: cuts and sequence, picture-in-picture video layers, collage focal point, animated WebP, background removal

Built on the merged branch `claude/remotion-upgrade-phase2-179740952425031` (earlier slices included). Remotion stays at 4.0.540. Every new field is optional; a saved project without them loads and renders as before (unit-tested).
Port note: the brief gave vite port 5324, but another agent's vite (worktree `agent-a7bf08a4019640fe4`) was already listening there, so this slice used 5341 (harness) and 5342 (layers config for the UI run).

## 1. Cuts and sequence (`settings.videoSegments`)

- Model: `videoSegments?: { start, end, rate? }[]` (source seconds, optional speed 0.25 to 4, up to 24 pieces). `preview/videoTiming.ts`: `normalizeVideoSegments`, `planVideoSegments`, `videoSegmentsTotalFrames`, `sourceSecondsAtFrame` (the luma text scrim now reads the source time through it, so it follows the cuts).
- Composition (`PersonalizationComposition.tsx`, plain video path): one Remotion `<Sequence>` per piece, each with the existing `@remotion/media` `<Video>` (`trimBefore`, `playbackRate`, volume `videoGainAt(settings, f + from)`), so the sound follows the pieces. While cuts exist they replace trim, speed and freeze (the panel says so). `hasVideoRetiming` is true, so lip sync warns as for trim/speed.
- UI: `FootageTimingPanel` ("Cuts and order"): start cutting, edit from/to/speed per piece, split in the middle, move earlier/later, delete, remove all cuts. The video length follows the total of the pieces.
- Verified in real Chromium (`harness/ml/vlayers.mjs`, fixture `harness/fixtures/vl-count.mp4`: 640x360, 30 fps, picture red = 20 x source second, blue = within-second phase, frame/time text overlay; sound tone 300 + 100 x floor(second) Hz plus a 3 kHz click at every whole second). Pieces [6-8], [1-3], [9-11 at 2x], exported with `exportPersonalizedVideo`, decoded with ffmpeg:
  - exported duration 5.013 s (segments total 5 s; source is 12 s)
  - 11 sampled output times: blue (phase) within 1 to 7 of the source frame at the predicted second, red within 18 and closer than the frame one second away. Dark reds are up to 16 lower than the source decode (browser limited-range handling, same in all video exports).
  - audio tone windows 0.2-0.8 s / 1.2-1.8 / 2.2-2.8 / 3.2-3.8 s measured 900 / 1000 / 400 / 500 Hz (expected 900/1000/400/500)
  - source clicks heard at output 0.01, 1.02, 2.02, 3.02, 4.5 s (expected 0, 1, 2, 3, 4.5); no click from the omitted parts
  - live Player at frames 20 and 75 shows source seconds 6.67 and 1.5 (red 134/22 vs 133/30 expected)
  - UI -> saved -> export: `harness/vlayers-ui.mjs` drives the real `OverlayEditor` panels with mouse and keyboard (start, split, reorder, edit, speed, delete, clear: saved settings read back), then exports the UI-saved list and decodes 5 times (blue within 12, red within 18 of the source).

## 2. Picture-in-picture video layers (`settings.videoLayers`)

- Model `preview/videoLayers.ts`: `{ id, name, src (http(s), blob:, same-origin path; no javascript:/data:), x, y, width, aspect, rotation, opacity, radius, trimStart, rate, muted (default true), volume, startFrame, endFrame, front, locked, keyframes }`, max 4. Drawn by `preview/VideoLayersLayer.tsx` (same `@remotion/media` `<Video>` inside a `<Sequence>` from the start frame, rounded and clipped box, keyframes).
- Overlay item system: `overlayItems.ts` got a third source `'video'` (list, patch with lock, move/forward/backward, remove, stage resize keeping the aspect). It uses the existing `OverlayItemBoxes` hit box, handles and toolbar, `OverlayEditor` item selection. Panel: `guided/VideoLayersPanel.tsx` (add by link; position, size, corners, rotation, opacity, start/end time, start of its own clip, speed, mute/volume, front, lock). Placement quality treats it like a Lottie box.
- Verified in real Chromium (main = `ml-ramp.mp4`, PiP = `vl-count.mp4` with trim 4 s, appears 1 s, disappears 2.97 s, unmuted, x 0.75 y 0.75 width 0.3):
  - pixel difference box vs a no-PiP export at 1.5 s: x 1152..1728, y 648..972 = exactly the predicted 576x324 box; zero changed pixels at 0.5 s (before) and 3.5 s (after)
  - trim: PiP red 84 / 107 at 1.5 / 2.5 s vs the source decoded at 4.5 / 5.5 s = 88 / 109 (untrimmed would be 19 / 39)
  - rounded corner: the very corner equals the main video, 40 px inside differs
  - audio: unmuted export has the PiP's 700 Hz tone (relative energy 1.0) next to the main 440 Hz; muted export and main-only: 0.0; no PiP tone after the layer ends
  - live Player at frame 60 matches the clip at source second 5 in the same place (pixel difference sum 9 of 765)
  - UI (`vlayers-ui.mjs`): unsafe address refused; Add; real mouse drag moved the layer by the mouse distance ([0.78,0.76] to [0.667,0.642], expected delta [-0.111,-0.118]); SE resize handle width 0.32 to 0.375 (aspect kept); trim/start/end/sound saved; lock ignores a drag. The UI-saved layer exported: 178 726 changed pixels at 1.5 s, 0 at 3.5 s, clip colour matches source second 4.5.
- Reports: `evidence/vlayers/vlayers-report.json` (15/15), `evidence/vlayers/ui/vlayers-ui-report.json` (16/16).

## 3. Collage tile focal point

`ImageCollage` now places each tile picture with explicit left/top/width/height (`coverPlacement`, the same technique as the single-picture focal-point fix) when the picture's aspect is in `settings.imageHints[url].aspect`; without it the old `object-position` stays. Composition and editor stage pass the aspects. Measured on stills (`harness/ml/vl-images.mjs`, 3-tile collage, 600x400 red|blue picture): export red share 1.0 / 0.499 / 0.0 for cropX 0 / 0.5 / 1; live Player 1.0 / 0.0; control without aspect hint: cropX 0 and 1 identical (0.499), i.e. the old path really did ignore the focal point in the export. Unit test `__tests__/collageFocal.test.tsx` (3).

## 4. Animated WebP

Fixture made with ffmpeg (`libwebp_anim`, 2 frames of 1000 ms, loop 0, `harness/fixtures/vl-anim.webp`). It already goes through Remotion `AnimatedImage` (the GIF fix), so no code change was needed. Verified: still export frame 3 red, frame 45 blue (live Player the same at frames 3, 45, 75); real MP4 sampled every 0.1 s: `RRRRBBBBBBBBBBBBBBBRRRRRBBBBBBBBBBBBBBBRRRRRBBBBB`, i.e. the picture changes over time and the loop returns to red at 2.0 s and 4.0 s.
Defect found, not fixed (inside Remotion 4.0.540, `animated-image/decode-image.ts` `getFrame`): the frame is chosen by the CLOSEST start time, not by the frame that contains the current time, so each frame shows from half way after its predecessor starts. For this animation the red frame is visible until 0.5 s instead of 1.0 s. For ordinary GIFs/WebPs (40 to 100 ms frames) the shift is below 50 ms. Preview and export share the component, so they agree. Documented, not worked around.
Also: a still export at frame 75 (2.5 s) shows blue, not red: when the first requested time is past the animation length the decoder does not yet know the loop length. The MP4 (frames in order) loops correctly. Preview opened directly at such a frame has the same quirk.

## 5. Background removal (real run)

The free in-browser removal is `backgroundRemoval/backgroundRemovalClient.ts` (`removeAssetBackground`) -> worker -> `@bg0/browser` (BiRefNet-lite 512, ONNX through transformers.js). It ran for real here: Chromium through the session proxy, model `studioludens/birefnet-lite-512` from `huggingface.co` (redirect to `us.aws.cdn.hf.co`), onnxruntime wasm from `cdn.jsdelivr.net`; those were the only external hosts requested. Provider `wasm` (no WebGPU in this container).
- Synthetic subject on a plain background (ImageMagick apple on light blue, 640x480): 24.7 s (includes the 192 MB model download). Subject region mean alpha 255, background region (outside 1.25x the ellipse) mean alpha 0, 0 of 117 454 background pixels over alpha 16.
- Real photo from huggingface.co (`Narsil/image_dummy` parrots.png, 768x512): 9.4 s (model cached). Right bird body region mean alpha 255, blurred leaf background region mean alpha 0 (0 of 18 320 pixels over 16).
- Export: the cut-out PNG drawn as a product picture over a solid green backdrop through the production still export: 7 306 of 7 306 background-class samples equal the backdrop (control with the original picture: 7 306 of 7 306 keep the light-blue background); 3 099 of 3 099 subject samples equal the original.
- Not exercised: the Asset Finder "remove background" button flow itself and `useAutoCutout` (the cut-out PNG was produced by the same client function and then used as the picture URL); the video presenter cut-out (`preview/cutout`, MediaPipe selfie model served locally from `/mediapipe`), which needs a real person in the footage; WebGPU path; `quality: 'quality'` setting.
- Scripts: `harness/bgr.html`, `bgr-main.ts`, `bgr.mjs`, `bgr-export.mjs`; fixtures `harness/bgr-fixtures/`; evidence `evidence/vlayers/bgr/`.

## Tests

`preview/__tests__/videoSegmentsLayers.test.ts` (8) and `collageFocal.test.tsx` (3). `npx vitest run src/features/personalization`: see the final message. `npx eslint --quiet` on all changed/new `src` files: clean.

## NOT done

- Cuts: no waveform/thumbnail timeline for cutting; pieces are numeric (seconds) with split/reorder buttons. Cuts replace trim, speed and freeze (they cannot be combined) and are not applied on the cut-out or follow-the-subject paths (those keep the single clip). If the video length is raised above the total of the pieces the end shows the dark background (no hold of the last frame). Lip sync/dub audio is not re-cut. Audio pitch at 2x is not corrected.
- Video layers: add by link only (no file upload; a blob: link works only in the current session). Not in the still (non-live) editor stage: the box shows a label, the video plays only in the live Player and the export. The aspect is chosen by the customer (wide/standard/square/tall), not read from the clip; the clip is cropped to fill. No entrance animation, no motion blur, no per-layer effects/mask beyond corner radius. Max 4 layers. Layers are a third store like shapes and Lotties (stack behind or above the text bands), not interleaved with text/image layers. Sound mixing is not ducked against the main audio.
- Collage: tiles with no aspect hint keep `object-position` (export ignores the focal point). Animated pictures ignore the focal point (fit only), as before.
- WebP: Remotion's nearest-start-time frame choice (above) is not worked around.
- Background removal: see "Not exercised" above.
- `netlify/functions/_personalization` copy not touched (hand-maintained subset, as in earlier slices).
