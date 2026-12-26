# Slice final14b (agent E): the 15 WEAK library ids

Measured with `harness/libverify.mjs` (`STABLE=1`, `ITEM_TIMEOUT_MS=500000`, real Chromium, 0.8/1.6/2.4 s, production preview vs export, port 5402, private vite cache dir) from head de5bcb740. Per-id rows: `evidence/final14/sweep-e.json` (`rows` = the 15 ids after the change, `baseline` = before, `regression`). Not edited here: `libraryAnimationVerification.json`, `matrix-rows.json`.

## Result for the 15 ids: 3 PASS / 12 WEAK / 0 FAIL (was 0 / 15)
PASS: `rui:chromatic-aberration-wipe` (99 % -> 0 px), `mg:a9f9348f` (3.6 / 5.1 / 5.4 % -> 0 px), `conic-progress-ring` (7 % -> 0 px).
Better but still WEAK: `rui:counter` 28 / 32 / 30 % -> 3.3 / 3.6 / 3.4 % (gate 3 %); `mg:c6508fa2` 0.9 / 4.3 / 4.2 % -> 0.8 / 3.2 / 3.1 %.
Unchanged WEAK: `rui:frosted-glass-wipe` (7.5 -> 8.0 %), `tpl:free:lower-third-glass-card`, `rui:liquid-text-morph`, `rui:donut-chart` (4.0 / 3.8 / 2.9 %), `mg:17a91a44`, `mg:53dd0f34`, `mg:aa69b6e7`, `mg:b30d07d4`, `mg:a2abdfc4`, `hw-title`.
Regression: 30 previously-PASS ids (15 whose code uses inset shadows / backdrop-filter / tabular-nums / url filters, 15 random, seed 1414): 29 PASS. `rui:slot-roll` is WEAK (13 %), but it is WEAK with the whole new pass switched off too (A/B run, same numbers), so it is not caused by this slice (it uses a monospace stack, not Inter).

## What was built (all render-time, preview untouched; `renderCompatFinal14.js`, hooked by one call at the end of `applyRenderCompat` and of `applyRenderCompatFinal13`; every pass first gives back its previous artefacts)
1. `applyColorMatrixFilterCompat`: `filter: url(#f)` on a layer that is composited as a group (mix-blend-mode) is dropped by the renderer, so the three channel copies of chromatic-aberration-wipe were screened unfiltered. A filter that is one diagonal `feColorMatrix` becomes a `mix-blend-mode: multiply` child of the gain colour. Probe in the renderer matched the browser; sweep 0 px at all three times.
2. `applyInsetShadowCompat`: the renderer never paints `box-shadow: inset`. Each inset layer (blur, spread, offset, rounded corners) is drawn in a canvas (evenodd frame, canvas blur, clipped) and shown as a picture inside the element. a9f9348f: 0 px. `box-shadow` itself is left alone (the spread pass owns it).
3. `applyTabularOneGlyphCompat` + `interTnumDigits.js`: the canvas cannot select Inter's `tnum`. For Inter the tabular outline of each digit (extracted with fontTools from the static Inter 4 OTF GSUB `tnum`, 9 weights) is drawn as an inline SVG path in the digit cell. conic-progress-ring: 0 px; counter: foot bar present, glyphs on the preview's positions. Only the font family `Inter` is handled, and only against the Inter static OTF used on this machine.
4. `applyMixedBorderCompat`: a rounded box with different border colours (`border-bottom-color: transparent` arc) is drawn by the renderer with the arc ending at wrong angles; the browser's corner joins are drawn in a canvas. c6508fa2's arc now matches.
5. `applyBackdropFilterCompat`: `backdrop-filter` is not painted. The nearest backdrop root is cloned, cut at the element, blurred with a plain CSS filter and drawn in a clipped sibling before the element. It draws a blurred backdrop in the export (visible in frosted-glass-wipe, c6508fa2, lower-third) but does not reproduce Chrome's edge handling.

## Not done and why
- frosted-glass-wipe: the preview shows the arriving scene up to 57 % under the panel, the export clips at 50 % (`clip-path: inset(0 50% 0 0)` is what the code asks for); I could not explain Chrome's backdrop-root / edge behaviour here, so 8 % remains.
- c6508fa2 (3.1 %): Chrome's backdrop blur shows mirrored arc / circle fragments inside the card edges; the clone does not.
- lower-third-glass-card: visually identical; at 0.8 s the export has a faint full-frame wash the preview does not (coverage metric 0.117). Not investigated further.
- liquid-text-morph: the goo filter is feGaussianBlur + an alpha-threshold feColorMatrix; no CSS-function equivalent exists and group `url()` filters are not resolved by the renderer. Not built.
- counter / donut-chart: remaining 3 to 4 % is 1 px anti-aliasing of the path-drawn digits and the other (non-tabular) text.
- 17a91a44, 53dd0f34, aa69b6e7, hw-title: glyph raster differences, not attempted. b30d07d4: the preview shows a soft mask edge and the box 3 px further left (41 vs 44 px); not diagnosed. a2abdfc4: image 15 to 20 px off vertically at 2.4 s; not diagnosed.

## Merge note
For each row in `sweep-e.json` `rows` replace the same `id` in `src/data/libraryAnimationVerification.json` and recount: 3 ids move to PASS (rui:chromatic-aberration-wipe, mg:a9f9348f, conic-progress-ring). Gotcha for whoever re-runs this: when a source file is restored by `cp` the vite instance served the stale module; restart vite (the harness page is in an iframe module graph).

## Code and tests
New `src/lib/editor/remotion/hyperframes/renderCompatFinal14.js`, `interTnumDigits.js` (generated), `__tests__/renderCompatFinal14.test.js` (12 tests; folder 126 tests pass). One-line hooks in `renderCompat.js` (end of `applyRenderCompat`) and `renderCompatFinal13.js` (end of `applyRenderCompatFinal13`). Harness: `harness/vite.e.config.mjs` (private cacheDir variant of vite.layers.config.mjs).
