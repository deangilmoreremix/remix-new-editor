# Slice final35: masonry card features on the canvas path, rotated stage snap, three unexplained residuals, 146-design re-sweep

Base `3b6b688a7` (Remotion stays 4.0.540). Real Chromium (port 5452), preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40, whole frame (the metric of final25 to final33). Every change is export-only (`useWebExportCompat`); the preview markup is unchanged. Evidence: `evidence/final35/`.

## 1. Masonry canvas cards: what is drawn now (`MasonryCardsCanvasExport.tsx`, pure helpers in `richCardCanvas.ts`)
Real-layout method of final33: harness-only overlay designs (`harness/q35-designs.tsx`) built from the product's own `MasonryGallery` + `RveDesignStage`, placed as an on-screen design layer at scale 0.8 through the real composition, Player and `captureCompositionFrame`; frames 15, 21, 30 and settled 60 at the six ratios. **before** = the final33 rule (hook `setMasonryFinal35Enabled(false)` sends each of these features to the DOM path again, so before and after are one build), **after** = canvas path.

| feature (what is drawn) | 16:9 | 9:16 | 1:1 | 4:5 | 4:3 | 21:9 |
|---|---|---|---|---|---|---|
| inset box-shadow (child, + inset on a bordered child) | 3.09 -> 0.67 | 2.97 -> 0.62 | 3.92 -> 1.09 | 3.85 -> 1.05 | 3.53 -> 1.01 | 2.75 -> 0.69 |
| clip-path polygon / circle / inset round (children) | 1.12 -> 0.51 | 0.90 -> 0.63 | 1.01 -> 0.65 | 1.36 -> 0.75 | 1.05 -> 0.54 | 1.15 -> 0.57 |
| several background layers (gradient + url on the card, url + gradient on a child) | 39.58 -> 0.55 | 39.00 -> 0.48 | 37.24 -> 0.66 | 38.54 -> 0.77 | 38.59 -> 0.56 | 40.21 -> 0.53 |
| blur / drop-shadow filter on the CARD itself | 1.16 -> 0.34 | 1.03 -> 0.23 | 1.64 -> 0.64 | 1.55 -> 0.56 | 1.49 -> 0.65 | 0.95 -> 0.40 |
| mix-blend-mode multiply / screen / overlay (children) | 0.82 -> 0.51 | 0.86 -> 0.48 | 1.26 -> 1.03 | 1.35 -> 1.00 | 1.06 -> 0.88 | 0.64 -> 0.58 |
| card-level border + outer shadow + inset shadow (style rule on the card) | 1.14 -> 0.92 | 1.15 -> 0.70 | 1.60 -> 1.45 | 1.40 -> 1.30 | 1.47 -> 1.24 | 0.81 -> 0.94 |
| all together (clip on card, drop-shadow on the card, inset, blend, 2 backgrounds) | 35.72 -> 0.28 | 35.37 -> 0.22 | 34.44 -> 0.28 | 35.05 -> 0.36 | 35.18 -> 0.25 | 36.06 -> 0.29 |
| soft photo-like url() background (control, unchanged path) | 0.28 | 0.32 | 0.48 | 0.37 | 0.38 | 0.27 |

Worst frame % of the whole frame (`evidence/final35/variants-0.8.txt`, table `variants-0.8-table.txt`, `harness/q35-runall.sh` / `q35-summarize.py`). Fallback reports 172 -> 24 (the 24 are the dashed case). The multi-background "before" is large because the DOM fallback of url() backgrounds is far off (final33). Notes: the card-level row exercises the card element's own border + shadow (final33 only had them as unit-level code; the product adapter never sets them, so the harness applies them with a `<style>` rule on the card, identical in preview and export); its "before" is also the DOM path because the case includes an inset shadow. 21:9 of that row is 0.81 -> 0.94 (worse by 0.13, still below 1.0). Blend at 1:1 and 4:5 sits at 1.03 / 1.00 (weakest). Frames above 1.0 after: inset 1:1 1.09, 4:5 1.05, 4:3 1.01; blend 1:1 1.03; cardborder 1:1 1.45, 4:5 1.30, 4:3 1.24.

