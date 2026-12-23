# Browser compatibility matrix (Video Outreach)

Written 2026-12-16 on the integration branch. Nothing here was tested at smartvid.app.

Updated 2026-12-17: the sections "Slices added by pull request 579" and "Status of the browser and device checks" were added at the end. The tables above were not changed.

## What was and was not run

| Browser | Run? | How |
|---|---|---|
| Chromium / Chrome 158 (Linux, headless, Playwright "Chrome for Testing") | Yes | Capability report, Outreach studio walk, public video page, CPU-throttled smoke, 30 s recording, no-paid-host listener. `tests/e2e/outreach-scale/outreach-production.spec.js` |
| Firefox | **No** | `npx playwright install firefox webkit` was refused by the network policy (HTTP 403 from `playwright.download.prss.microsoft.com` and `cdn.playwright.dev`). No Firefox binary exists on this machine. |
| Safari / WebKit | **No** | Same refusal. WebKit cannot be run on Linux here. |
| Edge | **No** | Not installed. Edge is Chromium-based, but that is not the same as having run it, so it is not marked verified. |
| Android Chrome, iPhone Safari | **No** | No real or emulated device was available. Playwright's phone profiles only change the viewport and user agent in Chromium; they would not have shown phone behaviour, so they were not used as evidence. |

"Detected" below means the capability detector (`src/lib/outreach/capabilities.js`) found the API in that browser. It does not mean the feature was exercised end to end. "Not run" means no result exists, not that it fails.

To add the other engines when the network allows: `npx playwright install firefox webkit`, then
`PW_BROWSERS=chromium,firefox,webkit npx playwright test --config=playwright.outreach-production.config.js --trace off`.
The capability report is written to `OUTREACH_PROD_OUT` (default: the system temp folder) as `capabilities-<browser>.json`.

## Features

Legend: **Verified** = exercised in a real browser run. **Detected** = the API is present, feature not exercised. **Not run**.

| Feature | API it needs | Chromium 158 | Firefox | Safari | Edge | Android | iPhone | What the studio does when it is missing |
|---|---|---|---|---|---|---|---|---|
| Studio opens and walks through every step (100 contacts) | none special | **Verified** (also with CPU 4x and 6x slower) | Not run | Not run | Not run | Not run | Not run | n/a |
| Public video page, personal link, analytics batch | `fetch`, `sendBeacon`, `localStorage` | **Verified** (stand-in service) | Not run | Not run | Not run | Not run | Not run | n/a |
| Thumbnail click recorded once; none when the viewer opts out | `fetch` keepalive | **Verified** | Not run | Not run | Not run | Not run | Not run | Nothing is sent without a session id |
| Camera and microphone | `mediaDevices.getUserMedia` | Detected (permission) | Not run | Not run | Not run | Not run | Not run | Banner says to upload a video instead |
| Camera recording through the real engine, 30 s, CPU 4x slower | `MediaRecorder`, OPFS | **Verified** (fake camera; 1.2 to 1.6 MB, vp8+opus) | Not run | Not run | Not run | Not run | Not run | Banner: "cannot save recordings" |
| Screen recording | `mediaDevices.getDisplayMedia` | Detected (permission) | Not run | Not run | Not run | Not run | Not run | Info note: record with the camera, or upload |
| Recording formats | `MediaRecorder.isTypeSupported` | Detected: webm vp9+opus, vp8+opus, h264+opus, mp4 | Not run | Not run | Not run | Not run | Not run | Falls back through the formats it supports |
| WebCodecs (fast export) | `VideoEncoder`, `VideoDecoder` | Detected | Not run | Not run | Not run | Not run | Not run | Warning: slower export path or WebM |
| WebGPU (on-device AI) | `navigator.gpu` | Detected (the object exists; an adapter was not requested, so a real GPU is not proven. This machine has none) | Not run | Not run | Not run | Not run | Not run | Warning: models use WebAssembly, slower |
| WebAssembly | `WebAssembly` | Detected | Not run | Not run | Not run | Not run | Not run | Warning: on-device AI cannot run |
| WebAssembly SIMD | `WebAssembly.validate` of a SIMD module | Detected | Not run | Not run | Not run | Not run | Not run | Info: models run slower |
| Shared-memory threads | `crossOriginIsolated`, `SharedArrayBuffer` | **Not available** in the dev server run. Production sends no `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` headers (none in `netlify.toml`), so it would be off there too (from the config, not tested) | Not run | Not run | Not run | Not run | Not run | Info: models use one thread |
| OffscreenCanvas | `OffscreenCanvas` | Detected | Not run | Not run | Not run | Not run | Not run | Info: drawing on the main thread |
| AudioWorklet | `AudioWorklet` | Detected | Not run | Not run | Not run | Not run | Not run | Warning: live sound tools limited |
| Private file storage | `navigator.storage.getDirectory` (OPFS) | Detected; used by the 30 s recording run | Not run | Not run | Not run | Not run | Not run | Recording kept in memory |
| Storage quota | `navigator.storage.estimate` | Detected: 10240 MB quota (headless profile) | Not run | Not run | Not run | Not run | Not run | Preflight warns under 200 MB free |
| Notifications / Push | `PushManager`, `Notification`, service worker | Detected (permission) | Not run | Not run | Not run | Not run | Not run | Notifications unavailable; alerts stay in the app |
| Web Share | `navigator.share` | Not available (desktop Chromium) | Not run | Not run | Not run | Not run | Not run | Copy-link buttons stay |
| Camera/microphone permission states | `navigator.permissions.query` | Handled by `preflight.lookupFacts` (unit-tested); not exercised with real prompts | Not run | Not run | Not run | Not run | Not run | Preflight says "asked when you press record" |

