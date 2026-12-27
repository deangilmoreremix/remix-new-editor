# Slice final19: shatter designs verified in a real MP4, all aspects, and a whole-catalog parity sweep

Base `20690e4d8`. Remotion stays 4.0.540, no package change. Real Chromium (port 5413), `harness/tplfix-compare.mjs` (preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40) and the new `harness/mp4design.mjs` (real MP4 through `exportPersonalizedVideo`, frames decoded with ffmpeg). Evidence: `evidence/final19/`.

## 1. shatter-reveal and scene-shatter-reveal

### What was wrong or improvable (found by measuring, not assumed)
1. **Portrait and square exports were badly off (new defect found, caused by the final14 canvas path).** The canvas drew each title word as one string at the position of the word's first character. When the headline wraps (a hyphenated word "Same-day", or any word in a narrow 9:16 / 1:1 tile) the word was drawn on one line: shatter-reveal measured **3.9 to 7.7%** at 9:16 and 1:1 (frames 8-110). final14 only measured 16:9. Fix: `splitLineRuns` splits each text node into runs per line (`shatterCanvas.ts`), each run drawn where the browser put it. After: 0.1 to 0.57%.
2. **1 px hairline gaps between neighbouring fragments.** The browser shows a dark 1 px seam between some fragments while they move; the canvas path had none. Probing the 36 windows one by one at frame 48 (`visibility:hidden` on the others, edge position measured against the transformed rect) showed a transformed window is snapped in its own space: origin rounded, size rounded by itself, so `right = round(left) + round(width)` (not `round(right)`); this was 1 px narrower in 12 of 36 windows. `snapFragmentWindow` now does the same (clip and tile position). This and the next item moved scene-shatter-reveal frame 48 from 0.97% to 0.56%.
3. **Settled frames use the canvas too** (one window, no seams, the shadow drawn once by the canvas, baseline snapped to a whole pixel). Settled residual scene-shatter-reveal 0.45% -> 0.09% (16:9), shatter-reveal 0.02% -> 0.06% (slightly worse, all aspects stay under 0.1%).
The preview markup is unchanged. Falls back to the DOM fragments when the tile background is not a plain gradient/colour.

### Numbers (worst of 14 frames 3..110, still export vs live preview, whole frame)
| aspect | scene-shatter-reveal (before 0.97 at 16:9) | shatter-reveal (before 0.84 at 16:9) |
| --- | --- | --- |
| 16:9 | 0.58 (settled 0.09) | 0.47 (settled 0.06) |
| 9:16 (viewport fixed, 12 frames) | 0.38 (settled 0.24) | 0.36 (settled 0.04) |
| 1:1 | 0.68 (settled 0.42) | 0.57 (settled 0.07) |
| 4:5 | 0.59 (settled 0.38) | 0.51 (settled 0.06) |
Target for scene-shatter-reveal was <= 0.8%: met at every aspect (margin 0.12 to 0.42 points; was 0.03).
Settled scene residuals at 1:1 / 4:5 (0.42 / 0.38) are the same as with the old DOM path (0.42 / 0.37): glyph-edge anti-aliasing of the DOM text, not changed.

### Real MP4 (the production `exportPersonalizedVideo`, 1080p 30 fps, H.264)
Decoded frame n is composition frame n (comparing frames n-1 / n+1 with the still of n gives 2 to 14% mismatch against about 0.5% for n). Raw MP4-vs-preview mismatch includes H.264 noise: a SETTLED frame, where nothing moves, is already 1.0% (`mp4/still` 0.9-1.0%). So the verdict uses a 5x5 box-blurred comparison (compression noise cancels, a wrong position or missing fragment does not), at the encoder's `very-high` preset, next to the same comparison for the still path:
| case | frames | blurred MP4 vs preview, worst | blurred still vs preview, worst |
| --- | --- | --- | --- |
| scene-shatter-reveal 16:9 | 14, 26, 48, 52, 110 | 0.47% (frame 48) | 0.46% |
| scene-shatter-reveal 9:16 | 20, 48, 110 | 0.11% | 0.08% |
| shatter-reveal 1:1 | 20, 48, 110 | 0.24% | 0.29% |
At the default quality (`high`, about 0.3 Mbit/s for these low-detail frames) the blurred MP4 mismatch is 2 to 3% while the fragments move (and 0 to 0.1% when settled), with the same still numbers: the MP4 is compression-limited, not geometry-limited (very-high: 0.12 / 0.38 / 0.47 at frames 14 / 26 / 48). Files: `evidence/final19/mp4/*.json`, one decoded-vs-preview pair at frame 26 as PNG.
**Export scale below 1** (0.5, 960x540, very-high): the MP4 at 0.5 compared (blurred) with the MP4 at scale 1 from the same code: scene-shatter-reveal 0.60 / 0.42 / 0.24% (frames 20 / 48 / 110), shatter-reveal 0.26 / 0.16 / 0.18%. The canvas is drawn at frame size and scaled by the renderer; positions match (the settled frame, which has no canvas motion, shows the same 0.2%: resampling).

