# Slice: motion (animation and transitions, spec Phases 8 and 9)

Branch `claude/motion`. Per-id results: `animation-transition-matrix.md`. Evidence: `evidence/motion/`. Harness: `harness/motion.html|tsx`, `motion.mjs`, `transition.mjs`, `flipcheck.mjs`, `keyframes.mjs`, `designs.mjs`, `audio.mjs` (vite port 5302, `CHROMIUM_PATH=/opt/pw-browsers/chromium`).

## Implemented (wired UI -> saved setting -> composition -> preview -> export)

- `preview/motionFx.ts`: optional `layer.motion` (easing incl. spring stiffness/damping/mass, duration, direction, distance, intensity, stagger, loop) and nine new animation ids (typewriter, blur-in, mask-reveal, wipe, flip, glitch, pulse, shake, float). All frame based; glitch noise is a seeded hash.
- `preview/motion.ts` `entranceFor` honours `motion`; with no `motion` the old ids are unchanged (unit tested).
- `preview/textUnits.ts`, `motionPlan.ts`, `MotionText.tsx`: stagger by character / word / line, grapheme aware (`Intl.Segmenter`, fallback included), Arabic falls back to words for character stagger.
- `preview/sceneTransition.ts`, `SceneTransition.tsx`: scene transition between opening/closing scene and the video using `@remotion/transitions` fade, slide, wipe, clockWipe, iris with `linearTiming` / `springTiming`.
- UI: `guided/editor/MotionControls.tsx` (Timing tab), `guided/editor/SceneTransitionControl.tsx` (Timing tab, shown when a scene exists). Saved through `presets.ts` normalizers (`motion`, `sceneTransition`), absent on old projects.
- Composition edit (additive): opening scenes now drawn before the video in the DOM, closing after (no visible change without a transition).

## Verified

- Vitest: `npx vitest run src/features/personalization` green: 537 files, 5520 passed, 10 skipped; `npm run check:docs` passes; eslint clean on changed files. New tests `motionFx`, `textUnits`, `sceneTransition`, `motionComposition` (real Player).
- Chromium: 18 animation ids x 5 frames and 26 option cases x 5 frames, preview vs export; 5 scene transitions at the middle and neutral frames both sides; 5 keyframe presets; real MP4 exports for audio. Numbers in the matrix.

## Not done / limits

- 3D transitions (flip, cube...) are not offered: the web renderer flattens perspective. `flip` as a text animation is kept, approximate in export.
- 5 existing `transition` designs do not export like their preview (card-flip-transition, flip-page-transition, rve-card-flip, rve-film-burn, transition-circle-wipe); reported, not fixed. 6 more were only sampled at a dark frame.
- Library animations and caption animations were not audited or re-rendered here.
- Image layers: only the transform-based new ids; not re-rendered in Chromium.
- By-character stagger of Latin/emoji text is up to 2 px wider than un-staggered text (kerning).
- Separate music tracks across a transition were not tested (they are untouched).
