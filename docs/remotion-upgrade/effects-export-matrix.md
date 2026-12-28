# Effects, looks, shapes and Lottie: what exports (Phases 10 to 12)

**Method.** Every row was drawn twice in a real browser and compared: once by the live preview (the Remotion `Player` rendering the production `PersonalizationComposition`) and once by the real export path (`captureCompositionFrame` = `renderStillOnWeb` from `@remotion/web-renderer`; the shapes/Lottie rows also through `exportPersonalizedVideo` to an MP4 that was decoded with ffmpeg). The numbers are the mean absolute RGB difference (0 to 255) over the whole frame.

- **parity** = preview vs export of the same case. **noise floor** = parity of the case with nothing applied (text anti-aliasing and the source image's rasterization: 0.49 for product cases, 0.00 for the technique probes).
- **effect** = how much the output changed from the "nothing applied" reference (preview / export). An effect that changed the preview but not the export (effect export about 0) is preview only.
- Status: **export-verified** = the export changed the frame and tracks the preview (parity within about 0.3 of the noise floor); **partial** = exports but differs; **preview only** = the preview shows it, the export does not; **unsupported** = the renderer refuses it.
- Environment: Chrome for Testing 158.0.8127.88 (headless), `@remotion/web-renderer` 4.0.540, Linux, one machine. **Nothing here is verified in Safari or Firefox**, which `@remotion/web-renderer` does not target. The harness is `harness/fx-main.tsx`, `fx-probes.tsx`, `fx-cases.mjs`, `fxrun.mjs`, `fxcompare.py`, `fxsheet.py`; raw numbers are `evidence/fx/probes-metrics.json` and `evidence/fx/product-metrics.json`, side-by-side images (left preview, right export) are `evidence/fx/*.jpg`.
- Source picture: a 1920x1080 test image (gradient bands, red/green/blue/skin-tone squares, gray ramp). It stands in for footage; **no real video footage was used** (the harness has none), so video-specific effects such as motion blur on live footage are not covered.

## 1. What the product exposes today (Look panel, layer effects, picture styles)

| Control (where) | Status | Evidence (parity / floor; effect preview, export) |
|---|---|---|
| Exposure +1 / -1 (Look) | export-verified | 0.59, 0.58 / 0.49; 38.2, 38.2 / 32.9, 33.1 |
| Contrast 1.5 | export-verified | 0.60 / 0.49; 11.05, 11.07 |
| Saturation 0 and 2 | export-verified | 0.45, 0.48 / 0.49; 38.5, 38.5 / 14.0, 13.9 |
| Temperature +1 / -1 (flat color overlay) | export-verified | 0.45, 0.44 / 0.49; 12.4, 12.4 / 15.3, 15.3 |
| Tint +1 / -1 (flat color overlay) | export-verified | 0.46, 0.45 / 0.49; 13.4, 13.4 / 10.1, 10.1 |
| Blur 8 (Look) | export-verified | 0.52 / 0.49; 2.24, 1.94 (export softens about 13% less) |
| Vignette 1 (canvas) | export-verified | 0.47 / 0.49; 9.98, 9.94 |
| Color overlay | export-verified | 0.40 / 0.49; 27.6, 27.6 |
| Preset "Cinematic" (combination) | export-verified | 0.92 / 0.49; 10.5, 11.0 |
| **Hue shift, Grayscale, Sepia (new, Look)** | export-verified | 0.48, 0.45, 0.49 / 0.49; 51.4, 38.5, 40.3 (same in both) |
| **Film grain (new, Look)** | export-verified | 1.31 / 0.49; 23.4, 23.7 (seeded per frame; parity is above the floor because it is per-pixel noise) |
| **Light leak (new, Look, `@remotion/light-leaks`)** | export-verified | 0.41, 0.38 / 0.49; 46.6, 46.6 and 48.6, 48.7 (two seeds / hue shifts) |
| Layer effects: brightness, contrast, saturation | export-verified | 0.49, 0.51, 0.45 / 0.49; 4.6/4.5, 3.8/3.8, 9.3/9.3 |
| Layer effects: blur | export-verified | 0.82 / 0.49; 1.79, 1.62 |
| Layer effects: glow, shadow | export-verified | 0.49, 0.49 / 0.49; 1.70/1.69, 0.55/0.56 |
| Picture style: circle and pill mask | export-verified | 0.46, 0.46 / 0.49; 3.64, 3.70 |
| Picture style: shadow (medium) | export-verified | 0.51 / 0.49; 0.37, 0.35 |
| Picture style: soft masked image (feathered edge) | **was preview only, fixed** | before: parity 3.46, effect 6.58 preview vs 3.62 export (hard edge in the export). After: 0.46; 6.60, 6.64. See "Fixes". |
| Picture style: rim glow | partial | 1.10 / 0.49; effect 1.54 preview vs 0.89 export (the glow is visibly weaker in the export; cause not investigated) |
| Viewer "cover" blur strip (viewer adjustments, only when "Include my changes in the download" is ticked) | **preview only** | uses `backdrop-filter: blur`; the export draws only the translucent tint (probe below: effect 14.9 vs 6.6). **Not changed**: it is a viewer-only helper and the solid mode is unaffected. Use the solid cover for a download. |

## 2. Techniques (probes, same pattern drawn with one technique)

| Technique | Status | Parity; effect preview / export | Notes |
|---|---|---|---|
| `filter`: brightness, contrast, saturate, hue-rotate, grayscale, sepia, invert, blur | export-verified | 0.01 to 0.69; effects match to 0.3 | the only visible drift is blur (0.69) |
| `filter: drop-shadow` (black shadow, colored glow) on a card | export-verified | 0.01; 88.5 / 88.5 | |
| `box-shadow`, `text-shadow` | export-verified | 0.06, 0.30 | |
| `mix-blend-mode`: multiply, screen, overlay, soft-light, color-dodge, difference, plus-lighter | **export-verified** | 0.07 to 0.25; effects identical | **Contradicts the earlier comment in `effects.ts` ("blend modes do not export")**; that comment is corrected. Temperature/tint were built as flat overlays because of it and still work. |
| `backdrop-filter: blur` | **preview only** | 9.63; effect 14.9 vs 6.6 | the export keeps only the tint. Alternative: blur a duplicate of the footage with `filter: blur` inside a clip (not built) |
| CSS `radial-gradient` as a background (vignette) | export-verified | 0.05 | the canvas vignette is also verified (0.00) |
| CSS `linear-gradient` with 4 smooth stops | **partial** | 9.03; 52.3 vs 46.5 | the export compresses the later stops (red arrives earlier). Hard-stop bands and 2-stop gradients match (0.00 / 0.01). Not fixed here; avoid multi-stop smooth gradients for anything that must match. |
| `mask-image: linear-gradient` | export-verified | 0.01 | |
| `mask-image: radial-gradient` | **preview only** | 26.85; export effect 0.00 | the export ignores the mask and draws the unmasked picture |
| `mask-image: url(raster PNG)` with `no-repeat`, `100% 100%`, `0% 0%` | **export-verified** | 0.01 | **this is the alternative used by the fix**. Without `mask-repeat: no-repeat` the renderer throws |
| `mask-image: url(SVG data URI)` | unsupported | renderer error: "Expected a raster image, but received Content-Type image/svg+xml" | |
| two `mask-image` gradients with `mask-composite: intersect` | **preview only** | 21.4 | the export draws a different mask |
| `clip-path`: circle(), polygon(); `border-radius` + `overflow: hidden` | export-verified | 0.10, 0.09, 0.04 | |
| Film grain: canvas noise tile; SVG `feTurbulence` rect | export-verified | 0.00, 0.00 | canvas grain is the one wired into the Look panel |
| RGB split: stacked colored text copies; `text-shadow` offsets | export-verified | 0.00, 0.18 | **not wired** (it needs a control and a design for footage; only text techniques were probed) |
| RGB split: SVG `filter: url(#...)` (`feOffset`) | **preview only** | 4.05; export effect 0.00 | SVG filters by URL are ignored by the export |
| `@remotion/light-leaks` `<LightLeak>` | export-verified | 0.00; 93.6 / 93.6 | wired as Look > Light leak (screen blend). Note: `LightLeak` is marked `@deprecated` in 4.0.540 in favour of `lightLeak()` from `@remotion/effects`, which was not evaluated. |
| `@remotion/motion-blur` `<CameraMotionBlur>` | export-verified with a tone caveat | 0.30; effect 1.99 / 2.10 | the exported moving box is slightly darker: mean RGB of the box 254/48/104 in the preview vs 248/49/97 in the export (8-bit `plus-lighter` accumulation, my explanation, not confirmed). **Not wired**: it needs wrapping each moving layer in the hot composition and multiplies the render cost by `samples`; no control was built. Probe only. |
| `@remotion/motion-blur` `<Trail>` | export-verified | 0.02; 1.57 / 1.58 | not wired (same reason) |

## 3. Shapes and paths (Phase 11): `@remotion/shapes` + `@remotion/paths`

Built as `settings.shapes` (optional), edited in **Advanced Editing > Shapes and graphics**, drawn by `preview/ShapesLayer.tsx` in the same composition as every other layer.

| Feature | Status | Evidence |
|---|---|---|
| rect, rounded rect, circle, ellipse, triangle, polygon, star, arrow, line, divider (fill, stroke, width/height, rotation, opacity, position, start/end frame, entrance animation) | export-verified | still `shapes-all` (all 12 kinds): parity 0.55 / floor 0.26, effect 14.6 / 14.6; 9:16 aspect: parity 0.53, effect 47.1 / 47.0 |
| SVG path-draw (`evolvePath` stroke-dashoffset), eased | export-verified | still `shapes-draw-mid` (stroke 50% drawn) parity 0.34 / 0.26, effect 4.49 / 4.52; MP4: star outline partly drawn at frame 15, complete and filled at frame 60 |
| progress bar (fills over N seconds to a percentage) | export-verified | decoded MP4 frames 15 / 60 / 120: green fill is 31.6% / 72.2% / 75.0% of the track (the eased expectation for a 75% bar is 31.6 / 72.2 / 75.0) |
| animated counter (from, to, prefix, suffix, decimals, grouping) | export-verified | MP4 frames 15 / 60 / 120 read `$527+`, `$1,204+`, `$1,250+` |
| MP4 end to end | export-verified | `evidence/fx/vid-shapes-lottie.mp4`: h264 1920x1080, 150 frames, full ffmpeg decode OK; decoded frames vs the still export of the same frame: mean abs diff 1.21 / 1.26 / 1.26 (H.264 loss) vs 9.0 / 2.2 / 9.0 against a different frame |

Not done: shapes are **not** entries of the existing layer list (they have their own list in the panel; no drag handles on the stage, no keyframes, no lock, no placement/reflow awareness, no per-shape effects). They are not part of the placement engine's collision checks.

## 4. Lottie (Phase 12): `@remotion/lottie`

`settings.lotties` (optional), imported in **Advanced Editing > Lottie animation**, drawn by `preview/LottieLayer.tsx` (`<Lottie renderer="svg">` inside a `Sequence`).

| Feature | Status | Evidence |
|---|---|---|
| validation: size cap 400 KB (1 MB per project, 4 clips), JSON structure, `fr/w/h/ip/op`, layer types, no pictures by URL/path or non-raster data, no external fonts, no expressions (string `x`), no prototype keys, no script links, depth/node caps; validated again at render | unit tested | `preview/__tests__/lottie.test.ts` (rejections listed there) |
| position, size, rotation, opacity, start, end, loop, speed, entrance | export-verified for the sample | stills: `lottie-f15` / `lottie-f45` (rotated and moved square), `lottie-xform` (rotated 30 deg, 60% opacity, off-centre), `lottie-loop` (frame 75 = frame 15 of the second pass, parity 0.28), `lottie-speed2` (frame 15 shows animation frame 30), `lottie-start30` (nothing before the start); parity 0.26 to 0.34 / floor 0.26; the pink rectangle has 25,695 px in the preview and 25,926 px in the export at the same colour; the MP4 frames show it moving |
| arbitrary third-party Lottie files | **unverified** | only one hand-written file (`harness/fixtures/spin-square.json`: a rotating, moving rounded rectangle) was rendered. Gradients, masks, mattes, blend modes, effects (`ef`), text and image layers inside a Lottie are **not verified** in the export. The panel says that effects such as blur, glow or blend modes inside an animation may not show in the downloaded video. dotLottie (`.lottie`) is not supported. |

## 5. Fixes made because of this audit
1. **Soft Masked Image preset exported with a hard edge.** `StyledBusinessImage` used a radial-gradient `mask-image` that the export ignores. It now uses a small raster PNG alpha mask (`preview/softMask.ts`, same falloff: opaque to 38%, clear at 98% of the farthest-corner radius) with `no-repeat / 100% 100% / 0% 0%`. Evidence: `evidence/fx/softmask-fix-before-preview-export-then-after-preview-export.jpg` (panels 1-2 before, 3-4 after); parity 3.46 to 0.46. Falls back to the old gradient where there is no canvas (tests, server).
2. Corrected the stale "blend modes do not export" note in `effects.ts` and `LookLayers.tsx`.

## 6. Things found and not changed
- Viewer cover blur (above), smooth multi-stop `linear-gradient`, rim glow on picture styles (weaker in export), `backdrop-filter` / radial `mask-image` / SVG-filter use inside the imported upstream design templates (`templates/_upstream/*`, `templates/designs/*` use `backdropFilter`, `mixBlendMode`, `mask-image` and `url(#)` in places): **the design catalog was not audited**; whether each of those designs exports correctly is unknown.
