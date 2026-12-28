# Slice: screen and camera recording (section 4) and background removal (section 8)

Branch `claude/slice-recording-bg`. Source of truth for the lines is `VIDEO_OUTREACH_ENHANCEMENT_CHECKLIST.md` (not edited here).

## What ran, and what did not

Ran:
- Unit and jsdom tests (fake devices): `src/lib/recorder/__tests__/*` and `src/components/modals/Recorder*.test.js` (17 files, 170 tests passed).
- Real Chromium 1243 (Playwright, `playwright.recorder.config.js`, `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`): 6 tests passed. They record 3 to 4 seconds through the real effects pipeline (MediaPipe segmenter, canvas, MediaRecorder), pause and resume, apply blur, a built-in background and a custom video background, record from the real recorder window with Space and Esc, drag and resize the presenter window, combine screen and camera with the real renderer, and decode every output with ffprobe/ffmpeg. They also check that no request leaves the machine while effects run.

Not run (cannot be here):
- A real camera, real microphone, real screen, window or tab share. Chromium's fake camera is a test pattern with no person in it, so the quality of the cut-out around a real person (hair, edges, flicker) was not seen. The effects' controls and drawing calls are tested; how good they look on a real face is not.
- The browser's own screen-share picker (tab, window, full screen) cannot be driven by a test.
- GPU: segmentation ran on the CPU in this sandbox, so frame rates in the recordings were low (about 4 to 8 per second with effects on in the recorder window). That is a property of this machine.

## Found and fixed on the way

- The built-in backgrounds (Office, Studio, Gradient) pointed at `/recorder/backgrounds/*.jpg`, which did not exist in the repository (`*.jpg` is git-ignored), so choosing one showed a plain dark colour. They are now `public/recorder/backgrounds/*.svg` (vector, not ignored).
- The frame rate was fixed at 30. `streams.js` now takes the person's choice (15, 24, 30, 60); with no choice the old default applies.

## Section 4: per line

