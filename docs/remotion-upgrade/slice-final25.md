# Slice final25: masonry cards drawn on one canvas, local-space snapping for social-reel, whole-pixel clipped text for gradient-text-sweep

Base `4df2222f3`. Remotion stays 4.0.540. Real Chromium (port 5427), `harness/q25-modes.mjs` (preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40, whole frame; `dom` = the export-only corrections of this slice switched off by page hooks in the same build, `on` = on). All corrections are export-only (`useWebExportCompat` / the renderer); the preview markup is unchanged. Evidence: `evidence/final25/measurements.txt`, `evidence/final25/regress-25-designs-16x9-9x16.txt`.

## 1. rve-masonry-gallery: 1.01 to 1.19 -> 0.73 to 0.97 (all six ratios below 1.0)
Fix of both causes measured in final23: `MasonryCardsCanvasExport.tsx` + `roundedCardCanvas.ts`. In the export the six DOM cards stay as hidden (`opacity: 0`), untransformed measuring copies; one canvas over the gallery draws each card: Chromium's snapped box (`left = round(left)`, `right = round(left + width)`), scale about the centre of the snapped box, content (background colour / `linear-gradient`, `<img>` with `object-fit` cover / contain / fill, text with its first text-shadow) painted into a per-card layer, the layer masked with an anti-aliased `fill()` of the rounded rectangle (`destination-in`; a path fill is anti-aliased where the renderer's `clip()` is not), then composited 1:1 at whole pixels with the card's opacity. A card holding anything else (filter, transform, box-shadow, border, a url background, ...) or a scaled stage reports `onUnsupported` and keeps the DOM path. Wired in the upstream copy `MasonryGallery.tsx` (export-only branch, re-pinned).

Worst of frames 12,16,19,22,26,30 (SVG fixture pictures, the matrix default), before -> after:
| ratio | before | after |
| --- | --- | --- |
| 16:9 | 1.01 | 0.90 |
| 9:16 | 0.96 | 0.73 |
| 1:1 | 1.17 | 0.91 |
| 4:5 | 1.19 | 0.89 |
| 4:3 | 1.08 | 0.97 |
| 21:9 | 1.12 | 0.90 |
Per-frame values are in the measurements file. With PNG raster pictures at 16:9: 0.95 -> 0.61. Placeholder cards with the business-name label (no brand pictures) 0.40 -> 0.25 (the text path is exercised there). Settled frames (40, 80, 110) 0.48 to 0.65 -> 0.44 to 0.60 at 16:9, 9:16 0.59 to 0.65 -> 0.50 to 0.51. The remaining difference is the rasterised glyph edges of the SVG pictures (the browser rasterises an SVG `<img>` at its painted size, the canvas path draws it through `drawImage`), not the card edges. 4:3 (0.97) and 1:1 (0.91) have the least margin.

## 2. social-reel 9:16: 1.52 -> 0.91 on the sweep's four frames, NOT below 1% on every frame
Real rule found. Three independent causes, each measured:
1. **Text rounds in the local space of the nearest ancestor with a NON-identity transform.** final23 looked for `transform !== 'none'`, which picks the CTA card's `matrix(1, 0, 0, 1, 0, 0)` wrapper (itself at a fractional offset, 431.51). The real space is the 1.776x scaled stage: the card texts sit at local 464.51 / 521.51 / 578.51 and the browser paints them at 465 / 522 / 579 (+0.49 local = +0.87 device px; renderer baselines 494.281 / 551.281 / 608.281 -> 494.781 / 551.781 / 608.781 after the fix, which is `0.78 + 494 * 1.77632 = 878.26` as the browser does). Rule in `localSnap.ts` (`snapDeltaY`, positions put on the browser's 1/64 grid first because a measured 517.4999 is 517.5 and rounds up).
2. **Boxes are snapped in the same local space** (`round(origin)`, `round(origin + size)`): the card top edge is at 768.0 in the browser and 767.26 in the renderer, the pill, progress bar and chips alike (full-row differences of 600 to 1000 px at each edge). `applyBoxes` gives every painted box (background, border, picture) the snapped box as layout box (relative offset, explicit border-box size, `flex-shrink: 0`, negative margins). The texts inside round the position they had BEFORE the box sizes changed (a container resized by up to 1 px otherwise re-centres its text, measured as a regression on frame 93).
3. **Gradients interpolate premultiplied in a browser, straight in a canvas.** The avatar's `linear-gradient(135deg, accent, #ffffff22)` came out washed out (7.1k px of difference, 0.34 % of the frame). `premultipliedGradient` (`compat.ts`) expands it into premultiplied-sampled stops; avatar 7109 -> 903 px.
Wired: `SocialReelDesign` (`useExportLocalSnap` on the stage, export only) and the upstream `SocialReel.tsx` (avatar gradient, re-pinned).

