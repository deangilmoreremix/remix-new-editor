# Media capability matrix (Phase 13)

Every row was decided by reading the code and, where a number is quoted, by a real-Chromium run: stills go through the production export path
(`captureCompositionFrame`, `@remotion/web-renderer`) and decoded PNG pixels; videos go through `exportPersonalizedVideo` and are decoded with ffmpeg.
Harness: `harness/ml/media.mjs` (page `harness/ml.html`), 33 checks, 33 pass; report `evidence/media/media-report.json`, stills in `evidence/media/*.png`.
Colours: **Y** works, **N** not available, **P** partial (see note). Sound and fixture files: `harness/fixtures/ml-ramp.mp4` (red ramp = source time, 440 Hz tone), `ml-anim.gif`.

| Capability | Exists | Preview | Export | Evidence / note |
|---|---|---|---|---|
| Multiple image layers | P | Y | Y | Fixed set: logo, product, service (+ up to 3 extra pictures in a collage) and designs. Not an open-ended "add image layer" list. |
| Multiple video layers | Y (**new**) | Y | Y | `settings.videoLayers` (max 4), overlay items with stage drag/resize, panel, trim/speed/mute/volume/timing. Export decoded: box exactly 576x324 at the predicted place, trim matches source, PiP sound only when unmuted. Slice `vlayers`, see `slice-vlayers.md`. Link only (no upload). |
| Picture-in-picture | P | Y | Y | `rve-picture-in-picture` / polaroid design (framed picture window), pass in `TEMPLATE_VERIFICATION_MATRIX.md`; it is a picture, not a second video. Not re-run here. |
| Split screen | Y | Y | Y | preset `split-screen`: picture only on the right half (picture pixels start x=1001 of 1920, none left of 800). |
| Collage | Y | Y | Y | preset `multi-image-collage`: 3 pictures all drawn. |
| Contain / cover | Y | Y | Y | contain frame 768x512 (3:2 kept), cover frame 768x768. |
| Focal point (crop focus) | Y | Y | Y (**fixed**) | Export ignored CSS `object-position`: cropX 0, 0.5, 1 all gave 50% red. Now placed with explicit left/top/width/height (`coverPlacement`), export red share 0.736 / 0.501 / 0.261 (expected 0.75/0.5/0.25), same as the live Player. Needs the picture size (`imageHints.aspect`); without it the old `object-position` path stays. Collage tiles are fixed in slice `vlayers` (explicit placement when the picture aspect is known). |
| Flip horizontal / vertical | Y (**new**) | Y | Y | `imageStyle.flipX/flipY`, checkboxes in the image style panel. Decoded: white square moves top-left -> top-right (X), bottom-left (Y), bottom-right (both); frame box identical; Player matches. Only for styled roles (product/service/logo images); not for PiP, full-frame or design roles. |
| Rotation | Y | Y | Y | 20 deg: bounding box 896x744 measured vs 897x744 predicted. |
| Trim (start) | Y (**now wired**) | Y | Y | `videoTrimStart` existed in the composition but `normalizePreviewSettings` dropped it on every load and no UI set it. Now normalized and editable (Footage panel). Decoded: trim 3 s gives source second 3+t (red 71/97/119 vs 73/94/114). |
| Split / cut / sequence of clips | Y (**new**) | Y | Y | `settings.videoSegments` (pieces with source in/out and speed, reorderable) in the Footage panel; Sequence of `<Video>`, audio follows. Export decoded: frames, 900/1000/400/500 Hz tones and clicks at the predicted times. Slice `vlayers`. |
| Playback speed | Y (**now wired**) | Y | Y | Same normalize bug as trim. Decoded 2x (red 17/61/107 vs source 20/61/104) and 0.5x (5/17/24 vs 9/20/30). Pitch is not preserved in the audio track. |
| Freeze frame | Y (**new**) | Y | Y | `videoFreeze {at, hold}`: holds the picture for `hold` s from `at` s, sound muted, then resumes; total length unchanged. Decoded: held value 17 at t=1.2/2/2.9 s, resumes 21 at 3.3 s, 35 at 3.8 s (source 20/26/37); audio mean volume before -21.1 dB, hold -91 dB, after -21.1 dB; live Player matches the export at frames 45 and 100. Only on the plain video path (not with cutout or follow-the-subject crop). Combined with trim 2 s + speed 1.5x also checked. |
| GIF / animated WebP | Y (**fixed** for GIF) | Y | Y | A plain `<img>` is not frame-accurate in the export (GIF at output frame 45 came out red; it should be blue). Now drawn with Remotion `AnimatedImage` in the composition: frame 3 red, frame 45 blue in export and Player. Animated WebP (slice `vlayers`): same path, decoded: still frame 3 red / frame 45 blue, MP4 sampled every 0.1 s loops correctly; Remotion picks the frame with the closest start time, so a long frame shows only until half way (documented in `slice-vlayers.md`). A focal point is ignored for animated pictures (fit only). |
| Slideshow | P | Y | Y | Design templates (`rve-gallery-grid`, `rve-ken-burns`, ...) pass in `TEMPLATE_VERIFICATION_MATRIX.md`. No user slideshow of arbitrary pictures. Not re-run here. |
| Ken Burns (pictures) | Y (**new**) | Y | Y | `imageStyle.kenBurns {zoom 0.05..0.6, in/out, panX, panY}`, frame-driven. MP4: marker 80 px -> 113 px (ratio 1.413, predicted 1.397), frame box identical at start and end; pan +1/+1 end centre (651,417.5) vs predicted (651,418); still at frame 80 export 112 px = Player 56 px x2. Same restriction on roles as flip. Static editor stage shows the start state. |
| Masks | Y | Y | Y | circle (corner = background, centre = picture), feathered `soft` mask (206 partial-alpha pixels on the centre row), polaroid mat. Presenter cut-out mask for video exists (`preview/cutout`), not exercised here. |
| Rounded frames | Y | Y | Y | radius 0.2: corner pixel is background, edge midpoint is picture. |
| Background removal | Y (run) | - | Y | Ran for real (slice `vlayers`): BiRefNet-lite via `@bg0/browser`, model from huggingface.co, wasm from cdn.jsdelivr.net; cut-out alpha subject 255 / background 0; exported picture over a backdrop shows the backdrop (7306/7306 samples). The Asset Finder button flow and the video presenter cut-out were not exercised. |
| Transparent overlays | Y | Y | Y | logo with transparent corners: pixels inside the logo box equal the footage far from it; disc pixels 56553. |

## What changed (additive, optional fields only)

`imageStyle.ts` (flipX, flipY, kenBurns, `imageMotionTransform`, `coverPlacement`, `isAnimatedImageUrl`), `StyledBusinessImage.tsx` (motion, placed cover, animated image),
`PersonalizationComposition.tsx` (motion, freeze `Sequence`/`Freeze`, `AnimatedImage`), `types.ts`/`presets.ts`/`videoTiming.ts` (`videoFreeze`, normalize trim/rate/freeze),
`ImageStyleControls.tsx` (flip, Ken Burns), new `FootageTimingPanel.tsx` (speed, start, freeze; shown for a video source), editor stage passes the same motion.
Saved projects without the new fields render as before (tests: `preview/__tests__/mediaMotion.test.ts`).

## Not done

Focal point for animated pictures and collage tiles without an aspect hint; keyframed speed ramps; audio pitch correction; Ken Burns/flip on PiP/full-frame/design roles.
