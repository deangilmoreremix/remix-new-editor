# Free API and library implementation inventory (Video Outreach and Video Pages)

Written 2026-12-17 from `package.json`, the code under `src/lib/outreach`, `src/lib/recorder`, `src/lib/landingPages`, `netlify/functions` and the slice notes in `docs/slices/`. Every source path was checked to exist. Licences are in `FREE_API_LICENSE_MATRIX.md`; model files and sizes are in `LOCAL_AI_MODEL_INVENTORY.md`; feature-level status is in `SMARTVIDEO_OUTREACH_PAGES_IMPLEMENTATION_TRACKER.md`.

Statuses use the tracker's five values (Verified in real browser / Unit-tested only / Implemented, not verified / Missing / Blocked) and refer to the free API or library working inside the feature that uses it. "Verified in real browser" means a spec under `tests/e2e/` drives it in Chromium and a repo document records the run; this author did not re-run the specs.

| Status | Rows |
|---|---|
| Verified in real browser | 5 |
| Unit-tested only | 13 |
| Implemented, not verified | 1 |
| Missing | 0 |
| Blocked | 1 |
| **All rows** | **20** |

## Free APIs and libraries

| ID | API / library | Used for | Source file(s) | Local or server | Paid-API need | Outside host contacted | Test evidence | Status | Note |
|---|---|---|---|---|---|---|---|---|---|
| FA-01 | MediaPipe Tasks Vision (Face Landmarker, Pose Landmarker, Gesture Recognizer, Image Segmenter) | Face framing, follow-my-face, eye-contact estimate, presenter check, gesture controls, background removal | `src/lib/outreach/faceFrame.js`, `src/lib/outreach/vision/models.js`, `src/lib/recorder/effects.js` | Local (browser) | None | storage.googleapis.com (model files, downloaded once after the person agrees, then cached); the segmenter file ships in `public/recorder/models/` | `src/lib/outreach/__tests__/faceFrame.test.js`, `tests/e2e/outreach-scale/outreach-presenter.spec.js`, `tests/e2e/recorder/recording-background.spec.js` | Verified in real browser | Real models in Chromium with a fake camera (test pattern, no person for the recorder spec). |
| FA-02 | Transformers.js (`@huggingface/transformers` 4.3.1) with Whisper | On-device captions and word timestamps; teleprompter voice-following | `src/lib/captionStudio/transcribeClient.js`, `src/lib/outreach/modelManager.js`, `src/cinegen/lib/local-ai/catalog.ts` | Local (browser) | None | huggingface.co (model files, after the person agrees) | `src/lib/outreach/__tests__/modelManager.test.js`, `src/components/outreach/__tests__/AskDialog.test.js` | Implemented, not verified | A real transcription of speech was never run in the docs read. |
| FA-03 | ONNX Runtime Web + Silero VAD v5 | Voice-aware pause and silence removal | `src/lib/outreach/speechPauses.js`, `public/models/silero-vad/` | Local (browser) | None | None (model and runtime ship in `public/`) | `src/lib/outreach/__tests__/speechPauses.test.js` | Unit-tested only |  |
| FA-04 | RNNoise (WebAssembly build, 152,656 bytes) | Background noise removal, live and after recording | `src/lib/outreach/rnnoise.js`, `public/models/rnnoise/rnnoise.wasm` | Local (browser) | None | None (file is on this site; downloaded after the person agrees and cached) | `src/lib/outreach/__tests__/rnnoiseEngine.test.js`, `src/lib/recorder/__tests__/rnnoiseWorklet.test.js` | Unit-tested only | See tracker OS-16. |
| FA-05 | FFmpeg.wasm (`@ffmpeg/ffmpeg` 0.12.x, core 0.12.6) | Finishing filters, loudness, frame/segment editing, noise-removal re-mux | `src/lib/outreach/mediaTools.js`, `src/lib/outreach/finishFilters.js` | Local (browser) | None | unpkg.com for the core (`@ffmpeg/core@0.12.6`) unless `VITE_FFMPEG_CORE_BASE` is set | `src/lib/outreach/__tests__/finishFilters.test.js`, `tests/e2e/outreach-scale/outreach-finish.spec.js` | Verified in real browser | The core is not bundled and not in `package.json`; production depends on unpkg being reachable unless the env variable points elsewhere. |
| FA-06 | Kokoro 82M (`kokoro-js` 1.2.1) with `phonemizer` | Free on-device personalized voiceovers | `src/lib/outreach/localVoiceover.js`, `src/lib/editor/agent/localSpeech.js` | Local (browser) | None | huggingface.co (model about 92 MB, plus about 0.5 MB per voice) | `src/lib/outreach/__tests__/localVoiceover.test.js` | Unit-tested only | Licence sign-off needed for `phonemizer` (eSpeak NG, GPL-3.0). See `FREE_API_LICENSE_MATRIX.md`. |
| FA-07 | SmolLM2 360M Instruct through Transformers.js | Free on-device writing helper | `src/lib/outreach/localLlm.js`, `src/lib/outreach/localWriter.js` | Local (browser) | None | huggingface.co | `src/lib/outreach/__tests__/localWriter.test.js` | Unit-tested only | Never run in a browser. |
| FA-08 | Remotion web renderer (`@remotion/web-renderer` 4.0.540) | Per-contact video render, burned-in captions and overlays | `src/lib/outreach/contactVideo.js`, `src/lib/outreach/videoEdit.jsx` | Local (browser) | None (licence terms apply) | Remotion host contacted for a licence check when combining (reported in `docs/slices/recording-background.md`) | `src/lib/outreach/__tests__/contactVideo.test.js`, `tests/e2e/outreach-scale/outreach-scale.spec.js` | Verified in real browser | Stand-in services; free tier accepted by the owner (team under 3 people). |
| FA-09 | Mediabunny 1.64.0 | Container and codec work (imported by the recorder codec and convert files, `lipsync.js`, `mediaTools.js` and `videoEdit.jsx`) | `src/lib/recorder/codec.js`, `src/lib/recorder/convert.js`, `src/lib/outreach/lipsync.js` | Local (browser) | None | None | `src/lib/recorder/__tests__/recorder.test.js` | Unit-tested only |  |
| FA-10 | `gifenc` 1.0.3 | Animated GIF thumbnails | `src/lib/outreach/gifEncode.js`, `src/lib/outreach/gif.worker.js` | Local (browser) | None | None | `src/lib/outreach/__tests__/gifThumbnail.test.js`, `src/lib/outreach/__tests__/gifWorker.test.js` | Unit-tested only |  |
| FA-11 | `qrcode` 1.5.4 | Per-prospect QR codes, page QR | `src/lib/outreach/qrPack.js` | Local (browser) | None | None | `src/lib/outreach/__tests__/sharePack.test.js` | Unit-tested only | https links only. |
| FA-12 | Konva 10.14.0 | Edit a thumbnail on the picture | `src/components/outreach/ThumbnailOverlayEditor.js` | Local (browser) | None | None | `src/lib/outreach/__tests__/thumbnailOverlay.test.js`, `tests/e2e/outreach-scale/outreach-layouts-studio.spec.js` | Verified in real browser | Loaded only when the feature is turned on. |
| FA-13 | Puck page editor (`@page-editor/core`, alias of `@puckeditor/core` 0.24) | Video Pages editor | `src/lib/landingPages/editor/config.jsx` | Local editor | None | None | `src/lib/landingPages/__tests__/editor.test.jsx` | Unit-tested only |  |
| FA-14 | Google Fonts via the CSS Font Loading API (46 listed families) | Prospect font on thumbnails | `src/lib/outreach/webFonts.js` | Local (browser) | None | Google Fonts (font name sent; file fetched once) | `src/lib/outreach/__tests__/webFonts.test.js` | Unit-tested only | Tests use a fake loader; the real Google endpoint was not reached from the build network. |
| FA-15 | Openverse API (anonymous) | Open-licence stock images and audio | `src/lib/openMediaApi.js`, `netlify/functions/openverse.js` | Server proxy | None (anonymous limits: 100/min burst, 1000/day sustained, as observed) | api.openverse.org | `netlify/functions/__tests__/open-media-proxies.test.js`, `src/lib/__tests__/openMediaApi.test.js` | Unit-tested only | The build network had used up the daily allowance (HTTP 429). |
| FA-16 | Wikimedia Commons API (anonymous) | Open-licence stock images | `src/lib/openMediaApi.js`, `netlify/functions/wikimedia.js` | Server proxy | None | commons.wikimedia.org | `netlify/functions/__tests__/open-media-proxies.test.js` | Unit-tested only | Answered HTTP 429 on every call from the build network. |
| FA-17 | Pexels API (server key, optional user key) | Stock photos and videos | `src/lib/pexelsApi.js`, `netlify/functions/pexels.js`, `docs/pexels-integration.md` | Server proxy | A Pexels API key (free to obtain; terms not read for this document) | api.pexels.com | `netlify/functions/__tests__/stock-proxy.test.js` | Unit-tested only | Not Outreach-specific. |
| FA-18 | Freesound API | Sound effects | none | n/a | Would need commercial arrangement | freesound.org | `docs/slices/freesound.md` | Blocked | Not built. Terms unresolved. |
| FA-19 | Cheerio, Crawlee, Playwright (server quick scan and site screenshots) | Free Quick discovery and website screenshots | `netlify/functions/_personalization/src/server/fastDiscovery.ts`, `netlify/functions/_personalization/app/api/outreach/site-shot/route.ts` | Server | None | The prospect's own website | `netlify/functions/_personalization/tests/outreachSiteShot.vitest.test.ts` | Unit-tested only | Real sites were not crawled in the docs read. |
| FA-20 | Web platform APIs: `MediaRecorder`, `getUserMedia`, `getDisplayMedia`, Web Audio / AudioWorklet, OPFS, Cache API, IndexedDB, Document Picture-in-Picture, `sendBeacon`, Web Share, Push API, `TextTrack`, Constraint Validation | Recording, audio processing, storage, tracking and viewer features | `src/lib/outreach/capabilities.js`, `src/lib/recorder/streams.js` | Local (browser) | None | None | `src/lib/outreach/__tests__/capabilities.test.js`, `tests/e2e/outreach-scale/outreach-production.spec.js` | Verified in real browser | Chromium 158 only. Detection is reported per browser in `BROWSER_COMPATIBILITY_MATRIX.md`. |

