# VO-08 port note: eye-contact tracking, live coaching, reports and teleprompter guidance

For the OpenHiggsBolt port (recorder in `apps/video-outreach/src/lib/recorder` and `src/features/recorder/app`, TypeScript and React). This repository (remix-new-editor, branch `claude/vo-08-eye-contact`) is plain JavaScript with DOM-string UI. The logic is framework-free, so the port is a copy plus type annotations; only the UI touchpoints need rewriting for React.

The coaching and reports in sections 1 to 6 **measure and coach**; they do not change the video. Every figure is labelled "estimated". The experimental pixel adjustment (ported from OpenHiggsBolt in phase 2) is a separate switch, described in section 7.

## 1. Files to mirror

| File here | What it is | Port as |
| --- | --- | --- |
| `src/lib/outreach/gazeCoach.js` | all the pure logic (below) | copy to `lib/outreach/gazeCoach.ts`, add types; no DOM, no model, no React |
| `src/lib/outreach/__tests__/gazeCoach.test.js` | 34 unit tests with synthetic landmarks (`pts()` fixture builds 478 points) | copy as is |
| `src/lib/recorder/teleprompter.js` | adds `width` ('full' / 'medium' / 'narrow'), `PROMPTER_WIDTHS`, `prompterWidth`, `prompterBoxStyle(position, width)` | add the same setting to the OpenHiggsBolt teleprompter settings and `Teleprompter.tsx` box style (left/right margin 0 / 15% / 28%). Old saved settings without `width` load as 'full' |
| `src/lib/recorder/presenterAssist.js` | `createPresenterAssist` gains an optional `gaze` argument `{ on(), onReading(face, now, phase), onStop() }`; the face reading is shared with the existing hints (one loop, one model) | add the same argument where OpenHiggsBolt starts its live face loop. If OpenHiggsBolt has no such loop yet, use `startLiveLoop` from `outreach/liveCoach.js` (already in the VO-06 port) |
| `src/lib/outreach/vision/loader.js` | `close(kind, mode)` accepts an optional mode so only the live (VIDEO) face task is freed | same one-line change |
| `src/components/outreach/EyeContactReport.js` | the report card: scan, report, timeline bar, clickable ranges, sensitivity, teleprompter buttons | rewrite as a React component; keep the `data-*` hooks below so the same tests port |
| `src/components/modals/RecorderModal.jsx` | live chip, lens marker, settings switch, calibration buttons, teleprompter width select, one-click advice | see section 4 |
| `src/components/OutreachStudio.js` | `renderEyeCheck` now builds `createEyeCheck(...)`; `editActions.seekMs` returns a boolean | replace the existing eye-check card |
| `src/components/modals/RecorderPresenterHelp.test.js`, `src/lib/recorder/__tests__/presenterAssist.test.js`, `teleprompter.test.js`, `src/components/outreach/__tests__/EyeContactReport.test.js` | the VO-08 tests | port with their components |

Reused, not rebuilt (already in OpenHiggsBolt through VO-06 if the earlier ports landed): `faceFrame.js` (`gazeVector`), `faceCoach.js` (`mainFace`), `vision/loader.js`, `vision/scan.js` (`scanVideo`), `vision/consent.js`, `liveCoach.js` (`startLiveLoop`), `teleprompter.js`. `faceFrame.js` is unchanged.

## 2. Exports of `gazeCoach.js`

