# Slice final31: low-alpha headline fade, generic scaled-stage rounding, a lower-third group bug, whole-catalog regression sweep

Base `e35e8d77b`. Remotion stays 4.0.540. Real Chromium, `harness/tplfix-compare.mjs` (preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40, whole frame). Every correction is export-only (`useWebExportCompat`); the preview markup is unchanged. The BASE numbers were measured on a pristine copy of the base tree served separately, the NEW numbers on a snapshot of the final code (no source edit while a sweep ran: Vite HMR reloads a running page and killed the first attempt). Evidence: `evidence/final31/`.

## 1. Low-alpha headline fade after a scene (scene-gradient-text-sweep / scene-neon-sign, 9:16 frames 111 to 126): cause found, fixed
**Cause (measured, not assumed).** The standard headline overlay draws each word as a span with an entrance `opacity` and a `text-shadow` (2 shadows). The web renderer draws such a glyph once per text-shadow plus once for the fill (`harness/q25-calls.mjs`: three `fillText` per word, each with `globalAlpha` = the word's alpha), so alpha `a` stacks to `1 - (1 - a)^3`. At a = 0.38 (neon-sign, frame 111) the glyph interior is 112 in the preview and 193 in the export (0.38 vs about 0.73 effective). At a = 0.12 to 0.2 it is 70 vs 106. It is not an opacity-group raster difference and not a filter/AA difference: it is the accumulation. `TextOpacityGroup` (final typo2) already solved this for a whole text block with a static `opacity`; the per-word entrance spans (`PersonalizationComposition.tsx`), the per-unit stagger spans (`MotionText.tsx`) and the box fade (`textBoxStyle` while a word/unit entrance or exit runs) were not covered.
**Fix.** An `ExportGroupMarker` (the existing empty 1x1 multiply marker, rendered only while exporting) is added inside every word span / stagger unit whose opacity is below 1 and inside the text box wrapper while its opacity is below 1, so the renderer composites the element as ONE group and applies the alpha once. Preview markup unchanged (the marker returns null outside export). Test: `preview/__tests__/exportFadeGroup.test.tsx` (3 cases).
Worst of frames 111 / 115 / 120 / 123 / 126, before -> after:
| ratio | scene-gradient-text-sweep | scene-neon-sign |
| --- | --- | --- |
| 16:9 | 0.61 -> 0.36 | 0.63 -> 0.39 |
| 9:16 | **1.21 -> 0.51** (111: 1.21 -> 0.00) | **1.11 -> 0.59** |
| 1:1 | 0.81 -> 0.57 | 0.78 -> 0.60 |
| 4:5 | 0.86 -> 0.54 | 0.89 -> 0.61 |
| 4:3 | 0.81 -> 0.48 | 0.80 -> 0.52 |
| 21:9 | 0.49 -> 0.30 | 0.49 -> 0.34 |
Per-frame values: `evidence/final31/overlay-fade-frames.txt`. What remains (0.5 to 0.6 at 9:16 on neon-sign frames 120 to 126) is the settled text-shadow glyph edge, the same value as before the fade.

## 2. Scaled / transformed stage rounding made generic
**Inventory.** Adapters that scale a stage: `DesignStage` (`shared.tsx`), `rveSharedDesign.tsx` and `britoShared.tsx` (canvas at left/top 0, scale = box / composition: identity at the default full box), `batch3f/shared3f.tsx` `FitCanvas` (left/top 0), `libraryLowerThirds.tsx` (left/top 0), `SocialReelDesign` (centred stage, rounded in final28) and frozen upstreams that centre their own stage: `PixelStage` (`pixel-kit/render.tsx`, used by 7 pixel designs: a 360 x 640 scene at `scale(1.6875)` centred at `left: 656.25`). So the stage left/top is fractional only for a centred stage; the adapters' own canvases sit at 0. `harness/q31-stage.mjs` lists, for all 146 designs at 16:9 and 9:16 (frames at 20 / 50 / 80 %), every transformed element with a fractional untransformed offset: 20 designs have a scale-only one (`evidence/final31/stage-probe-*.txt`), most of them animated pop / zoom scales, not stages.
**Code.** `snapStageTransforms(root)` (`pixelAlign.ts`, generalises final28's `snapTransformedOrigin` with an absolute mode) is called by `useExportStageSnap` from the three stage components after every render, export only. It rounds the offset (accumulated from the page origin) of every element with a scale-only transform (not a translation, no rotation) and no transformed ancestor, and undoes its own writes first. Two measured guards: a pure translation is skipped (it starts no snapping space, final28; rve-subscribe-reminder's pill has `translateY(-5.7e-5px)` and rounding it raised 0.02 -> 0.14), and an element scaled less than 5 % from 1 is only moved when it spans at least 80 % of the stage (a card riding a spring around 1: rve-gallery-grid 9:16 frame 30 went 0.83 -> 0.93 when moved, because only the origin moves, not the card's own edges; scene-kinetic-word-stack's full-width text block does improve).
Before -> after at 20 / 50 / 80 % of the duration (`evidence/final31/stage-affected-*.txt`):
| design | ratio | before | after |
| --- | --- | --- | --- |
| pixel-waterfall-cycle | 16:9 | 0.11 / 0.11 / 0.11 | 0 / 0 / 0 |
| four-tone-mono-titler | 9:16 | 0.17 / 0.28 / 0.28 | 0 / 0 / 0 |
| pixel-typewriter-quote | 9:16 | 0.05 / 0.08 / 0.11 | 0 / 0 / 0 |
| pixel-mosaic-transition | 9:16 | 0.39 / 0 / 0 | 0 / 0 / 0 |
| pourover-drip-fill-gauge | 9:16 | 0.08 / 0.09 / 0.08 | 0 / 0 / 0 |
| pixel-candlestick-ohlc | 9:16 | 0.24 / 0.26 / 0.28 | 0 / 0 / 0 |
| scene-kinetic-word-stack (and its 3 sibling scenes shatter-reveal, rve-text-highlight, rve-logo-typewriter) | 9:16 frame 135 | 1.00 | 0.51 |
| scene-kinetic-word-stack | 16:9 frame 135 | 0.55 | 0.37 |
Unchanged (correctly not moved or no difference): typewriter, eye-reveal, pencil-draw, fireworks-burst, scene-typewriter (0 to 0.57), camera-shake 0.66 / 0.89 (16:9) and 0.29 / 0.32 (9:16: a 1.02 zoom, the floor is not the stage offset), character-jumping, brito-promo, rve-gallery-grid, rve-masonry-gallery, social-reel (its own rounding from final28 stays; its 16:9 frame 119 stays 0.14). None got worse.
Tests: `localSnap.test.ts` +6 cases (PixelStage case moves 656.25 -> 656, rolled back when the transform is gone, rotated / identity untouched, small spring card untouched, wide near-1 block moved, switch off).

## 3. Found by the sweep: a library lower third was not drawn at all on a narrow frame
The first frames of the three `lib-lt-*` entrances at 9:16 were 3.32 % (color-block frame 4), 1.93 % (dark-card frame 12), 1.14 % (soft-pill frame 4): the block was MISSING in the export. Cause (confirmed by the fix): the lower third draws on a virtual 1920-wide canvas scaled by `width / 1920`; at 9:16 that canvas is 3413 px tall, so its bottom-anchored block lies at layout y ~ 3300. The web renderer composites a faded element (opacity < 1 = a group) only if its layout rectangle meets the frame (`doRectsIntersect(precomposeRect, parentRect)` in `@remotion/web-renderer`, both unscaled), so the block was skipped for the whole entrance. Export only, the canvas is anchored at its bottom-left (`transform-origin: 0 100%`, whole-pixel height, `top = frame height - height`): the same pixels on screen, the block inside the frame in layout space. 9:16, frames 4 / 12 / 50 % / 92 %: color-block 3.32 / 0.67 -> 0 / 0, dark-card 0 / 1.93 -> 0 / 0.01, soft-pill 1.14 / 0.04 -> 0.04 / 0.04, accent-underline 0.55 / 0.58 -> 0 / 0.20, kicker-name 0.60 -> 0.17, side-rule 0.72 -> 0.13, bold-block 0.43 -> 0.13. 4:5 / 1:1 / 4:3 / 21:9 after the fix: all nine below 0.55 (`lib-lower-thirds-*`). Test: `libraryLowerThirdExport.test.tsx` (3 cases). The same pattern would affect any design whose virtual canvas is larger than the frame (scale < 1); the other scaled canvases (`FitCanvas`, `DesignStage`) are not larger than the frame in the catalog and showed no missing group in the sweep.

## 4. Catalog-wide regression sweep (146 designs, 16:9 and 9:16, final code)
Two samplings per ratio, base vs final code: A = `--n 4 --span full` (the final22 / final25 sampling: frames at 12 / 37 / 62 / 87 % of each design's duration, e.g. 19 / 56 / 93 / 130), B = `--phase 1` (first visible frame 4, mid-entrance frame 12, settled 50 %, late 92 %). 4 x 146 x 2 x 2 x 2 = 2336 captures, 0 errors, 0 designs blocked.
| sampling | ratio | base worst | final worst | designs >= 1.0 base -> final | frames worse by > 0.05 | frames better by > 0.05 |
| --- | --- | --- | --- | --- | --- | --- |
| A | 16:9 | rve-matrix-rain 0.96 | rve-matrix-rain 0.96 | 0 -> 0 | 0 | 3 |
| A | 9:16 | rve-masonry-gallery 0.66 | rve-masonry-gallery 0.66 | 0 -> 0 | 0 | 16 |
| B | 16:9 | camera-shake 0.89 | camera-shake 0.89 | 0 -> 0 | 0 | 8 |
| B | 9:16 | lib-lt-color-block 3.32 | rve-chart-animation 0.60 | **7 -> 0** (3 lower thirds, 4 scene designs at frame 135) | 0 | 28 |
Largest single increase over the 4 x 584 compared frames: +0.03 (rve-countdown-intro 16:9 frame 93, 0.00 -> 0.03, sampling A); sampling B has no increase at all. **No design is above 1.0 at 16:9 or 9:16 on any of the 8 frames.** Highest remaining: 16:9 rve-matrix-rain 0.96 (sampling A), camera-shake 0.89 (B), rve-title-split 0.80, rve-progress-bars 0.72; 9:16 rve-chart-animation 0.60, scene-gradient-text-sweep 0.59. I did not investigate rve-matrix-rain (0.96, 16:9), camera-shake or rve-title-split in this slice: they are unchanged by it and below 1.0.
Against the older evidence (final-code run, same frame choice): final22 (`sweep-45 / 43 / 219`, 4:5 / 4:3 / 21:9, 146 designs each re-run with sampling A): 0 designs above 1.0 (worst 0.88 donut-chart 4:5, 0.97 matrix-rain 4:3, 0.93 matrix-rain 21:9); frames worse by more than 0.05: **one**, rve-masonry-gallery 4:5 frame 93, 0.47 -> 0.54, which is identical on the base commit (0.54): it comes from the final25 masonry canvas, not from this slice; social-reel 21:9 24.0 -> 0.02..0.14 (earlier slices). final25 (25 seeded designs + gradient-text-sweep, 16:9 and 9:16, frames at 25 % / 70 %, `harness/q28-regress.mjs`): 50 entries, **0 worse by more than 0.05**, and against final28's numbers also 0 worse (pixel-waterfall-cycle 16:9 0.11 -> 0, pixel-mosaic-transition 9:16 0.75 -> 0).

## 5. Checks
`npx eslint --quiet` on all changed src and test files clean; `npx vitest run src/features/personalization/shared/personalization/templates` 35 files, 909 passed, 6 skipped; `.../preview` 117 files, 1281 passed; `npm run check:docs` up to date. No `_upstream` file was edited, so no integrity pin changed.

## 6. Proposed matrix wording (NOT applied to `matrix-rows.json` or `TEMPLATE_VERIFICATION_MATRIX.md`)
- scene-gradient-text-sweep / scene-neon-sign (and every design with a headline overlay): "the headline overlay's fading words are composited as one group in the export (the renderer stacked the text-shadow draws: alpha 0.38 came out as about 0.73); 9:16 frames 111 to 126 1.21 / 1.11 -> 0.51 / 0.59".
- Pixel designs (pixel-waterfall-cycle, four-tone-mono-titler, pixel-typewriter-quote, pixel-mosaic-transition, pourover-drip-fill-gauge, pixel-candlestick-ohlc) and scenes sharing the kinetic-word-stack headline: "a uniformly scaled stage is placed on the whole pixel a browser paints it at (export only); 9:16 0.1 to 0.4 -> 0, scene frame 135 1.00 -> 0.51".
- lib-lt-* (9 library lower thirds): "export anchors the 1920-wide virtual canvas at its bottom on frames narrower than 16:9 so the faded entrance block is composited; 9:16 first frames 3.32 / 1.93 / 1.14 -> 0 / 0.01 / 0.04".
- Whole catalog: "146 designs at 16:9 and 9:16, 8 frames each (entrance, settled, late), none above 1.0; worst 16:9 0.96 (rve-matrix-rain), 9:16 0.60 (rve-chart-animation)".

## 7. Not done
- Elements scaled around 1 that carry their own box edges (rve-gallery-grid cards): moving only the origin made one frame worse, so they are left alone; their edges would also need the snapped size (a layout change inside the card).
- Rotated or skewed transformed elements (shatter-reveal pieces, thinking-bubble) are not rounded; no design needed it (all below 0.6).
- rve-matrix-rain 0.96 (16:9), camera-shake 0.89 / 0.84, rve-title-split 0.80, rve-masonry-gallery 0.81 to 0.88: causes not investigated here.
- The hook runs a style read per element per frame under every `DesignStage` (export only); the export time was not measured separately.
- Chromium only; 8 frames per design and ratio, not every frame.

## 8. Probes added (`harness/`)
`q31-stage.mjs` (transformed elements with a fractional untransformed offset, per design / ratio), `q31-chain.mjs` (style chain of one text), `q31-el.mjs` (transformed elements of a frame with will-change / origin / parent style); `tplfix-compare.mjs` gained `--pct 0.2,0.5,0.8` and `--phase 1`.