## Paid or metered services that also exist in these features

These are listed so that nothing paid is mistaken for free. None of them runs unless the person chooses it and, where noted, confirms a cost first.

| ID | Service | Source | Cost | Note |
|---|---|---|---|---|
| PD-01 | Scrapling worker on Beam (Deep and Complete scans) | `services/scrapling-worker/` | Beam compute time; asked first in the UI | Not deployed; live build older than source |
| PD-02 | MuAPI text writer (`aiWriter.js`) | `src/lib/outreach/aiWriter.js` | Credits; opt-in | Separate from the free writer |
| PD-03 | MuAPI voice and voice cloning | `src/lib/outreach/draft.js` (`speakRequest`, `voiceFromCache`) | Credits; cached per exact line; consent required | Free local voice (FA-06) is the alternative |
| PD-04 | MuAPI lip-sync (`sync-lipsync`) | `src/lib/outreach/lipsync.js` | Credits; one request per distinct greeting audio; cost confirm shown first | Only working lip-sync path |
| PD-05 | Supabase (database, storage, edge functions) and Netlify hosting | `supabase/`, `netlify/` | Platform plans | Storage of published videos and bandwidth for model downloads are real costs (`docs/outreach-browser-api-audit.md` section 4) |
| PD-06 | Resend and Slack webhook (owner alerts); Google STUN (live calls) | `supabase/functions/outreach-alerts`, `src/lib/outreach/liveCall.js` | Resend plan; others free | Not exercised in these slices |

## What this document could not determine

- Real request volumes or cost per campaign: no infrastructure cost was measured anywhere in the repo's documents.
- The terms of the Pexels and Pixabay APIs, and whether Remotion's licence host call happens in production builds (it was observed in a test run only).
- Whether unpkg.com is acceptable as a production dependency for the FFmpeg core; no document records a decision.
