# Slice final39 (export only): url() background tile rule, 9:16 text-shadow scan, overlay text layer, regression

Port 5472, private vite cache (deleted afterwards), real Chromium (Chrome for Testing), preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB diff > 40 over the whole frame. Remotion 4.0.540 unchanged. Note: the branch `claude/remotion-upgrade-phase2-179740952425031` (local) contains final37; `origin/` of it does not, so the worktree was reset to the local branch.

## A. url() background tile rule (MasonryCardsCanvasExport.tsx, richCardCanvas.ts `blinkSingleTile`, `positionFractions`)
Standalone Chromium page (`harness/q39-bgtile.mjs`, `q39-cases.mjs`, `q39-brute.mjs`, `q39-ramp.mjs`, `q39-scan.mjs`): CSS `background: url() P / contain|cover no-repeat` in fractional boxes vs canvas `drawImage` candidates (checker picture and a ramp picture whose pixel values give the geometry), exact 0-differing-pixel criterion.
- Measured rule (0 differing pixels for contain in every case where the snapped box is not larger than the layout box): tile sized from the SNAPPED positioning area, rounded to whole pixels; position = `round(area.left + (UNSNAPPED area width - tile) * fraction)` (free space from the float area, origin float, rounded). Canvas bilinear sampling already equals Blink's for these tiles.
- NOT reproduced: when a box edge rounds UP (200.6 -> 201, 100.6 -> 101) Chromium's tile sits about half a pixel off any integer/float combination I tried (about 640 to 1700 of 20000 px on the checker; brute force over area source x tile rounding x origin x free space x position rounding x rect snapping, plus ramp-fit); `cover` with fractional boxes does not match any candidate either, so card-level backgrounds (cover) keep the old rule (enabling the new one for cards made 1:1 worse: 1.14 -> 1.61).
- Applied to non-card single no-repeat tiles with `%` positions and no border inset; the harness hook `setMasonryBgTileMode('old'|'blink')` gives before/after.
- Real masonry layout (q33-masonry-urlbg, layer scale 0.8, frames 12,15,18,21,24,27,30,60), worst frame %, old -> new, `evidence/final39/bg-six.txt`:

| ratio | checker | real photo (parrots.png) |
|---|---|---|
| 16:9 | 0.79 -> 0.42 | 0.47 -> 0.31 |
| 9:16 | 0.69 -> 0.43 | 0.31 -> 0.25 |
| 1:1 | 1.59 -> 1.14 | 1.05 -> 0.88 |
| 4:5 | 0.82 -> 0.67 | 0.46 -> 0.38 |
| 4:3 | 1.05 -> 0.95 | 0.70 -> 0.59 |
| 21:9 | 0.52 -> 0.33 | 0.31 -> 0.26 |

Real photo: below 1.0 at all six ratios. Hard checker: 1:1 is still 1.14 (above 1.0; remaining lines are the card-level `cover` tiles and contain tiles whose box rounds up). The old column here (1:1 1.59) is higher than the 1.20 quoted in final37 because I ran with these frames/harness; same harness for both columns.
- Tests: `__tests__/bgTileBlink.test.ts` (5).

## B. Text shadow
- 9:16 scan (`harness/q37-tsscan.mjs 9:16`, `evidence/final39/tsscan-9x16.txt`; the run was cut short at lib-lt-* by a restart of vite): 35 designs have text with alpha < 1 or a fading parent plus a text-shadow. Export vs preview with the fix on at frames 18/37/75/112 (`ts916-a.txt`, `ts916-b.txt`, one design per line, OFF line only where ON > 0.3): worst lower-third 0.03, glitch-text 0.29, rve-popping-text 0.08, shatter-reveal 0.36, gradient-text-sweep 0.11, kinetic-word-stack 0.34, rve-geometric-patterns 0.25, rve-image-carousel 0.26, scene-gradient-text-sweep 0.45, scene-kinetic-word-stack 0.60, scene-shatter-reveal 0.40, rve-matrix-rain 0. All below 1.0. The remaining residual of shatter / kinetic-word-stack / scene-gradient-text-sweep is the same with the fix off (0.36 / 0.34 / 0.45), so it is not this cause; not investigated further. No code change was needed for B.
- Real overlay text layer (production composition: headline layer, `typography.textOpacity` 0.5 / 0.3, layer `opacity` 0.5, `typography.shadow` soft / hard / blurred, white text, Player at native size vs `captureCompositionFrame`, `harness/q39-overlaytext.mjs`, `overlaytext-six.txt`): fix off -> on, whole-frame %: 16:9 0.14 to 0.30 -> 0.003 to 0.025; 9:16 0.25 to 0.49 -> 0.002 to 0.097; 1:1 0.26 to 0.53 -> 0.005 to 0.116; 4:5 0.29 to 0.55 -> 0.001 to 0.053; 4:3 0.20 to 0.39 -> 0.004 to 0.087; 21:9 see file. The fully opaque shadow control is also fixed (0.3 to 0.55 -> 0.001 to 0.005). Two PNGs (16:9 preview/export) in `evidence/final39/overlaytext/`.

## C. Regression
- The 36 designs not covered by final37 (the other 15 ids missing from its sweep are harness-only q33/q35 designs), 16:9, frames 10/30/50/70/90/110, `sweep-missing36-16x9-shard0/1.txt`: all 36 finished, worst rve-masonry-gallery f30 0.85, rve-gallery-grid f30 0.80, scene-shatter-reveal f30 0.55; none above 1.0. (Includes rve-masonry-gallery with the new tile rule: 0.85 at f30, same as final33.)
- Same frames as final35 at 9:16 (`regress-final35-frames-9x16.txt`): thinking-bubble 0 at all six (final35: 0), rve-morph-transition max 0.01 (final35 0.13), scene-gradient-text-sweep 0.24/0.45/0.25 then 0.02 x3 (final35 0.24/0.45/0.25/0.54/0.54/0.54): not worse, the apparent worsening in final37 came from different sampled frames; final37 f70 thinking-bubble 0.21 and morph f10 0.28 are other frames and were not investigated.

## Verification
`npx eslint --quiet` on changed files clean; `vitest run` templates + preview folders: 158 files, 2261 passed, 6 skipped; `npm run check:docs` up to date.

## NOT done
- The round-up tile rule and `cover` tiles in Blink (above); 1:1 checker 1.14.
- Dashed/dotted borders, card blend mode, clip-path with card shadow, tiled gradient layers, `path()` clips and `rve-blinds-transition` f50 (done in final37) were not touched.
- Chromium only.
