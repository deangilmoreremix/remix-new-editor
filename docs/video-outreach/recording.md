# Recording

The recorder is shared with other studios (`src/components/modals/RecorderModal.jsx`, `src/lib/recorder/`). Tracker rows OS-10 to OS-19.

## What it can do

- Camera, screen, or both; presenter window you can drag and resize; countdown, pause and resume; Space pauses and Esc stops in the recorder window.
- Background blur, built-in or custom image or video backgrounds, with a compare view (MediaPipe selfie segmenter, `src/lib/recorder/effects.js`).
- Teleprompter with Whisper-based voice following (`src/lib/recorder/teleprompter.js`, `voiceFollow.js`).
- Floating controls in an always-on-top window where the browser supports Document Picture-in-Picture (`monitorWindow.js`).
- Optional, off by default: "Even out my voice" (`voiceLeveler.js`), background noise removal with RNNoise (`rnnoiseStream.js`, one-time 149 KB download after you agree), presenter help with live hints and gesture controls (`presenterAssist.js`).
- Recordings stay in the browser (private file storage when available, memory otherwise) until you share or generate. A chunk is written every 10 seconds.

## After recording

Sound check (level, distortion, noise), voice-aware pause removal, speech coach, Whisper captions, face framing and Follow my face, finishing filters, and the editing tools (split, reorder, freeze frame, speed, bass and treble, frame step) all work on the recording without uploading it. See the tracker rows OS-17 to OS-24.

## Limits

- Only fake cameras and microphones were used in tests. Real camera, microphone, screen, window and tab capture have not been run, and the browser's screen picker cannot be driven by a test.
- The segmenter's edge quality on a real person (hair, flicker) was never seen; the Chromium fake camera has no person in it.
- An interrupted recording is **not** offered back on the next visit: the partial file may survive in private storage but no code lists it. Interrupted model downloads and failed whole exports have no recovery code either.
- Chromium only was tested; see `BROWSER_COMPATIBILITY_MATRIX.md`.
- Evidence: `tests/e2e/recorder/recording-background.spec.js` (6 tests), unit tests under `src/lib/recorder/__tests__/`.