"Status to set" is a recommendation for the lead. All of "verified" below means fake devices, never real hardware (the checklist's section 4 note already says so).

| Checklist line | Finding | Evidence | Status to set |
|---|---|---|---|
| Screen-only recording | Existed, never marked. | `RecorderModal.jsx` MODES.screen, `streams.getDisplayStreamWithMic`; test `RecorderModal.test.js` "screen mode adds the microphone to the screen stream". Fake display stream only. | Complete and verified (fake) |
| Camera-only recording | Existed. | `RecorderModal.test.js` "camera mode records one file with the microphone"; real Chromium recording decodes (spec tests 1 and 4). | Complete and verified |
| Screen and camera combined recording | Existed. Now also run for real. | `RecorderModal.test.js` "both mode records camera and screen as separate files, then combines them"; Chromium: `composeBoth` rendered a 1920x1080 mp4 that decodes, with the presenter border at the chosen place (spec test 6). The screen was a fake-camera clip. | Complete and verified |
| Browser tab recording; Application window recording; Full-screen recording | Delegated to the browser's own share picker (`getDisplayMedia`); the app does not restrict or label them. | `streams.getDisplayStream`. No test can drive the native picker. | Keep Missing or not verified (cannot be verified here) |
| Microphone recording | Existed. | Real Chromium recordings carry an audio track (spec test 1, ffprobe). `audioCountdown.test.js` constraints. | Complete and verified |
| System audio recording where supported | Existed. | `audioCountdown.test.js` "computer sound is asked for with the screen and mixed with the voice into one track" and "without computer sound...". Switch only shown for screen modes (`RecorderModal.test.js`). Real tab or system audio not captured. | Complete and verified (unit, fake) |
| Camera selection; Microphone selection | Existed. | `RecorderModal.test.js` "cameras and microphones are listed by name", "the chosen camera is the one recorded"; `recorder.test.js` "pins the chosen camera and microphone". | Complete and verified |
| Recording resolution controls | Existed (1080p, 720p, 480p). | `RecorderModal.test.js` quality buttons; `RecorderControls.test.js` "default frame rate is unchanged (30) and quality choices..." (720p asks for width 1280). | Complete and verified |
| Recording frame rate controls | Was a fixed 30. Built now: 15, 24, 30, 60 in Settings. | `streams.js` `fps`; `RecorderModal.jsx` `FPS_OPTIONS`; `RecorderControls.test.js` "frame rate buttons are in Settings... reach the camera and screen requests". The device may give less than asked. | Complete and verified (request level) |
| Restart recording | Existed. | `RecorderModal.test.js` "Delete throws the take away; Restart records again", "deleting or restarting the take closes the floating controls". | Complete and verified |
| Recording keyboard shortcuts | Existed (Space pauses and resumes, Esc stops or cancels the countdown). | `RecorderModal.test.js` "Space pauses and resumes, Esc stops..."; real Chromium with real key presses (spec test 4). | Complete and verified |
| Camera preview | Existed. | Real Chromium: the preview video has a picture before recording (spec test 4); no real camera. | Complete and verified (fake) |
| Draggable presenter window | Not built. Built now (Screen + Camera preview, drag with the pointer). | `RecorderModal.jsx` `attachCamWindowDrag`; `presenterLayout.js` `dragLayout`; unit `presenterLayout.test.js`; jsdom `RecorderControls.test.js`; real Chromium mouse drag moves the window (spec test 5). | Complete and verified |
| Resizable presenter window | Not built. Built: corner handle and a size slider. | `resizeLayout`, `[data-cam-resize]`, `[data-cam-size]`; same tests; real Chromium handle drag grows the window. | Complete and verified |
| Circular presenter frame; Rectangular presenter frame; Rounded presenter frame | Circle and Rounded existed; a square-cornered frame was added. | `presenterLayout.js` SHAPES (circle, rounded, rect), used by the preview and by `composeBoth.jsx`; `presenterLayout.test.js`; `RecorderControls.test.js` (border radius per shape); the combined video uses the chosen shape. | Complete and verified |
| Presenter position presets (already Complete, for a different feature) | The recorder had only a fixed bottom-left. Corner and centre presets added (Position list). | `presetLayout`, `layoutPreset`; tests above; Chromium combined video has the window at the chosen place. | Already Complete; add the recorder evidence to the note |
| Record without uploading to a server; Download original recording | Already Complete. Recheck: Chromium run made no external request while recording with effects (only the app's own origin). | spec test 3. The Remotion free licence check contacts a remotion host only when combining. | No change |

Still true for the section: the checklist's note about "real camera, screen or microphone not used" stays.

## Section 8: per line

| Checklist line | Finding | Evidence | Status to set |
|---|---|---|---|
| Custom video backgrounds | Not built. Built: upload a video, it loops behind the person. Kept in memory only (a blob URL, never saved between sessions). | `effects.js` `applyCameraEffects` (bgKind video), `RecorderModal.jsx` `[data-fx-upload-video]`; jsdom `RecorderControls.test.js`; real Chromium recording with a video background decodes (spec test 1). | Complete and verified |
| Automatic subject edge smoothing | Existed in part (a fixed soft ramp). Now adjustable: Edge softness. | `maskToImageData(..., edge)`; `effects.test.js` "edge softness widens or sharpens the cut-out ramp (the default is unchanged)". Looked at on a real person: no. | Complete and verified (logic); look not judged |
| Hair edge improvement | The soft ramp plus temporal smoothing keep fine edges. No dedicated matting model; the 256x256 selfie model limits detail. | Same code. Not measurable without a real person. | Keep PARTIAL (say so) |
| Segmentation flicker reduction | Not built. Built: "Steady edges" blends each pixel with the previous frame's value. | `effects.js` `createMaskSmoother`; `effects.test.js` "flicker reduction..."; ran in real Chromium with smoothing 0.6 and 0.8. Flicker itself not measured (no person in the fake feed). | Complete and verified (logic and run) |
| Presenter shadow controls | Not built. Built: Shadow slider. | `compositeFrame` (shadowBlur, shadowOffsetY set before the person, reset after); `effects.test.js` "brightness and shadow..."; Chromium run with shadow 0.4 and 0.5. | Complete and verified (draw calls, not pixels) |
| Background brightness adjustment | Not built. Built: Brightness slider. | `compositeFrame` (`brightness()` filter on the background); same test; Chromium run with 0.8. | Complete and verified (draw calls) |
| Background positioning; Background scaling | Not built. Built: Zoom and Slide left/right, up/down. | `effects.js` `backgroundRect`; `effects.test.js` "background placement: fills the frame, zooms, slides but never shows an edge"; Chromium run with zoom 1.5, x 0.5. | Complete and verified |
| Before-and-after preview | Not built. Built: Compare switch, original on the left half, result on the right, in the preview and in what is recorded. | `compositeFrame` compare; unit test; real Chromium reads both halves of the output frame: left is the camera, right is the background (spec test 2). Not saved between sessions. | Complete and verified |
| Prospect product image backgrounds | The Effects panel takes any picture, so a product image can be uploaded by hand. Not wired to each contact's scanned product picture in the recorder. | Unchanged. | Keep PARTIAL |
| Transparent presenter overlays | Not changed. Canvas capture does not carry transparency into a recorded file; not tested. | - | Keep PARTIAL or BLOCKED (needs a decision on a format and a player that shows alpha) |

Already Complete lines were left as they are: Real-time background removal, Background blur, Adjustable blur intensity, Solid colour backgrounds, Custom image backgrounds, Verify local processing without paid API credits (spec test 3 adds a real-browser check: no external request), Post-recording removal, Export with effects, Website screenshot and Branded backgrounds. The six built-in Office, Studio and Gradient pictures are now real files (they were missing).

## Reused, not rebuilt

Same recorder (`RecorderModal.jsx`, `lib/recorder/*`), same MediaPipe Image Segmenter loader (`getSegmenter` in `effects.js`) and canvas compositing. No second recorder.

## Files

- `src/lib/recorder/effects.js`, `presenterLayout.js` (new), `composeBoth.jsx`, `streams.js`
- `src/components/modals/RecorderModal.jsx`
- `public/recorder/backgrounds/{office,studio,gradient}.svg`
- Tests: `src/lib/recorder/__tests__/{effects,presenterLayout}.test.js`, `src/components/modals/RecorderControls.test.js`, `tests/e2e/recorder/*`, `playwright.recorder.config.js`
- Guide: `src/data/askKb/outreach.json` (two key features). `npm run docs:studios` was not run (told not to); the lead should run it so the catalog picks the lines up.

Run the browser test with: `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --config=playwright.recorder.config.js --trace off` (the first run is slow while the dev server optimises dependencies; run it twice if a page reloads).
