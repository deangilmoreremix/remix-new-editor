# Slice final3: the two Simple Mode design collisions, and the quality-score UI check

Branch `worktree-agent-a5f8b11438ed0a2d2`. Remotion stays 4.0.540. No AI or paid calls, no server rendering. Evidence: `evidence/final3/`. The matrix files were not touched (proposed row changes at the end).

## 1. Why the two collisions stayed report-only (found by measuring, not guessing)

Reproduced in the real modal (`harness/journey/final3-simple.mjs`, real mouse, real Chromium). The two leftovers from text4 ("20% off this week" over a picture; "acme-plumbing.example" over the design's website bullet; a third, "Call 555-0100", appears at the last sample) are **not customer layers at all**. A time sweep (`measureStageItems` at 0.05 to 0.95 of the video) shows they exist only from about 75% of the video on: the picture, website and call-to-action are the pieces of the **branded end card**. The end card is a separate closing scene (`EndCard` in `PersonalizationComposition.tsx`, `zIndex: 10000`, "fully opaque once faded in") that covers the design completely. The design's bullets are drawn underneath it. So:
- Not "limits too strict", not locked layers, not manual overrides: there was no layer to move (the Simple editor lists only Logo, Business name, Headline and Design) and, more importantly, nothing visible to clear. The detector measured text under an opaque cover and reported it as colliding with the card's logo/website/CTA. They were false positives.
- Decoded export frames confirm it (`evidence/final3/export-frames-sheet.png`, real MP4 from the UI's Render + Download): from 3.7 s on, the end card shows only its own logo, name, website and call to action; the design bullets are not visible beneath it (the 3.2 to 3.7 s fade-in is a cross-fade, which the detector still measures while the card is below 90% opaque).

Fix (`preview/placement/designCollision.ts`, `PersonalizationComposition.tsx`): the end card root carries `data-pz-end-card`; `measureStageItems` skips the card's own pieces (not a layer, nothing can be moved to clear a design under it) and everything beneath the card once the card is at least 90% opaque (`END_CARD_OPAQUE`). Detector output at the seven sampled times (0.15 to 0.95) after the headline fix: 0 collisions at every time, 0 items outside the frame; at 0.85 and 0.95 the stage has 0 measurable items because the card covers everything.

## 2. Extending the safe corrections for real layers (picture and several layers at once)

The earlier planner only handled one text layer and never a picture, and a collision with a picture (for example a Logo the customer drags onto the design) had no layer attached (`fixable` stayed false). Added:
- `designCollisionFix.planJointMoves`: plans several colliding layers of one frame together; each placement becomes an obstacle for the next; a layer is first tried at its size, then at 88, 76, 64% of its size (score = move distance + 0.6 x shrink); no fit means no move (report-only, with the reason in the issue text). Pictures use their whole rectangle (`noTrim`), text its ink box.
- `useDesignCollisions`: picture items are mapped to the image layer whose box holds their centre; the plan is made against everything measured at any sampled frame (not only the frame where the collision was first seen), locked layers are never moved and count as obstacles; resize rectangles come from `layerBoxMetrics` (the layout engine's own measurement) at the new scale.
- `movePatch` multiplies `scale` when the move carries `scaleBy` (never below 0.05); `DesignCollisionMove` gains optional `scaleBy` and `afterRects`; the preview thumbnail draws the real "after" rectangles; the text says "smaller by N%" when it resizes. All new fields are optional, saved projects load unchanged.
- Hand-placed layers keep the text4 rule: nothing moves until "Move it" in the preview; Undo is one provider history step; locked layers are never touched.

Verified in real Chromium with the real mouse (`final3-simple.mjs`, output `evidence/final3/final3-simple-short.json`):
- Headline: before, 2 to 3 collisions at every sampled time (33% and 40% of the smaller line, e.g. at 0.15, 0.35, 0.55, 0.65, 0.75); Apply all shows the preview, nothing moves; "Move it" moves the headline up 95 composition px (662 to 567); after: 0 collisions and 0 off-frame items at 0.15, 0.35, 0.55, 0.65, 0.75, 0.85, 0.95; the panel lists no design collision; Undo restores the headline exactly (box equal) and the collision returns (33% / 40%); Apply all again clears it (0 at all seven times).
- Picture: the Logo dragged by hand onto the bullets collides with "20% off this week" (42%) and "555-0100" (52%) at 0.15 to 0.75. Apply all shows the preview ("logo would move down 5% and right 15%"), the logo does not move before confirmation, "Move it" moves it (box 430,257 to 714,308 in composition px, same size), 0 collisions at all seven times; Undo restores the logo box exactly and the 2 collisions return; Apply all again clears it again.
- Export: the same session rendered through the real UI (approve, Render branded video, Download video): 1920x1080, 5.0 s, 150 frames. Decoded frames at 0.5, 1.5, 2.5, 3.2, 4.2 and 4.9 s (`export-frames-sheet.png`): the moved logo sits clear of the "20% off" and "555-0100" lines, and the end card shows no design text.

Unit tests: `designCollisionJoint.test.ts` (4: picture moves clear, stacked layers do not land on each other, resize when nothing fits at full size, no move when nothing fits even resized), end-card occlusion cases added to `designCollision.test.ts`. Placement suite: all passing.

Not done / limits:
- Only the shrink-and-move correction is added. Bullet reflow, a second line and an adaptive scrim were not needed for these cases and were not built; there is no correction that edits a design's own internals (by rule the design is not changed).
- A collision measured only at frames the preview has shown can still be missed (stated in the product text). The plan is for the sampled frames; later frames with new text are re-planned when they are measured.
- During the end card's fade-in (card below 90% opaque) the design text shows through by design; that cross-fade is not corrected.
- Firefox and WebKit were not run.

## 3. Quality-score UI (Step 4 panel) and the pre-export warning

Checked by reading the code and in the real modal (`final3-severe.mjs`, `final3-severe-short.json`, `S2-panel.png`, `S3-warning.png`):
- Present in the Step 4 "Layout quality check" panel: the 0-100 score badge with band (`Score 80/100`, `data-band`), status badge, a severity badge per issue (Critical / Adjust / Review), the explanation (`issueHelp`: why and "Suggested fix") on every issue (10 of 10 listed carried it), a per-issue "Apply correction" button where a correction exists (for example the contrast notes had one, "missing glyphs" had none because no safe correction exists), "Apply all safe corrections", "Apply recommended placement", "Restore", and a "Blocks export" badge when the report blocks.
- Pre-export warning: with a severe problem (headline containing 3 characters the font cannot draw: `missing-glyphs`, severity adjust, in the SEVERE set) clicking "Render branded video" did not start a render (`finished-video` 0, no rendering text) and showed "1 layout problem may show in the finished video: Text has 3 characters the font cannot draw ... | Apply all safe corrections | Render anyway". The warning holds the export until the customer applies corrections or confirms "Render anyway" (acknowledgement is per set of issues). Severe set: critical issues, low-contrast, text-too-small, missing-glyphs, off-frame (`severeBeforeExport`). The same gate exists in `AdvancedRenderPanel`.
- Reading of the gap: the spec wording says "blocks"; the product holds the export until acknowledged, it does not forbid it (by design, the customer may override). One small UX gap found and left as is: "Apply all safe corrections" inside the warning closes the warning even when an unfixable severe issue remains; the next Render click shows the warning again, so nothing slips through. Not changed.
- Could only produce a SEVERE case through an exotic headline; the automatic layout avoids the other severe causes (off-frame, text-too-small), so those two were not triggered in the real UI. Unit tests for `severeBeforeExport` exist in `layoutQa.test.ts`.

## Proposed matrix row changes (not applied)
- COL-008 (design collision): now also corrects pictures and several layers together (move, then shrink to 64%), with preview and undo; end-card-covered text is no longer reported.
- Quality score UI (Step 4): verified present; pre-export severe gate verified for `missing-glyphs`.

## Checks run
See the final message of the slice for lint, vitest and `check:docs` results.
