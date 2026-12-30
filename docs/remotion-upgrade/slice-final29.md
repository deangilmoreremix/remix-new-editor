# Slice final29 (sweep i): the last two weak library ids

Base `bafa56e53`. Measured with `harness/libverify.mjs` (STABLE=1, ITEM_TIMEOUT_MS=500000), data in `evidence/final28/sweep-i.json` (46 ids: 6 targets + 40 random PASS ids, seed 29).

| id | before (px at 0.8 / 1.6 / 2.4 s) | after | status |
|---|---|---|---|
| hw-title | 702 / 746 / 2293 (10 / 10 / 30 %) | 0 / 0 / 0 | PASS (strict) |
| mg:53dd0f34 | 1306 / 1164 / 1064 (9.2 / 1.5 / 1.4 %) | 0 / 0 / 0 | PASS (strict) |
| mg:aa69b6e7, mg:b30d07d4 | PASS | 84 / 117 / 45 and 0 / 0 / 0 | PASS (strict) |
| mg:c6508fa2 | effective PASS (full-size preview rule) | same: strict 3 / 14016 / 13447, effective PASS | unchanged |
| tpl:free:lower-third-glass-card | effective PASS (codec round trip rule) | same: strict parity 0.117, effective PASS | unchanged |

Regression: 40 random PASS ids: 38 PASS, 2 WEAK (`code-scroll`, `rui:variable-font-morph`), both identical with the new pass switched off in the same sweep order and both PASS when run on their own with the pass on (see "Sweep-order artefact"). No id changed because of this slice.

## Code (`renderCompatFinal22.js`, hooked by one call at the end of `applyRenderCompatFinal20`; render-time only, preview unchanged)

### 1. hw-title: text drawn with its run around it (`applyTextContextCompat`)
The renderer draws text one word at a time (`findWords` + `fillText(word)`); a browser shapes the whole inline run. Caveat has contextual alternates, so a word with neighbours has other glyph forms than the word alone, and canvas `auto` also hints a TrueType font (3.5 % heavier ink) where the DOM does not.
- A raster probe (an OffscreenCanvas, the renderer's own font settings) compares each word alone with the word inside its run. Only text nodes where the ink differs are wrapped in a plain inline `<span data-hf22-ctx>` (no layout change) that carries the run text before and after (at most 40 chars, only neighbours in exactly the same font settings, so a variable-font weight animation is never mixed). Wrappers are removed and rebuilt on every pass.
- `Intl.Segmenter.prototype.segment` and `fillText` are patched once. While the renderer draws a wrapped node (its temporary span is the only element child of a wrapper) `fillText(word)` becomes: `save`, `textRendering = geometricPrecision`, clip to the word's own box (half a space either side), draw `before + word + after` at `x - advance(before)`, `restore`. Text in a CSS filter (blurred shadow copies), right-to-left text, text with `font-variation-settings` / `font-feature-settings`, and everything outside a wrapper are drawn as before.
- Result: hw-title 702 / 746 / 2293 px -> 0 / 0 / 0 at the three sample times, a Caveat run drawn per word now equals the DOM exactly.
- Generic: it applies to any font whose ink changes with its neighbours (the probe decides); in the 40-id regression nothing else was affected.

### 2. mg:53dd0f34: the 0.8 s smudge (`applyShadowCopySlackCompat`)
Probing by hiding layers in the export (copies hidden: no glow, 3031 px; copies unblurred: 2785 px and a grey ghost word; group marker removed: unchanged 1310 px) showed a ghost copy of the single word "Monthly" 145 px right of its place, blurred into the bright blob in the middle of the title. Instrumented `fillText` (copy: x 320.6, original: 175.6, other words equal) and a replay of the renderer's word measurement in the page: in the text-shadow copy "Monthly" measures at x 714.6 instead of 569.6. A copy is an absolutely positioned box exactly as wide as the element it copies; the renderer measures a word by splitting the node into before / word / after, which makes the line a hair wider than the box, the last word ("Revenue") wraps and the centred first line moves half a word (145 px) sideways. Only while measuring that one word, so only that word was misplaced.
Fix: each `[data-hf-ts-copy]` gets 2 px of room on the side its text is not aligned to (centred: 1 px each side; left aligned: right; right aligned: left). The text position does not change. 0.8 s: 1306 px -> 0. The final26 conclusion ("a blur tile / layer artefact next to the glow") was wrong; it was a misplaced copy, not the blur.
Evidence images: `evidence/final28/53dd0f34-{preview,before-export,after-export}-0.8.png`.

## Sweep-order artefact (not caused by this slice)
`code-scroll` (2.4 s: 36 k px, the export code window scrolled one line further than the preview) and `rui:variable-font-morph` (4 k px) are WEAK when run late in a 14+ id sweep, with identical pixel counts with this pass ON and OFF (kill switch used for the check, then removed), and PASS (0 px) when run alone or after a few ids. The 2.4 s code-scroll difference is the preview side lagging behind in a long-running preview page; not investigated further.

## Verification
- `npx eslint --quiet src/lib/editor/remotion/hyperframes`: clean. Unit tests `__tests__/renderCompatFinal22.test.js` (jsdom, 9 tests); `npx vitest run src/lib/editor/remotion` green; `npm run check:docs` green.
- Harness: `libverify.mjs` gained `INIT_SCRIPT` (a script injected into every page, for probes). The harness needs `PZ_PUBLIC=1` for the vendored blocks (the sha256 check fails against the SPA fallback page otherwise).

## Not done
- `code-scroll` / `variable-font-morph` sweep-order artefact: cause (preview page state in long runs) not found.
- The probe runs on every pass for every multi-node text run (cached per font / word); no cost seen in the sweep, but a very text-heavy scene (more than 400 text nodes) is left alone.
- Right-to-left text and `font-feature-settings` text keep the per-word drawing.
- mg:c6508fa2 and lower-third-glass-card stay strict-WEAK / effective-PASS (metric artefacts, see slice-final26.md).