- Constants: `GAZE_KEYS`, `BASE_LIMITS` (0.14 / 0.12 / 0.22, the first eye check's limits), `ENTER_RATIO` (1.25), `GAZE_PRESETS` (relaxed, standard, strict), `BLINK_MAX_MS` (400), `BLINK_SCORE` (0.6), `EAR_CLOSED` (0.12), `READ_MIN_MS`, `READ_MIN_SWEEPS`, `READ_SWEEP`, `NO_FACE_MS`, `CALIBRATION_MS` (3000), `CALIBRATION_MIN_SAMPLES`, `REF_SPREAD`, `MAX_WIDEN`, `MAX_SPREAD`, `MAX_OFFSET`, `MIN_RUN_S` (1), `MIN_COVERAGE` (0.4), `STATE_LABEL`.
- Frame level: `eyeAspect`, `eyesClosed` (blendshapes `eyeBlinkLeft`/`eyeBlinkRight` first, eye-aspect ratio when there are none), `limitsFor`, `adjust`, `classifyVector`, `presetFor`.
- State: `createGazeTracker` (blink filter, hysteresis, dwell, reading), `detectReading`.
- Calibration: `calibrate`, `createCalibrationSession`, `stampCalibration`, `validCalibration`, `loadCalibration`, `saveCalibration`, `loadGazeSettings`, `saveGazeOn`, `saveGazeSensitivity`.
- Live: `createLiveGazeCoach` returns `{ feed({t, face, recording}), startCalibration, cancelCalibration, calibrating, setSensitivity, setCalibration, samples, resetTake, reset }`; `feed` returns `{ state, since, blinking, marker:{x,y}, warning, blinks, calibration }`.
- Offline: `samplesFromFrames`, `buildTimeline`, `buildGazeReport`, `consistencyScore`, `recommend`, `fmtTime`.
- Teleprompter: `prompterAdvice(prompter, { reading, down, share })` returns `[{ id, label, patch }]` with ids `position-top`, `width-narrow`, `font-smaller`.

A face in the input is `{ pts: [{x,y}...478], blend?: { eyeBlinkLeft, eyeBlinkRight, ... } }`, which is what `vision/loader.js` `normalise('face', ...)` already gives.

## 3. Storage keys (localStorage)

| Key | Value |
| --- | --- |
| `outreach-gaze-coach` | `'1'` or `'0'`. The live coach is **off by default** and, once switched on, remembered (same as the existing `recorder-live-coach`) |
| `outreach-gaze-sensitivity` | `relaxed`, `standard` or `strict` |
| `outreach-gaze-calibration` | JSON `{ v:1, offset:{gaze,turn,down}, spread, widen, n, at }`; rejected on load when out of range |
| `recorder-teleprompter` (existing) | gains `width` |
| `outreach-vision-consent:face` (existing) | the face-model download consent, shared with the other checks |

No server, no database table, nothing uploaded.

## 4. DOM and UI touchpoints (data hooks)

Recorder (camera and screen + camera; `usesCamera()`):

- Settings panel: `input[data-assist="gaze"]` (switch, "Coach my eye contact (estimated)"); when on, `[data-gaze-controls]` with `select[data-gaze-sensitivity]`, `button[data-gaze-calibrate]`, `button[data-gaze-reset]` (only when calibrated), `[data-gaze-cal-status]`; note line `[data-gaze-note]`.
- Live strip (existing `[data-live-strip]`, a DOM overlay inside `.preview-viewport`, `pointer-events:none`, never part of the recorded stream; it is a sibling of the teleprompter overlay in that respect): `[data-gaze-chip][data-gaze-state=looking|away|down|reading|closed|none|calibrating]`, lens marker `[data-gaze-lens]` (box centre = the lens, dot = where the eyes point, from `marker`), warning `[data-gaze-warning]`, advice container `[data-gaze-advice]` (this one has `pointer-events:auto`) with `button[data-gaze-apply=position-top|width-narrow|font-smaller]`. One click listener on the overlay handles the buttons because the strip is redrawn.
- Teleprompter panel: `select[data-tp-width]`; overlay box style from `prompterBoxStyle(position, width)`.
- Lifecycle: `syncAssist()` creates the coach only when the switch is on; `assist.stop()` calls `gaze.onStop`; `releaseFaceIfIdle()` and `destroy()` call `vision.close('face', 'VIDEO')`. The live loop passes the preview `<video>` element straight to the model (no ImageBitmap is created), at the existing 8 readings a second, and never awaits inside the recorder.
- Calibration is allowed only in the setup phase (`assistPhase() === 'setup'`). The 3 second session collects vectors from non-blink frames and stores the result through `finishCalibration`.
- Warnings only fire while `phase === 'recording'`, after the state has lasted `warnAfterMs` (relaxed 5 s, standard 3.5 s, strict 2.5 s) and not within `cooldownMs` (20 s / 12 s / 8 s) of the previous one, and never during a blink.

Studio (Video Outreach, editor "Checks"): the existing `[data-outreach-eye-check]` card is now built by `EyeContactReport.js`: `button[data-eye-check-run]`, `[data-eye-progress]`, `[data-eye-stats]`, `[data-eye-timeline]` with `button[data-eye-seg=<state>]`, `[data-eye-ranges]` with `button[data-eye-range=<start seconds>]`, `[data-eye-prompter]` with `button[data-eye-advice=<id>]`, `select[data-eye-sensitivity]`. Ranges and timeline segments call `seek(seconds - 0.5)`; here that is `editActions.seekMs(ms)`, which maps a moment in the original recording onto the edited preview and returns false when the moment was cut or the preview is not open. The scan is `scanVideo(url, { kinds:['face'], fps:6, maxFrames:400 })`.

## 5. Report definition (keep identical in both apps)

Percentages are shares of **rated** time (looking + away + down + reading); eyes-closed time and no-face time are reported separately as coverage. The report is "unsure" (no percentages, no score) when rated time is under 40% of the video.

Consistency score = 100 minus three capped penalties, from the runs of away, down and reading that last at least 1 second:

- share: `40 * min(1, notLookingShare / 0.5)`, where `notLookingShare` is the time inside those runs over rated time (a glance under 1 second adds nothing; the percentages still count it)
- longest run: `35 * min(1, longestRun / 8 s)`
- frequency: `25 * min(1, runsPerMinute / 6)`

A run ends at looking, no face or closed eyes, so closed-eye time is never part of a run's length (0.5 s away, 5 s closed, 0.5 s away is two glances under 1 second, not one 6 second run).

State: `good` at 70% or more toward the camera, `ok` at 40% or more, otherwise `low`. All the constants are starting points, not values fitted to real faces.

## 6. Differences to expect in OpenHiggsBolt

- `Teleprompter.tsx` is a React overlay, so use the `width` setting as a style prop instead of the string style. Its default position stays 'top'.
- If OpenHiggsBolt's recorder has no presenter-assist hints, add only the `gaze` path: one live loop reading the face task in VIDEO mode, `vision.run('face', videoEl, { mode:'VIDEO', ts })`, passing `mainFace(reading)` to `coach.feed`.
- The pixel-correction prototype built there must not depend on this module, but it can reuse `gazeVector`, `createGazeTracker` and `buildGazeReport` to verify before and after.
- Do not add a second tracking engine or model; both apps use the one Face Landmarker `face_landmarker.task` (Apache-2.0 per its model card) from the shared loader and cache.

## 7. Phase 2: the experimental small gaze adjustment (parity notes)

Ported from OpenHiggsBolt branch `feat/vo-08-eye-contact` (its own port note describes the algorithm). Here it is the same pure modules (`eyeCorrect.js`, `eyeCorrectRender.js`), the same pipeline wiring in `effects.js`, the same UI (Effects panel in `RecorderModal.jsx`; `CameraEffects.tsx` and `Stream.tsx` in the Recorder app) and the same behaviour: off by default, never saved as on, opt-in dialog with the exact wording on every enable, "Eye contact correction (experimental, small adjustments only)", strength 0.3, hold-to-compare, status line, page-only badge, effect baked into the captured track. Defaults (clamp 15% of half the eye width with a 25% ceiling, dead band 4%, look-away ramp 16% to 30%, head turn 0.10 to 0.18) are unchanged; change them in both apps together.

Review fix (both apps): `mountRecorderStudio` in `features/recorder/mount.tsx` calls `setEyeSession(false)` before it renders and when it unmounts, and `Stream.tsx` stops a camera that arrives after its effect was cleaned up, so the correction is off every time the recorder is reopened without a page reload.

Differences from OpenHiggsBolt:

| | OpenHiggsBolt | remix-new-editor |
| --- | --- | --- |
| Gaze functions | `gaze.js` copy of `faceFrame.js` | `faceFrame.js` itself (not copied); the adjustment does not use gaze functions, the coach does |
| Face task | its own `eyeLandmarker.js` creates a one-face VIDEO task with a CPU delegate | `eyeLandmarker.js` asks `vision/loader.js` for its own one-face task (`face1:VIDEO`, `numFaces: 1`, thresholds 0.4; same model file and wasm, so no second download). The live coach keeps its 4-face `face:VIDEO` task. Correction alone: one task. Both on: two tasks, one model request |
| Model and wasm | `FACE_MODEL.url`, `mediapipeAssets.js` | the loader's cached, size-checked `face_landmarker.task` and `mediapipeRuntime.js`; both unchanged |
| Loader | not needed | kind `face1` (the one-face task) next to `face`, same model; `hold(kind, mode)`, `stamp(kind, mode, ts, track)` (monotonic VIDEO timestamps per task), `idleFor(kind, mode)`; `close()` waits for a held task; closing the coach's `face` task never touches `face1` |
| Preview refresh | n/a | `refreshPreviewEffects` is serialised (see `docs/vo-06-rne-parity.md`, VO-08 phase 2) |
| Tests | `tests/video-outreach/recorder/*.vitest.test.js`, `@vo/` alias | `src/lib/recorder/__tests__/eyeCorrect*.test.js`, `eyeFixtures.js`, `src/lib/outreach/__tests__/visionShared.test.js` |

Effect of the one-face task on results (measured in headless Chromium on the built app, synthetic stills, not real faces): the shared 4-face task re-detects every frame instead of tracking, so a weak look-away (the 20% still) read under the corrector's dead band and was not corrected (status "Already looking at the camera", shift 0), while the one-face task acts on it (status "Small adjustment active", max shift 1.4 px). On the 30% still the shift went from 1.16 to 1.6 px, and the per-frame landmark time fell from 30 to 38 ms to about 26 to 27 ms. Cost of running both: with the eye-contact coach on as well, two landmarker instances run (one face and four faces), one model request. OpenHiggsBolt has no such second task, so the two apps now match for the adjustment alone.

Not verified anywhere: real faces. Keep the control experimental and off by default in both apps.

## VO-09 (follow-on, same shared face task)

**Status of the pair:** VO-08 is merged in both apps: remix-new-editor pull request 658 into `develop` as `10c0c4fdb8466ba66c5474689a0d50933d119414` (2026-12-28T11:51:44Z) and OpenHiggsBolt pull request 518 into `main` as `545424d4cb1c996af47d2dfc6d2c056c6c722184` (2026-12-28T11:46:54Z). VO-09 is merged (RNE 673 as `c3826eed84bf751e8f65ba581f8651e477a394de`, OHB 528 as `062eddb0998cee845c3578bffc01019139f99f7b`). The ledger and open items are in `docs/vo-06-rne-parity.md`. Real-face calibration of the gaze thresholds is VO-11 work and is not done.

The greeting-vs-mouth check (`recorder/mouthScan.js`) and the cover's still choice (`outreach/greetingCoverRun.js`) use the shared four-face IMAGE task (`face`) through `vision.hold` and `vision.prepare`, with the same consent key as the eye check; no second MediaPipe instance. Evidence: unit and synthetic headless Chromium only (see `docs/vo-06-rne-parity.md`, VO-09). No real face.
