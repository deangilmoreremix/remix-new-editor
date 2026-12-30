# Slice final22: 4:5 / 4:3 / 21:9 whole-catalog sweep, one real 21:9 defect fixed, the glyph-edge hypothesis tested and refuted

Base `f7480b889`. Remotion stays 4.0.540, no package change. Real Chromium (port 5423), `harness/tplfix-compare.mjs` (preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40, whole frame). Evidence: `evidence/final22/`.

## 1. Sweep: all 146 registered designs, 4 frames each (19 / 56 / 93 / 130, `--span full`), at 4:5, 4:3 and 21:9
Raw: `evidence/final22/sweep-45-all146-n4.txt`, `sweep-43-...`, `sweep-219-...` (one row per design, worst of the 4 frames is the metric). **146 rows at every aspect, 0 designs blocked** (`__auditSupported` true for all), so no design needs an aspect fallback at 4:5, 4:3 or 21:9 (9:16, 1:1, 16:9 were already 146/146).

Worst frame BEFORE any change in this slice (top of each list):
| aspect | designs >= 0.9% |
| --- | --- |
| 4:5 | rve-masonry-gallery 1.10, scene-gradient-text-sweep 1.09 (next: rve-donut-chart 0.88, social-reel 0.87) |
| 4:3 | rve-masonry-gallery 1.00, rve-matrix-rain 0.97, rve-progress-bars 0.96 (next 0.85) |
| 21:9 | **social-reel 24.01**, rve-masonry-gallery 1.12, rve-title-split 1.06, rve-matrix-rain 0.93 (next 0.86) |
Everything else at every aspect is below 0.9%.

## 2. Fixed (found by the sweep, both generic to "frame wider than the 16:9 stage")
1. **social-reel at 21:9: 24.0% -> 0.22% (worst of 4 frames; 0.10 to 0.22).** The adapter's brand-tinted backdrop is an off-centre `radial-gradient(120% 120% at 50% 0%)` that the renderer draws as nothing; on 16:9 and narrower the 1920x1080 stage covers it, but on a wider frame it is visible beside the stage, and the export showed the default grey-blue instead of the brand tint over 24% of the frame. `SocialReelDesign` now draws, export only, the same gradient as a centred sized gradient in a moved clipped box (`sizedRadial`). The preview markup is unchanged (`data-batch3a-backdrop` keeps its off-centre gradient). Other aspects, same 4 frames: 16:9 0.29 (unchanged), 1:1 0.51 (unchanged), 4:5 0.87 (unchanged), 4:3 0.39 (unchanged), **9:16 1.48 -> 1.52** (see 3).
2. **rve-title-split at 21:9: 1.06% -> 0.21%, 4:3: 0.83% -> 0.20%.** The export-only blurred glow copy is an absolutely placed `<h1>` that the renderer laid out one word earlier than the outlined line ("YOU..." wrapped to the second line and its glow landed on the name line). Confirmed by forcing `white-space: nowrap` (1.06 -> 0.21). The design fits the headline on one line (`fitFontPx`), so `exportGlowNoWrap` is passed only when `fontPx * chars * 0.82 <= 0.88 * width` (the headline really fits); when the font size is clamped at its floor the copy wraps like before. Other aspects after: 16:9 0.81, 9:16 0.45, 1:1 0.80, 4:5 0.18 (unchanged), 4:3 0.20.
Tests: `webExportVariants.test.tsx` +2 (glow copy `white-space: nowrap` in the export only; social-reel export backdrop is a sized gradient, preview keeps the off-centre one). `TitleSplit.tsx` re-pinned in `starfieldUpstreamIntegrity` (export-only additions).