## 2. Every other registered design: whole-catalog sweep
Method: all 146 designs, one at a time (one browser per design), 4 frames spread over the whole duration (`--n 4 --span full`), preview vs export still. Done at **9:16 and 1:1** (4:5 and 4:3 / 21:9 not swept; 16:9 has the 12-frame whole-clip numbers from earlier slices, 0 designs above 1% after final2/final14, only shatter-reveal and scene-shatter-reveal were left and are now below). Raw: `evidence/final19/sweep-916-all146-n4.txt`, `sweep-11-all146-n4.txt`.
Harness bug found on the way: `tplfix-compare.mjs` used a 1200 px tall viewport, so a 9:16 (1920 tall) frame was compared only over its top 62% (and normalised by that area). Fixed (viewport follows the composition); every 9:16 number in this slice uses the fixed script. Earlier 9:16 numbers from this script cover only the top of the frame.

Above 1.0% (worst of the 4 sampled frames):
| aspect | design | worst | cause / action |
| --- | --- | --- | --- |
| 1:1 | rve-credits-roll | 1.44 -> **0.84** (frame 93) | FIXED. The two edge fades are `position:absolute; z-index:2` divs placed BEFORE the scrolling list; the web renderer ignores z-index and paints in DOM order, so the fades were under the text and the names scrolling through the top edge were not faded in the export. The upstream copy now emits the fades after the list (same stacking in a browser, z-index 2 vs a non-positioned list; the 1:1 preview markup order changes, the pixels do not). 9:16 0.54, 16:9 worst of 6 frames 0.29 |
| 1:1 | rve-masonry-gallery | 1.17 (frame 19, entrance only; settled 0) | NOT fixed. Difference image = outlines of the 6 cards: the browser anti-aliases the edge of a scaling card (edge pixel about 12% covered), the renderer paints a hard edge. Same cause as the 0.97 at 16:9. The fix would be a canvas draw like the shatter one |
| 1:1 | rve-matrix-rain | 1.00 (not above) | glyph edges of falling characters; not investigated |
| 9:16 | scene-gradient-text-sweep | 1.56 (frame 32) | NOT fixed. Difference image = glyph outlines of the five wrapped lines plus small blobs where the 18% tint approximation differs (known since slice designs2) |
| 9:16 | social-reel | 1.48 (frame 130) | NOT fixed. Outlines of all the small text and icons (handle, button, URL, caption); no area differs |
Everything else is at or below 0.97 (9:16 next highest rve-masonry-gallery 0.85, lower-third 0.61; 1:1 brito-promo 0.93, rve-donut-chart 0.90).
Common cause of the glyph-edge group (social-reel, scene-gradient-text-sweep, masonry text): the renderer draws a text run at the fractional baseline the layout gives, a browser snaps the baseline to a whole pixel. Evidence: the canvas path with the baseline snapped moved scene-shatter-reveal's settled frame 0.45 -> 0.09 and the moving frames 1.00 -> 0.88. A generic baseline-snap pass over every text node (measure, nudge by the fraction) was NOT built: nodes inside transforms, wrapped lines with fractional line heights and per-letter designs make a safe generic version a separate piece of work.
Designs blocked for an aspect: none at 9:16 / 1:1 (all 146 produced rows).

## 3. Tests and checks
`shatterCanvas.test.ts` (+3: window snapping incl. the measured 667/233/293/153 case, settled single window, line runs), `webExportVariants.test.tsx` (shatter canvas now also settled: 36 vs 1 title copies; new credits-roll DOM order test), pin of `rve-credits-roll/CreditsRoll.tsx` and `shatter-reveal/ShatterReveal.tsx` re-pinned in `starfieldUpstreamIntegrity`. `npx eslint --quiet` on the changed src files: clean. See the end of this file for the full-suite run.

## 4. Proposed matrix row changes (not applied to `matrix-rows.json`)
- Text designs shatter-reveal 0.84% -> 0.47%, scene-shatter-reveal 0.97% -> 0.58% worst frame (16:9); all four aspects <= 0.68%; verified in a real MP4 (very-high preset, blurred) <= 0.47%, scale 0.5 <= 0.6% against the same MP4 at scale 1. Portrait/square exports of both were previously 3.9-7.7% off in the canvas path (fixed).
- Add: rve-credits-roll fades now painted in DOM order in the export (1:1 1.44 -> 0.84).
- Add (open): rve-masonry-gallery 1:1 1.17 (card-edge AA), scene-gradient-text-sweep 9:16 1.56, social-reel 9:16 1.48 (glyph-edge baseline rounding).

## 5. Not done
- No generic text-baseline snap (cause of the remaining glyph-edge group above); rve-masonry-gallery card edges.
- 4:5, 4:3 and 21:9 were not swept over the catalog; only 4 frames per design; Firefox / WebKit / Safari not run.
- Real MP4 at the default `high` preset is compression-limited at about 2-3% (blurred) on moving fragments; not a design defect, not changed.
- Real MP4 of scene-shatter-reveal at 1:1 / 4:5 and of shatter-reveal at 9:16 were not exported (stills only at those shapes).

Full suite: npx vitest run src/features/personalization: 649 files, 6572 passed, 10 skipped. npm run check:docs up to date.
