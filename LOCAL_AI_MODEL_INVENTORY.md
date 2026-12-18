# Local AI model inventory (Video Outreach)

Written 2026-12-17 from `src/cinegen/lib/local-ai/catalog.ts`, `src/lib/outreach/vision/models.js`, `src/lib/editor/ml/modelRegistry.js`, `public/models/` and the slice notes in `docs/slices/`. Sizes are the ones stated in those files (bytes where the code gives bytes). Licences are summarised here and detailed in `FREE_API_LICENSE_MATRIX.md`.

Every model below runs on the person's own device after an explicit download question, and nothing is uploaded. None uses paid credits. The only requests that leave the device are the one-time model file downloads from the hosts named.

Other entries in the catalogue (CLIP, SmolVLM and the timeline editor's models in `src/lib/editor/ml/modelRegistry.js`) are not used by Video Outreach and are not listed. `LiquidAI/LFM2.5-VL-450M-ONNX` and `onnx-community/gemma-4-E4B-it-ONNX` are in the catalogue but disabled (revenue-threshold licence; size and unreconciled licence).

Statuses are the tracker's five values (see `SMARTVIDEO_OUTREACH_PAGES_IMPLEMENTATION_TRACKER.md`).

| Status | Rows |
|---|---|
| Verified in real browser | 3 |
| Unit-tested only | 4 |
| Implemented, not verified | 2 |
| Missing | 0 |
| Blocked | 3 |
| **All rows** | **12** |

| ID | Model | Task | Source file(s) | Download size | Runs on | Hosted at | Consent and cache | Licence | Test evidence | Status | Note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| LA-01 | Whisper tiny.en / tiny / base / small (ONNX, timestamped) | Captions with word times; teleprompter voice-following | `src/lib/captionStudio/transcribeClient.js`, `src/lib/outreach/modelManager.js`, `src/cinegen/lib/local-ai/catalog.ts` | tiny 41 MB (WASM) or 120 MB (WebGPU); base 77 MB or 206 MB (catalogue). Outreach picker text: tiny about 40 MB, base about 80 MB, small about 250 MB (about 590 MB on GPU) | WebGPU when available, else WebAssembly | huggingface.co | Own dialog before download; Cache API `transformers-cache`; list and remove in the studio | Apache-2.0 on the base cards (tiny, base verified in the catalogue) | `src/lib/outreach/__tests__/modelManager.test.js`, `src/components/outreach/__tests__/AskDialog.test.js` | Implemented, not verified | No real transcription run recorded. The model was not downloaded in tests. |
| LA-02 | Silero VAD v5 (`silero_vad.onnx`) | Voice-aware pause removal | `src/lib/outreach/speechPauses.js` | 2,243,022 bytes | `onnxruntime-web` WASM | Ships in `public/models/silero-vad/` (no outside host) | None needed | MIT | `src/lib/outreach/__tests__/speechPauses.test.js` | Unit-tested only | Falls back to a loudness check when the model cannot load. |
| LA-03 | RNNoise | Noise removal, live and after recording | `src/lib/outreach/rnnoise.js`, `src/lib/outreach/rnnoiseEngine.js` | 152,656 bytes (sha256 `8b60a2ab88fdae2d1a9f940249d0eb072f28ba8e796f7304347b4e07839c8853`) | WebAssembly, AudioWorklet | This site (`public/models/rnnoise/rnnoise.wasm`) | Agreement kept in `localStorage`; Cache API `outreach-rnnoise-v1`; removable | BSD-3-Clause, Apache-2.0, MIT (see licence matrix) | `src/lib/outreach/__tests__/rnnoiseEngine.test.js`, `src/lib/recorder/__tests__/rnnoiseWorklet.test.js` | Unit-tested only | Measured on a synthetic clip only: noise floor about 31 dB lower, speech about 0.8 dB lower. Live path adds about 20 ms of delay to the sound. 48 kHz mono only. |
| LA-04 | MediaPipe Face Landmarker (float16) | Face framing, follow-my-face, eye-contact estimate, presenter check | `src/lib/outreach/vision/models.js`, `src/lib/outreach/faceFrame.js` | 3,758,596 bytes | WASM/WebGL via MediaPipe Tasks | storage.googleapis.com/mediapipe-models | Own consent per model (`src/lib/outreach/vision/consent.js`); browser Cache Storage | Apache-2.0 (model cards) | `src/lib/outreach/__tests__/faceFrame.test.js`, `tests/e2e/outreach-scale/outreach-presenter.spec.js` | Verified in real browser | Fake camera; one face. |
| LA-05 | MediaPipe Pose Landmarker lite | Posture and shoulders in the presenter check | `src/lib/outreach/vision/models.js`, `src/lib/outreach/poseCoach.js` | 5,777,746 bytes | MediaPipe Tasks | storage.googleapis.com/mediapipe-models | Same as LA-04 | Apache-2.0 (model card) | `src/lib/outreach/__tests__/liveVision.test.js` | Verified in real browser | Covered by the presenter spec with the real models. |
| LA-06 | MediaPipe Gesture Recognizer (also gives hand points) | Gesture controls while recording, hand-aware crop | `src/lib/outreach/vision/models.js`, `src/lib/outreach/gestureControls.js` | 8,373,440 bytes | MediaPipe Tasks | storage.googleapis.com/mediapipe-models | Same as LA-04; the question says the licence is unverified | Unverified | `src/lib/outreach/__tests__/handPose.test.js` | Blocked | Blocker: licence unverified (model card not opened). Off by default. |
| LA-07 | MediaPipe selfie segmenter (`selfie_segmenter.tflite`) | Recorder background removal | `src/lib/recorder/effects.js` | 249,537 bytes | MediaPipe Image Segmenter | Ships in `public/recorder/models/` | None needed | Not recorded in the repo | `src/lib/recorder/__tests__/effects.test.js`, `tests/e2e/recorder/recording-background.spec.js` | Verified in real browser | 256x256 model limits edge detail; hair edges and flicker were never seen on a real person. |
| LA-08 | Kokoro 82M v1.0 (q8 ONNX) plus voice files | Free personalized voiceovers | `src/lib/outreach/localVoiceover.js`, `src/lib/editor/agent/localSpeech.js` | 92,361,116 bytes (UI says 93 MB) plus about 0.5 MB per voice; 12 English voices | WebGPU when available, else WebAssembly | huggingface.co | Consent before download; model cache; Remove model and Forget made greetings buttons | Apache-2.0 weights; `phonemizer` embeds GPL-3.0 eSpeak NG (open) | `src/lib/outreach/__tests__/localVoiceover.test.js` | Unit-tested only | English only. Timings exist for Node CPU only (real-time factor 0.53 to 2.30 across two runs on a shared 4-core machine); no browser timing. Pronunciation never listened to. |
| LA-09 | SmolLM2 360M Instruct | Free writing helper (12 kinds of text) | `src/lib/outreach/localLlm.js`, `src/lib/outreach/localWriter.js`, `src/cinegen/lib/local-ai/catalog.ts` | 392 MB (WASM, q4) or 277 MB (WebGPU, q4f16) per the catalogue; `docs/slices/local-llm.md` lists 387.9 MB and 272.7 MB from the repo listing | WebGPU when available, else WebAssembly (needs 4 GB reported memory to be offered by default) | huggingface.co | Local-AI manager: consent store, IndexedDB cache, progress, cancel, delete | Apache-2.0 | `src/lib/outreach/__tests__/localWriter.test.js`, `src/lib/outreach/__tests__/localLlm.test.js` | Unit-tested only | Measured on Node CPU only: about 5 to 8 tokens per second. The 360M model invented claims in some drafts; a grounding check flags most of them. Never run in a browser. |
| LA-10 | Xenova/m2m100_418M | Caption translation | `src/lib/editor/ml/modelRegistry.js`, `src/lib/editor/ml/localAI.js`, `src/lib/outreach/transcript.js` | About 480 MB (registry) | WebAssembly | huggingface.co | Not re-read for this document | MIT (declared in the registry) | none found for the Outreach path | Implemented, not verified | Registry entry shared with the timeline editor. |
| LA-11 | Eye-contact correction model | Changing where the eyes look | none | n/a | n/a | n/a | n/a | No candidate qualifies | `docs/slices/gaze-lipsync-evaluation.md` | Blocked | Blocker: no openly licensed, browser-sized gaze-redirection model exists among the candidates evaluated. Unblock: MIT or Apache-2.0, commercially usable training data, ONNX under about 100 MB. |
| LA-12 | Browser lip-sync model | Replacing the mouth to match new speech | none | n/a | n/a | n/a | n/a | No candidate qualifies | `docs/slices/gaze-lipsync-evaluation.md` | Blocked | Blocker: Wav2Lip is non-commercial; MuseTalk is about 1.8 GB with unclear provenance; LatentSync has no ONNX. The paid MuAPI lip-sync remains the only working path. |

## Not measured anywhere

- Inference speed in a real browser for Kokoro and SmolLM2 (WASM or WebGPU). The only timings are from Node on a shared 4-core CPU.
- Memory use of any model during a long recording.
- Behaviour on a phone, in Safari or in Firefox.
- Quality of any model's output on real speech, a real face or a real accent, judged by a person.

## What this document could not determine

- The download size of Whisper small from a listing (only the picker text is in the code).
- The licence of the selfie segmenter and the Gesture Recognizer (see the licence matrix).