## 3. NOT fixed, with the measured cause
**The glyph-edge cause assumed in final19 (a fractional text baseline) is refuted.** I hooked `fillText` in the page (`harness/tplfix-snaptest.mjs`, `SNAP=<mode>`) to snap the baseline, in device space (round / ceil / floor / round+1) and in local space (round / ceil / floor), and re-measured social-reel (9:16, frames 130 and 60) and scene-gradient-text-sweep (9:16, frame 32). Baseline numbers 1.48 / 0.99 and 1.56. Results: round 1.48 / 0.99 (no change), ceil 1.44 / 1.11, floor 1.77 / 1.18, round+1 1.42 / 1.31, local round 1.45 / 1.00, local ceil 1.32 / 1.00, local floor 1.82 / 1.48; scene-gradient-text-sweep did not move in any device-space mode (1.56 to 1.58). No rule is better at both frames, so no generic baseline snap was added. `harness/probe-baseline.mjs` shows the layout baseline and the renderer's baseline agree exactly (difference 0.00 px for every text node of social-reel); the glyph outlines come from how the two rasterise the same placement.
- **social-reel 9:16 1.52 (frame 130).** Difference bands: top bar 11.8k px (avatar gradient and ring, plus handle), CTA card 12k px. Rolling the export by 1 px halves the CTA band (13.2k -> 6.6k) but this band is the whole card and pill outline, not only text: boxes and glyphs inside the scaled stage (x1.776) are snapped differently by the browser and by the renderer. Text alone (Follow, URL) matches to 0 px. The +0.04 versus before is the last pixel row (frame row 1919: the browser paints the stage's bottom edge, the new backdrop shows below it; 962 px).
- **scene-gradient-text-sweep 9:16 1.56 / 4:5 1.09.** Bands of the giant glowing glyphs; shifting a band by one pixel changes it by under 1% (8421 -> 8369), so it is glyph edge and glow raster difference, not placement.
- **rve-masonry-gallery 1.10 to 1.17 at 1:1 / 4:5 / 4:3 / 21:9 (frame 19 only; settled frames 0).** Edge pixel of a scaling card: browser has an intermediate (anti-aliased) colour, the export a hard edge (13.6k px along the six card outlines, only 214 px differ by more than 250 summed). No export-only markup change was found that makes the renderer anti-alias that edge without a canvas draw like shatter's; not built.
- **rve-matrix-rain 0.93 to 1.00.** Not above the bar except at the 1.00 on 1:1; no band is shifted (roll test: no gain); text-shadow glow and glyph raster.
- rve-progress-bars 0.96 at 4:3 and rve-donut-chart 0.88 at 4:5 are below 1% and were not investigated.

## 4. Proposed matrix changes (NOT applied to `matrix-rows.json` or `TEMPLATE_VERIFICATION_MATRIX.md`; no invented rows)
- Catalog sweep rows for 4:5, 4:3, 21:9: 146 / 146 designs produced stills, 0 blocked. Worst frame (of 4 per design) after the fixes: 4:5 1.10 (rve-masonry-gallery; scene-gradient-text-sweep 1.09), 4:3 1.00 (rve-masonry-gallery), 21:9 1.12 (rve-masonry-gallery); before: 4:5 1.10, 4:3 1.00, 21:9 24.01 (social-reel). Designs still above 1%: rve-masonry-gallery (4:5 1.10, 21:9 1.12, 1:1 1.17; 4:3 is exactly 1.00), scene-gradient-text-sweep (4:5 1.09, 9:16 1.56), social-reel 9:16 1.52.
- social-reel: add "21:9 24.01% -> 0.22% (backdrop beside the stage), all other aspects unchanged; 9:16 1.48 -> 1.52".
- rve-title-split: 21:9 1.06 -> 0.21, 4:3 0.83 -> 0.20 (glow copy kept on one line); 16:9 0.81, 9:16 0.45, 1:1 0.80, 4:5 0.18.
- Replace the open cause "glyph-edge baseline rounding" for social-reel / scene-gradient-text-sweep by "glyph and box edge raster inside a fractionally scaled stage; baseline snapping tested and rejected".

## 5. Not done
- scene-gradient-text-sweep, social-reel (9:16), rve-masonry-gallery, rve-matrix-rain not brought under 1% (causes above; no generic fix found).
- Only 4 frames per design; Firefox / WebKit not run; no MP4 verification in this slice.

Checks: `npx eslint --quiet` on the 5 changed src files clean; `npx vitest run src/features/personalization`: 650 files, 6589 passed, 1 failed (DemoPersonalizeProvider timing test, passes alone, 85/85), 10 skipped; `npm run check:docs` up to date.
