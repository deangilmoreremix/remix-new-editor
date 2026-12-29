# Slice final53 (export only): dotted borders closed on square boxes, url() background measurement

Port 5531, private vite cache (deleted afterwards), real Chromium (`/opt/pw-browsers/chromium`), DOM screenshot vs canvas, mismatch = summed RGB diff > 40. Remotion unchanged. Evidence: `evidence/final53/`.

## 1. Thin dotted borders (<= 3 px) on square boxes: DONE, exact (`dashedBorderCanvas.ts`, `thinDashStarts`)
Measured with `harness/q53-int.mjs`, `q53-thinrule.mjs`, `q53-sides.mjs`. Blink fits the dash count N like a dashed side (open path `selectBestDashGap`, dash = gap = width), but the dashes are pixel-snapped on a grid of EXACTLY 2 x width: first dash at 0, last at `length - width`, and the remainder `R = (length - width) - (N - 1) x 2 x width` moves the first interior dash one pixel (R > 0: +1, R < 0: -1). At `R = -width` with width 3, both ends carry one extra dash (starts 1 and `length - width - 1`). All four sides use the same rule in reading order. Rule vs Chromium: 1170 side lengths (30..420, widths 1/2/3), 0 mismatches; 120 random boxes x 4 sides, 120/120.
The canvas draws each dash as whole-pixel rows (the mitre between two sides is a pixel staircase, the diagonal pixel belongs to both sides), not a stroked polygon-masked line.
Result (60 random square boxes, widths 1-3, `thin-sweep-before/after.txt`): mean differing px 348 (worst 1248) -> 0 (worst 0). 12 fixed cases (1-3 px, four sizes): 5242 total -> 0.
Rounded thin dotted (36 boxes): mean 12, worst 34 (unchanged; Skia anti-aliases those dashes).

## 2. Round dots on square boxes (bw >= 4)
The browser does not trim round dots to the mitre polygons, and the corner dot is drawn by both sides (its edge coverage doubles). The canvas masked the dots with anti-aliased mitre polygons, which cut the corner dot diagonally. Dots are no longer masked. Square dotted 4/5/6 px, integer sizes: 40-116 px -> 0 (fractional sweep below).

## 3. Fractional sizes (`harness/q53-frac.mjs`, `dotted-fractional-sweep.txt`)
Blink snaps the border box to whole pixels (`round(left + width) - round(left)`) before it paints a dashed / dotted border. Drawn on the snapped box the canvas agrees; on the raw fractional box it does not (mean 839 px, worst 2037). `MasonryCardsCanvasExport` already passes the snapped box (`relBox`/`snapBox`), so the pipeline was fine; the "0.67 px offset" of final50 came from a harness that passed the raw box. 48 random boxes (fractional w/h, radius 0/10/24, widths 1-6) drawn on the snapped box: square boxes 0 px for every width; rounded bw1-4/6: mean 2-14 px; rounded bw5: mean 59 (below). Total mean 8 px, worst 72 (before the dots change: 24 / 90).

## NOT done: bw 5 top row
Odd widths on rounded boxes still differ in the outermost row (and column) of each dot (about 14 levels, 52 + 32 + 31 px per 300x200 box; the bottom row is exact). Measured: Skia's round-cap dot from the canvas stroke is a little asymmetric in its anti-aliasing (its first row is lighter than the mirrored last row); the browser's dot is not. `fillRect`-based dots, `arc` with every start angle / direction, `ellipse` and `roundRect` (best, halves the error of one dot, still not exact) were tried (`q53-dot2.mjs` style search, not kept). 72-box sweep (`dotted-72-sweep.txt`): bw 4/6 mean 1.6 px, bw 5 mean 95 px, unchanged from final50. The whole-frame effect is about 0.005 %.

## 4. url() background at 1:1 (q33-masonry-urlbg): NOT fixed, cause measured
Worst frame still 1.14 % (layer scale 0.8; 0.82 % at scale 1). Experiments (card-level `cover` tile, 1:1, frames 21/30/60, `INIT`-injected options, since reverted): `imageSmoothingQuality` low/medium/high no change; tile size rounded / ceil / floor and position rounded / floored all WORSE (1.34-1.62). What the measurements show:
- Standalone Chromium page (`harness/q53-samp.mjs`, `q53-fit.mjs`): `url() 50% 50% / cover no-repeat` on integer boxes whose tile is an UPSCALE (294x389 -> tile 518.67x389, 294x432, 200x150, 300x300) is reproduced with 0 differing pixels by `drawImage(img, floatX, floatY, floatW, floatH)` at every smoothing quality. So the card-level rule itself is right when the card is painted unscaled.
- A box whose tile is a DOWNSCALE (233x171 -> tile 233x174.75, scale 0.485) differs in 1402 px, only on the seam rows of the picture (x is exact). An exhaustive 4-parameter search (X, Y at 1/8 px, tile w / h at 1/4 px, +-1 px) cannot get below 1180; mip-chain emulations (box-reduced picture, then bilinear) give 1173. So Blink's vertical mapping there is not an affine `drawImage` of the picture: it is a different resampler (decoded / mipmapped scaling), not a tile placement rule. The inner `contain` tiles of the urlbg design are downscales (480x360 -> 136x102), which is the remaining column/edge residue in the diff.
- In the 1:1 design the dominant diff at scale 0.8 is card EDGE columns and rows (6 cards x 2 edges, whole height): the card edge pixel has coverage .355 in the preview and .59 in the export, while the plain card has .74 / .59. So with an image background Blink places the card edge differently from a solid card at a non-unit layer scale, and the export treats both alike; that edge is about half of the 13 287 differing px (the seam rows and the contain tile are the rest). Not reproduced.

## Regression gate (`masonry-gate.txt`)
Default masonry scene, worst frame (`harness/q42-masonry-gate.sh`): 16:9 0.91, 9:16 0.66, 1:1 0.95, 4:5 0.85, 4:3 0.90, 21:9 0.93 (all <= 1.00). cardbs 1:1 0.70, 4:5 0.68, 4:3 0.52 (unchanged); dash 1:1 0.52, 4:5 0.37, 4:3 0.35 (`cards-after.txt`).

## Tests
`dashedBorderCanvas.test.ts` (17, +2 for `thinDashStarts`). eslint --quiet clean on the changed files; vitest templates + preview folders and `check:docs` (up to date) pass.
