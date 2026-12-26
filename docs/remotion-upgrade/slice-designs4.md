# Slice designs4: the 16 designs still off from the preview, and the 63 blocked design/aspect cases

Branch `worktree-agent-ae07933220b318fb8` (based on `claude/remotion-upgrade-phase2-179740952425031`). Remotion stays 4.0.540. No AI or paid calls, no new GitHub Actions. Every export change is selected by `useWebExportCompat()` (export only); the preview markup is unchanged except for two inert `data-gts-*` attributes in gradient-text-sweep. Everything below was measured in real Chromium (preview screenshot of the production Player vs the production `captureCompositionFrame`). `matrix-rows.json` and `REMOTION_FEATURE_MATRIX.*` were not touched; proposals are at the end.

## 1. The 16 designs (16:9, worst of 12 frames over the whole clip)

Full table with causes and the renderer facts proven by probes: `BROWSER_RENDERER_COMPAT.md`, section "Slice designs4". Raw data: `evidence/designs4/compare-16-svg-fixtures.json` (default test pictures, which are SVG files) and `compare-16-png-fixtures.json` (`--raster 1`, PNG pictures).

- 13 of 16 are at or below 1% (worst frame, in percent): camera-shake 0.93 (was 3.03), thinking-bubble 0.01, neon-sign 0.01, rve-pulsing-text 0.67, rve-blinds-transition 0.60, brito-logo-intro 0.03, scene-gradient-text-sweep 0.40, gradient-text-sweep 0.47, rve-image-zoom-reveal 0.72 (0.15 with PNG pictures), logo-blur-reveal 0.01, rve-image-comparison-slider 1.07 with the SVG test pictures (0.54 with PNG), rve-ken-burns and rve-zoom-pulse 1.25 / 1.09 with SVG test pictures and **0.00 at all 12 frames with PNG pictures**.
- Camera-shake (the "cause unknown" one): the impact rays are an `<svg>` element with `opacity`, which the renderer applies twice (probe `d4-svgop-svg`: opacity 0.5 exports as 0.25). Export now puts the opacity on `stroke-opacity`. thinking-bubble had the same cause and is fixed generically (`compensateSvgOpacity` in `ExportOpacityGroups`, every svg element in the export).
- Not fixed, with the reason: shatter-reveal 1.09, scene-shatter-reveal 1.27 (36 rotated clipped fragments; the whole difference is a one pixel anti-aliasing hairline along fragment and glyph edges, no area differs); rve-rotating-carousel 1.16 (frames 6 and 43: the second card's text and picture are drawn over the front card in the export; read from the difference image, not isolated with a probe). The three SVG-picture designs (ken-burns, zoom-pulse, comparison-slider) stay above 1% only when the picture is an SVG file: the browser re-rasterises an SVG picture crisp at every scale, the renderer scales one bitmap. That is a renderer limitation, not fixable in the design; customer logos that are SVG files would show up to about 1.2% glyph-edge outlines in these three.
- logo-blur-reveal: the fix (export blur = blur x scale / sqrt(2)) is empirical: factor 0.7 gave 0.00%, 1.0 gave 1.71% at frame 19; the underlying reason was not isolated.
- Unit tests added: `__tests__/designs4Aspects.test.tsx` (tallCanvasHeight, labelFontSizeFor, slatHeightRatio, compensateSvgOpacity idempotence and React rewrites, applySvgAttributes, registry aspect lists of the nine designs). `catalogBatch3e.test.tsx` now asserts that SVG ids are unique (the export-only pulsing-text glow carries `useId` based ids) instead of asserting that there are none.

## 2. The 63 blocked cases (21 design x aspect pairs)

All nine designs are now responsive and declare `aspectRatios` = 16:9, 9:16, 1:1, 4:5 (Never removed: no design or id was removed). 16:9 is drawn as before (pixel scenes use the original 270 rows there; the other edits only act below a width/height of 1.2 or 1.3).

| Design | What changed for tall and square frames |
|---|---|
| four-tone-mono-titler, pixel-typewriter-quote, pixel-mosaic-transition, pourover-drip-fill-gauge, pixel-candlestick-ohlc | the internal pixel canvas keeps its 480 px width and gets more rows (`tallCanvasHeight` in `pixel-kit/render.tsx`) instead of a letterboxed 16:9 band; panels, apparatus, plot and readouts are re-anchored for the extra rows |
| slide-wipe, ink-spread-transition | label size from the shorter side, centred with side padding, up to 4 lines on tall frames (no more "Same-d..." cut) |
| brito-line-chart | legend stacks under the title below 1300 px width (`stackLegend`) |
| brito-promo | narrow layout: the feature callout sits above the screenshot, smaller hook/CTA type, long words wrap |

Verification (real Chromium):

- **Audit, 1752 cases (146 designs x 4 aspects x 3 data sizes): 1752 pass, 0 fail, 0 blocked** (669 s), design x aspect 584 pass / 0 fail / 0 blocked. Before: 1689 / 0 / 63. Raw: `evidence/designs4/template-audit-raw.json.gz`. `TEMPLATE_VERIFICATION_MATRIX.md/.json` updated (rows of the nine and the tallies; the designs2/designs3 sections were kept by hand; the generator was not re-run because it would drop them).
- 4:3 and 21:9 for the nine designs: 54 pass, 0 fail. The pixel-kit scenes still draw 21:9 as a pillarboxed band (that support was already declared by inference before this slice and was not changed).
- Stills looked at (9:16, 4:5, 1:1): full frame, no letterbox, text inside the frame. Sample: `evidence/designs4/nine-designs-9x16-f40.jpg` (frame 40, medium data). Remaining visual limits: slide-wipe shortens very long names with an ellipsis as it does at 16:9; the "PRODUCT" crop in brito-promo is the SVG test picture.
- **Preview vs export, 12 frames over the clip, 9 designs x 3 shapes** (`evidence/designs4/parity-nine-*.json`, PNG pictures): 9:16 worst 0.57% (slide-wipe), brito-promo 0.48%; 4:5 worst 0.74% (brito-promo), slide-wipe 0.67%; 1:1 worst 0.88% (brito-promo). Pixel scenes 0.00 to 0.38%.

## 3. Not done

- shatter-reveal, scene-shatter-reveal and rve-rotating-carousel remain at 1.09 to 1.27% (reasons above).
- Firefox/WebKit, other aspect shapes beyond the four plus 4:3/21:9 spot runs, and the pixel-kit 21:9 band are out of this slice.
- The audit asserts DOM/export properties, not parity; parity of all 146 designs was not re-run after these edits (only the 17 and the nine designs above were).

## 4. Proposed matrix row changes (not applied)

- Row for "16 designs still 1% to 3% off": change to "13 of 16 at or below 1% (SVG test pictures: ken-burns, zoom-pulse, comparison-slider above 1% only because the renderer scales SVG pictures as bitmaps, 0.00% with PNG); shatter-reveal 1.09, scene-shatter-reveal 1.27, rve-rotating-carousel 1.16 remain (edge hairlines, 3D draw order)".
- Row for "63 blocked design/aspect pairs": change to done: 1752 pass, 0 fail, 0 blocked (nine designs responsive for 9:16, 1:1, 4:5).

## 5. Files

Upstream copies re-pinned on purpose in `starfieldUpstreamIntegrity.test.tsx`: pixel-kit/render, four-tone-mono-titler, pixel-typewriter-quote, pixel-mosaic-transition, pourover-drip-fill-gauge, pixel-candlestick-ohlc, slide-wipe and camera-shake (their verbatim `upstream` hash dropped), ink-spread-transition, brito-line-chart, brito-promo, brito-logo-intro, rve-pulsing-text, gradient-text-sweep, rve-image-zoom-reveal, rve-image-comparison-slider, logo-blur-reveal. Harness: `harness/d4stills.mjs`, `d4scan.mjs`, `--raster 1` in `tplfix-compare.mjs`, `window.__useRasterFixtures` in `audit.tsx`, probes `d4-svgop-*` in `fx-probes.tsx`.
