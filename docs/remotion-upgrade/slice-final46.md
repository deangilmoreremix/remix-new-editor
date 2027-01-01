# Slice final46: Lottie layer completion and rounded multiline text background

## Audit result (what already existed, so nothing was rebuilt)
- **Lottie** is already a personalization layer (`settings.lotties`): `preview/lottie.ts` (validator, compat classifier, clip normalizer), `preview/LottieLayer.tsx` (`@remotion/lottie`, frame-based via `<Sequence>` + `useCurrentFrame`), `guided/LottiePanel.tsx` (import, position, size, rotation, opacity, speed, start/end, loop, entrance, lock, front), keyframes and motion blur, saved with the project. The matrix claim "only timeline editor and apps" (PKG-015) was stale.
- Validator already refuses: files over 400 KB, remote or non-embedded pictures (`u`/`p`), external fonts, expression strings (`x`), `javascript:` strings, reserved keys, runaway size/depth. Layer effects (`ef`), 3D, gradients other than linear fills, non-add masks, embedded pictures etc. get the amber "Not checked in a downloaded video" message (`lottieCompat`), never "compatible".
- **Rounded text background**: `@remotion/rounded-text-box@4.0.540` is already in `package.json` and used by `textBackgroundShape` (`preview/textTypography.ts`) and `preview/TextBackgroundBox.tsx` (backgroundColor, opacity, padding, radius, off by default, driven by `lineWidthsPx` from the shared layout). Verified in slice-typo (`evidence/typography/`). No package or lockfile change was needed in this slice.

## Added here
1. **Brand colour customisation**: `LottieClip.colors?: {#from: #to}`; `lottieColors()` lists solid fill/stroke colours (static and keyframed, layers and pre-comps), `recolorLottie()` replaces them (alpha kept, input untouched). `LottieLayer` applies it (cached per clip). Optional field, normalised (bad hex dropped), old projects unchanged. Gradients are not recoloured (not listed).
2. **Three first-party sample Lotties** (`preview/lottieSamples.ts`, written here, no third-party content): Pulse rings, Spinner (trim path), Bouncing dots. Panel buttons "+ Pulse rings" etc. They pass the validator and `lottieCompat` (verified: true).
3. **Panel**: sample buttons and a "Brand colours" swatch/colour input with Reset per colour in the Lottie inspector.

## Verified
- Unit: `lottieColorsSamples.test.ts` (7), `lottieSamplesPanel.test.tsx` (2), existing lottie and panel tests pass.
- Real Chromium, real exported MP4 (`harness/final46-lottie.mjs`, `final46-lottie-diff.py`; evidence `evidence/final46/final46-lottie-metrics.json`): all three samples (spinner recoloured to green, pulse at 80% opacity, dots rotated 12 degrees) at 16:9, 9:16, 1:1, frames 15/33/51. Pixels where Lottie draws: mean abs diff preview vs decoded MP4 frame 4.3 to 7.1 (0..255) against 64 to 94 for a no-Lottie control. Whole-frame diff 1.1 to 1.4. Sheet: `lottie-preview-vs-export-f33.png`; clip `lottie-16x9.mp4`.
- Text background (`final46-textbg.mjs`, `final46-textbg-diff.py`): 3-line headline, magenta 85% opacity box, 3 aspects, frame 45 of the MP4. Box bounding box preview vs export differs 0 px (16:9, 1:1) and 1 px (9:16). The magenta pixel AREA counted is 17 to 18% lower in the export, which is the colour threshold on compressed (chroma-subsampled) MP4 pixels, not geometry (outline identical). Whole-frame diff 3.8 to 5.2 vs control 14 to 24.

## NOT done
- Gradient fills/strokes cannot be recoloured; radial gradients, gradient strokes, effects, 3D, pictures, matte modes 2-4, text without glyphs stay "not checked" (warning shown). dotLottie unsupported.
- Not run: Firefox/Safari, UI-click run of the new buttons in a browser (jsdom only).
- `matrix-rows.json` not edited. Rows to add:
  - id LOT-006, name "Lottie brand colour override", package @remotion/lottie, api `Lottie` (recolored animationData), files `preview/lottie.ts`, `preview/LottieLayer.tsx`, `guided/LottiePanel.tsx`, tests `preview/__tests__/lottieColorsSamples.test.ts`, `guided/__tests__/lottieSamplesPanel.test.tsx`, evidence `evidence/final46/final46-lottie-metrics.json`, limitations: solid fills/strokes only.
  - id LOT-007, name "First-party sample Lotties (export-verified)", same package, files `preview/lottieSamples.ts`, evidence `evidence/final46/lottie-preview-vs-export-f33.png`, `lottie-16x9.mp4`, limitations: three samples, 16:9/9:16/1:1 only.
  - Update PKG-015 (@remotion/lottie): used in personalization. Text background row (TYP, @remotion/rounded-text-box, `createRoundedTextBox`): add evidence `evidence/final46/final46-textbg-metrics.json`, limitation: MP4 compression shifts box colour area, geometry within 1 px.
