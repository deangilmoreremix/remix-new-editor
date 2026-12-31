# Slice stage: editor stage and export use one text layout

## Cause
The Overlays editor stage drew each layer through `renderedLayerGeometry` (a `clampLayerToBounds` pass that moved the layer up and gave the text more room), while `PersonalizationComposition` (Step 4 preview and export) drew the layer as saved via `toBox`. For the 3-line, weight 900, italic, paragraph-spacing 80% headline at y 0.88: stage 29.6 px, export 26.95 px.

## Change
- `guided/overlayGeometry.ts`: `renderedLayerGeometry` now returns the layer as saved, so `toStageBox`, the selection box and the composition read the same `toBox` / `layerTextLayout` result (all text layers, every aspect ratio). `OverlayEditor` no longer clamps the layer on grab (no jump).
- New `fitLayerIntoSafeArea(layer, w, h, text, brandFonts)`: measures the real `toBox` box, moves the layer (and shrinks it only when the block is taller than the frame allows) until the box is inside the 2% safe margin, re-measuring because the fitted size depends on the room below.
- `guided/useLayoutQuality.ts`: "Apply all safe corrections" and the per-issue fix use it for `off-frame` issues, including hand-placed layers (a bounds correction, never a locked layer), and run it before the other corrections so they cannot pre-empt it.
- Saved projects: nothing is rewritten and the export of every saved project is unchanged (the composition code is untouched). The only visible change is in the editor stage for a layer the old stage clamped (a text layer lying beyond the safe area, such as the case above): it now shows what the export draws. A layer past the margin is reported by the layout gate and moved only on "Apply all safe corrections".

## Verified (real Chromium, real app on vite :5171, journey `harness/journey/hl61-flow.mjs`, evidence in `evidence/stage/`)
Same project (3-paragraph headline, weight 900, italic, paragraph spacing 80%, stored y 0.88):
| Surface | Font size (comp px) | Block height |
|---|---|---|
| Overlays editor stage (DOM, stage 617.3 px wide, factor 3.110) | 26.85 | 129.75 |
| Step 4 preview (DOM) | 26.95 | 129.9 |
| Exported MP4, frame at 1.5 s | line 1 ink x 40-309, line pitch 51 px (= 1.08 x 26.95 + 0.8 x 26.95 = 50.7) | n/a |
Editor and Step 4 agree within 0.1 px in size and 0.4 px in block top (Step 4 measured after removing the player's 2.1 px offset and 0.996 scale). Before: editor 29.6 px.
"Apply all safe corrections" before: the layer did not move and `off-frame` stayed. After: layer moved up by 0.008 of the frame height (about 9 px, `evidence/stage/rows-typo-fix.json`: first line top 945.5 to 936.6) and the `off-frame` issue is gone from the gate (status "Review required", only review items left).

## Tests
`preview/__tests__/headlineFit.test.ts` (now 25): stage box equals composition box in 16:9, 9:16, 1:1 at four y values; the stage no longer clamps; `fitLayerIntoSafeArea` moves the headline inside the margin in all three ratios, returns null when it already fits, and clears the layout-gate `off-frame` issue. `guided/__tests__/overlayGeometry.test.ts` updated to compare the stage with the as-saved composition box.

## Not done / caveats
- 4:5 and other ratios were covered by unit tests only for 16:9, 9:16, 1:1; the Chromium comparison was run at 16:9.
- The measured editor font is 26.85 vs 26.95 (0.1 px); the cause (stage width rounding in the editor) was not tracked down.
- Export frame measures ink, the stage/Step 4 measure DOM text rectangles; the ink-vs-box comparison is by line start/end (40 to 309 vs 41 to 309.5), not pixel-identical.
- The export in this run was of the unfixed layer (gate stopped, "Render anyway"); the post-fix layer was verified in the Step 4 DOM only, not re-exported.