Sweep frames (19, 56, 93, 130), before -> after:
| ratio | before | after |
| --- | --- | --- |
| 16:9 | 0.29 | 0.23 |
| 9:16 | 1.52 | 0.99 (frames 0.99 / 0.82 / 0.91 / 0.91; before 1.24 / 1.11 / 1.20 / 1.52) |
| 1:1 | 0.51 | 0.40 |
| 4:5 | 0.87 | 0.23 |
| 4:3 | 0.39 | 0.30 |
| 21:9 | 0.22 | 0.17 |
**Not done:** a denser sample at 9:16 (eight frames, 9 / 28 / 47 / 65 / 84 / 102 / 121 / 140) still has three frames above 1 %: 28 -> 1.05, 47 -> 1.05, 102 -> 1.16 (before 1.33 / 1.34 / 1.45), and 24 / 35 -> 1.05, 110 -> 1.03. Floor: full-row edge differences that the local-rounding rule does not explain (the progress bar's top edge is at 1832.64 in the browser, 1832.17 in the renderer although its local box is whole; the stage's first and last pixel rows, 983 + 960 px; card edge rows ~750 px each) and glyph raster (about 2.7k px per text line, present on stage-level texts that match to 0.01 px). I did not find the rule for those edges.

## 3. scene-gradient-text-sweep 9:16 1.56 / 4:5 1.09 -> 0.25 / 0.18 (sweep frames)
Cause found (`harness/q25-calls.mjs` lists every canvas call): for a `background-clip: text` block the renderer draws the glyphs into an offscreen layer and composites it with `drawImage(layer, 3.36, 3.5)`. The block sits at (-3.64, 59.5), so the canvas resamples the whole 1088 x 1518 layer by a fractional offset and every glyph edge goes soft (the glow layer is a separate, correctly placed copy, so it is not the glow). `pixelAlign.ts` (`alignClipTextBox`, called from the upstream `GradientTextSweep.tsx` when `exportCompat`, re-pinned) moves the block's top to the whole pixel (what the browser does: `round(top)`) and its left to the whole pixel to the left while the glyphs stay where they were (padding solved from two measurements).
Sweep frames (32, 97, 162, 227), before -> after: 16:9 0.37 -> 0.37, 9:16 1.56 -> 0.54 (frames 1.56 / 1.35 / 0.54 / 0.54 -> 0.24 / 0.25 / 0.54 / 0.54), 1:1 0.58 -> 0.58, 4:5 1.09 -> 0.58 (1.05 / 1.09 / 0.58 / 0.58 -> 0.13 / 0.18 / 0.58 / 0.58), 4:3 0.51 -> 0.51, 21:9 0.34 -> 0.30. 16:9, 1:1 and 4:3 are unchanged because the block is already on whole pixels there.
**Not done:** the entrance spring (frames 14 to 30, scale 0.86 -> 1 with a group opacity): at 9:16 frames 14 / 18 / 22 / 26 / 30 are 1.46 / 1.63 / 1.68 / 1.68 / 1.72 and at 4:5 frame 22 is 1.17, unchanged by this fix, because the block sits inside a transformed ancestor and the renderer then composites a whole group through that transform (a resample the DOM cannot avoid). Frame 31 onward is 0.28.

