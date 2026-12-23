# Slice final9: mixed-direction stagger strokes, word-edge punctuation, end-card ghost (exact) and design text under the logo

Branch `worktree-agent-ad3ab9109b72df2e4`, started from the slice-final6 head `89c812a2a`. Remotion stays 4.0.540, no package.json change, no new renderer. Evidence is in `docs/remotion-upgrade/evidence/final9/`. Harness: `harness/stroke2check.mjs` (new cases), `harness/glyphprobe.mjs` (new), `harness/ecexport.mjs` (new), `harness/journey/final9-card.mjs` (new, real modal, real mouse). Every number below was measured in real Chromium from this tree.

## 1. Blur-in and sideways travel on mixed-direction stagger units

Before: mixed text drew its stagger units as plain inline spans that could only fade and lift; blur and travel were dropped for those rows.

Now (`OutlineStrokeUnderlay.splitMixedRow`, `MotionText.plainOffsets`):
- The real text moves sideways with `position:relative; left` and blurs with `filter: blur()` on the plain inline span. There is no transform and no inline-block, because inline-block is atomic in the bidi algorithm and reverses Latin words.
- The stroke row keeps fade and lift in one `<text>`. Each unit that travels or blurs gets its own full-row copy (only that unit visible, the others at opacity 0 but keeping their advance), wrapped in `<g data-testid="unit-stroke-group" transform=translate(dx dy)>` with the same `filter: blur()` as the glyphs. The values are quantised to 0.1 px and the SVG pad grows by the reach (shift, lift and 3 x blur).
- In justified or per-word mode the per-word SVG sits inside the unit span, so it moves and blurs with the glyphs.

Measured (stroke2check, preview Player vs export still, frame at 2x):

| Case | Result |
| --- | --- |
| mixed-blur-* and mixed-travel-* at the settled frame @90 | pass. Blur-char: whole-frame MAD 0.478, text region 2.11, stroke p95 6.40 px for 6.5 px requested, 0 pixels beyond r+3 |
| mixed-travel-* at every measured frame | pass. MAD 0.17 to 0.31, text region 2.4 to 3.2 |
| mixed-blur-* at later frames (@14) | pass. Text region 1.56, 1.94, 2.48; blur-shadow 2.48 |
| mixed-blur-* at the EARLY frames | FAIL preview==export: blur-char@5 region 17.91, @9 6.20; blur-word@8 8.81; blur-line@8 16.15 (whole-frame 1.128); travel-blur@8 9.58 |

The early-frame failures are not caused by the mixed-direction code. Plain Latin text with no mixed direction, which this work does not touch, shows the same preview-versus-export difference (`stroke2-verify-baseline-blur.txt`): `base-blur-line@8` has no outline at all and fails at whole-frame MAD 1.790 (limit 1.0); `base-blur-char-outline@5` fails at text-region MAD 19.67 and `@9` at 8.68, while `base-blur-char` without an outline passes (0.598, 0.476). So at heavy blur and low opacity the preview and the export rasterise a CSS blur differently, and with an outline the red ring shows it most. I did not find the cause inside the renderer and did not fix it. It is a renderer limit that exists today for all blur-in text with an outline, and mixed text now behaves like it. The settled frames, the travel entrances and the late blur frames all match.

## 2. Punctuation at word edges in justified mixed text

Method: `glyphprobe.mjs` compares EVERY character's real position (Range rect) with the same character in the stroke copy (`getExtentOfChar` through the screen CTM). Before the work, justified mixed text with punctuation was off by up to 63 px (p2-just), 92.8 (p3-just), 111 (p4-just) and 864 px (narrow). Causes found and fixed:
- Each word's SVG used the word's own direction; the browser orders edge punctuation and numbers by the PARAGRAPH direction (rules N1/N2, and W2 for numbers after an Arabic letter).
- A word with edge punctuation can be drawn in two pieces ("Home!" in an RTL paragraph puts "!" before "Smart").
- Out-of-flow boxes end a shaping run, so the real text lost kerning at different places from the underlay.
- Letter-spacing is disabled by Chromium for Arabic runs, including the digits and neutrals next to them.

