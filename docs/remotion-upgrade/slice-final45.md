# Slice final45: Phase 11 vector graphics, shapes and motion paths

Branch `worktree-agent-ae357d402c6cbeae6`. Real Chromium, real exported MP4s. Evidence: `docs/remotion-upgrade/evidence/final45/`.

## 1. Audit (what existed before this slice)

The brief said personalization has no shape layer. That was out of date: `preview/shapes.ts`, `ShapesLayer.tsx`, `guided/ShapesPanel.tsx` and the `OverlayItemBoxes`/`overlayItems` selection layer already existed (slices layers, final*), using @remotion/shapes and @remotion/paths (`evolvePath`, `scalePath`, `getLength`).

| Spec item | Before | After this slice |
|---|---|---|
| rectangle, rounded rect, circle, ellipse, triangle, polygon, star, arrow | present | unchanged |
| line, divider, progress bar, animated counter | present | unchanged |
| heart | missing | added (`makeHeart`) |
| pie / ring (animated fill) | missing | added (`makePie`, fills with draw-in) |
| callout graphic | missing | added (bubble with tail, path built in `calloutPath`) |
| SVG path drawing (stroke animation) | only for line/divider and stroked shapes | new `path` kind: 7 presets or custom SVG path data, drawn by `evolvePath` |
| motion along an SVG path | missing | added: `motionPath` (preset or custom, `getPointAtLength` / `getTangentAtLength`) |
| chart | missing | simple `bar-chart` (2 to 8 bars, bars grow staggered) |
| badge | no dedicated kind (rounded rect + counter cover it) | NOT added |
| shape-based masks | missing | NOT done |
| animated shape reveals | entrances fade/slide/pop + path-draw + keyframes | unchanged |
| controls: fill, stroke colour/width, size, rotation, opacity, position, animation, timing | all present | new controls for the new kinds (path curve, SVG data, bar values, pie %, motion path) |

## 2. Implemented (all optional on the saved settings)

* `preview/shapes.ts`: kinds `heart, pie, callout, path, bar-chart`; fields `pathPreset`, `pathData`, `values`, `motionPath`; `normalizeShapes` validates them (path data limited to path commands and numbers, max 2000 chars, must parse and have length; values clamped 0..100, 2..8 bars; motion clamped). Old saved shapes load unchanged (no new keys are added to them); tests prove it.
* `motionPathState(shape, frame, w, h)`: pure and frame-based (offset from the shape's own position, eased, optional orientation along the tangent). The path is stretched to `dx` x `dy` of the frame.
* `ShapesLayer.tsx`: draws the new kinds, applies the motion offset and orientation, optional dashed guide. The editor still stage passes `motion={false}` so a moving shape's selection box stays on its own x/y.
* `ShapesPanel.tsx` (Advanced Editing option panel, same inspector): add buttons for the new kinds, curve select + SVG data field (validated, invalid text refused), bar values, pie fill %, "Move along a path" block (curve, path width/height, start delay, trip time, orient, show guide).
* Layout engine: `overlayItems` already derives boxes from `buildShapeGeometry`, so the new kinds get real boxes for selection, resize, snapping and the overlay-collision check (pie is uniform-resize).

## 3. Verification (what was actually run)

* Unit tests: `preview/__tests__/shapesPhase11.test.ts` (geometry at 3 aspects, path draw dash offsets, pie fill, path validation, normalization + back-compat, motion path start/end/monotonic/deterministic/orient, overlay item boxes) and `guided/__tests__/shapesPhase11Panel.test.tsx` (UI to saved patch for every new control). Existing `shapes.test.ts` updated for the new kinds.
* Real Chromium, harness `harness/final45-shapes.mjs` (+ `final45-compare.py`): for 16:9 (1920x1080), 9:16 (1080x1920) and 1:1 (1080x1080) a grid of all 17 kinds (frame 20 of 30) and a path-draw + motion-along-path case (frame 20 of 60: mid draw, mid motion, orient, guide) are rendered through the real `PersonalizationComposition`: live Player screenshot vs decoded frame 20 of the real `exportPersonalizedVideo` MP4 (H.264, exact frame counts 30/60), and still export vs MP4 frame. Numbers in `evidence/final45/compare.json` (mean absolute difference per channel 1.2 to 2.1 of 255; 0.08 to 1.23 % of pixels differ by more than 40 levels, i.e. codec edge noise; no shape missing, displaced or mis-drawn on visual inspection of the MP4 frames).
* The first export run found one real bug: the motion guide (dashed path) drew in the preview but not in the MP4 (1x1 svg with overflow visible). Fixed by drawing it in a full-frame svg; re-verified in all three aspects.

## 4. NOT done / limits

* Shape-based masks (clip a picture/video by a shape), badge kind, line/area/pie-slice labelled charts: not built.
* Collision checks and selection boxes use the shape's base position, not its position along the path (same limitation as keyframes). With the live Player on, the stage boxes sit on the base position while the shape moves.
* Motion path is a translation (+ optional orientation); the guide is not clipped or keyframed. Motion on `progress-bar`/`counter` works but is untested visually.
* Only Chromium was run. Pie fill-in animation, bar growth and `bar-chart` strokes are checked at one frame per case (frame 20), not every frame.
* Not clicked through the full OverlayEditor in a browser for the new kinds (panel verified by jsdom tests; drag/resize code is the existing, previously Chromium-tested one).

## 5. Matrix rows to add (matrix-rows.json not edited)

| id | name | package | api | files | tests | evidence | limitations |
|---|---|---|---|---|---|---|---|
| SHP-101 | Heart, pie/ring, callout bubble shapes | @remotion/shapes | makeHeart, makePie | preview/shapes.ts, ShapesLayer.tsx, guided/ShapesPanel.tsx | shapesPhase11.test.ts, shapesPhase11Panel.test.tsx | evidence/final45/grid-{16x9,9x16,1x1}-mp4f20.png + compare.json | Chromium only; one frame per case |
| SHP-102 | Drawn SVG path (presets + custom path data) with stroke draw-in | @remotion/paths | evolvePath, getLength, getBoundingBox, scalePath, translatePath | same | same | motion-*-mp4f20.png | custom data limited to M/L/H/V/C/S/Q/T/A/Z, 2000 chars |
| SHP-103 | Motion along an SVG path (orient, guide) | @remotion/paths | getPointAtLength, getTangentAtLength | same | same | motion-{16x9,9x16,1x1}-mp4f20.png + .mp4 | base-position boxes and collisions |
| SHP-104 | Bar chart shape (staggered growth) | @remotion/shapes (frame-driven SVG rects) | n/a | same | same | grid-*-mp4f20.png | 2 to 8 bars, no labels/axes |
