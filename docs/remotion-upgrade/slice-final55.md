# Slice final55: main-picture masks, mask keyframes, richer charts

Branch `worktree-agent-final55`. Real Chromium, real exported MP4s (H.264, exact frame counts 45 / 60). Evidence: `docs/remotion-upgrade/evidence/final55/` (preview screenshot, still export, decoded MP4 frame per case; MP4 files deleted after measuring). Harness: `harness/final55-shapes.mjs`, `final55-compare.py`. Starts from slice-final45 / final51 (shapes, masks for video layers and Lottie clips, labelled charts).

## What is implemented (all new fields optional; saved projects load unchanged)

1. **Main picture / footage as a mask target.** `maskTarget: '__main__'` (`MASK_MAIN_TARGET`). `PersonalizationComposition` wraps the background (`renderBackground()`: picture, video, focus, cutout) in an `AbsoluteFill` with `clip-path: path(...)` only when a shape names it; otherwise the DOM is unchanged. Same clip builder as video layers (`maskClipPathFor`), so draw-in reveal and active window work too. Outside the cut-out the composition's dark base shows.
2. **Mask keyframes.** `maskPathAt` now applies the shape's keyframes (move `dx`/`dy`, `scale`, `rotation`) on top of its own rotation and motion path, with the same pivot as `ShapesLayer` (box centre stays on the shape's own x/y while it travels the path). Applies to all targets (main, video layer, Lottie). Keyframe opacity does not affect a mask (a clip path has no opacity).
3. **Charts.** `bar-chart` / `line-chart`:
   * values above 100: values clamp to 0..1e9; the axis is `niceScale` (1, 2, 5 x 10^k, about 4 steps; e.g. max 1250 gives 0 / 500 / 1000 / 1500; labels shorten to 12k / 2.5M). A chart whose values are all 0..100 keeps the old fixed 0 / 50 / 100 axis unless `autoScale: true`.
   * up to 24 categories (donut stays at 8). With more than 8, when the widest name would have to shrink below 60 % of its slot, every k-th label is drawn with k slots of room (k from `layoutText`-measured widths); labels are clamped inside the box. Value labels are thinned the same way. 8 or fewer: exactly the old fitting.
   * multiple series: `series` (up to 3 more, each name / values / optional colour, padded or cut to the category count) and `seriesName`; grouped bars, one line per series, legend (dot + name, wrapped into rows measured by `fitOneLine`, `showLegend: false` hides it). Axis covers every series. With grouped bars, numbers that do not fit their own bar even at 60 % size are left out (`valuesHidden`).
   * Defect found and fixed: with the axis on and no value labels the top tick label was cut at the box edge (half a line of room is now reserved; this also affects old charts that had axis without numbers).
4. **ShapesPanel (inspector):** mask select gains "The main picture or video"; chart values accept any size and up to 24 (8 for donut); "Fit the axis to the largest number"; name of the first series, add / edit / remove up to 3 more series (name, numbers, colour), "Show the legend"; hint that keyframes and motion path move the mask.
5. **Selection / collision geometry.** `shapeSweepBox` also sweeps keyframes (move, scale, tilt, with or without a motion path) frame by frame; the stage dotted box and `itemRect` (placement collision, align) use it. Mask shapes (`OverlayItem.mask`) are no longer fixed obstacles for text placement (they draw nothing; the masked clip itself still is one).

Files: `preview/shapes.ts`, `preview/shapeExtras.ts`, `preview/ShapesLayer.tsx`, `preview/PersonalizationComposition.tsx` (small), `preview/overlayItems.ts`, `preview/placement/buildInput.ts`, `guided/ShapesPanel.tsx`.

## Verification (what was run)

* Unit tests: `preview/__tests__/shapesFinal55Mask.test.ts` (main target, keyframe move / scale / rotate / with motion path, sweep box, mask not an obstacle), `shapesFinal55Charts.test.ts` (nice ticks, old axis kept, >8 categories at 3 aspects, thinning no overlap, grouped bars, multi-line, legend wrap, normalization, old charts get no new keys), `guided/__tests__/shapesFinal55Panel.test.tsx` (UI to saved patch). `shapesFinal51Panel` and `shapesPhase11` updated for the main option and the lifted 100 cap.
* Real Chromium at 16:9 (1920x1080), 9:16 (1080x1920), 1:1 (1080x1080): star mask over the main picture with reveal; keyframed + motion-path heart mask (frame 30: tilted ~30 deg, scaled, moved); a chart sheet (values to 1250 with `$`, 16 categories thinned to every 6th, 3-series line chart with legend); grouped 3-series bars with numbers and legend. Live Player screenshot and still export vs decoded frame of the real exported MP4. Mean absolute difference 1.2 to 2.1 of 255; pixels differing by more than 40 levels: masks 0.01 to 0.13 %, charts 0.1 to 1.5 % (codec edge noise on text). Full table in `evidence/final55/compare.json`. Visual inspection of the MP4 frames: masks clip as built, no label overlaps another or leaves the box.
* Not run: the full OverlayEditor click-through in a browser for the new panel controls (jsdom only).

## NOT done / limits

* The editor still stage does not clip the main picture (dashed outline only); Player and export do.
* Charts: no negative values; donut limited to 8 slices and one series; no stacked bars; thinning only above 8 categories (8 or fewer still shorten with an ellipsis); at most 4 series in total.
* Mask keyframe opacity is ignored; several masks on one target are united with the nonzero rule.
* Only Chromium.

## Matrix rows to add (matrix-rows.json untouched)

| id | name | files | tests | evidence | limitations |
|---|---|---|---|---|---|
| SHP-109 | Main picture / footage as a shape-mask target | shapes.ts, shapeExtras.ts, PersonalizationComposition.tsx, ShapesPanel.tsx | shapesFinal55Mask.test.ts, shapesFinal55Panel.test.tsx | evidence/final55/mainmask-*-mp4f30.png, compare.json | editor still stage does not clip |
| SHP-110 | Mask follows keyframes (move, scale, tilt) and motion path | shapeExtras.ts | shapesFinal55Mask.test.ts | maskkf-*-mp4f30.png | keyframe opacity ignored |
| SHP-111 | Charts: values beyond 100 with nice-tick auto axis | shapes.ts, shapeExtras.ts, ShapesLayer.tsx, ShapesPanel.tsx | shapesFinal55Charts.test.ts | chartsbig-*-mp4f40.png | no negatives |
| SHP-112 | Charts: up to 24 categories with measured label thinning | same | same | chartsbig-*-mp4f40.png | donut stays 8; thinning only above 8 |
| SHP-113 | Charts: multi-series (grouped bars, multi-line) with legend | same | same + shapesFinal55Panel.test.tsx | chartsgroup-*-mp4f40.png, chartsbig-*-mp4f40.png | 4 series max; grouped numbers dropped when too narrow |
| SHP-114 | Sweep box for keyframed shapes; mask shapes are no placement obstacle | shapeExtras.ts, overlayItems.ts, buildInput.ts | shapesFinal55Mask.test.ts | unit only | sampled 48 frames |
