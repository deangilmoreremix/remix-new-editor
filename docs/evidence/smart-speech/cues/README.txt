Smart Speech target / cues / timing honesty: what was and was not checked in a REAL browser (Chromium via Playwright, own dev server on port 3150).

Checked with real output:
  decode-failure.json / .png   tests/e2e/smart-speech-cues.spec.js (2nd test, passes): a corrupt audio file made Chromium's decodeAudioData fail;
                               the window showed "The audio could not be decoded ... its timing was not measured ..." and the label stayed
                               "Timing not measured yet" (data-verified=false). Nothing was labelled verified.
  cues-1-fit-panel.png         real Personalization Modal -> Smart Speech window -> real Piper line: the fit panel shows the room, scene lock, speed
                               override, cue length and the fit result ("Fits as is (4.x s line) in 5.0 s of room the whole video").
  cues-status.txt              after the real "Verify timing" (the confirmation named "Whisper base ... about 80 MB" and was accepted; the label
                               became "Timing verified (transcribed, confidence 0.75-0.85)") and Add: "2 on-screen items now appear when spoken:
                               logo at 1.60 s, headline at 2.40 s." (Earlier runs of the same flow: 1.33 s / 2.13 s.)

NOT verified:
  The exported MP4. scripts/speech-live/cues-render.mjs reached "render started" and the app produced no download within 25 minutes
  (render-attempt.log); earlier attempts of tests/e2e/smart-speech-cues.spec.js were killed by the shared machine's memory limit (Chromium
  renderer ~3 GB, cgroup OOM kills) or by dev-server page reloads. So "the picture changes when the word is heard" in a rendered video is
  unproven; scripts/speech-live/cue-check.mjs (Whisper word times of the exported audio vs the frame where the picture changes) is written
  but has never run on a real export.