## Slow device and long recording

| Test | Result |
|---|---|
| 100 contacts, open Prospects then Videos, CPU normal | 5.3 s and 0.5 s to a usable view (Chromium, this machine); 2 long tasks, 124 ms in total |
| Same at 4x slower CPU (Chrome DevTools protocol) | 6.1 s and 0.5 s; 3 long tasks, 456 ms |
| Same at 6x slower CPU | 5.9 s and 0.6 s; 3 long tasks, 442 ms |
| Real recording engine for 30 s at 4x slower CPU, fake camera and microphone | 1.6 MB saved, `video/webm;codecs=vp8,opus`, ran 30.1 s, no dropped session |

These are one run each on a developer machine with a fake camera. They show the studio and the recorder do not stall at 4x to 6x slower CPU for that load. They are **not** a measurement of a real slow phone, and a 30 s take is not a long recording (hours). Memory use during a long take was not measured.

## Recovery

| Case | Status |
|---|---|
| Upload retry (dropped connection, 5xx, 429), one prospect retry, campaign resume | Unit-tested (`retry`, `prospectRetry`, `campaignRunner`, `retryBackup`) |
| Draft kept after a reload or crash | Unit-tested (`draftBackup`); restore offer shown |
| Failed export | Retry exists for uploads and single prospects. No test makes a whole export fail and recover in a browser |
| Interrupted recording | The recorder saves a chunk to private storage every 10 s, so a crash leaves a partial file there. **No code offers it back on the next visit**, so the take is effectively lost. Not built |
| Interrupted on-device model download | The speech model files are cached one by one by the library; there is no resume or recovery code or test of our own. Not built |

## Not verified

Firefox, Safari, Edge, Android, iPhone; real GPU WebGPU; real long recordings; a real slow device; anything at smartvid.app.

## Slices added by pull request 579 (updated 2026-12-17)

Same rule as above: "Verified" means a spec under `tests/e2e/` drove the feature in a real Chromium and a repo document records the run. The Status column uses the five statuses of `SMARTVIDEO_OUTREACH_PAGES_IMPLEMENTATION_TRACKER.md`. Firefox, Safari, Edge, Android and iPhone were **not run** for any row; the status describes Chromium only. This author did not re-run the specs.

