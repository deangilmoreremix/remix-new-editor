# Slice final10: early-frame blur, bracket pairs, stray punctuation strokes

Base `546ad2901`, Remotion stays 4.0.540, no package change, no new renderer. Evidence in `docs/remotion-upgrade/evidence/final10/`. Harness: `harness/stroke2check.mjs` (+ new cases, `EXTRA` probe hook), `harness/stroke2-verify.py` (+ region check), `harness/glyphprobe.mjs` (+ punctuation cases, mirror-aware), new `harness/blurprobe.{html,tsx,mjs,py}` (exporter filter probe), `harness/spikes.py`, `harness/pspikes.py`. All numbers measured in real Chromium (preview = live Player, export = `renderStillOnWeb` path, 1920x1080 frame).

## 1. Early-frame blur: cause and fix

Cause (two exporter behaviours, found with `blurprobe` on minimal compositions, then on the product DOM):
1. `@remotion/web-renderer` draws a canvas `filter` as a REPLACEMENT: the innermost element's filter wins and every ancestor's is dropped. Staggered blur-in text had the block's `blur(textReveal)` on the block AND `blur(unit)` on each unit; the browser stacks them (preview blurrier), the exporter kept only the unit's (`base-blur-line@8`: export text was nearly sharp).
2. The exporter draws a glyph once per text-shadow and once more for the fill, each draw blurred or faded on its own, so blurred (or translucent) text with the default shadow accumulates alpha at its soft edges: export bolder and brighter. Whole-block blur-in (no stagger) had this too: `block-blur@4` MAD 10.11.

Fix: `motionFx.foldBlurPx` folds the block blur into each unit (root-sum-square = two Gaussians in a row; preview look unchanged), the block no longer sets a filter in stagger mode (composition, ring underlay, `OutlineStrokeUnderlay.rowUnits`, `MotionText.revealBlurPx`). `TextOpacityGroup.BlurGroupMark` (opacity 0, `mix-blend-mode: multiply`, covers 3 sigma) inside every blurred element makes the exporter compose it as ONE group and blur the group, with the halo area widened so it is not cut at the box. Same mechanism the translucent-text fix already used.

Measured, text-region MAD (limit 6) / whole-frame MAD (limit 1) before -> after:
| case | before | after |
| --- | --- | --- |
| mixed-blur-char @5 / @9 | 17.91 / 6.20 | 1.23 / 2.08 |
| mixed-blur-word @8, mixed-blur-line @8 | 8.81, 16.15 | 2.02, 3.11 |
| mixed-travel-blur @8 | 9.58 | 1.79 |
| base-blur-char-outline @5 / @9 (plain Latin) | 19.67 / 8.68 | 1.40 / 3.11 |
| base-blur-line @8 (no outline), whole frame | 1.790 | 0.212 |
| base-blur-char @5 (no outline), whole frame | 0.598 | 0.077 |
| block-blur @4 / @8 (new, no stagger), whole | 10.11 / 6.00 | 0.405 / 0.462 |
| block-blur-outline, -multi-outline, -mixed-outline @4 (new), region | 15.3 / 15.7 / 16.6 | 1.71 / 1.62 / 1.33 |

Region-specific assertion added to `stroke2-verify.py`: for every blur entrance with an outline the RED mask of preview and export must overlap (IoU >= 0.6) and region MAD <= 4.5. Measured IoU 0.73 to 0.94 for stagger cases, 0.82 to 0.89 for the block cases (was 0.13 to 0.55 / 0.36 to 0.41). Full sweep: 271 of 285 checks pass; the 14 non-passes are the generic "true SVG stroke" check on cases with no outline (gradient-only and plain blur baselines, same as final4/6/9). Every preview==export, thickness and region check passes.

Not covered: Firefox/WebKit; captions (`CaptionsLayer`) were not changed.

## 2. Paired brackets: the stroke was right, the EXPORTED TEXT was wrong

The "stroke sits 3 px inside the glyph" is not a stroke defect. The exporter draws each word as a lone canvas token, left to right, and never mirrors a bracket; the browser (preview) and the SVG stroke do. So in the export the WHITE bracket was the wrong way round: pure Arabic `خدمات (التدفئة) والتبريد` exported as `خدمات )التدفئة( والتبريد` (preview correct; `evidence/final10/brackets-export-vs-preview-after.png` shows the fixed export). 572 stray stroke pixels on that line before, 0 after. This affected every right-to-left text with brackets, guillemets or angle brackets, outlined or not.

