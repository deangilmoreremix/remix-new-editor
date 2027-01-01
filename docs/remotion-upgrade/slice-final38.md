# Slice final38: masonry canvas cards: dashed / dotted borders (Blink's rule measured), clip-path and path(), tiled and layered gradients, child blend modes, local card-space box snapping

Real Chromium (Chrome for Testing, port 5471). Remotion stays 4.0.540. Preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40, whole frame (the metric of final25 to final33), layer scale 0.8, frames 12, 15, 18, 21, 24, 27, 30 and settled 60, six aspect ratios. Evidence: `evidence/final38/` (`variants-new.md`, `new-run.txt`, `box-run.txt`, `box2-run.txt`, `tile-before.txt`, `sweep-*-summary.json`). Harness: `harness/q38-*.mjs`, `q38-*.sh`, new variants in `harness/q33-designs.tsx` (`dash`, `clip`, `tile`, `blend`, `cardbs`, `cardclip`).

Note: `slice-final35.md` and `slice-final37.md` are not in this branch, so the original harness variants behind "child blend 1.03" and "card border + shadow 1.45 at 21:9" were not available. I built my own variants (`blend`, `cardbs`); the numbers below are for those, not a re-run of the old ones.

## 1. Dashed / dotted borders: Blink's rule, found by measuring pixels

`harness/q38-dash.mjs` renders plain boxes in Chromium next to the canvas drawing; `q38-sweep.mjs` compares them (384 combinations per style: 8 sizes from 60x60 to 333x177, radii 0 / 3 / 6 / 8 / 10 / 14 / 20 / 35, widths 1 / 2 / 3 / 4 / 6 / 8, two colours). The rule (`designs/webExportCompat/dashedBorderCanvas.ts`):

