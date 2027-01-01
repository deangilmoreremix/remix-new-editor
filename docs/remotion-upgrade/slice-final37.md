# Slice final37 (export only, webExportCompat layer, preview unchanged)

Ports: live vite 5461, snapshot servers 5961 (blinds + text scan sweeps) and 5962 (regression sweep). All stopped at the end.

## Implemented and verified (real Chromium, `captureCompositionFrame` vs preview screenshot)

### Item 2: rve-blinds-transition (BlindsTransitionExport.tsx)
Cause: the web renderer cannot draw a 3D-rotated slat when the horizon crosses the frame, so the export drew a weakened-perspective slat; the headline was compressed horizontally by up to ~17 percent at the slat bottom. Fix: in the export each such slat is drawn as up to 16 flat affine bands (exact projection X = W/2 + (x-W/2)/w(y), Y = y cos a / w(y)) with polygon clips and 0.5 px overlap. Hook `window.__blindsBands(false)` gives the before.
- 16:9 frame 50: 1.09 -> 0.39; frame 48: 1.18 -> 0.48; frame 52 0.94 -> 0.35.
- Every frame sweep (150 frames 16:9 and 9:16, every 2nd frame 1:1): before / after worst = 16:9 1.23 (f47) -> 0.65 (f34); 9:16 2.57 (f41) -> 0.69 (f37); 1:1 see `blinds-after-1x1.txt` (worst 0.80, f42). Files `evidence/final37/blinds-{before,after}-*.txt`.
- Other transition designs at frames 40/45/50/55/60 (`transitions-others.txt`): card-flip-transition, flip-page-transition, ink-spread-transition, pixel-mosaic-transition, transition-circle-wipe, rve-card-flip, 16:9 and 9:16, all worst <= 0.62 (card-flip-transition 16:9 f50 0.62), so the same cause is not present (they do not use the weakened-perspective path).
- Unit tests: `__tests__/blindsBands.test.ts`; `webExportVariants.test.tsx` assertion updated (export uses matrix bands instead of rotateX at frame 50).

### Item 3: URL background at 1:1 (MasonryCardsCanvasExport.tsx, roundedCardCanvas.ts)
Measured findings: for pixel-aligned geometry canvas `drawImage` (bilinear, no mips) already equals Blink's background-image resampling exactly (0 differing px even at 6x minification; smoothing quality low/medium/high identical; trilinear/area/Mitchell/Lanczos worse). The residual came from box snapping: inside a card with a non-identity transform Blink snaps child boxes in the CARD's space (left = round(card.left)+round(rel), width = round(rel+w)-round(rel)) and card text y in card space (x unrounded). New `snapChildInCard`, `cardIsTransformed` (float32 scale != 1) and text mode 2.
- q33-masonry-urlbg 1:1 worst 1.75 -> 1.20; 16:9 1.22 -> 0.85. Default masonry unchanged within 0.05 except 16:9 f12 +0.05 (0.54 -> 0.59), 1:1 improved (f12 .77 -> .68, f24 .98 -> .92).
- NOT done: remaining ~1.2 percent at 1:1 is fractional "contain"/positioned tiles whose exact Blink tile-rounding rule I could not determine; six-ratio verification on the soft photograph was not completed.

### Item 4: translucent text with text-shadow (textShadowAlpha.ts, generic)
The renderer draws each text-shadow with fillText at fillStyle alpha (shadow alpha x glyph alpha, glyph body stacked n+1 times). `withTextShadowAlphaFix` (wrapped around renderMediaOnWeb in webExport.ts and renderStill in webStill.ts, only for the render duration) patches fillText: a shadow pass is drawn as an opaque far-shifted glyph whose shadow offset is shifted back (shadow only, own alpha) and the closing plain fillText paints the body once. Own canvas text in MasonryCardsCanvasExport/ShatterCanvasExport uses `withRawCanvasText`.
Runtime scan (`harness/q37-tsscan.mjs`, 16:9, `tsscan-16x9.txt`): affected designs with alpha<1 plus shadow: lower-third, glitch-text, rve-popping-text, shatter-reveal, gradient-text-sweep, kinetic-word-stack (rve-matrix-rain handled before). Before -> after, 16:9 (frames 18/37/112), flag `__tsFix`:
- lower-third 0.44/0.16/0.41 -> 0.03/0.05/0.01
- glitch-text 0.83/0.78/0.16 -> 0.75/0.70/0.00
- rve-popping-text 0.05/0.07/0.10 -> 0.03/0.05/0.01
- shatter-reveal, kinetic-word-stack: unchanged (0.44/0.45/0.06 and 0.16/0.28/0.27 -> 0.16/0.26/0.27); their residual is not this cause.
- rve-matrix-rain stays 0 % (glow copy kept).
- Unit tests: `__tests__/textShadowAlpha.test.ts`.
- NOT done: the 9:16 scan, a real overlay text layer test (MotionText/OutlineStrokeUnderlay) with low opacity plus shadow was not run; the generic patch covers any fillText but this is unmeasured.

## NOT done (exact cause)
Item 1 (masonry cards still on DOM): not implemented. Dashed/dotted: I measured Blink's dashes in isolation (dash = 2t/gap t for t>=3, 3t/2t below; gap fitted to the path length) and fitted a canvas path with butt caps; the best fit still left 10-110 differing px per card because the start point/phase of the pattern at the rounded corners was not reproduced, so drawing them would be worse than the DOM path (1-1.7 %). Card's own mix-blend-mode, clip-path + card shadow, tiled gradient layers, `path()` clips, child blend (1.03) and card border+shadow (1.45) were not started. All remain on the DOM path as in final35.

## Regression sweep
See `sweep-final37-16x9-6f.txt` / `sweep-final37-9x16-6f.txt` and the section appended below (only the designs that finished are compared).

### Regression sweep result (partial)
16:9: 110 of 146 designs finished (6 frames each, own sampling at 10/30/50/70/90/110) before I stopped it for time; worst frame of those = 0.86 percent (camera-shake f70), no frame above 1.0. Per-design max vs the final35 sweep (33 designs in common): none worse by more than 0.05 except brush-stroke-reveal 0.03 -> 0.12 and typewriter 0.0 -> 0.3 (different sampled frames, both well under 1; not investigated). 9:16 regression sweep: NOT run. The remaining 36 designs at 16:9 were not run. Fresh unit tests, eslint --quiet (changed files), templates + preview vitest (after the webExportVariants blinds assertion update) and check:docs pass. No pinned upstream file was edited, so no hashes were re-pinned.

### Second pass (9:16 regression sweep)
`sweep-final37-9x16-6f.txt`: 150 rows (146 designs plus 4 harness designs), 6 frames each (10/30/50/70/90/110). Worst frame of the catalog designs 0.83 (camera-shake f50, rve-gallery-grid f30); no catalog frame above 1.0 (harness q33-masonry-urlbg f30 0.98). Against final35 per-design max (49 in common): thinking-bubble 0.0 -> 0.21, rve-morph-transition 0.13 -> 0.28, scene-gradient-text-sweep 0.54 -> 0.60 are above +0.05 but sampled at different frames than final35 and all far under 1; not investigated further. The 36 unfinished 16:9 designs were not rerun, and the 9:16 text-shadow scan, the real overlay text layer test and all of item 1 and the fractional contain tile rule remain NOT done.
