# Slice final28: social-reel 9:16, scene-gradient-text-sweep entrance spring and masonry scaled stage; full-frame-range check

Base `bafa56e53`. Remotion stays 4.0.540. Real Chromium (port 5431), preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40, whole frame. All corrections are export-only; the preview markup is unchanged. Evidence: `evidence/final28/` (`fullrange-before.txt`, `fullrange-after.txt`: every frame value of every run; `regress-base.txt`, `regress-new.txt`).

## 1. social-reel 9:16: the rule was found (three rules, the first two are new)
1. **A browser rounds the offset of a transformed element to whole pixels.** The stage (`scale(1.776)`, `left: -1165.26`, `top: 0.789` at 9:16) is painted at `left = -1165`, `top = 1`; the renderer used the exact fractional value, so every glyph and box in the stage sat 0.27 px (x) and 0.2 px (y) off. A best-shift fit of preview against export (`harness/q28-shift.py`) gave dx 0.20 to 0.30 on EVERY text of the stage (and 0.00 at 4:5 where the stage left is the whole number -660): the "glyph raster" residual of final25 was this offset. `SocialReelDesign` now rounds the stage `left`/`top` (export only, `useWebExportCompat`). Frames 33 / 102 / 28: 1.08 / 0.91 / 1.05 -> 0.51 / 0.21 / 0.50. (A first try with the browser's 1/64 LayoutUnit grid instead of whole pixels changed nothing: it is the paint-offset rounding of a transform node, not LayoutUnit.)
2. **A pure translation does not start a snapping space.** The info card and every `FadeIn` is `translateY(fractional)` + opacity. The browser rounds the text top in the space ABOVE it (the 1.776x stage) with the layout position, then adds the translation. `localSnap.ts` took the translated node as the space and measured 0 (text 1.0 px off while the card slides in, frames 91 to 104). `isTranslateOnly` + `withoutTranslations`: translate-only ancestors are skipped as spaces and switched off while measuring. Entrance frames 91 to 104 of the card text: dy export-minus-preview -0.83 .. -2.0 px -> 0.00 for the rule alone (92 and 99 still showed -0.9 / -1.0 until rule 1 was in), and -0.09 .. +0.00 with both (frames 91 / 92 / 96 / 99 / 102: -0.01 / -0.09 / 0.00 / -0.04 / 0.00; `harness/q28-textsweep.mjs`).
3. The earlier probes (bar top 1832.64 vs 1832.17, edge rows 0 and 1919 of the frame, card edge rows) were all consequences of 1.

Before -> after, social-reel (every 3rd frame at 16:9, 9:16, 1:1; every 6th at 4:5, 4:3, 21:9), worst frame:
| ratio | before | after |
| --- | --- | --- |
| 16:9 | f102 0.31 | f102 0.30 |
| 9:16 | f99 1.20 | f30 0.51 |
| 1:1 | f102 0.56 | f102 0.54 |
| 4:5 | f102 0.45 | f144 0.20 |
| 4:3 | f102 0.42 | f102 0.41 |
| 21:9 | f102 0.24 | f102 0.23 |
No sampled frame of social-reel is above 0.54 at any ratio. The earlier 8-frame list (28, 47, 102) is now 0.50 / 0.51 / 0.21.

## 2. scene-gradient-text-sweep entrance spring: found and fixed
The renderer composites the clipped-text glyph layer with `drawImage(layer, x, y)` (see final25) and the group with another `drawImage`; any fractional offset resamples the layer. Three things were wrong while the spring moves (scale 0.86 -> 1, `translateY`):
1. The block was only aligned when its ancestors were the identity (final25). `alignClipTextBox` now accepts a uniform-scale chain: the box goes to the whole DEVICE pixel above its top / left (`floor`), and its top padding (and a negative bottom margin) / left padding grow by the same amount, so the layer is composited 1:1 and no glyph moves. At scale 1 it still moves the glyphs by the browser's own rounding.
2. The glyph rounding happens in the space of the transformed group (`glyphDy` from the untransformed rect), not in device space.
3. **The same paint-offset rounding as in 1 above**: a flex-centred group with a transform has its box snapped (`origin` rounded, far edge `round(origin + size)`) and `transform-origin` resolved against that box. `snapTransformedOrigin` (pixelAlign.ts, called from the upstream `GradientTextSweep.tsx` through a `groupRef`, export only) moves the group by `round(origin) - origin` and pins the origin to the centre of the snapped box; skipped for an identity matrix so the settled frames keep their previous result. This removed the remaining +-1 px vertical flips and the -0.3 px x offset (best-shift fit: dy +-1.0 / dx -0.3 -> 0 / 0).
Frames 14 / 18 / 22 / 26 / 30 at 9:16: 1.46 / 1.63 / 1.68 / 1.68 / 1.72 -> 0.10 / 0.23 / 0.45 / 0.42 / 0.60 (4:5 frame 22: 1.17 -> 0.32); settled frames 31 / 34 / 40 / 100: 0.28 / 0.34 / 0.37 / 0.24 (unchanged).

Worst frame over the design's own 110 frames (every 3rd at 16:9, 9:16, 1:1; every 6th at 4:5, 4:3, 21:9), before -> after:
| ratio | before | after |
| --- | --- | --- |
| 16:9 | f30 0.80 | f27 0.19 |
| 9:16 | f21 1.75 | f30 0.60 |
| 1:1 | f15 1.37 | f24 0.29 |
| 4:5 | f24 1.33 | f42 0.39 |
| 4:3 | f24 1.01 | f66 0.29 |
| 21:9 | f18 0.56 | f66 0.18 |
**Frames 111 to 260 are not this design**: the 110-frame scene has ended and the composition shows the standard headline overlay fading in over the footage at alpha 0.12 to 0.2 (`fillText` with `a = 0.12`; glyph interior 70 in the preview, 106 in the export). Whole-run worst: 16:9 f120 0.61, 9:16 f111 1.21 (frames 111, 120, 123, 126 are 1.21 / 1.11 / 1.01 / 1.12), 1:1 f126 0.81, 4:5 f120 0.86, 4:3 f126 0.81, 21:9 f120 0.49. It is not specific to this design: `scene-neon-sign` at 9:16 gives 1.11 (f111) and 1.00 (f115) with the same cause. **Not fixed**: the low-alpha text fade-in of the standard overlay headline at 9:16 (an overlay problem, outside the three designs).

## 3. rve-masonry-gallery: scaled stage and more content cases
`MasonryCardsCanvasExport.tsx`: the canvas now works in a scaled stage (`kx == ky`, any k): the bitmap holds device pixels (css size = bitmap / k, so the renderer composites it 1:1), card boxes are measured and snapped in the stage's LOCAL space, each layer is painted under `scale(k)` then the card scale, the mask is the same anti-aliased `fill()`; shadow offsets use `scale * k`. Only an unevenly scaled stage falls back. Measured with a temporary stage scale in `RveDesignStage` (hook removed again, not shipped), frames 12 / 19 / 26 at 16:9: stage x0.75: DOM path 0.45 / 0.62 / 0.56 -> canvas 0.34 / 0.56 / 0.52; 9:16 x0.5: 0.23 / 0.40 / 0.41 -> 0.21 / 0.34 / 0.30; x0.8333: 0.52 / 0.78 / 0.74 -> 0.35 / 0.52 / 0.49. Scale 1 unchanged.
New content cases (unit-tested in `roundedCardCanvas.test.ts`): `object-fit: none` and `scale-down` (the picture is clipped to its own whole-pixel box), `object-position` as `%` / `px` (cover accepts `%` only). The fall-back reason is now reported (`unpaintableProp`, optional `globalThis.__masonryUnsupported(reason)` hook used by `harness/q28-fallback.mjs`).
**What actually falls back in this design**: nothing. `q28-fallback.mjs` (SVG pictures, PNG pictures, no pictures x short / medium / long data, 16:9 and 9:16): 0 fallbacks. Still falling back (kept on purpose): `filter`, `transform`, `box-shadow`, `clip-path`, `mix-blend-mode`, `text-decoration`, borders, url / radial backgrounds, `object-position` in px on a cover picture, an unevenly scaled stage.
Worst frame over the whole run (every 3rd / every 6th), UNCHANGED because the default layout has no scaled stage: 16:9 f27 0.94, 9:16 f24 0.74, 1:1 f24 0.98, 4:5 f18 0.87, 4:3 f30 0.92, 21:9 f30 0.90. All below 1 %, but 1:1 (0.98) and 16:9 (0.94) have little margin. Floor: rasterised SVG picture glyph edges (final25), not card edges.

## 4. Regression
25 seeded-random other designs (+ the overlay `gradient-text-sweep`, which shares the upstream component) at 16:9 and 9:16, two frames each, base build vs new build (`harness/q28-regress.mjs`): 50 entries compared, **0 worse by more than 0.05**; the overlay `gradient-text-sweep` improved 0.22 / 0.22 -> 0.04 / 0.06 (16:9) and 0.30 / 0.26 -> 0.08 / 0.06 (9:16). Only these code paths changed (`localSnap.ts` is used by `SocialReelDesign` only; `pixelAlign.ts` by `GradientTextSweep.tsx` only).
Checks: `npx eslint --quiet` on all changed src and test files clean; `npx vitest run src/features/personalization/shared/personalization/templates` 34 files, 899 passed, 6 skipped (new cases: `isTranslateOnly`, `objectFitRect` none / scale-down / position, `parseObjectPosition`, `unpaintableProp`); `npm run check:docs` up to date. Integrity pin re-pinned on purpose: `gradient-text-sweep/GradientTextSweep.tsx` (`starfieldUpstreamIntegrity.test.tsx`).

## 5. A finding for other designs
The paint-offset rounding of a transformed element (rule 1) is generic: any adapter that places a scaled stage at a fractional `left` / `top` (the `DesignStage` / `RveDesignStage` family: `box.leftPx`, centred stages) has the same 0.2 to 0.3 px offset on all of its text and boxes at that ratio. Not applied to other designs in this slice (regression scope); it is the most likely remaining cause of the 0.5 to 1 % floors elsewhere.

## 6. Proposed matrix wording (NOT applied to `matrix-rows.json` or `TEMPLATE_VERIFICATION_MATRIX.md`)
- social-reel: "stage left/top rounded to whole pixels like a browser's paint offset of a transformed element; text snapped in the space above a pure translation; worst of every 3rd frame (every 6th at 4:5, 4:3, 21:9): 16:9 0.30, 9:16 0.51, 1:1 0.54, 4:5 0.20, 4:3 0.41, 21:9 0.23".
- scene-gradient-text-sweep: "entrance spring fixed (group box and transform-origin snapped, clipped-text block aligned under a scale); worst over the 110 design frames: 16:9 0.19, 9:16 0.60, 1:1 0.29, 4:5 0.39, 4:3 0.29, 21:9 0.18. 9:16 frames 111 to 126 (1.0 to 1.21) are the standard headline overlay fading in after the scene (same on scene-neon-sign), not the design".
- rve-masonry-gallery: "canvas cards also in a scaled stage (uniform scale) and for object-fit none / scale-down / object-position; no fallback in the default content; worst over the run 16:9 0.94, 9:16 0.74, 1:1 0.98, 4:5 0.87, 4:3 0.92, 21:9 0.90 (SVG picture raster)".

## 7. Not done
- 9:16 low-alpha headline overlay fade (frames 111 to 126 after any scene), see 2.
- Masonry text inside a scaled stage is drawn at the exact local position (no local text-top rounding); measured only through the stage-scale experiment, not in a real product layout (full-frame scenes are never scaled; the harness scale was temporary).
- Border / box-shadow / filter cards still fall back.
- Chromium only; every 3rd (every 6th) frame, not every frame.

## 8. Probes added (`harness/`)
`q28-fullrange.mjs` + `q28-runall.sh` (whole-duration sweep, worst frame), `q28-regress.mjs` (base vs new JSON compare), `q28-textsweep.mjs` (text shift next to the transform chain per frame), `q28-chain.mjs`, `q28-edge.mjs`, `q28-rows.mjs` (diff rows / bands + diff image), `q28-px.mjs`, `q28-shift.py` (best sub-pixel shift of export onto preview), `q28-fallback.mjs` (masonry fallback reasons). `audit.tsx` gained `__masonryUnsupported`.
