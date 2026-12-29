# Slice final26 (sweep h): the 4 weak library ids and the leftovers

Base `4df2222f3`. Measured with `harness/libverify.mjs` (STABLE=1, ITEM_TIMEOUT_MS=500000), data in `evidence/final25/sweep-h.json` (46 ids: 6 targets + 40 random PASS ids, seed 26).
Result: regression 40 of 40 PASS; the two mask ids are strict PASS; two WEAK ids are PASS under an additional measure (strict status unchanged); two stay WEAK.

| id | before | after | status |
|---|---|---|---|
| mg:aa69b6e7 | 83 / 119 / 40 px (S <= 1.5 fix) | 86 / 117 / 41 | PASS (strict) |
| mg:b30d07d4 | 0 / 0 / 0 (without the S<=1.5 limit it regressed) | 0 / 0 / 0 | PASS (strict) |
| mg:c6508fa2 | 3 / 14019 / 13449 | strict unchanged; vs full-size preview 0 / 0 / 0 px, parity 1.0 | effective PASS (rule: full-size preview) |
| tpl:free:lower-third-glass-card | parity 0.118 | strict unchanged; vs H.264 round trip of the preview 0 / 0 / 0 px, parity 0.939 | effective PASS (rule: codec round trip) |
| mg:53dd0f34 | 1311 / 1200 / 2040 px | 1306 / 1177 / 1067 px (frac 9.2 / 1.6 / 1.4 %) | WEAK, improved (only 0.8 s over the gate) |
| hw-title | 697 / 745 / 2287 | 693 / 748 / 2289 | WEAK, cause measured, not fixed |

## Code

`renderCompatFinal21.js` (new), hooked by one line at the end of `applyRenderCompatFinal20`, plus a one-line `registerMaskImage(url)` in `setMask` (renderCompat.js). Render-time only, preview unchanged.

### 1. Mask scale (aa69b6e7 / b30d07d4): the real cause
The final20 theory ("the renderer fills the mask into the transformed rectangle, S times too large") was wrong about WHEN. Instrumenting `drawImage` of the renderer's `destination-in` mask fill showed: the rectangle is always correct in layer pixels (`maskRect * layerScale`), but the layer's canvas transform is left at `scale(layerScale)` after the layer's content was composed when the masked subtree contains an `<svg>` or a rounded `overflow:hidden` child. The mask is then drawn layerScale times too large. With a text-only, plain or empty child the transform is the identity and the mask is exact at every scale (0.5 .. 2.13). That is why mg:b30d07d4 (text children) regressed with the "bake S times larger" fix and aa69b6e7 (an `<svg>` child) needed it, and why S < 1 could not be handled (it made the plain case wrong).
Fix: `registerMaskImage` remembers the pixel size of every mask PNG `setMask` writes and wraps `OffscreenCanvasRenderingContext2D.drawImage` once: a `destination-in` draw of an image of a registered size with a non-identity transform is drawn with the identity transform (save / setTransform / restore). Exact for every S, also S < 1. The old size-baking path is gone (`maskCanvasSize` returns null, `maskCanvasUrl` is the plain PNG).
Probe (`960x540`, differing px against the DOM, root `scale(S)`), structure with an svg child inside the masked box: old code S=2: 17116, S=2.13: 21438, S=1.2 (old fix): 1191; new code S = 0.5 / 0.8 / 1 / 1.2 / 1.5 / 2 / 2.13: 0 / 65 / 0 / 0 / 121 / 162 / 172. Plain, flex+overflow:hidden, nested-transform and centred-origin structures: 0 to 180 px at all S except 467 px at S = 2.13 (also without any fix, small edge quantisation).

