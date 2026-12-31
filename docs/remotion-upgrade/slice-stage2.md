# Slice stage2: close the open gaps of slice stage

Everything below was run in real Chromium (`/opt/pw-browsers/chromium`, headless) against the repo's own sources through vite harnesses; evidence is in `evidence/stage2/`. No AI or paid calls (the journey logs report `ai: []`).

## Done

### (a) Stage vs export in every video shape
Journey `harness/journey/hl61-aspects.mjs` (a copy of `hl61-flow.mjs` that picks the shape in Step 4 with `ASPECT=`, a `LAYER=` and a `CASE=`; driver `run1.sh`/`runall.sh`; ink analysis `ink-vs-step4.py`). Real modal, Advanced editor, Simple Mode, Step 4, "Apply all safe corrections", approve, "Render branded video", download, decode the frame at 1.5 s.
| Shape | Step 4 headline font | off-frame before -> after "Apply all safe corrections" | Exported ink (frame px) | Ink inside the 2% margin |
|---|---|---|---|---|
| 16:9 | 26.95 | yes -> no | x 40-310, y 930-1051 of 1920x1080 | yes (29 px above the bottom edge, margin 21.6) |
| 1:1 | 26.95 | yes -> no | x 24-294, y 930-1051 of 1080x1080 | yes (29 px) |
| 4:3 | 26.95 | yes -> no | x 32-302, y 930-1051 of 1440x1080 | yes (29 px) |
| 21:9 | 26.95 | yes -> no | x 52-322, y 930-1051 of 2520x1080 | yes (29 px) |
| 9:16 | 86 (shape gives it room) | no issue | x 27-891 | yes |
| 4:5 | 61 (shape gives it room) | no issue | x 26-639 | yes |
The Step 4 text rectangle is a line box (it reaches 4 to 23 px above and below the glyphs), so "ink equals the Step 4 box" is read as: ink inside the rectangle's horizontal extent within the italic overhang (0.12 em) and inside the safe margin. Files: `evidence/stage2/<shape>-short*/` (`rows.json`, `ink.json`, `export.mp4`, `frame.png`, screenshots).

### (b) The 0.1 px (26.85 vs 26.95) was a real difference and is removed
Cause: `OverlayEditor.useStageWidth` read `element.clientWidth`, which is rounded to a whole pixel, and the stage has a 1px border: a 913.33 px wide stage reported 911 for its 911.33 px inside, so every layer on the stage was drawn 0.04 to 0.4% smaller than the live preview and the export. Fix: `stagePaddingBoxWidth` reads the computed width (fraction kept) through the new pure `paddingBoxWidth` in `overlayGeometry.ts`; falls back to `clientWidth` when the computed width is missing or more than 1 px away (jsdom).
Measured in Chromium, same project: editor stage DOM font 12.7872 px (= 26.85 comp px) before, 12.7918 px (= 26.95 comp px) after; Step 4 26.95. Run `169-short-export`.

### (c) Re-exported AFTER "Apply all safe corrections"
`169-short-export`: gate stopped before (`off-frame` among 9 issues), `off-frame` gone after, the exported MP4 was rendered from the corrected layer. Ink x 40-310, y 930-1051 (bottom gap 29 px; the unfixed export of slice stage measures ink 941-1062, a gap of 18 px, which is inside the 21.6 px margin). `fitLayerIntoSafeArea` now aims 0.15% of the frame height (1.6 px at 1080) inside the margin when it moves a layer: in the 9:16 run of the layer matrix below the line box and glyphs reached 1.4 px past a box that sat exactly on the margin (ink 1883 vs margin 1881.6).

### (d) Other layer types: CTA, tagline, offer (and headline) in all six shapes
`harness/stage2.html` + `stage2.tsx` + `stage2.mjs` (real `PersonalizationComposition` in the Remotion Player, the export-still path `captureCompositionFrame`, the production layout check and `fitLayerIntoSafeArea`). 4 kinds x 6 shapes x 2 stored positions (y 0.97 and 0.03, text with three paragraphs, weight 900, italic, paragraph spacing 0.8): `evidence/stage2/matrix-after-slack.json`, summary by `harness/verdict.py`: 48 of 48 rows: the layout check reports `off-frame` before ("Text is closer to the edge of the video than the safe margin." or "runs past the edge"), none after the fix, and the exported footprint (ink, button pill, shadow excluded) is inside the 2% margin. The gate wording is correct for all of them. UI path: the apply-all wiring (`safeAreaPatch` in `useLayoutQuality`) is keyed on the issue code, not on the layer kind.
Defect found while doing this (in the harness, but it is how the hook calls the function): `fitLayerIntoSafeArea` must be given the placement input's resolved text (a CTA collapses its newlines); given the raw text it returned null and left the issue. The hook already passes the resolved text; the harness and the new tests now do too.

### (e) Captions use a different path and had a real defect: fixed
Plain captions: a dragged height (`positionY`, limited to 4-96%) is the CENTRE of the block, drawn with `top: y%` and `translateY(-50%)`, so a 2 to 3 line caption at either end left the frame. Measured before (`captions.json`, 51-character caption, every shape): at 0.96 the bottom lines were cut off by the frame edge in all six shapes (16:9 ink 971-1080 of 1080, 9:16 1371-1887 of 1920, 4:5 1112-1350 of 1350), at 0.04 the top was cut off or inside the margin. Fix: `captionFit.clampBlockTop` (block kept inside the 2% margin) used by `nominalCaptionTop` (the placement `CaptionsLayer` now draws from, as `top` in px), and by `plainCaptionBand` (the clearance check reads the same band). After (`captions-after.json`, `stage2cap.mjs`): all 12 plain rows inside the margin (16:9 at 0.96: ink 896-1025; 9:16: 880-1824; 4:5: 917-1281; 21:9: 976-1025). Studio captions already stayed inside the frame in all 12 rows measured (their layout clamps; unchanged).
There is no layout-gate check for captions (the gate does not list them); the defect is removed at the source instead, so it cannot arise.

## Tests (all pass, 153 in the four files run)
`preview/__tests__/headlineFit.test.ts`: 48 new rows (4 kinds x 6 shapes x 2 positions: gate reports it, fix moves it, gate clean, margin kept) and the stage-width tests; `captions/__tests__/captionFit.test.ts`: `clampBlockTop` and `nominalCaptionTop` at both limits. eslint clean on every changed file.

## Not done / caveats
- The CTA and tagline layers have no off-frame state that the UI can produce by hand (dragging clamps; the default positions fit), so their fix was proven in the harness with stored positions, not by clicking "Apply all safe corrections" on them. The headline was clicked through in 16:9, 1:1, 4:3 and 21:9. 9:16 and 4:5 did not reach an off-frame state with that project.
- The Overlays editor was measured only at the source video's own shape (16:9 here); at the other shapes the editor stage equals the composition by the unit tests (`toStageBox` vs `toBox`, six shapes) and by the stage-width fix, not by a Chromium run of the editor at that shape.
- Step 4 rectangles are DOM line boxes; the comparison with the export is by ink (white pixels), as stated in (a).
- Layout check still reports `text-overflow` for a 3-line tagline at 9:16 after the fix (a different issue: too many lines); not changed.
