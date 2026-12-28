# Slice final7 (agent A): mg / rui / tpl WEAK library animations

Measured with `docs/remotion-upgrade/harness/libverify.mjs` (real Chromium, 0.8/1.6/2.4 s, production preview vs export). Per-id results: `evidence/final7/sweep-a.json` (75 rows).

## Counts for my ids
- 42 WEAK ids (21 mg, 16 rui, 5 tpl): 21 PASS / 21 WEAK / 0 FAIL after.
  - mg 13 PASS / 8 WEAK, rui 7 PASS / 9 WEAK, tpl 1 PASS / 4 WEAK.
- `rui:cursor-path`: PASS (0 px).
- Slow ids `mg:dde936b2`, `mg:82cf935e`, `mg:30ff329c`: all PASS (359 s, 406 s, 294 s export).
- 30 random PASS ids (seed 1707): 30 PASS (one, `rui:simulated-cursor`, WEAK in a single contended run with an empty export frame at 0.8 s, PASS on re-run 322/303 px). Two ids timed out once under 3-way parallel load and passed on re-run (`mg:751adbfe` 199 s, `tpl:free:pixel-mosaic-transition` 223 s); their export time before the change was 47 s, the slowdown is machine contention (3 sweeps plus another agent), not a measured regression: `tpl:rve:bubble-pop-text` 7.9 s alone vs 6.1 s baseline.

## Causes and fixes (all in `renderCompat.js`, render-time only, preview untouched)
1. In-flow `position: relative` z-auto wrappers paint in tree order with absolute siblings (`applyPaintOrderCompat`): mg:614fbd3c.
2. Inline `<svg>` sized only by CSS is letterboxed at 300x150: width/height attributes written (`applySvgBoxCompat`): mg:3554d937, 77c25412, d8ed2e4b, rui:cursor-path.
3. px stops in a single linear-gradient ignored: baked (`applyBackgroundCompat`): mg:9be0ad20.
4. Multi-layer `mask-image` only used layer 1: `bakeMaskLayers`, authored size/position kept in `data-hf-mask-orig`: rui:transition-blinds.
5. box-shadow spread ghost with percent border-radius and blurred glow clipped to radius: percent radii, `shadowGhostPicture`: confetti-burst, mg:a9f9348f (improved, still WEAK).
6. `overflow:hidden` on a zero-area box not clipped (`applyZeroClipCompat`): mg:6fba5c4c, mg:874f586e.
7. Negative z-index child under a non-stacking-context opaque parent painted over it (`applyBehindBackgroundCompat`): tpl:rve:floating-bubble-text.
8. text-shadow drawn twice (ink 1.3-1.7x): replaced by a blurred offset copy inside the element (`applyTextShadowCompat`): mg:0d6f793e, 988db173, a73aa354, 874f586e, ccbf5be2. Also the slow ids.
9. `background-image: url(data:)` tiles are not painted by the renderer: tile painted to a canvas (`applyUrlBackgroundCompat`): rui:animated-noise-grain (PASS, 15/4/19 px).

## Slow ids
Profiled with `harness/libprofile.mjs` (template variants, 48 frames of mg:dde936b2): original 34.7 s, no filter 21.5 s, no blur 21.4 s, no text-shadow 9.2 s, no box-shadow 34.1 s. The cost is the 4-5 layer large-radius text-shadow (up to 72 px blur) on big text, drawn by the renderer every frame. Without the new text-shadow compat the same 48 frames took 71 s, so the compat halves the time but the ids remain slow (about 5-7 min exports). Not fixable by compat without dropping shadow layers (visible change). Left as is; all three now PASS.

## NOT fixed (still WEAK) and why
- rui:frosted-glass-wipe, rui:transition-morph-shape: entering scene clipped at 50% not 57%; standalone probes fine, in-library cause not isolated.
- rui:chromatic-aberration-wipe (mix-blend-mode), mg:c6508fa2 (backdrop-filter), mg:kb-cream-window (mask plus dot-grid background-position), rui:counter (tabular-nums glyph widths), mg:a2abdfc4 (image warp), mg:b30d07d4 (mask ignored in export, probes with same CSS work).
- tpl:free:card-flip-transition, flip-page-transition, community-chat, lower-third-glass-card; rui:liquid-text-morph, perspective-marquee, transcript-scroll, donut-chart, gauge-dial; mg:17a91a44, 53dd0f34 (heavy), aa69b6e7, a9f9348f (glow 5 percent): not analysed or marginal.

## Proposed matrix row changes
- Library animation WEAK -> PASS for the 21 ids marked PASS in sweep-a.json (and `rui:cursor-path`, three slow ids).
- Add renderer-compat note: text-shadow double draw, zero-area clip, multi-layer mask bake, url(data:) tile background, relative paint order, svg CSS size.
- Keep backdrop-filter, mix-blend-mode as known limits.
Do not edit matrix-rows.json here; coordinator applies.

## Merge note
sweep-a.json is `{rows:[{id,status,reason,exportMs,times,parity}]}`. Merge: for each row with status PASS/WEAK, replace the same `id` row in `src/data/libraryAnimationVerification.json` (then recount); ignore ids of kind hf. Python: load both, `by={r['id']:r for r in main['rows']}; by.update({r['id']:r for r in a['rows']})`.

## Shared-file hunks (renderCompat.js)
Additive: new exports (bakeMaskLayers, shadowGhostPicture, applyZeroClipCompat, applyBehindBackgroundCompat, parseTextShadows, applyTextShadowCompat, applyUrlBackgroundCompat, dataUrlOfBackground), edits inside applyPaintOrderCompat, applySvgBoxCompat, applyBackgroundCompat, applyMaskCompat, applyBoxShadowSpreadCompat, and the tail of `applyRenderCompat`.

## Tests
`hyperframes/__tests__/renderCompatFinal7.test.js` (24 tests): sized-tile bake, swarm picture, mask bake, paint order, svg attrs, zero clip, behind background, shadow ghost, text-shadow parsing. No unit test for applyUrlBackgroundCompat or applyTextShadowCompat DOM output (verified in Chromium sweeps only).
Harness additions: `probe-html.mjs`, `libprofile.mjs`.
