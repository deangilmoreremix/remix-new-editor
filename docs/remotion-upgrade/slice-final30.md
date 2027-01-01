# Slice final30: the bidi residues and per-character kerning

Base bafa56e53. Real Chromium only, no AI or paid calls, Remotion stays at 4.0.540. Probes were run in the browser (DOM `Range` rects per character, canvas `measureText`, a `fillText` hook around the web renderer) and each cause was reproduced before it was fixed.

## Causes found and fixed

| Group | Cases | Exact cause | Fix |
|---|---|---|---|
| Per-box kerning | ctl-lat-uchar, ctl-lat-uword, ctl-wrap-uchar, ctl-wrap-uword (glyphs off 3, 2, 7, 4) | Every per-word or per-character unit is an inline-block, which the browser shapes on its own: the kerning pair across its left edge (and across the space) is lost, so the row is wider than the one-run text. | `preview/unitKerning.ts`: left margin per unit = shaped(prefix + unit) - shaped(unit) - natural offset, measured with the layout engine's own `measureText` and the block's font. `MotionText` gets `host={textStyle}`. |
| Per-box kerning inside a forced run | lat-rlo-uchar (2), lat-rlo-wrap-uchar (18) | Plain inline units that carry LRO/RLO controls are separate bidi runs, so the pair is lost too. | `forcedKerningMargins`: the margins of a forced run are worked out in DRAWN order (reversed for RLO). Arabic units and letter-spacing-free units are left out (their drawn forms are not the measured letters). |
| Right-anchored token | he-wrap-uchar (305 hot px, export vs preview) | The exporter draws each token with `textAlign: right` at the DOM rect's right edge when the span's `direction` is rtl. A left-to-right glyph (a digit, a Latin letter) in such a span has a rect narrower than its canvas advance by the kerning pair with its right neighbour ("4." in "1,234.5"), so the export put the "4" 2 px left. | `readsLeftToRight` units get `direction: ltr` (no `unicode-bidi`, so the browser's ordering is unchanged), the exporter then anchors at the left edge. |
| Letter spacing in an Arabic script run | ar-lro-plain 82, word 133, uword and uchar 134, uline 133 | Chromium itemizes scripts over the logical text: a closing bracket takes the script its opening bracket had, so after "A (b)" the next " (d)" is still in the Arabic run and takes NO letter spacing (measured per character with the DOM rects). `analyzeRuns` only looked at the last letter, so `(d)` stayed spaced in the export and sat 1 px (2 px at 1080p, one letter-spacing) off. | `analyzeRuns` tracks the script with a bracket stack (measured on 11 strings, see the probe notes below). |
| Contextual hyphen | studio-he-rlo 86 hot px | The studio caption font raises the hyphen between digits (`calt`); the exporter draws "123", "-", "45" as three tokens and cannot. The hyphen sat 3 px lower in the export. | `DIGIT_JOINER` words in `StudioCaptionLine` are drawn without contextual alternates (the same rule the SVG stroke copy already had). |
| Table5 flagged rows (3) | Hebrew rowunits with LRO or RLO (188, 415, 568 px) | Not "unexplained kerning": the probe's per-character spans lost the Hebrew letter pair kerning inside a forced run, exactly the case above. The probe (bidiprobe.tsx) now draws its rowunits with the same `forcedKerningMargins` the product uses. | same function as above |

Probe notes (not kept as files): `A (d) A`, `A (b) PDF (d) A`, `A LRO(b) PDF (d) A`, `A RLO(b) PDF (d) A`: brackets take no spacing, letters do. `A LRO b PDF (d) A` and `... b PDF [d] ...` (Latin letter directly before): brackets keep spacing.

## Numbers (real Chromium, evidence in `evidence/final30/`)

- 59-case product check (`final27check.mjs`, limit 60 hot px, glyph agreement <= 2 px): 59 of 59 pass, 0 failures (was 46 pass, 13 flagged). Worst remaining export vs preview: studio-lat-rlo 54 (limit 60, unchanged), ar-lro-word 14.
- Largest glyph shift of a per-unit entrance against the plain render after the fix: ctl-wrap-uchar 1.23 px, ctl-wrap-uword 0.25, ctl-lat-uchar 0.10, lat-rlo-wrap-uchar 0.31, he-wrap-uchar 0.84 (before: up to 7 glyphs more than 2 px off). Per-unit drawing is therefore not pixel identical to the one-run text (inline-block origins are snapped by the browser); the floor is about 1.2 px, inside the 2 px glyph limit.
- table5 (75 rows): 0 flagged (was 3). Tables 104 / 67 / 16 / 10: 0 wrong each (unchanged).
- 31-case check (`final18check` + `final15-verify`): 31 of 31.
- Unit tests `unitKerning.test.ts` (9). eslint --quiet on changed files clean. `npx vitest run src/features/personalization` and `npm run check:docs`: 656+ test files, 659 files and 6670 tests pass; check:docs up to date.

## Honest notes

- `final27-verify.py` changed how it pairs glyphs of two pictures: it matched components sorted by x, which swapped two glyphs of different wrapped rows when their x differed by a sub-pixel (reported "glyphs off" with a 52 px y gap). It now pairs by nearest centroid. Before the matching change but with the kerning fix, ctl-wrap-uchar still showed 2 glyphs off purely from that artefact; real shifts are the numbers above.
- `bidiprobe.tsx` is a reconstruction of the product markup, so it was updated to apply the same margin function; the real product is covered by the 59-case check.
- The kerning margin needs a real layout engine (`remotionMeasurer`); in jsdom it returns null and nothing changes (so unit tests of the composition are unaffected).
- Not touched: hyperframes/renderCompat, design/shatter.

## NOT done / floor

- Per-unit text is not pixel identical to the one-run text; the browser snaps each inline-block origin, floor about 1.2 px per glyph (hot px against the plain render are in the hundreds, the check gates on glyph position).
- Kerning is restored for units drawn as boxes of their own and for forced runs. A non-forced mixed-direction row of plain inline units (for example Hebrew with Latin words, no override) is not corrected, because the units' resolved bidi levels are not known there; it was not found wrong in any of the 59 cases.
- The exporter itself (`@remotion/web-renderer`) still draws each word segment as its own canvas token; the fixes work around it in our markup, they do not change it.

## Proposed matrix wording (matrix-rows.json not edited)
- Bidi coverage: "Forced-direction (LRO/RLO) carry applies to headline, word and unit entrance, caption cues and studio captions; browser tables 104/67/16/10/75 at 0 wrong, 31-case product check 31/31, 59-case product check 59/59 (export vs preview at most 54 hot px, per-unit glyphs within 1.2 px of the one-run text)."
- Text kerning: "Per-word and per-character entrance units get the kerning pair at their left edge as a margin measured with the layout engine, so rows keep the width and glyph positions of the one-run text (within about 1.2 px); known floor: browser origin snapping of inline-block units."
