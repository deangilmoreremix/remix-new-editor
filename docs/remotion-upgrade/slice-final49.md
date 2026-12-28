# slice final49: text background, outline residuals, paragraph spacing for justify and CTA

Branch `worktree-agent-final49`. Chromium only. Port 5511. Harness: `harness/final49check.mjs` (new cases; `SET=ps` for paragraph cases; `PLAYERW/VPW/VPH` to show the preview at native size), `harness/final47check.mjs` (same env options), `harness/final49-edge.py` (hot px, libverify-style blurred mismatch, red area), `harness/f49meas.mjs` (layout height vs DOM height). Gate: final27-verify hot px <= 60 (preview Player frame vs `captureCompositionFrame` still, so NO codec is involved in this gate).

## 1. Text background boxes: REAL cause found and fixed (preview defect, not export)

The box (`TextBackgroundBox`, an absolutely positioned div) was painted OVER the text. CSS paints positioned elements above non-positioned in-flow content. The text block is only positioned for centre/right alignment (`position: relative; left: 50%/100%`) or when an outline underlay exists; words with an entrance transform also form their own layer. At frame 90 the first words still carried a `translateY(1e-12px)` (so painted above the box) while the later words had none (painted UNDER the box): the live preview showed "Call" and lost "us today" on the plain `bg-only` case (screenshot `evidence/final49/textbg-before-after-and-justify-ps.png`, top = before, middle = after). The export (web renderer) draws in DOM order and always showed all words, hence the 1740 hot px. Not geometry (box bounds equal), not colour or opacity compositing, not a codec effect (the gate compares a PNG still, no MP4). The slice-final46 "17-18% smaller colour area" was the colour threshold on MP4 chroma, as stated there; unrelated.

Fix (`PersonalizationComposition.tsx`): the text block is `position: relative; z-index: 1` whenever the layer has a background (same rule as for the outline underlay). Left-aligned text had no such position at all.

Second real defect found while sweeping: a JUSTIFIED text background was one row high (`textBackgroundShape` used one measurement). Now one full-width measurement per row and the paragraph gap is covered (`textTypography.ts`).

Verified (final49check, 30 cases per aspect: 1/3/5 lines x opacity 100/85/50 x radius 0/16/full, plus left/centre/right/justify, Hebrew, Arabic with 50% and full radius, Hebrew right-aligned): 16:9 0 failures, 9:16 0 failures, 1:1 0 failures (all hot px 0). Earlier failing cases now 0: bg-only, w300-bg, ps-bg, ps-bg-left, he-ps-bg (1740/904/~15768/~5301 before).

## 2. Outline at 9:16 and 1:1 he-ps-outline: NOT a defect, rasterisation noise (no code change)

- 9:16 outline-only/w700-outline/it-outline/w700-outline-it: hot px 106/202/98/212. The residue is 62 blobs of 1-32 px, each a 1 px anti-aliasing sliver on the outer ring edge or in a tight counter (visual identical, `evidence/final49/outline-9x16-native-preview.png`). The libverify-style mismatch (5x5 blur, best +-1 px shift, gate 120) is 0/1/0/14; red ring area differs 0.06% at native size (81766 vs 81760). With the preview shown at native 1080 px the same cases are 438 to 563 hot px (still edge slivers, libverify 0 to 31), so the number depends on sub-pixel placement, not on a defect I could fix export-side. The preview is displayed at 960 px for a 1080 px composition (0.889 scale) in the harness.
- 1:1 he-ps-outline hot 62 at 960 px display; at native 1080 px display it is hot 0, libverify 0. So the 62 is the display resample, not the export.

## 3. Paragraph spacing for justify (done) and CTA (by design)

- Layout engine (`presets.ts` `layerTextLayout`): the gap is no longer withheld for justify, so `toBox`, `layerBoxMetrics`, selection boxes, collision and background all use it.
- Composition: justified text containing line breaks is drawn as one block per paragraph (natural wrapping and justification inside it), `data-testid="text-paragraph"`, gap above all but the first (`jParas`, `justifiedBody`, `MotionText blocks`). This also fixes a pre-existing mismatch: justified text used to COLLAPSE its line breaks while the layout engine counted them (see the old `al-justify` render: "technicians Book a visit"), so the layout box was taller than the drawn text. Editor stage (`OverlayEditor.tsx`) draws the same paragraph blocks.
- Measured: DOM height of the drawn paragraphs vs the engine's box height (`f49meas.mjs`): 16:9 87.469 vs 87.477 and 103.664 vs 103.680 with gap 0.6; 9:16 788.41 vs 788.47; 1:1 236.13 vs 236.15.
- Export, 16:9 (12 cases): justify gap 0/0.6, with background, with outline, per-word entrance, per-character stagger, Hebrew, gradient: all hot 0. 1:1: all 0. 9:16: all 0 except justified outline 64 (edge slivers, libverify 0) and justified GRADIENT 324 hot / libverify 290, which is identical WITHOUT paragraph spacing and on the unmodified baseline (`j-grad-single` 324 before my change): a pre-existing justified-gradient difference at 9:16 (one end-of-row glyph at the right edge is shifted about 5 to 15 px). Not fixed.
- CTA: the label goes through `cleanCta` (newlines removed), so a CTA is always ONE paragraph and a paragraph gap cannot occur. The gap plumbing is wired anyway (rows and `StrokedCtaLabel` take `paragraphStarts/paragraphGapPx`) and `layerTextLayout` passes it, so it would apply if a multi-paragraph CTA were ever allowed. Unit test asserts a CTA never gains a gap; export at 16:9 with a two-paragraph CTA text input renders the single-line label identically (hot 0).

## Tests
`preview/__tests__/final49.test.tsx` (6 tests: engine gap for justify, CTA single paragraph, real Player renders paragraph blocks, single-paragraph justify unchanged, justified background rows, text block positioned above the box for left/centre/right); `final47.test.ts` assertion updated (justify now takes the gap).

## NOT done
- Justified gradient at 9:16 (pre-existing, above), outline edge slivers at 9:16 (rasterisation, no fix possible export-side that I could verify).
- Not re-run: the slice-final47 UI journeys. Firefox/Safari. Per-unit gradient stagger with paragraphs. Opacity/radius sweep used the production composition and `captureCompositionFrame` only (no MP4 round trip was needed because the gate compares stills).
