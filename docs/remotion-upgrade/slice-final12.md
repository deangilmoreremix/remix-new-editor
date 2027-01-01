# Slice final12 (agent C): remaining mg / rui / tpl WEAK library animations

Measured with `harness/libverify.mjs` (STABLE=1, ITEM_TIMEOUT_MS=500000, real Chromium, 0.8/1.6/2.4 s, production preview vs export) from head 546ad2901. Per-id rows: `evidence/final12/sweep-c.json` (`rows` as sweep-a.json, plus `regression`). Baseline run before any change: `evidence/final12/c0/report.json`.

## Result for the 21 ids: 8 PASS / 13 WEAK / 0 FAIL
- PASS because of this slice (render-time compat in `renderCompat.js`, preview untouched): `rui:transition-morph-shape`, `rui:transcript-scroll`, `mg:kb-cream-window`, `rui:gauge-dial`.
- PASS in the baseline run without any change (earlier merged work; the sweep-a WEAK rows were stale): `rui:perspective-marquee`, `tpl:free:card-flip-transition`, `tpl:free:community-chat`, `tpl:free:flip-page-transition`.
- Regression: 30 ids (14 whose code uses masks / clip-path url / tabular-nums, 16 random, seed 1212), all PASS.

## Fixes
1. `clip-path: url(#id)` (`applyClipPathUrlCompat`): the renderer ignores it. A userSpaceOnUse `<clipPath>` of path/rect/circle/ellipse/polygon (optional transform) is drawn to a canvas and used as a raster mask; the mask is removed again when the author drops the clip-path. transition-morph-shape: 35 % -> 0 px.
2. `calc(100% - Npx)` gradient stops (`resolveCalcStops` in `parseLinearLayer`) and baking of every parseable single-layer linear mask: transcript-scroll 77 % -> 0 px.
3. SVG mask with a viewBox but no width/height (`svgMaskFit`): browsers fit it contain/centred, the export stretched it. kb-cream-window: 74 % -> 0 px.
4. `font-variant-numeric: tabular-nums` (`applyTabularNumsCompat`): the renderer uses the tabular cell positions but draws the default digit shapes. Each digit is wrapped in an inline-block cell of the browser-measured width and the feature is switched off in the render copy (text node kept and restored per pass). gauge-dial now PASS, counter 47 % -> 28 %, donut-chart 7 % -> 4 %.

## Still WEAK (13) and why
- Backdrop-filter / blend / url filter (not baked, would need compositing the content behind an element): `rui:frosted-glass-wipe` (Chrome keeps the arriving scene to the panel edge, 57 %, export clips at 50 %), `rui:chromatic-aberration-wipe` (mix-blend-mode screen of three feColorMatrix copies, 99 %), `mg:c6508fa2` (backdrop-filter, 4 %), `tpl:free:lower-third-glass-card` (coverage metric 0.117 at 0.8 s only; faint wash, 1.6/2.4 s identical), `rui:liquid-text-morph` (feGaussianBlur + alpha-matrix goo filter).
- Glyph shape: `rui:counter` (the tabular "1" has a foot in the preview; the renderer cannot draw font alternates, cells now match), `rui:donut-chart` (4.0 % / 3.6 % vs 3 % limit).
- Glyph edge, visually identical: `mg:17a91a44` (5-7 %), `mg:53dd0f34` (9 % at 0.8 s), `mg:aa69b6e7` (3.5 % at one time), `mg:b30d07d4` (mask works in a probe; difference is text and 1 px box edge, 45 %).
- `mg:a9f9348f`: blurred inset box-shadow glow stronger in the export (5 %); `mg:a2abdfc4` image warp 5 % at 2.4 s.

## Merge note
For each row in `sweep-c.json` rows with status PASS or WEAK replace the same `id` in `src/data/libraryAnimationVerification.json` and recount (as slice-final7). Not edited here: that file and matrix-rows.json.

## Code and tests
`src/lib/editor/remotion/hyperframes/renderCompat.js`: new exports `resolveCalcStops`, `svgMaskFit`, `svgTransformMatrix`, `clipPathTarget`, `applyClipPathUrlCompat`, `tabularCells`, `applyTabularNumsCompat`; additive hunks in `parseLinearLayer`, `applyMaskCompat` (single-layer branch), `svgMaskToPng`, head of `applyRenderCompat`. Tests: `__tests__/renderCompatFinal12.test.js` (9 tests). No jsdom test for the DOM output of the tabular / clip-path passes (Chromium sweeps only).