- **Rounded box (radius > width)**: one closed pattern along the border's centre line; dash = 3 x width and gap = 2 x width below 3 px, 2 x and 1 x from 3 px; **the length passed to the gap fit is truncated to an integer, the centre line sits `floor(width / 2)` inside the box (not width / 2)**, and the stroke (2.2 x width) is trimmed by an anti-aliased ring mask. The gap is refitted by Blink's `SelectBestDashGap` (closed). The length is Skia's MEASURED length (curves summed from chords), reproduced in `skiaRRectLength`; it equals Chromium's own `<rect rx>.getTotalLength()` to 3 decimals (unit test). The pattern starts at the canvas `roundRect` start (end of the top-left corner), clockwise. Two facts that took the longest: bw = 3 looked like an "open path" until the centre line inset was found to be 1, not 1.5; and one decision flip in a 982.9 long path (pitch 14.89 vs 15.11) proved the integer truncation.
- **No rounded inner corner (radius 0, or radius <= width)**: every side is its own line corner to corner (dashes at both ends, gap refitted to the side's length, open path) clipped to its mitred quarter of the ring; a radius <= width trims the outer corner with the rounded box.
- **Dotted**: round dots, dash 0, pitch 2 x width on the same centre line (4 px and up); a dotted border of 3 px or less is square dashes of one width and one gap with no refitting; on a square box the dots run from half a width in from each corner, gap = 2 x width fitted to the side (open).

Agreement (pixels of one box differing by > 40 summed RGB, standalone):
| | cases | worst | mean |
|---|---|---|---|
| dashed (all radii incl. 0, widths 1 to 8) | 384 | 84 (bw 1, square) | 14.7 |
| dashed under a CSS `scale(0.8)` / `scale(0.9)` (72 cases each) | 72 | 103 / 212 | 15.3 / 25.8 |
| dotted | 384 | 1699 | 305 |

Dotted is NOT near zero: the dot positions are right to a fraction of a pixel (visible in the diff image as a thin fringe on each dot), but the pitch Blink uses is not exactly the one the closed fit gives from the measured length (fitted effective length is 1 to 2 px shorter than the Skia length, not constant; the vertical sides of a rounded dotted box are even spaced exactly 8.000 where the top is 8.006), and thin dotted (<= 3 px) on a square box has a per-side phase I did not find (best offsets differ per side length). A dotted border still beats the DOM path by far (see the table), but this is the weakest part.

In the real layout (`dash` variant: a rounded dashed 3 px border, a rounded dotted 4 px border over a tinted box, a square dashed 2 px border, over a picture, layer scale 0.8), worst frame % before (DOM path) -> after: 16:9 1.93 -> 0.62, 9:16 1.95 -> 0.56, 1:1 2.67 -> 1.13, 4:5 2.53 -> 1.06, 4:3 2.27 -> 1.08, 21:9 1.77 -> 0.66. What is left is mostly the picture's 1 px resampling lines (a hard-edged checker test picture, as in final33) and the label text.

## 2. Children are snapped in the CARD's space (the biggest single gain)

While looking at why the dashed border matched alone (<= 40 px) but not in the layout (2.06 % at 1:1), the cause was not the dashes: a child box of a transformed card was snapped in the STAGE's space (`relBox`), but the browser snaps it in the card's own space (the offset from the card's unsnapped origin, then placed on the card's snapped box). `relBox` now does that (`LocalBoxMode` `card`, default; `stage` = earlier rule, harness switch `box=`). `<img>` elements keep the stage rule: with the card rule their picture got 1 px resampling lines on some cards (4:5 border 0.89 -> 1.27) while their borders improved; boxes (background, border, shadow, gradient, url background) use the card rule.

Worst frame % over 12, 21, 30, 60, earlier rule (final33 code) -> now, layer scale 0.8: border .49 .43 .94 .89 .94 .63 -> .41 .30 .86 .86 .88 .52; shadow .42 .21 .42 .38 .40 .42 -> .19 .16 .28 .34 .24 .23; filter .46 .28 .86 .66 .86 .56 -> .38 .24 .80 .59 .80 .47; all .96 1.16 1.56 1.05 1.36 .84 -> .84 1.04 1.48 .92 1.29 .71; urlbg (final33 table) 1.22 1.24 1.75 1.27 1.34 .78 -> .85 .72 1.64 .93 1.12 .61 (ratio order 16:9 9:16 1:1 4:5 4:3 21:9). The default `rve-masonry-gallery` scene (no stage scale) never got worse: 16:9 .85 (=), 9:16 .71 (=), 1:1 .93 -> .86, 4:5 .89 (=), 4:3 1.00 -> .95, 21:9 .94 -> .93. Plain variant identical. `box-run.txt` has the stage and card runs side by side.

## 3. clip-path and path() (`clipPathCanvas.ts`)

`polygon()`, `inset()` with `round`, `circle()`, `ellipse()` and `path()` (SVG path string via `Path2D`, fill rule) on a child or on the card. A child with a clip-path is painted as a group on its own bitmap and masked by an anti-aliased `fill()` of the shape (the filter group mechanism, with CSS order filter -> clip). A card-level clip-path masks the card layer AND its box-shadow (the shadow is cast on its own bitmap and masked, which is what CSS does: everything the element paints is clipped). `url()`, geometry-box keywords and `calc()` still fall back. Variant `clip` (polygon, circle, inset round, path() on four children), before (DOM) -> after: 16:9 0.93 -> 0.52, 9:16 0.94 -> 0.44, 1:1 1.38 -> 1.00, 4:5 1.47 -> 0.93, 4:3 1.22 -> 0.92, 21:9 0.75 -> 0.57. Variant `cardclip` (card `clip-path: inset(-40px ... round 14px)` plus a card box-shadow, the combination in the task): 0.68 -> 0.41, 0.68 -> 0.30, 1.07 -> 0.88, 1.20 -> 0.81, 0.96 -> 0.88, 0.52 -> 0.52.

## 4. Tiled and layered gradients

`background-size` / `-position` / `-repeat` and several comma-separated `linear-gradient` layers (each layer's tile is a gradient fill of its own rectangle, first layer on top, tile position and size on whole local pixels), stop positions in `px` (`parseLinearGradient(css, lineLength)`). Before this the export THREW (`addColorStop ... could not be parsed as a color`, a stop `rgba(..) 1px` and a second layer were read as one colour: a failed render) for any layered gradient; a colour the canvas cannot parse now returns "not painted" instead. Variant `tile` (45 degree hard-stop stripes at 24 px, a two-layer 1 px grid at 20 px, a half-width repeat-x gradient with a position offset): the DOM path gave 15.3 to 15.5 % in all six ratios; now 1.75 / 1.54 / 2.23 / 1.82 / 2.08 / 1.81 %. That is still the worst of the new variants: hard-edged diagonal stops and 1 px hairlines are drawn with different sample rules (standalone: stripes 1642 px of 30 000 at scale 1, grid 100 px, a soft gradient tile 0), and I did not find a rule that removes it (rounding the tile size / position changed nothing).

## 5. Child mix-blend-mode

A child blends with what the card has painted so far (the card is its own isolated group: transform + opacity), so the canvas operation of the same name (`multiply` ... `luminosity`, 15 modes) on the child's group draw is exact. Variant `blend` (multiply, screen, difference on children over a picture), before (DOM) -> after: 0.94 -> 0.43, 0.93 -> 0.31, 1.41 -> 0.84, 1.48 -> 0.76, 1.16 -> 0.81, 0.78 -> 0.48: under 1.0 in every ratio. (The old "1.03" variant was not available, see the note at the top.)

## 6. Card border + shadow

Needed an optional `cardStyle` per block in the (edited) upstream `MasonryGallery.tsx` (re-pinned in `starfieldUpstreamIntegrity.test.tsx`; the adapter never sets it, so the product's cards are unchanged). Variant `cardbs` (card 4 px border + stacked shadow), before -> after: 1.10 -> 0.76, 1.07 -> 0.64, 1.79 -> 1.34, 1.80 -> 1.36, 1.55 -> 1.14, 0.87 -> 0.70 (21:9). 21:9 is under 1.0; 1:1, 4:5 and 4:3 are NOT (1.1 to 1.4): the picture's resampling lines of the test checker dominate the diff there (diff image), not the border or shadow.

## NOT done / exact causes

- **A card's own `mix-blend-mode`**: still the DOM path (`unpaintableRich(..., isCard = true)` returns `mix-blend-mode`). The card is blended with the PAGE beneath the gallery (background and whatever is under it), which the card canvas does not contain. It could be done by drawing blended cards on an extra `<canvas style="mix-blend-mode: M">` per mode (cards of the masonry never overlap, so only the backdrop matters, and the card's opacity composes the same way), but whether the web renderer paints a CSS blend on a canvas element exactly was not tested, and the product's adapter never sets a card blend. Not built.
- Dotted borders are the weakest (see 1); thin dotted square boxes keep a per-side phase error.
- Tiled hard-edge gradients 1.5 to 2.2 % (see 4); `repeating-*`, radial and conic gradients still fall back.
- Residual in several variants at 1:1 / 4:5 / 4:3: the test picture's 1 px resampling lines (not present with real photographs); `cardbs` stays above 1.0 there.
- Chromium only; frames 12 to 30 step 3 and settled 60, layer scale 0.8; `url()` background 1:1 residual (1.75 in final33) is now 1.64 with the card-space rule, not fixed.
- The preview side is unchanged (export-only), so nothing is user-visible except the exported frames.

## Tests

`__tests__/dashedBorderCanvas.test.ts` (Skia length against Chromium's `getTotalLength` for 7 sizes, dash rule, gap fit open / closed, integer truncation, dots, centre line inset), `__tests__/clipPathCanvas.test.ts` (shapes, `inset round`, circle / ellipse keywords, `path()`, gradient layers, blend operations, `unpaintableRich`), `richCardCanvas.test.ts` updated (uniform dashed border parsed, unequal / mixed rejected). `starfieldUpstreamIntegrity` pin updated for the one edited upstream file.

## Merge into the final39 branch (after final33/35/37/39)

final38 was built on the final33-era base. Merged onto the branch with final35/37/39: the final35 `parseClipPath` (basic shapes only) is replaced by `clipPathCanvas.ts` (adds `path()`, card clip also masks the card shadow, also with a card filter); dashed / dotted borders use `dashedBorderCanvas.ts`; tiled and layered gradients paint per layer (`paintGradientTiles`, the final35 layer loop and the url() single-tile rule of final39 are kept); child `mix-blend-mode` keeps the final35 `canvasBlendOperation` (includes `plus-lighter`). final38's own card-space snapping is dropped in favour of final37's `snapChildInCard`; `setMasonryLocalBoxMode('stage' | 'card')` now toggles that rule. Measured on the merge: with the final37 card rule applied to `<img>` too, 4:5 of the final35 / final38 variants got worse (blend 1.05, inset 1.21, clip 1.24, dash 1.42), so `<img>` elements keep the stage rule again (`setMasonryImgStageSnap`, harness flag `imgstage=on|off`). Cost: default `rve-masonry-gallery` frames 0..108 worst (16:9 9:16 1:1 4:5 4:3 21:9) 0.84 0.74 0.98 0.82 0.90 0.88 (with the card rule on images: 0.87 0.74 0.92 0.82 0.83 0.92, i.e. 1:1 and 4:3 are 0.06 / 0.07 worse here). Raw numbers: `evidence/final38-merge/`.