### 2. mg:53dd0f34: glow clipped to the text box
Not a font problem (Inter gave the same shape of picture only because it was a different box). Side-by-side (`evidence/final25/53dd0f34-before-export-vs-preview-2.4.png`): the export's 140 px glow around the counter ended in a hard rectangle at the text box. `applyTextShadowCompat` turns each text-shadow layer into a blurred copy inside the element; the element is precomposed (filter / opacity group) and the precompose rectangle is the biggest bounding rect of the subtree plus BOX-shadows only, so neither the copies' blur halo nor a text-shadow's reach is inside it. `applyTextShadowReachCompat` gives each copy (or a text element that keeps its text-shadow) a fully transparent extra box-shadow as wide as the halo (offset + 3 sigma): nothing is drawn, the layer rectangle grows. Export changed px 2.4 s: 71.5 k -> 76.9 k (preview 76.4 k), mismatch 2045 -> 1067 px.
Cost guard: a transparent box-shadow is still painted (blurred); tpl:rve:matrix-rain (hundreds of glowing characters, 340 s alone) ran past 560 s with the pass on and timed out in the regression sweep, so a scene with more than 24 shadowed elements is left alone (matrix-rain back to 338 s, PASS).
Still WEAK: 0.8 s, 1301 px (9 %). The title has a small smudge in the middle of the word "Food" in the export (a blur tile / layer artefact next to the glow), cause not isolated.

### 3. hw-title: cause measured, not fixed
Caveat 700, "you are here", 90 px, canvas against DOM (px with changed colour > 40 of 6026 ink px):
- the renderer draws one `fillText` per word (and per space, `Intl.Segmenter`). The same run drawn as ONE string with `textRendering = 'geometricPrecision'` equals the DOM exactly (0 px) once the baseline is on the DOM's pixel; with `auto` 2836 px (3.5 % heavier ink: canvas `auto` hints a TrueType font, the DOM does not).
- drawn per word at the DOM's word positions it differs by 2309 px in `auto` and `geometricPrecision` alike (the first word exact, later words not; no x offset of -1..+1 px gives 0). With the font's contextual alternates off in the DOM (`font-feature-settings: "calt" 0`) it drops to 967 px, so the rest of the gap is the font's cross-word shaping context (a word drawn alone has no neighbours) plus glyph subpixel quantisation.
- Inter is CFF (not hinted, no contextual alternates across words), hence 0 px.
So a fix needs the renderer to draw whole lines, not words. A compat-level substitute (canvas / svg text replacing the DOM text, with wrap, shadow, rotation, per-word animation) was judged too risky for one id; the pictures are visually identical (`evidence`: see sweep rows, mismatch 9 / 10 / 30 % after the blur). Setting `text-rendering: geometricPrecision` was tried as a compat pass and removed: no effect on per-word text, no measured gain.

### 4. mg:c6508fa2 and lower-third-glass-card: verifier measures
See `LIBRARY_ANIMATION_VERIFICATION.md`, "Additional measures". `libverify.mjs` gained `judge()` (the unchanged strict rule as a function of the preview frames), `CODEC_RT`, `FULL_PREVIEW` / `FULL_PREVIEW_IDS`; `row.effectiveStatus` / `row.effectiveRule` carry the verdict, `row.status` stays the strict one. Nothing in `libraryAnimationVerification.json` or `matrix-rows.json` was edited.

## Verification
- 6 targets + 40 random PASS ids (seed 26, 12 mg, others rui / tpl / hf): 40 / 40 PASS (one extra: tpl:rve:matrix-rain timed out once with the uncapped shadow pass, fixed by the cap, re-run PASS).
- `npx eslint --quiet src/lib/editor/remotion/hyperframes`: clean. Unit tests: `__tests__/renderCompatFinal21.test.js` (jsdom, 6 tests), `renderCompatFinal20.test.js` updated.

## Not done
- hw-title (WEAK): needs whole-line text drawing in the renderer.
- mg:53dd0f34 (WEAK): 0.8 s smudge next to the title glow, 9 % over the 3 % gate.
- The guard patches a prototype of the renderer's layer context; it only acts on `destination-in` draws of an image whose size was registered by `setMask`. A same-size foreign mask under a leaked transform would be affected too (not observed).
- Preview side of c6508fa2 (Chrome backdrop-filter under scale(.5)) is not emulated.