The fix (`breakParts`, `bidiContext`, `strokedParts`): a word is cut into parts (letters of one direction, numbers with their joiners, runs of neutrals, isolate controls); each part gets its own stroke, anchored with `right:-pad` in RTL, with zero-width left, right or Arabic letter marks that stand for the neighbours' class. The real text gets the same cuts, each with an identical empty out-of-flow box. A part that holds a hyphen or slash between digits ("24-7") never wraps, in both copies, because the browser could wrap after the hyphen and leave the stroke on the first line (seen on the first run of the new punctuation case).

Final glyphprobe (screen px at 0.5 scale; the export is 2x; `glyphprobe-final.txt`), with 0 characters over 2 px and 0 character-count mismatches in every case: static 0.00, justified 0.00 to 0.58, per-word and stagger 0.00 to 0.58, wide justified 1.04, narrow justified 0.82. The cases contain `Smart Home، مرحبا!`, quotes, parentheses, hyphens, slashes, numbers with comma, a number after an Arabic word, and commas, colons and full stops at word edges.

stroke2check `mixed-punct-*` (punctuation string, 54 px): all four pass the true-SVG check and preview==export (MAD 0.43 to 0.70, text region 3.25 to 4.00). The thickness check fails: pixels more than r+3 from any white glyph pixel are 95 (static), 95 (justified), 322 (justified, Arabic first) and 61 (stagger), out of roughly 10^5 stroke pixels. The previous run before the "24-7" fix had 1334 for justified.

### What is NOT fixed in this item
In the justified Arabic-first case a paired bracket that encloses Latin text in an RTL paragraph, `(HVAC)`, shows a red stroke blob that sits about 3 css px inside the white bracket (seen in the crop of the export). The per-character positions match (glyphprobe), so it is a glyph shape or mirroring difference: the real text resolves the two brackets as a pair (rule N0) while each isolated bracket stroke is resolved alone, and I did not find marks that reproduce the pairing without changing the stroke's advance. These are the 322 pixels above, together with a smaller cluster at the comma of "1,200" that I did not separate out. Part of the 95 in the static and justified cases overlaps the harness's own grey placeholder caption; that is an attribution from the picture, not a proof.

## 3. End-card ghost: exact detection and correction

Analytic (`endCard.ts`): `endCardFade(frame)` is the composition's own easing (checked equal to `interpolate` with `Easing.out(cubic)` at every frame, unit test). `endCardGhostWindow(fps, delay)` evaluates every frame of the 15-frame fade, and `endCardGhostFrames(fps, delay)` returns the frames where a card piece and something beneath it are both at least 30% seen (joint visibility = min(1 - fade, fade x entrance)). At 30 fps it is exactly one frame, window frame 4 (absolute 109 for a 150-frame video), peak 0.394, and only the logo (piece 0) can ghost. For 12, 24, 25, 30, 50 and 60 fps only the logo ever ghosts and a delay of the logo clears the window; at 30 fps the smallest delay is 2 frames (`endCardLogoDelayFor`).

Detection (`guided/endCardGhostProbe.tsx`, wired in `useDesignCollisions.ts`): a hidden, off-screen `Thumbnail` of the real `PersonalizationComposition` is rendered at only the analytic ghost frames and read with the same `measureStageItems` and the same collision ingestion the live stage uses. The gate was widened from "has a design" to "has a design or an end card". It runs 700 ms after the last change, never changes settings and unmounts itself.

