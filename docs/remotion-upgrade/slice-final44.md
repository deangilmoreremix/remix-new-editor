# Slice final43 (export only): tiled gradient rule found, card border partly, other Blink-rule items measured

Port 5491, real Chromium, preview vs `captureCompositionFrame`, whole-frame mismatch (summed RGB diff > 40), layer scale 0.8, frames 12/21/30/60. Evidence: `evidence/final43/`. Harness: `q43-*.mjs`, hooks `setMasonryTileTextureMode`, `setMasonryCardPaddingClip`, `setMasonryCardShadowAaCut` (flags `tt=`, `pc=`, `sa=` of `q35-cmp.mjs`).

## 2. Tiled hard-edge gradients: DONE (rule found, 0 differing pixels standalone)
Standalone (`q43-tile.mjs`, `q43-pix*.mjs`): Chromium renders a repeating gradient tile ONCE into a bitmap of the tile's device size rounded UP (ceil of tile x scale), gradient sampled at pixel centres with Blink's single-precision `EndPointsFromAngle` endpoints, and stretches that bitmap to the exact pitch with BILINEAR filtering. Per-tile `clip()` fills blended at fractional tile edges and decided the exact ties of 45 degree hard stops per tile instead of once. Reproduced with a canvas pattern (`drawTiledTexture`, `blinkGradientLine`): 0 differing pixels for tile 20/24/25/30 at scale 1, 0.9, 0.8 (6 cases; before up to 6800 of 30000). Real layout, variant `tile`, worst frame %, old -> new: 16:9 1.65 -> 0.45, 9:16 1.50 -> 0.52, 1:1 2.18 -> 0.97, 4:5 1.70 -> 0.79, 4:3 2.01 -> 0.82, 21:9 1.67 -> 0.46 (`tile-b.txt`). Test: `blinkGradientLine.test.ts`.

## 1. Card border + shadow: PARTLY (1:1, 4:5, 4:3 still above 1.0)
Worst frame, before -> after (`cardbs-six.txt`): 16:9 0.71 -> 0.64, 9:16 0.62 -> 0.55, 1:1 1.33 -> 1.26, 4:5 1.33 -> 1.29, 4:3 1.13 -> 1.09, 21:9 0.68 -> 0.59. The plain variant is 0.26 there, so the remainder is the border, not the test picture. Done: (a) children of an `overflow: hidden` card with a border are clipped to the PADDING box with an anti-aliased mask (standalone 53628 -> 24311 differing px over 48 cases; Chromium's inner edge pixel is image x (1-c)^2, yellow x c(1-image), measured); (b) the card shadow is cut out with an AA fill instead of a hard canvas clip; (c) the card's gradient is laid out on the padding box and repeats under the border. NOT found: what Chromium shows in the border's anti-aliased edge pixels under a gradient background (fit says a darker pixel than any bg model: shrink-background by 0.5 to 2 px, clamp, repeat and none were all tried, `q43-card*.mjs`); the standalone cases at scale 0.9 / 1.05 still miss on the whole perimeter.

## 3. Dotted borders: NOT fixed (measured facts)
Dot count equals ours in 24 of 24 cases and the DOM pitch is a constant 0.0096 to 0.0114 px below the closed-fit pitch for bw 4 and 6 (`q43-pitch2.mjs`); floor(Blink length) is exactly floor(Skia length) - 1 in 7 of 7 cases (pitch agrees to 0.003). Using `floor(L) - 1` alone made the sweep worse (mean 706 -> 821 px, worst 1692 -> 3837) because the gap fit then picks one dot fewer than Chromium (it keeps N = 122 where the closed fit gives 121), so Blink's selection or its target gap differs for dotted and the start phase is also off (left side 1.5 px). Reverted. Rule for N and start phase not found.

## 4. Card's own mix-blend-mode: needs no canvas
The DOM fallback (the whole gallery stays on the DOM path when a card has a blend mode) measured on variant `cardblend` (alternating multiply / screen plus a shadow): 16:9 0.30, 9:16 0.35, 1:1 0.53, 4:5 0.66, 4:3 0.48, 21:9 0.29 (`cardblend-six.txt`). All below 1.0, so a blended canvas per mode was not built.

## 5. url() background checker 1:1 (1.14): NOT fixed
The tile-rule research of final39 stands (box edge rounding up); the gradient finding above (bitmap of ceil device size, bilinear) was not carried over to image tiles in the time left.

## 6. camera-shake 21:9: NOT fixed
Frame 40 is 1.13, f37 1.05. The diff is not only text: the headline's bordered box, the speed-line rays (rotated) and the text outline all show; text is 1448 of 30734 px, so even a perfect text rule would leave about 1.07. The stage text rule (`stagetext`) at 21:9 gives 4.9. The text sits inside a scale(1.045) div under a rotated shake layer (matrix 0.999996, -0.002668, 6.127, -1.572). No rule tried, no 146-design sweep run.

## Regression and checks
Default masonry gate (`q42-masonry-gate.sh`) after item 2: 16:9 0.94, 9:16 0.74, 1:1 0.98, 4:5 0.89, 4:3 1.00, 21:9 0.94 (identical to before; 4:3 was 1.00 before). Item 1 changes were not re-gated at the end (cards in the default scene have no border). vitest templates + preview: 161 files, 2281 passed; eslint --quiet clean on the changed files; `npm run check:docs` up to date. No upstream pinned file changed, no re-pin needed.