## 4. Regression
25 seeded-random other designs (+ the overlay `gradient-text-sweep` that shares the upstream component) at 16:9 and 9:16, two frames each, corrections off vs on in the same build: **0 designs worse by more than 0.05** (all equal; only the three designs above use the new code, `harness/q25-regress.mjs`). Designs sharing the compat path: `gradient-text-sweep` (overlay) 16:9 0.22 / 0.22, 9:16 0.30 / 0.26, unchanged (its block is already on whole pixels or inside the spring transform).
Checks: `npx eslint --quiet` on all changed src and test files clean; `npx vitest run src/features/personalization/shared/personalization/templates` 34 files, 892 passed, 6 skipped (new: `roundedCardCanvas.test.ts` 20 cases, `localSnap.test.ts` 13 cases for snap rules / premultiplied gradient / colour parsing, `webExportVariants.test.tsx` +1 masonry canvas case and the old masonry marker case adjusted); `npm run check:docs` up to date. Integrity pins re-pinned on purpose: `MasonryGallery.tsx`, `SocialReel.tsx`, `GradientTextSweep.tsx`.

## 5. Proposed matrix wording (NOT applied to `matrix-rows.json` or `TEMPLATE_VERIFICATION_MATRIX.md`)
- rve-masonry-gallery: "export draws the cards on one canvas: Chromium's snapped box plus an anti-aliased rounded mask (renderer `clip()` is aliased); worst of 6 frames 0.90 (16:9), 0.73 (9:16), 0.91 (1:1), 0.89 (4:5), 0.97 (4:3), 0.90 (21:9)". Residual cause: SVG picture raster.
- social-reel: "text and box edges snapped in the local space of the scaled stage, avatar gradient interpolated premultiplied; sweep frames 9:16 1.52 -> 0.91 (worst of 4: 0.99), 16:9 0.23, 1:1 0.40, 4:5 0.23, 4:3 0.30, 21:9 0.17. 9:16 over 8 frames worst 1.16 (frame 102); residual: edge rows of the progress bar / stage rows / card (no rule found) and glyph raster".
- scene-gradient-text-sweep: "cause: the renderer composites the clipped-text glyph layer at a fractional offset (resample); the block is put on whole pixels in the export; sweep frames 9:16 1.56 -> 0.54, 4:5 1.09 -> 0.58; entrance spring frames 14 to 30 at 9:16 (1.46 to 1.72) and 4:5 frame 22 (1.17) are NOT fixed (group composite through a transform)".

## 6. Not done / limits
- social-reel 9:16 frames 24 to 110 (list above) and the scene-gradient-text-sweep entrance spring remain above 1 %.
- The masonry canvas path ignores a scaled stage (falls back to the DOM cards) and does not scale the bitmap for a non-1 export scale; cards with anything outside the supported subset keep the old path. Pictures are drawn through `drawImage` (tainted cross-origin pictures fail like the renderer's own).
- Chromium only; 4 to 8 frames per design.

## 7. Probes added (`harness/`)
`q25-modes.mjs` (preview vs export for mode lists, `auto4` / `auto8` frame sampling, `RASTER=1`, `NOPIC=1`, `OUT=` dir keeps PNGs), `q25-calls.mjs` (every renderer canvas call with transform / canvas size / composite op), `q25-trace.mjs` (renderer `fillText` calls next to the DOM Range rect), `q25-regress.mjs` (seeded sample, off vs on). `audit.tsx` gained the page hooks `__masonryCanvas`, `__localSnap`, `__boxSnap`, `__premul`, `__pixAlign`, `__noFixtures`.