Fix (`OutlineStrokeUnderlay`: `analyzeRuns`, `realRuns`, `resolveBrackets`; used by composition, `MotionText`, `strokedParts`): the paragraph is analysed once (UAX #9 BD14 to BD16 pairing with the 63-deep stack and canonical equivalents, rule N0 for pairs, N1/N2 for single mirrored characters, isolates (LRI/RLI/FSI) resolved as their own paragraph, EN/AN count as R); a character at an odd level is written as its mirror counterpart inside a left-to-right isolate between two RLM, which draws the same glyph in the browser and in the canvas and keeps the place the bidi algorithm gave it. The stroke copy keeps the real glyph; `bidiContext` now gives a paired bracket part marks of its pair's direction (`ctx.text`). Mirrored set: `() [] {} <>` guillemets, single guillemets and the Unicode bracket pairs.

## 3. The four punctuation cases (95 / 95 / 322 / 61 stray pixels)

Measured with `spikes.py` (clusters, coordinates) and `pspikes.py` (the preview had 0 to 3: the browser layout was right, the EXPORT's white text was off). Three causes, each confirmed by a minimal case before the fix:
1. Letter-spacing on digits after an Arabic word: Chromium applies none to an Arabic run (digits and punctuation after an Arabic letter belong to it), the exporter shapes a lone number alone and spaces it. "1,200" was drawn up to 3 px off its stroke; growing letter-spacing grew the error (56 stray px at the default, 378 at +0.1em; both 0 after). Fix: those characters get `letter-spacing: 0` (no-op in the browser). Accounts for the 95 (static), most of the 95 (justified), part of 322 and the 61 (stagger).
2. Hyphen between digits ("24-7") in justified mixed text: the browser raises it with the font's contextual alternates when it shapes the number whole; the exporter's word segmenter cuts at the hyphen so the white hyphen sat about 1.5 px lower than its stroke (315 px on a 11-times repeated line). Fix: number parts with a digit-hyphen-digit use `font-feature-settings: "calt" 0` in the real text and the stroke (`DIGIT_JOINER`).
3. Brackets (item 2).
Result (`mixed-punct-*`, thickness check): static 95 -> 0, justified 95 -> 0, justified Arabic-first 322 -> 0 (intermediate: 162 after digits, 134 after the hyphen), stagger 61 -> 2 (the 12 px spike limit). All four pass preview==export (MAD 0.39 to 0.64, region 3.0 to 3.7).

Glyph positions (`glyphprobe`, 20 cases): max offset 1.04 screen px, 0 characters over 2 px, 0 character-count mismatches. The probe now compares mirrored characters as a group by position (their glyph differs by design).

## Tests
`preview/__tests__/exporterParity.test.tsx` (21): fold of blur radii, folded blur and group marker on a stagger unit, no marker when sharp, marker reach; BD16 pairing (R around Latin after Arabic, L after Latin, empty, unmatched, numbers inside, nested and canonical, isolates), `bidiContext` marks; the real text mirrored for brackets and guillemets, left alone when left-to-right or not RTL, isolates, letter-spacing runs, `pieceStarts`, `strokedParts`, the hyphen part. `npx vitest run src/features/personalization`: 615 files, 6202 passed, 10 skipped (baseline 614 files, 6181). `npx eslint --quiet` on the changed ts/tsx: clean. `npm run check:docs`: up to date.

## Proposed matrix row changes (not applied)
- Blur-in with outline / stagger / block: Partial (early-frame difference, cause unknown) -> Done, cause found (nested filter replaced; per-draw alpha accumulation) and fixed; keep a note: gaussian blur is composed as a group, so a very large blur on a huge block is clipped at 3 sigma.
- Paired brackets in RTL / mixed text: new defect row, fixed (exported white brackets were not mirrored; all RTL text with brackets, guillemets, angle brackets).
- Digits after Arabic with letter-spacing, digit-hyphen-digit in justified mixed text: new defect rows, fixed.
- Punctuation stray strokes (95/95/322/61) -> 0/0/0/2.

## Not done
- Captions (`CaptionsLayer`) and the CTA label use their own text paths and were not given `realRuns` (brackets in Arabic captions would still export unmirrored); not measured.
- Mirrored characters outside the table above (e.g. math symbols) are not swapped.
- Letter-spacing suppression is applied for Arabic script only (Syriac, Thaana via the same regex); other cursive scripts not measured.
- Unpaired mirrored characters use a simplified N1/N2 (nearest strong character each side), not a full UBA weak-type pass.
- Whole-block blur-in on a block larger than 3 sigma beyond its box is cut at the marker; not seen in any tested case.
- A full MP4 decode of a blur-in video was not repeated; verified on exported stills at the frames above.
