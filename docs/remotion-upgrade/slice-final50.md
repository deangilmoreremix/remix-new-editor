# Slice final50 (export only): dotted borders, card border + shadow pictures, camera-shake 21:9, justified gradient text

Port 5521, private vite cache (deleted afterwards), real Chromium, preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB diff > 40 over the whole frame (`q35-cmp.mjs`). Remotion unchanged. Evidence: `evidence/final50/`.

## 1. Dotted borders (`dashedBorderCanvas.ts`, `q50-dots.mjs`, `q50-dotcmp.mjs`)
Rule found by brute force against canvas: the dot count is the closed `selectBestDashGap` fit on the INTEGER length `floor(Skia length)` (dash = gap = border width); the pitch is `floor(L)/N - 0.01` (Blink's `kEpsilon`; the earlier "floor(L)-1" was 0.01 x ~100 dots). On a square box the bottom and left sides are drawn in reading order, so the epsilon accumulates from the other corner. Centre line inset = floor(bw/2).
Result (72 rounded dotted boxes, widths 4/5/6, `dotted-sweep-after.txt`): bw 4/6 0-10 px per box (before mean 706, worst 1692+); bw 5 about 100 px (top row of each dot differs by 14 levels); bw 8-12 2-10 px; square dotted bw >= 4 40-116 px (before about 1040).
Not exact: dotted <= 3 px on a square box (Blink pixel-snaps those dashes with a length-dependent phase, no rule found) and fractional box sizes (0.67 px offset).

## 2. Cards with border + shadow (`MasonryCardsCanvasExport.tsx`, `roundedCardCanvas.ts`)
Two causes. (a) For `object-fit: cover` Blink draws the WHOLE scaled picture as the replaced content rect (LayoutUnits, snapped like a box), full source, clipped by the box; the export drew a source window into the float box, which put seams 1 px off at every checker cell edge (4053 interior px at 1:1). Now `cover` pictures are drawn that way (`setMasonryImgCoverMode`, default `blink`). (b) The rects read back from the DOM carry float noise (389.49997 for 389.5) which turned half-pixel ties the wrong way; `snapBox` / `snapChildInCard` now round in 1/64 px (`q64`, `setLayoutUnitSnapEnabled`). Also, a picture is now snapped in the card's space like any other box (`setMasonryImgStageSnap(false)` default; per-axis hook `setMasonryImgSnapMode`).
`q33-masonry-cardbs`, frames 21/30/60: 1:1 1.26 -> 0.70, 4:5 1.29 -> 0.68, 4:3 1.09 -> 0.52. Other card variants (dash, clip, blend, border) improve too (`cards-cover-blink.txt`). Masonry gate (`masonry-gate.txt`): 16:9 0.91, 9:16 0.66, 1:1 0.95, 4:5 0.85, 4:3 0.90, 21:9 0.93 (all <= 1.00).

## 3. url() background at 1:1 - NOT fixed
`q33-masonry-urlbg` 1:1 is still 1.14 (frames 12/21/30/60: 0.62/0.96/1.11/1.14). The cause is unchanged from final39: card-level `cover` tiles and contain tiles whose box edge rounds up; Chromium places that tile about half a pixel off every integer/float combination tried (final39 brute force). Not reproducible with the rules known.

## 4. camera-shake at 21:9 (`pixelAlign.ts`, `snapTransformedOrigin` mode `space`, `underRigidSpace`)
The diff was not text (1448 of 30734 px): it was the headline box's top and bottom border edges. Blink snaps a transformed box in the nearest rotated ancestor's space (layout 123.953, 390.703, 2272.094 x 218.594 -> 124, 391, 2272 x 219); the export used the exact box. Boxes under a rigid rotated layer (and no other transformed ancestor with translation/scale) are now snapped in that space.
camera-shake 21:9 frames 37-40: 1.05/1.08/1.09/1.13 -> 0.57/0.61/0.62/0.68; frames 30..106 worst 1.14 -> 0.71. Other ratios (`camera-shake-ratios.txt`): 16:9 0.96 -> 0.89, 9:16 0.98 -> 0.69, 1:1 0.96 -> 0.36, 4:5 and 4:3 about 0.8-0.9 -> <= 0.3 (sampled frames 38/42/50/60/74). Regression: the 21:9 scan of all 161 designs/harness variants (`scan-21x9-space-snap-moves.txt`) shows the rule moves boxes in camera-shake ONLY (moves=0 everywhere else), so no other design can change.

## 5. Justified gradient text at 9:16 (`PersonalizationComposition.tsx`)
`@remotion/web-renderer` `findWords` wraps each segment in a span and measures it; for a "," that ends a justified block row, Chromium measures that span about 4.4 css px off. Gradient + justify + 9:16 only. Fix: justified gradient text (not mixed) draws each word as an inline-block box (the word-box path already used for stroke), which measures correctly. `j-grad-single`, `j-grad0`, `j-ps-grad` at 9:16: 324 -> 0 hot px. Six-ratio text check (`jgrad-six-ratios.txt`): 0 failures except 9:16 `j-ps-outline` 64 (known outline sliver) and 21:9 `j-he` 271 (Hebrew justified, not gradient, not baseline-verified). Exact Blink reason why wrapping shifts the comma was not isolated.

## Tests
`dashedBorderCanvas.test.ts` (15), `localSnap.test.ts` (26), `roundedCardCanvas.test.ts` (27), `preview/__tests__/final50.test.tsx` (2).

## NOT done
Item 3 above; dotted <= 3 px on square boxes; fractional dotted sizes; bw 5 dot top row; full 146-design 21:9 sweep was replaced by the moves scan (only camera-shake changes). Chromium only.
