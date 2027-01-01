# Slice urlbg: the masonry `url()` card background now matches the preview (worst 0.35 %, was 1.43 %)

Port 5174, real Chromium (`/opt/pw-browsers/chromium`, software raster), `harness/q33-cmp.mjs` (preview DOM screenshot vs the canvas export through `captureCompositionFrame`, mismatch = summed RGB diff > 40, unscaled 1:1 pixels, the same method as slice-round20-designs.md). Evidence: `evidence/urlbg/`.

## Done
| case (`q33-masonry-urlbg`, frames 12-60 every 3rd) | before (worst) | after (worst) |
|---|---|---|
| 1:1 | 1.43 | **0.35** |
| 4:3 | 1.31 | **0.21** |
| 4:5 | 0.58 | 0.27 |
| 16:9 | 0.55 | 0.20 |
| 9:16 | 0.45 | 0.17 |
| 21:9 | 0.42 | 0.16 |
Settled frame 60: 0.82 / 0.83 -> 0.20 / 0.10 (1:1 / 4:3). A real photo (`parrots.png`, 207 KB) as the picture: 0.07-0.21 at the six ratios (`six-urlbg-photo.txt`). Real WebM export (`mp4design.mjs`, 150 frames, VP9; `mp4-urlbg-1x1*.txt`): decoded frame vs preview after a 5x5 blur at frames 21/24/30/60 is 0.13 / 0.11 / 0.05 / 0.02 % (0.74 / 0.70 / 0.62 / 0.58 without the change); the still at those frames is 0.20-0.30 %. Frames 15 and 18 (cards moving fast) stay at 3.6-4.2 % blurred in both runs: that is VP9 on the entrance motion, not this change.
Regression (before = `des61/gate-before.txt` / `cards-six-ratios.txt`, after = `regress-after.txt`): default `rve-masonry-gallery` 16:9 0.80, 4:3 0.86 (before 0.91 / 0.90); plain, border, shadow, filter, all, dash (0.48 / 0.39), clip, tile (0.51 / 0.44), cardbs (0.71 / 0.58), cardclip all unchanged or lower, all < 1.0.

## The mechanism (measured, not guessed)
1. **Quarter coverage in y.** Chromium's rounded clip of a transformed card is a path clip: its edge coverage is exact horizontally but quantised to quarters vertically (4 sub-scanlines): a card edge at .2 px past a pixel shows .75, at .4 and .6 shows .5, at .8 shows .25 (`rrect-clip-quantisation.txt`; with `border-radius: 0` the coverage is exact). The export's own anti-aliased rounded fill already gives the same quarters, which is why the plain edge never was the problem.
2. **The picture has its own anti-aliased dest rect.** On most card edges the picture's edge and the clip meet at the same device edge, so the two coverages multiply (.867 shows .75, .824 shows .62). The export drew the picture past the box and let the mask alone decide: up to half a pixel too wide (the table in slice-round20-designs.md).
3. **Whether they meet is not a closed rule.** At fixed left/top/scale the "squared" edge appears every 1/8 px of box width and only for some positions of the right edge (`edge-decision-vs-width.txt`); card 5 of the default scene (width 294.125) is single, card 6 (same x geometry) is squared, 294.141 flips it. Earlier rounds could not fit a rule for 24 edges because there is none that is simple: it is a float comparison inside Blink / Skia.
4. **The picture tile follows the unsnapped box.** A card's single cover tile is sized and placed from the layout box (345.44 px high), not the snapped one (346): the snapped size stretched every cell edge by up to a pixel (card 5).
5. **Chromium reproduces itself.** The same card laid out in an SVG `foreignObject` image and drawn to a canvas gives the live card's pixels (all 24 edges identical; the card interior mean abs diff 0.02-0.07 on five cards over 80-110 k pixels each, 3.0 on the sixth which holds the text label, `zz-exact.mjs`), provided the probe uses the live numbers: layout box in 1/64 px units written exactly (writing 392.921875 as 392.9219, or the scale to 4 digits, flipped one card) and the full double of the scale. An integer shift of the probe is harmless (`shifted-probe.txt`), so the probe is only as large as the card's layer.

## What changed
- `webExportCompat/cardEdgeProbe.ts` (new): builds the probe SVG, caches it (48 entries), returns either the card's exact picture layer (a data URL picture is embedded; an http(s)/blob picture of at most 1.2 MP is re-encoded once; background colour transparent) or, for a picture that cannot be embedded, the picture's edge factor from a white stand-in pair (plain / picture) and the unsnapped single-tile rule.
- `MasonryCardsCanvasExport.tsx`: for a scaled card (k = 1) with one `url()` layer and no border the probe crop is laid under the masked content (`destination-over`); in the fallback the picture is multiplied by the factor and tiled from the unsnapped box. The probe loads asynchronously, so the export now waits through the web renderer's own `useDelayRender` scope (the global `delayRender` used before is not the scope a web render waits for: the redraw ran after the frame was already captured) and repaints up to 4 times. Cost: two small images (one in picture mode) per scaled card per frame during an entrance (about 25 frames); a settled card (scale exactly 1) uses no probe.
- Harness hooks: `window.__masonryEdgeProbe(false)`, `__masonryProbePic(false)`, `__masonryCardTile('snapped')`; `q33-cmp.mjs` flags `noprobe`, `nopic`, `snaptile`; `mp4design.mjs --noprobe`; `zz-*.mjs` are the measurements above (`zz-six.sh`, `zz-reg.sh` run the sweeps).
- Tests: `templates/__tests__/cardEdgeProbe.test.ts` (exact-number CSS, probe SVG size / stage, cache key, stand-in size, factor maths, embeddable data URLs, disabled / no-raster behaviour).

## NOT done / honest limits
- Fallback (picture over 1.2 MP or 600 k characters as data URL, or a tainted cross-origin picture): 0.28-1.00 % (`six-urlbg-fallback.txt`: 4:5 reaches 1.00, 1:1 0.92, 4:3 0.87, others <= 0.48). The picture is then drawn by the canvas, whose resampler is not Blink's (EXP-020 part 2). A bigger embed limit would trade export time for exactness.
- Only the card's own background is taken from Chromium. Inner `url()` tiles on child elements (the contain tile in the harness card) and their edges are still drawn by the canvas (the remaining hot pixels are checker lines on those, 0.2-0.35 % of the frame).
- Stage scale k != 1 (an export at a scale other than 1, the web-renderer's `scale`) keeps the old path: the probe is made at k = 1 only.
- Dotted borders 3-5 px (126 px per box at bw 5) and tiled hard-edge gradients were not touched: re-measured here, `tile` is 0.51 / 0.44 and `dash` 0.48 / 0.39 at 1:1 / 16:9 (below 1.0, unchanged by this slice). The same probe idea would fix the bw 5 dot row (probe the border element inside the card wrapper) but it is not wired.
- Chromium only (a foreignObject image taints the canvas in Safari; the code then falls back through the `catch`).
