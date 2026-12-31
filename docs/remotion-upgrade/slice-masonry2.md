# Slice masonry2: gaps left by slice urlbg (large pictures, dotted borders, child tiles, export Scale, Safari taint)

Real Chromium (`/opt/pw-browsers/chromium`, software raster), port 5184, `harness/q33-cmp.mjs` (preview DOM screenshot vs `captureCompositionFrame`, mismatch = summed RGB diff > 40, unscaled 1:1 pixels, worst frame of 15 / 18 / 21 / 24 / 30 / 60 at each of the six ratios). Evidence: `evidence/masonry2/` (`f-*.txt` are the final runs; `masonry2-final.sh`, `masonry2-dots.sh` reproduce them).

## Results (worst frame, %, ratio order 16:9 9:16 1:1 4:5 4:3 21:9)
| case | before | after |
|---|---|---|
| (a) real big photo (3200x2400 JPEG data URL, 1.1 MB) as card picture | 4:5 0.41, 1:1 0.62 (only frames 18 / 21 / 60 were run) | 0.11 0.18 0.27 0.24 0.21 0.15 |
| (a) picture that cannot be embedded (`nopic`: white stand-in + edge factor, same path as a tainted picture) | 0.48 0.28 0.92 1.00 0.87 0.33 (slice urlbg) | 0.32 0.12 0.64 0.73 0.67 0.19 |
| default urlbg scene (child `url()` contain tile inside the card, d) | 0.20 0.17 0.35 0.27 0.21 0.16 (slice urlbg) | 0.01 0 0 0 0.01 0 |
| urlbg with `parrots.png` | 0.07-0.21 | 0.01 0 0 0 0.01 0 |
| (b) dotted 1-5 px boxes (`dots`, six boxes per card) | 0.36 0.22 0.40 0.36 0.38 0.37 | 0.33 0.18 0.36 0.27 0.34 0.31 |
| (c) `tile` (tiled hard-edge gradients) | 0.44 0.30 0.51 0.48 0.50 0.44 | 0.33 0.18 0.36 0.27 0.34 0.31 |
| (c) `tile` as a layer at scale 0.8 | 0.37 0.26 0.54 0.48 0.36 0.35 | 0.24 0.15 0.30 0.32 0.23 0.22 |
| (e) export Scale 2, urlbg | 1:1 2.14 (probe off at this scale) | 0 0 0 0 0 0 |
| (e) export Scale 0.5, urlbg | 1:1 1.63 | 0 0.01 0.01 0.02 0.01 0.01 |

## (a) Large pictures, tainted pictures
- `pictureDataUrl` no longer gives up above 1.2 MP / 600 k characters: the decoded picture is down-scaled to about 1.2 MP (same aspect, `imageSmoothingQuality: high`), PNG, or JPEG q .95 when the PNG is over 6 M characters, and that goes into the probe. The probe cache is bounded by a character budget (48 M) as well as 48 entries, its key uses a sampled hash (PNGs share their last bytes, the old key was the tail), and the re-encode cache keeps 8 pictures. Down-scaling first and letting Chromium scale again costs a little against the original picture: 0.11-0.27 % on the big photo (the same photo drawn by the canvas path was 0.41-0.62).
- Cross-origin pictures: the export loads `http(s)` pictures with `crossOrigin = "anonymous"` (`backgroundImage()`), so a picture served without CORS headers never decodes and cannot taint; one served with them is readable and is now embedded like any other. A tainted read (`SecurityError` in `toDataURL`) returns null and the card keeps the canvas path (unit test).
- What is left on the stand-in path (only a picture whose pixels cannot be read, and the Safari case in f): 0.12-0.73 %, all under 1.0 (before 0.28-1.00).

## (b) + (d) One mechanism: decorated child boxes taken from Chromium (`planChildProbes`)
For a scaled card without a border, the subtree is walked in paint order. A leaf `div` / `span` with a background colour / `url()` / gradient layers, borders and radii, and no transform, filter, clip-path, blend, box-shadow, opacity or content becomes a `ProbeChild`; each run of such boxes with nothing the canvas paints in between is one probe (the card laid out with those boxes only, `bare`), drawn at the position of the run's first box, and the canvas does not paint those boxes' background / border itself. A box with anything else (text, `<img>`, shadow, ...) stays with the canvas path and ends the run, so paint order is kept. Layout numbers are the 1/64 px values of the live box relative to the card; pictures are embedded as in (a); a picture still loading defers the whole run (the card repaints once it has loaded).
- Dotted boxes, mismatching pixels inside the 36 dotted boxes (6 cards x 6 boxes, bw 1 2 3 4 5 5) at the worst frame, canvas path -> probe: 16:9 426 / 426 / 444 / 70 / 239 -> 2 / 10 / 3 / 1 / 61; 9:16 513 / 391 / 391 / 81 / 247 -> 1 / 3 / 1 / 4 / 55; 1:1 372 / 296 / 341 / 58 / 198 -> 0 / 8 / 2 / 1 / 64; 4:5 522 / 362 / 502 / 76 / 283 -> 3 / 3 / 4 / 0 / 16; 4:3 423 / 241 / 383 / 67 / 186 -> 1 / 7 / 2 / 1 / 83; 21:9 590 / 395 / 538 / 98 / 342 -> 2 / 2 / 3 / 1 / 76 (`f-dots2.txt`). So the 5 px row is not zero but about 5-7 px per box (it was 20-28); the "126 px per box" of the standalone box in slice round20 does not occur inside a card. The frame-level number barely moves because the card edges dominate (0.18-0.36 %).
- The `url()` contain tile of the harness card (d) now matches to the pixel: 0 to 0.01 % at all six ratios, with `url()` and with the photo.
- Regression (`regress-after.txt`, frames 21 / 30 / 60, 1:1 and 16:9; default `rve-masonry-gallery` 12-60 every 6): all under 1.0. default 0.80 / 0.95 / 0.86 (16:9 / 1:1 / 4:3, unchanged: no probe-able children), plain .27 .24, shadow .10, filter .29 .27, all .26 .15, dash .36 .33 (was .48 .39), clip .60 .50, tile .36 .33 (was .51 .44), cardbs .71 .58, cardclip .37 .34. One case is a little worse: `border` 1:1 frame 21 0.60 -> 0.68 (frame 30 0.55 -> 0.52, 16:9 0.5 -> 0.50).

