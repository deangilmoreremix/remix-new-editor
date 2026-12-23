# Slice final8 (agent B): HyperFrames WEAK ids and shatter designs

Measured in real Chromium with `docs/remotion-upgrade/harness/libverify.mjs` (`STABLE=1`). Per-id results: `docs/remotion-upgrade/evidence/final8/sweep-b.json` (50 ids).

## Counts for my 20 hf ids
6 PASS (was 0 of these), 14 still WEAK, 0 FAIL.
- Now PASS: aurora-drift, cursor-drag-drop, hw-arrow, hw-path-text, thread-message-stack, camera-dolly-zoom.
- cursor-drag-drop and hw-arrow pass only with the new `STABLE=1` harness option: the old fixed 3.5 s wait screenshotted the preview before the block had rendered on a loaded machine.
- Still WEAK: avatar-group-hover, code-scroll, code-slice-hero, conic-progress-ring, hw-title, icon-morph-beat, magnetic-cursor, mk-placeholder-grid, oversized-cursor, perspective-marquee, rgb-glitch-text, tilt-card, yt-prism-title, zoom-through-transition.
- Regression sweep: 30 random previously-PASS hf/mg ids (seed 8), all 30 still PASS.
- hw-title improved 93-111% -> 10/11/30% mismatch (worst frame 0.30 of the area before the 3% gate; still WEAK). conic-progress-ring: ring now drawn in export (35k -> 30k px mismatch at 1.6/2.4 s; ring edge and the "100" text still differ). code-slice-hero: 0/0.9/10%.

## What changed (shared code, small hunks)
- `renderCompat.js`: color()/oklch inside gradients to rgba; `0px` mixed stops; explicit first/last stops (renderer mis-places omitted ends); conic-gradient bake; `url()` background bake; `perspective()` + `preserve-3d` flattened to `perspective(P) matrix3d()` per participant; svg `<text>` gets the data: @font-face copied into the svg; translucent text with text-shadow gets alpha 1-sqrt(1-a) (renderer draws the glyph twice); `background-image:none` bakes are lifted each pass so per-frame gradients are re-baked.
- `BlockClip.jsx` (shared): `withoutAncestorScale` (block scripts measured through the player scale transform in preview); `rasterRadials` bakes background colour under the canvas; generated `data-hf-layer` images skip the asset policy (a 1080p PNG data: URL exceeded `MAX_DATA_URL` 2 MB and was blanked: thread-message-stack).
- `harness/libverify.mjs`: opt-in `STABLE=1`.
- Tests: `hyperframes/__tests__/renderCompatFinal8.test.js` (12 tests); folder 69 passed.

## Root causes found but NOT fixed
- avatar-group-hover: renderer mis-places bordered circles under a `scale(3.5)` parent.
- tilt-card, perspective-marquee: 3D scenes; text missing / offset.
- rgb-glitch-text: red layer over ink layer in export; not reproduced in a minimal probe.
- magnetic-cursor, zoom-through-transition, yt-prism-title, icon-morph-beat, oversized-cursor (t0.8 only), mk-placeholder-grid (t0.8 only), code-scroll (t2.4 text offset), code-slice-hero (flipping tiles missing at t2.4): not diagnosed to a fix.
- conic-progress-ring: "100" label uses `font-variant-numeric: tabular-nums`; a probe shows the export mis-lays glyphs with it (about 34k px vs 0 without). Likely renderer limit; unfixed.

## Shatter designs (shatter-reveal 1.09%, scene-shatter-reveal 1.27%): NOT brought to <=1.0%
Not changed. Probes (htmlprobe, one fragment, white 240x150 box on black):
- Rotated `overflow:hidden` edge differs by about 526 px per fragment at 20 deg (0 px at 0 deg), identical for `overflow`, `clip-path: inset()` and `polygon()`: the renderer rasterises the rotated clip edge with different coverage (edge pixel 243 vs 232). An unclipped rotated box differs by only 71 px.
- Group opacity: without `ExportGroupMarker` 10426 px; with it 284 px. The design already uses the marker.
- Gradient + text fragment: 0 px at rotation 0, ~580 px when rotated and clipped.
So the residual is the rotated clip edge, summed over all fragments. A fix would replace the clip with a pre-rasterised mask, which I did not try. tplfix-compare on the real designs was not completed (memory pressure killed it).

## Proposed matrix row changes
- Library animations: 603 PASS / 62 WEAK becomes 609 / 56 for these ids once merged (this agent only).
- Add a row note: translucent text with text-shadow draws twice in the web renderer (compensated); conic and `url()` backgrounds and 3D `perspective` are baked/flattened at render time.
- Text designs shatter-reveal / scene-shatter-reveal: remain WEAK with the rotated-clip-edge cause documented.

## Merge procedure for the coordinator
Do not overwrite `src/data/libraryAnimationVerification.json`. For each entry in `evidence/final8/sweep-b.json` `results`, replace the same-id row in `LIBRARY_ANIMATION_VERIFICATION.json` and the data file (fields id, kind, exportMs, times, parity, maxUnionMad, maxMismatchPx, status, reason, strictStatus), then recompute the totals. Merge the other agent's file the same way; ids do not overlap. Use the `STABLE=1` setting for any re-run.

## Harness notes
Run libverify with `PORT=5373 CHROMIUM_PATH=... STABLE=1 ITEM_TIMEOUT_MS=500000`. `npx vite` leaves the node child running when its wrapper is killed, serving stale modules; restart with `--strictPort` and kill by explicit pid. Do not edit watched src files during a run.