| Feature | API it needs | Source | Test evidence | Status | What was and was not seen |
|---|---|---|---|---|---|
| Interactive video layer and multi-step form on a page | `TextTrack`/`VTTCue`, `ResizeObserver`, Constraint Validation | `src/lib/landingPages/interactive/cues.js`, `src/lib/landingPages/editor/InteractiveLayer.jsx` | `tests/e2e/interactive-video.spec.js` | Verified in real browser | Chromium, a generated clip, a faked network edge; a phone-width viewport in Chromium (not a phone) |
| Video response recording by a visitor | `getUserMedia`, `MediaRecorder` | `src/lib/landingPages/videoResponse.js`, `src/lib/landingPages/editor/videoResponse.jsx` | `tests/e2e/video-response.spec.js` | Verified in real browser | Fake devices, a stubbed endpoint, a harness build of the component (not the full page); the live function was not called |
| Recorder effects: blur, backgrounds, presenter window, screen plus camera | `MediaRecorder`, Canvas `captureStream`, MediaPipe Image Segmenter | `src/lib/recorder/effects.js`, `src/lib/recorder/composeBoth.jsx` | `tests/e2e/recorder/recording-background.spec.js` | Verified in real browser | Fake camera (a test pattern, no person); software rendering (4 to 8 frames per second with effects on); no real screen picker |
| Editing tools through FFmpeg.wasm (split, reorder, freeze, speed, filters) | WebAssembly | `src/lib/outreach/finishFilters.js`, `src/lib/outreach/mediaTools.js` | `tests/e2e/outreach-scale/outreach-finish.spec.js` | Verified in real browser | The real wasm core accepted the filters and the durations were measured; the look and sound were not judged. The core is fetched from unpkg unless `VITE_FFMPEG_CORE_BASE` is set |
| Speech coach and cuts | Whisper words already made | `src/lib/outreach/speechCoach.js` | `tests/e2e/outreach-scale/outreach-speech.spec.js` | Verified in real browser | No request left localhost |
| Presenter check, Follow my face, eye-contact estimate | MediaPipe Face and Pose Landmarker, WebAssembly | `src/lib/outreach/faceFrame.js`, `src/lib/outreach/reframe.js` | `tests/e2e/outreach-scale/outreach-presenter.spec.js` | Verified in real browser | Real models, fake camera, one face |
| 30 thumbnail layouts and the on-picture editor | Canvas, Konva | `src/lib/outreach/thumbnailLayouts.js`, `src/components/outreach/ThumbnailOverlayEditor.js` | `tests/e2e/outreach-scale/outreach-layouts.spec.js`, `tests/e2e/outreach-scale/outreach-layouts-studio.spec.js` | Verified in real browser | Mouse drag only; touch not tested |
| RNNoise noise removal: live in the recorder (AudioWorklet at 48 kHz) and after recording | `AudioWorklet`, `AudioContext({ sampleRate: 48000 })`, WebAssembly, Cache API | `src/lib/outreach/rnnoise.js`, `src/lib/recorder/rnnoise.worklet.js` | `src/lib/recorder/__tests__/rnnoiseWorklet.test.js` | Unit-tested only | A one-off Chromium harness run on a synthetic clip is described in `docs/slices/rnnoise.md`, but no spec for it is committed. Any failure falls back to the normal sound; Safari and Firefox behaviour of a 48 kHz context is untested |
| Floating recording controls | Document Picture-in-Picture (Chromium only) | `src/lib/recorder/monitorWindow.js` | `src/lib/recorder/__tests__/monitorWindow.test.js` | Unit-tested only | Fake window; never run in a real browser |
| Free local voiceovers (Kokoro) | WebAssembly, optionally WebGPU, IndexedDB | `src/lib/outreach/localVoiceover.js` | `src/lib/outreach/__tests__/localVoiceover.test.js` | Unit-tested only | Real inference was timed in Node CPU only; no browser speed was measured |
| Local writer (SmolLM2) | WebAssembly, optionally WebGPU, IndexedDB, module worker | `src/lib/outreach/localLlm.js`, `src/lib/outreach/localWriter.js` | `src/lib/outreach/__tests__/localWriter.test.js` | Unit-tested only | Never run in a browser, a worker or on WebGPU |
| Calendly booking detection | `postMessage` from the calendar frame | `src/lib/outreach/bookingTrack.js` | `src/lib/outreach/__tests__/bookingTrack.test.js` | Unit-tested only | Not run against a real Calendly embed |
| Gesture controls | MediaPipe Gesture Recognizer | `src/lib/outreach/gestureControls.js` | `src/lib/outreach/__tests__/handPose.test.js` | Unit-tested only | Model licence unverified; off by default |
| Recovery of an interrupted recording | OPFS | `src/lib/recorder/fileStorage.js` | none | Missing | The partial file may survive a crash but nothing offers it back |
| Recovery of an interrupted model download | Cache API | `src/lib/outreach/modelManager.js` | none | Missing | No resume code of our own |

## Status of the browser and device checks

| Check | Status | Blocker or reason |
|---|---|---|
| Chromium 158 headless (Linux) | Verified in real browser | See the tables above |
| Firefox, Safari (WebKit), Edge | Blocked | `npx playwright install firefox webkit` was refused by the network policy (HTTP 403). Edge is not installed |
| Android Chrome, iPhone Safari, any real phone | Implemented, not verified | No device or emulator available; Playwright phone profiles in Chromium would not show phone behaviour |
| Real camera, real microphone, real screen capture | Implemented, not verified | Only Chromium's fake devices were used |
| smartvid.app with a signed-in account | Blocked | Pull request 579 is not merged or deployed and no signed-in account was available |