## (c) Tiled hard-edge gradients
The 1.5-2.2 % in BLOCKERS dates from final38 with the hard checker test picture. With today's harness the `tile` variant was already 0.30-0.51 % (table: before); the child probe takes its gradient-tile box from Chromium and the six-ratio worst is now 0.18-0.36 %, 0.15-0.32 % as a 0.8 scaled layer. Below 1.0 at every ratio.

## (e) Export Scale other than 1
Measured with `xscale=N` (preview at device ratio N vs `captureCompositionFrame({scale: N})`, compared in the export's pixels). It WAS affected, and not only through the probe: the renderer lays the page out at 1x and draws each element, a `<canvas>` with `drawImage`, multiplied by the Scale, so the masonry bitmap (made at 1x) was resampled: plain 1:1 0.85 (x2) / 0.58 (x0.5), border 2.44 / 1.23, urlbg 2.14 / 1.63.
- `exportRenderScale.ts` (new): the Scale of the render in progress, set by `webExport.ts` (`renderMediaOnWeb`) and `preview/webStill.ts` (`renderStillOnWeb`; 1 when library overlays make the still full-size) through `withExportRenderScale`, read by the masonry canvas: the bitmap, the layers, the card probe and the shadows use `k x Scale` device px per css px, geometry stays in the stage's css px.
- The card probe is no longer limited to a stage scale of 1: `ProbeCard.stageScale` puts the card in a wrapper `translate(-bounds) scale(kd)`.
- Result x2: plain 0.14, border 0.28, urlbg 0 (six ratios); x0.5: plain 0.41, urlbg 0-0.02. Without the probe at x2 / x0.5 urlbg is 1.16 / 2.11, so the probe is what takes it to ~0.
- Tried and reverted: snapping boxes to device pixels (1 / Scale css px) instead of css pixels made every case worse (plain x0.5 0.41 -> 1.55); Chromium's snap in this setup stays on the css grid.
- NOT fixed: `border` (card with its own 4 px border) at x0.5 is 1.21 % (was 1.23): the card ring differs at the half scale, unrelated to the picture / probe. The dotted boxes at x0.5 are 0.56 / 0.61 % (1:1, 16:9), at x2 0.13 / 0.15.

## (f) Safari
A foreignObject image taints the canvas in Safari with no error at `drawImage`, only at the next read. In picture mode (the card picture and the child boxes) the probe never read a pixel, so the taint would have surfaced later in the export's own `getImageData` / `toBlob`: it now reads one pixel right after drawing, inside the existing `try`, which marks the probe failed and the card falls back to the canvas path. Unit tests (`cardEdgeProbe.test.ts`, 21 tests incl. the taint cases): `getImageData` throwing `SecurityError` in picture mode and in stand-in mode returns null without an error, is remembered, and pushes nothing to `pending`; `toDataURL` tainted returns null and is cached. Not run in a real Safari (none available here).

## Checks
`npx eslint --quiet` on the changed `src` files clean; `npx vitest run` on `cardEdgeProbe.test.ts`, `exportRenderScale.test.ts`, `roundedCardCanvas.test.ts` pass; `webExport.busy.test.ts` has 2 failures that are identical on the base branch in the main checkout (not caused here). Harness: `q33-cmp.mjs` flags `photo=<file>`, `xscale=N`, `nochild`, `px`, `dotrects`; `__masonryChildProbe(false)`; variant `dots`.

## NOT done
- Safari and Firefox were not run (Chromium only). The Scale 0.5 border ring (1.21 %).
- The probe takes boxes only as long as nothing else is painted between them by the canvas; text and `<img>` children still go through the canvas path (their own cases are below 1.0 as before).
- A picture that is not CORS-readable never loads in the export, with or without this slice.
