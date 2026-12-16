# Slice `layers`: shapes and Lottie in the layer editor, motion blur, static-stage look

Branch `worktree-agent-a744492f629363a80`, built on the merged `fx` slice. Remotion stays at 4.0.540.
All new fields are optional; saved projects without them load unchanged.

## What was built

1. Shapes (`settings.shapes`) and Lottie clips (`settings.lotties`) are now selectable overlay items in the existing `OverlayEditor`:
   hit box on the stage, 8 resize handles (lines and dividers: east/west only), rotate handle (double-click resets), arrow-key nudge,
   a small toolbar (forward, backward, lock, hide, delete), a "Shapes and animations" list with the same actions, an item inspector,
   timeline bars (trim start/end) and the existing `KeyframePanel` (presets and keyframes). `locked` is new on both types.
   Items snap with the same snap targets as layers. Undo/redo is the provider's whole-settings history (no separate stack).
   Model: `preview/overlayItems.ts`. Stage UI: `guided/editor/OverlayItemBoxes.tsx`.
2. Arrange panel (`arrange.ts`, `ArrangePanel.tsx`): align to composition, align to each other and distribute now include selected items (locked items never move).
3. Placement and quality: items become "fixed boxes" (`placement/fixedBoxes.ts`). `collidingLayerIds` reports layers that hit them, the placement engine penalises candidates that overlap them,
   and `evaluateLayoutQuality` raises `overlay-collision` issues ("overlaps the shape X"); "Improve layout automatically" moves the text, not the shape.
   A behind-text shape that contains at least 85% of a layer box is treated as a backing panel, not a collision.
4. Keyframes are applied inside `ShapesLayer` and `LottieLayer` (same keyframe maths as layers).
5. Motion blur and trail (`@remotion/motion-blur`): `preview/motionBlur.ts`, `preview/MotionBlurWrap.tsx`. Optional `motionBlur: {intensity 0..1, mode 'blur'|'trail'}` on shapes, Lottie clips
   and on `LayerEffects` (text/image layers). Controls: slider and mode select in `LayerEffectsControls` (`fx-motion-blur`, `fx-motion-blur-mode`) and in the item inspector.
   Shown only when the layer/item has keyframes (blur only changes anything while something moves).
6. Static editor stage now draws film grain and light leaks (`StaticLookFx.tsx`: a paused `<Player>` rendering only those two look layers) and draws shapes.

## Measured

- Unit tests: `overlayItems` (placement/resize/lock/order), `fixedBoxes`, `arrangeItems`, `motionBlur`; placement suite plus these: green.
  `npx vitest run src/features/personalization`: 548 files passed, 5667 tests passed, 10 skipped.
  `npx eslint --quiet` on all changed/new `src/` files: clean. `npm run check:docs`: up to date.
- Real Chromium click run (Playwright, real mouse, real `DemoPersonalizeProvider` + real `OverlayEditor`, harness-seeded 2 shapes + 1 Lottie):
  static stage 32/32 assertions, live Player stage 30/30. Reports: `evidence/layers/layers-click-report.json`, `layers-click-report-live.json`, screenshots `layers-*.png`.
  - drag star: centre moved [0.75,0.3] to [0.8832,0.44] (expected delta [0.1332,0.1379], matches mouse distance)
  - SE resize star 0.12 to 0.1862; E handle on rect: width 0.2 to 0.2559, height unchanged, left edge fixed
  - rotate handle: 89.9 degrees; double-click resets
  - lock: `locked:true` saved, drag and arrow nudge ignored, handles hidden; unlock then nudge +1% works
  - Lottie drag [0.8,0.75] to [0.7001,0.6306] and resize
  - reorder, forward at the end sets `front:true`, hide/show, delete, Undo restores, Redo re-deletes
  - timeline trim changes `startFrame`; keyframe preset "drift" saves 2 keyframes
  - Arrange: align left (0.2/0.2) and centre horizontally (0.5/0.5) across two items
  - star dropped on the headline: quality check reports the overlap; auto-improve moves the headline [0.08,0.76] to [0.08,0.56], remaining shape collisions: none
  - static stage grain: mean abs RGB difference vs plain poster 18.73; light leak 88.98; no page errors
- Real MP4 export of motion blur (`harness/layers-motionblur.mjs`, `exportPersonalizedVideo`, h264 1920x1080, 60 frames, ffmpeg decode of frame 15; files in `evidence/layers/mb/`, numbers in `mb-local.json`, `mb-analysis.json`):
  - shape, no blur: solid red box x 864..1055, 0 partial edge pixels on the centre row
  - shape, blur 0.8: solid x 898..1063, 52 partial (smeared) edge pixels; mean diff in the box region vs no blur 12.4
  - shape, trail 0.8: x 864..1055 plus 84 partial (trail) pixels; mean diff vs no blur 8.75 (whole row band)
  - Lottie with keyframes + blur: 7944 pixels changed vs no blur, confined to the clip area (bbox 380,484..959,597)
  - headline text with keyframes + `effects.motionBlur`: 11190 pixels changed, confined to the text area (bbox 435,388..751,459)
  - MP4 frame vs live preview frame, mean abs diff: 1.27 (no blur), 1.30 (blur), 1.29 (trail); vs still export 1.13-1.15. The no-blur baseline is the same, so blur adds no extra preview/export mismatch.
  - Export time rose: blur 17.7 s (shape), 19.3 s (Lottie), 21.2 s (text) versus 1.9-3.2 s without (60 frames, 8 samples).
  This proves export works in real Chromium, so the controls were kept.

## NOT done / limits

- Items are a separate "Shapes and animations" group, not interleaved with text/image layers in one z-order. They stack only behind or above the text bands (`front` flag), inside their own store.
- Collision and quality checks use an item's base box, not its animated position.
- Lottie is not rendered on the still (non-live) stage; it shows as a labelled box. It plays in the live Player.
- `ShapesPanel`/`LottiePanel` are Advanced-mode panels; the stage boxes, toolbar and item inspector work in the guided step too.
- Motion blur controls only appear when keyframes exist. Not exported/decoded: trail mode on Lottie and on text layers (only blur was decoded there); the code path is shared but it was not run.
- Static stage motion blur is disabled (`motionBlur={false}`): `useCurrentFrame` is unsafe outside a composition.
- Tone caveat carried from `fx`: 8-bit `plus-lighter` blends differ slightly between preview and export (fx measured 254/48/104 vs 248/49/97); not changed.
- The real-browser run uses the real editor and provider but harness-seeded data and a harness page, not the full app shell/routes. No jsdom OverlayEditor test was added.
- netlify copy: `netlify/functions/_personalization/src/shared/personalization/` is a hand-maintained, already diverged subset (only imageStyle, mediaRoles, remoteMedia, types under preview/). There is no sync script or `package.json`/`netlify.toml` convention for it, so it was not touched.
- Local environment: `@remotion/rounded-text-box` was missing from the shared `node_modules`; it was installed into the worktree `node_modules` only (not committed) so placement tests run.
- `npx eslint` on the `.mjs` harness files reports Node/browser globals (`process`, `window`); the harness is outside `npm run lint` (which covers `src`).
