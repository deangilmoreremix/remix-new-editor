# Slice final20 (sweep g): the last WEAK library ids

Base `f7480b889`. Measured with `harness/libverify.mjs` (STABLE=1, ITEM_TIMEOUT_MS=500000), data in `evidence/final20/sweep-g.json`.
Result: 36 ids run, 32 PASS, 4 WEAK. Of the 6 targets: 2 fixed (PASS), 1 improved, 3 documented. Regression check: 30 random currently-PASS ids, 30 PASS.

| id | before (px at 0.8/1.6/2.4 s) | after | status |
|---|---|---|---|
| mg:17a91a44 | 1 / 5605 / 5142 (7.2 %) | 1 / 0 / 0 | PASS |
| mg:aa69b6e7 | 82 / 1181 / 45 (3.5 %) | 83 / 119 / 40 | PASS |
| mg:c6508fa2 | 4005 / 14022 / 13451 | 3 / 14019 / 13449 | WEAK (preview artifact) |
| mg:53dd0f34 | 1311 / 1200 / 2040 | unchanged | WEAK (fallback font) |
| hw-title | 697 / 745 / 2287 | unchanged | WEAK (Caveat raster) |
| tpl:free:lower-third-glass-card | 0 / 0 / 0, parity 0.118 | unchanged | WEAK by metric artifact |

## Code (all render-only, preview unchanged)

`renderCompatFinal20.js`, hooked by one line at the end of `applyRenderCompatFinal14` (`+ applyRenderCompatFinal20(root, doc)`).

1. `applyTextBaselineSnapCompat` (17a91a44). Blink snaps a text baseline to a whole pixel in the local space of the nearest scaled ancestor before the transform; the renderer places words at `rect.top + ascent + half leading` and never snaps (probe: scale(2.4) root, baseline 268.5 local: DOM 645.6, renderer 644.4). The pass measures the baseline, computes the snap and moves the text with `position:relative; top` (marker `data-hf20-bs`, undone on every run). Standalone probe pink rows: ref 477-691, render before 475-689, after 477-691.
2. `maskCanvasUrl` (aa69b6e7). The renderer fills a mask image into the element's TRANSFORMED rectangle inside a layer laid out in local pixels, so a mask under `scale(S)` ends up S times too large (edge = 0.16 * W * S^2: probe S=1.2: 479 vs ref 456, S=2: 952 vs 762, S=1 exact). The baked PNG is drawn into the top-left 1/S of an S-times canvas. **Not a pure one-line hook**: two call sites in `renderCompat.js` `applyMaskCompat` changed (`setMask(el, maskCanvasUrl(el, c, w, h, doc))`). Limited to 1.005 < S <= 1.5: mg:b30d07d4 (S = 2.13, mask on an overflow:hidden flex box that grows) is drawn correctly without it and is cut to 1/S with it (4213 px, parity 0.37, caught by the regression sweep); why it differs at 2.13 is not understood (a guard on overflow did not separate the cases). S < 1 cannot be fixed (`destination-in` clears outside the drawn rect). SVG-wrapped masks are refused by the renderer (raster only).
3. `applyBackdropScaleCompat` (c6508fa2, 0.8 s only). The backdrop picture inside a glass card that is itself scaled (spring-in) was sized for the backdrop root's scale; now scaled by root scale / wrapper scale. 0.8 s: 4005 px -> 3.

## Findings without a code fix

- **mg:c6508fa2 1.6 / 2.4 s**: Chrome preview artifact. `backdrop-filter: blur(10px)` under an ancestor `scale(.5)` (and under deviceScaleFactor .5) draws mirrored and duplicated backdrop fragments at the card edges. Probe: 10468 px against the 1x render downscaled; blur ~0: 2199; `zoom:.5`: 77; unscaled iframe: 0. Preview rendered at 1920 (`dsfcheck.mjs` FULL=1): 1.6 s 14022 -> 0 px, 2.4 s 13451 -> 0 px, so the export equals the correct picture. Emulating the glitch would worsen real exports. Merge note: keep as a known preview-raster artifact.
- **mg:53dd0f34**: Montserrat is not loadable offline, the bold serif fallback gives a wrong glow in the renderer (probe: weight 600/700 13617 px, 400 0 px, Inter 600 0 px). `ANIM_PROPS={"fontFamily":"Inter"}` PASSES (95/781/2398 px, 2.3 %). Probably PASS where the font is available; not verifiable here. Renderer-side cause not isolated.
- **hw-title**: Caveat glyph raster differs even at FULL raster (718/799/2302 px). A plain div "you are" reproduces it (ink ratio 1.034, 1751 px; Inter 0 px). Not caused by rotation, shadow, sweep colours or word spans; word geometry matches within 0.02 px.
- **tpl:free:lower-third-glass-card**: the strict metric is the problem, not the render. mismatchPx 0. The preview wash sits exactly on the 40-level coverage edge: 285824 px in sum-diff [40,42) in the preview vs 307918 px in [42,44) in the export (preview mask 39877 px, export 347392). An H.264 round trip of the preview frame itself (yuvj420p, bt709, 1119k / crf23 / crf18) gives 321145 / 321878 / 321097 mask px: parity preview vs round-tripped preview 0.124, round-tripped preview vs export 0.943, blurred mismatch 0. At 1.6 / 2.4 s everything agrees. No override added. Merge suggestion: compare against the codec-round-tripped preview, or use a hysteresis threshold.

## Merge notes

Do not hand-edit `libraryAnimationVerification.json`; on regeneration mg:17a91a44 and mg:aa69b6e7 move to verified. Remaining weak: c6508fa2, 53dd0f34, hw-title, lower-third-glass-card (all documented above).

New harness files: `dsfcheck.mjs` (re-takes the preview at DSF 2 or FULL=1), `compare-dsf.py`, `codec-roundtrip.py`; `libverify.mjs` gained `KEEP_MP4` and `ANIM_PROPS` env vars. Tests: `__tests__/renderCompatFinal20.test.js` (12 jsdom tests).

## Not done

hw-title and 53dd0f34 renderer-side causes; c6508fa2 preview artifact not emulated; why mg:b30d07d4 differs at S = 2.13 (mask fix limited to S <= 1.5); S < 1 masks.