Verified in the real modal with real mouse (`final9-card.mjs`, 16:9, 150 frames, card from 105), with the playhead parked at frame 30 and never scrubbed onto the fade:
- The probe read frame 109 (items 12, the logo at visibility 0.47) and the panel listed the ghost issues without scrubbing (layer case: 5 issues; design-only case: 2).
- Live sweep of every frame 104 to 121 (18 frames), product detector. Design-only case before: hits only at frame 109 (1 hit), 0 at the other 17 frames, which is why plain playback misses it. Layer case before: hits at 104 to 108 (2 each, the headline against the design's own text) and 109 (4). After the correction: 0 hits at all 18 frames in both cases.
- Correction: a layer with a clearing move keeps the existing move (preview, "Move it", undo). Where no layer move exists, or the thing beneath belongs to a design, the new optional composition setting `endCardLogoDelay` (frames, 0 to 12, absent in saved projects) holds only the logo's entrance back. It goes through `updatePreviewComposition`, is normalised in `presets.ts`, and is applied by "Apply correction" and "Apply all safe corrections" (`useLayoutQuality`, `LayoutQualityPanel`). Logo visibility in the sweep with the correction: 0.39, 0.61, 0.83, 0.90 at frames 110 to 113 (it was 0.47 at 109 before).
- Undo of the layer move restores the dragged position exactly ([633,387,1285,445] before and after).

Preview vs export with the delay (`ecexport.mjs`, `endcard export` frames 100 to 124, delay 0 and 2, 50 preview and 50 export images, `d0-f109-*`, `d2-f109-*` are kept): the effect of the delay is the same size in both: mean absolute difference between delay 0 and delay 2 at frames 106 to 111 is preview 0.256, 0.387, 0.447, 0.615, 0.705, 0.537 and export 0.039, 0.177, 0.408, 0.575, 0.677, 0.507. Preview vs export MAD per frame is 0.40 to 1.29 without the delay and 0.40 to 1.03 with it; the frames over 1.0 are inside the cross-dissolve for both, so they are not caused by the delay.

## 4. Text a design draws under the end-card logo

`designCollision.ts` no longer skips a design's own text beneath a card piece; it is judged by the same joint-visibility rule. A design's text cannot be moved by the engine (it belongs to the design), so the safe automatic correction is the logo delay above, not moving or hiding design content. Measured in the real modal on the "Animated Bullets" design: the probe found "20% off this week" under the logo at frame 109 (39% of the smaller line, both at least 30% visible), the panel said "The end card's logo can enter 2 frames later, after it has faded out.", the correction cleared all 18 frames. Where no delay below 12 frames clears the window the issue is report-only ("Choose another design, or turn the end card off"); that case does not occur at the tested frame rates.

## Tests

New or extended: `preview/__tests__/endCardGhost.test.ts` (fade equals the composition easing at every frame, ghost frame list, peak 0.394, minimal delay at six frame rates, normaliser), `outlineStroke.test.ts` (splitMixedRow, plainOffsets, travel and blur on the plain span, grouped stroke copies, breakParts, bidiContext, strongClass), `placement/__tests__/designCollision.test.ts` (design text under a card piece, `endCardFix`, delay message, layer with and without a move). Results: see the end of this file.

## Proposed matrix row changes (not applied)

- Mixed-direction stagger units, blur-in and sideways travel: Partial -> Done for the settled frame and travel entrances; keep a note: early-frame blur with an outline differs preview vs export for ALL text (plain Latin baseline reproduces it), cause not found.
- Punctuation and numbers at word edges in justified mixed text: Partial -> Done for glyph position (every character within 1.04 screen px in 14 cases, 0 over 2 px); a note for bracket pairs around opposite-direction text, where the stroke blob is about 3 css px inside the glyph.
- End-card ghost: "sampled" -> "analytic plus exact probe". The window is computed, every ghost frame is read in a hidden Thumbnail, verified on all 18 frames of the window.
- Design text under the end-card logo: Not corrected -> Corrected by the `endCardLogoDelay` setting (new optional composition field).

## Not done

- The early-frame blur preview-vs-export difference (above).
- The paired-bracket stroke offset in justified Arabic-first text (above).
- The delay was verified in a still export at 50 frames, not in a full MP4 decode; the real-UI export step of final6 (`H`) was not repeated for this branch.
- The correction is a logo delay; it does not offer to move design-owned text (impossible safely) or to move the logo itself.

Results: `npx vitest run src/features/personalization` 614 files, 6181 passed, 10 skipped (baseline before: 613 files, 6154 passed). `npx eslint --quiet` on every changed ts/tsx: clean. `npm run check:docs`: up to date.