How: an inset shadow is the shadow of everything OUTSIDE the padding box shrunk by the spread (drawn from far outside the bitmap, brought back with the canvas shadow offset, clipped to the padding box with the border's inner radii); a `clip-path` basic shape (`polygon`, `inset(... round)`, `circle`, `ellipse`, border-box reference) is a destination-in mask (a path fill is anti-aliased where `ctx.clip()` is not); an element with filter / clip-path / blend mode is painted as a group on its own bitmap then filtered, clipped, composited with `globalCompositeOperation` in the CSS order; background layers are listed topmost first and painted last to first (gradient layers only when they fill the area); the card's own blur / drop-shadow runs on the composited layer plus its box-shadow (the filter is not cut by the card mask); the card's own clip-path is a second mask.

### Still on the DOM path (kept on purpose)
- **dashed / dotted / double / groove borders** (`border (style / colour)`): Blink fits the dash count to each side and starts dashes at the corners; canvas `setLineDash` cannot be matched without reimplementing that. Not attempted. Measured as DOM path (`dashed` variant, same before and after): 1.11 / 1.05 / 1.59 / 1.68 / 1.41 / 0.89 % (16:9 .. 21:9, worst frame), i.e. above 1.0 at four ratios.
- `mix-blend-mode` on the CARD itself (it blends with the scene behind, which is not on this canvas), `clip-path` with `path()` / `url()` / `margin-box`, clip-path together with a box-shadow on the card, `url(#id)` filters, tiled / offset gradient layers among several layers, `background-clip: text`, mixed `background-clip` / `-origin` lists, transform on a child, text-decoration, radial / conic gradients, `background-repeat: space / round`.
- **1:1 url() background residual (1.75 %)**: investigated, NOT fixed. The diff image shows thin 1 px lines along the hard checker edges (resampling), not a displaced picture; a soft picture is at 0.27 to 0.48 % at all six ratios. Tried: tile edges rounded to whole device pixels (worse, 1.75 -> 2.34 at 1:1 and 1.20 -> 1.80 at 16:9), smoothing quality low / medium (unchanged), smoothing off (2.52); final33 had tried whole local pixels (1.74). Numbers in `evidence/final35/urlbg-1x1-residual.txt`; none of it is in the code.
- Chromium only; frames 15 / 21 / 30 / 60 (final33 used 8 frames), stage scale 0.8 only.

### Regression: default masonry layout
`rve-masonry-gallery` as a scene, frames 0 to 108 step 12 at the six ratios, final33 rule vs now: identical to the hundredth at every frame (worst 16:9 f24 0.84, 9:16 0.74, 1:1 0.98, 4:5 0.82, 4:3 0.90, 21:9 0.88; `masonry-default-before-after.txt`).

## 2. Rotated stage transforms (`snapStageTransforms`, `pixelAlign.ts`)
`snapStageTransforms` skipped every rotated / skewed element; the browser rounds the paint offset of any transformed box, rotation included. New mode `rotated` (`off` | `all` default | `wide`, hook `setRotatedStageSnapMode`; a mirrored matrix and a 3D matrix are never touched). Probe (`harness/q35-rot.mjs`, 16:9, 3 frames x 146 designs): the HTML elements with a rotation and a fractional offset are `rve-polaroid-frame` (y 229.5 -> rounds) and the shatter-reveal pieces; thinking-bubble / wave-hello are SVG (not handled).
Measured off vs all vs wide, 7 frames: **rve-polaroid-frame 16:9 0.36 -> 0.18, 9:16 0.36 -> 0.17** (text region 2033 px -> 249 px); `wide` gives no gain. Unchanged (identical numbers off vs all, both ratios, 5 frames): shatter-reveal (own canvas), community-chat, rve-countdown-intro, rve-geometric-patterns, rve-photo-stack, camera-shake, rve-blinds-transition, card-flip-transition, flip-page-transition, rve-card-flip, thinking-bubble, wave-hello (`rot-others-off-vs-all.txt`). Nothing got worse, so `all` is the default. Tests: `localSnap.test.ts` (+3).

## 3. Causes of the three unexplained residuals
- **rve-matrix-rain (0.96 -> 0.00 at 16:9, 9:16 and 4:5 / 4:3 / 21:9, every frame)**. Cause (measured: glyph rim pixels, preview glow 33 levels vs export 10 at 2 px from the glyph): Chromium paints a `text-shadow` at the shadow colour's own alpha; the web renderer draws the shadow with the glyph's alpha (the drop colour is `rgba(255,255,255, 1 - y/height * 0.6)`), so the glow came out at about the glyph alpha (0.4 to 1.0) of what it should be, and the glyph body was whiter. Fix: `exportGlowCopy` (an edited-upstream prop with a false default, `MatrixRain.tsx`, pin updated on purpose): per drop an opaque glow glyph placed 3000 px to the left whose shadow is shifted 3000 px back, under the plain glyph without shadow. The same alpha product affects any design with a translucent text colour plus a text-shadow; this is the only one fixed here.
- **rve-title-split (0.81 -> 0.22 at 16:9, 0.13 at 9:16)**. Cause: the outlined top line (`translateY(0.0006px)` of a settled spring, inside the scaled stage) was exactly 1 px higher in the export (a 1 px shift of the export image drops the difference 3.42 M -> 0.21 M); a browser rounds the text top to a whole pixel of the stage's local space, the renderer does not. Fix: `useExportStageSnap` now also runs `applyExportLocalSnap` (the rule social-reel used since final25) for a list of stages (below).
- **camera-shake (0.84 -> 0.37 at 16:9)** has the same 1 px text shift (text region 1508 px -> 0); but the rule made 21:9 worse (0.75 -> 4.3, `evidence/final35/stagetext-on-all-21x9.txt`), so camera-shake is NOT in the list: left at 0.92 / 0.82 (16:9 / 9:16 worst frame f37). Its 21:9 frame 37 is 1.05 (below).

### Which stages get the text rule (measured one switch in one build)
Switched on for every stage first: brito-promo 0.5 -> 3.9, brito-lower-thirds / -captioned-short +0.2, rve-area-chart / rve-line-chart +0.54, rve-pie / donut +0.1, rve-countdown-timer 21:9 0.2 -> 2.0, camera-shake 21:9 +3.9, rve-progress-bars 9:16 +0.3, rve-animated-list +0.09. So the rule is applied to a list, `STAGE_TEXT_SNAP_DESIGNS` (18 designs; chosen as: better with the rule by >= 0.05 at some ratio of 4:5 / 4:3 / 21:9 / 16:9 / 9:16 and never worse by more than 0.05; `evidence/final35/stagetext-on-all-*.txt` vs `stagetext-off-*-candidates.txt`): animated-headline, brush-stroke-reveal, chapter-title, community-chat, logo-blur-reveal, rve-bounce-text, rve-floating-bubble-text, rve-logo-fade-reveal, rve-logo-scale-rotate, rve-popping-text, rve-progress-steps (4:5 -0.56 .. 4:3 -0.65), rve-rotating-carousel, rve-sound-wave, rve-title-split, rve-zoom-through, scene-kinetic-word-stack, scramble-text, wave-text. Hook `setStageTextSnapMode('off' | 'listed' | 'all')`. Tests: `stageTextSnap.test.tsx` (5), `matrixRainGlow.test.tsx` (5).

## 4. Re-sweep, final code (6 frames per design at 12.5 / 25 / 37.5 / 62.5 / 75 / 87.5 % of the duration: the four of final22 / final31 plus two new)
| ratio | designs | worst frame | frames >= 1.0 | worse than final22 / final31 by > 0.05 | better by > 0.05 |
|---|---|---|---|---|---|
| 4:5 | 146 | rve-donut-chart f56 0.88 | 0 | 1 (rve-masonry-gallery f93 0.47 -> 0.54: identical on the base commit, from final25) | 48 |
| 4:3 | 146 | rve-progress-bars f93 0.96 | 0 | 0 | 60 |
| 21:9 | 146 | **camera-shake f37 1.05** | 1 | 0 | 49 |
| 16:9 spot (every 3rd design) | 49 | rve-progress-bars f93 0.72 | 0 | 0 | 5 |
| 9:16 spot | 49 | scene-rve-cinematic-title f156 0.54 | 0 | 0 | 14 |
584 frames compared with final22 per full ratio (196 with final31 for the spots); the two extra frames per design are only checked against 1.0. Gains: social-reel 21:9 24.0 -> 0.02..0.14 (earlier slices), rve-matrix-rain 0.6 to 0.97 -> 0, rve-title-split 1.06 -> 0.21, scene-gradient-text-sweep 1.05 / 1.09 -> 0.13 / 0.18 (4:5), rve-progress-steps / -bars ~0.6 -> 0.05 / 0.32. The only frame at or above 1.0 is camera-shake 21:9 frame 37 (1.05; frames 19 / 56 are 0.33 / 0.75 as before; same 1 px text shift as above, no safe fix found).
Outside the 6-frame sampling, found while measuring rotated transforms (5 frames, 16:9 / 9:16): **rve-blinds-transition frame 50 is 1.09 % (16:9) and 1.80 % (9:16)**; its other frames are 0.2 to 0.6. It is the mid-rotation of the 3D blinds carrying the headline (diff image: double headline); not investigated further, not fixed.
Files: `sweep-final-{4x5,4x3,21x9,16x9,9x16}-6f.txt`, `harness/q35-regress.py` (comparison). One worker crashed (out of memory) in an earlier pass; the final pass has every design at every ratio.

## Checks
`npx eslint --quiet` on all changed src files clean; `npx vitest run .../templates` 38 files, 959 passed, 6 skipped; `.../preview` 117 files, 1281 passed; `npm run check:docs` up to date. Tests added: `richCardCanvas.test.ts` (38 total, +10: clip-path parse, layers, inset hole, blend, final35 rule), `localSnap.test.ts` (+3), `stageTextSnap.test.tsx`, `matrixRainGlow.test.tsx`; the pin of `rve-matrix-rain/MatrixRain.tsx` was updated on purpose.

## NOT done
- Dashed / dotted borders, card-level blend mode, tiled gradient layers (see the list above); the 1:1 url() residual; rve-blinds-transition frame 50; camera-shake 21:9 frame 37.
- The text-shadow alpha product (matrix-rain cause) is fixed for that design only; other designs with translucent text and a shadow were not searched for.
- The text rule is a per-design list (18), not general; designs outside the list were not individually re-measured with it (only the candidates in the evidence).
- Sweeps use 6 frames per design (not every frame), Chromium only.

## Probes added (`harness/`)
`q35-designs.tsx` (harness designs), `q35-cmp.mjs` (per frame list; flags `old35`, `rot=`, `stagetext`, `nostage`, `INIT=` script), `q35-runall.sh`, `q35-summarize.py`, `q35-regress.py`, `q35-rot.mjs`, `q35-tsprobe.mjs`; `tplfix-compare.mjs` gained `PRE_EVAL`.
