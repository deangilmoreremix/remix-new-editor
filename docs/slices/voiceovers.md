# Local personalized voiceovers for Video Outreach (checklist section 20)

Branch `claude/slice-voiceovers`. What was reused, what was added, the licence evidence, real measurements, and what is not verified.

## Audit: what already existed (reused, no second engine)

| Piece | Where |
|---|---|
| Kokoro 82M engine with consent, cache, queue, cancel, WebGPU to WASM fallback | `src/lib/editor/agent/localSpeech.js` -> `LocalVoiceEngine.ts` -> `src/cinegen/lib/local-ai/audio-manager.ts`, `audio-runtime.ts`, `models-audio.ts` |
| Voice list | `src/lib/editor/agent/localVoices.js` (12 English voices) |
| Pronunciation by respelling (whole word, case-insensitive) | `localAI/voice/pronunciation.ts` |
| Cache by (model, voice, speed, text) in IndexedDB | `localAI/voice/voiceCache.ts` |
| Silence check, WAV encoding | `src/cinegen/lib/local-ai/wav.ts` |
| Model cache check/remove, storage quota | `audio-runtime.ts` (`isModelCached`, `deleteModelCache`, `storageQuota`) |
| Tokens (`{{firstname}}`, `{{company}}`, `{{location}}`, `{{product}}`, `{{service}}`, `{{offer}}`, `{{cta}}`) | `src/components/personalize/tokenSchema.js` |
| Fit speech to video, opening-pause warning | `speechScripts.ts` (`fitSpeech`), `src/lib/outreach/lipsync.js` (`pauseWarning`, `speechStart`) |
| Greeting cache by exact request, greeting track at 0:00 of the campaign | `src/lib/outreach/draft.js` (`voiceFromCache`, `buildCampaignProject`) |

Before this slice Outreach only had the paid provider; the free engine was not wired into the Voice step.

## Added

- `src/lib/outreach/localVoiceover.js` (pure, engine injectable): ready-made lines, English-only language check, device advice, respelling map (campaign-wide and per prospect, validated, nothing guessed), batch with progress / cancel / one retry / failed list / dedupe, replace one sentence, placement report, size note, model status and remove, forget made greetings, `speakLocal`.
- `src/components/outreach/LocalVoicePanel.js`: voice, speed 0.6 to 1.5, line chips, respelling boxes, model size note with Remove, forget button, language and low-device messages, "Change one part of this greeting" editor.
- `src/lib/outreach/draft.js`: voice mode `local` (`localVoice`, `speed`, `respell`), `draft.respell` per prospect, `speakRequest` for local = `{ provider: 'local-kokoro', text, voice, speed }` so the cache key is (text as spoken, voice, speed); `stepErrors` accepts local and refuses non-English; published greeting track records provider and speed.
- `OutreachStudio.js`: third voice mode "Free local voice", local preview (no credits), local batch in Generate (reuses `voiceFromCache`, persists each WAV to storage like other greetings), failure notice that says "Generate again to retry only those".
- `localSpeech.js`: `getLocalVoiceEngine()` export (shares the one engine and model cache).
- `scripts/bench-local-voice.mjs`: the measurement script below.
- Tests: `src/lib/outreach/__tests__/localVoiceover.test.js` (25), `src/components/outreach/__tests__/LocalVoicePanel.test.js` (6). The engine is a stand-in in these tests.
- Guide lines in `src/data/askKb/outreach.json`.

## Licence evidence (read from the primary sources on 2026-12-16)

| Item | Evidence | Verdict |
|---|---|---|
| Weights `onnx-community/Kokoro-82M-v1.0-ONNX` | Model card front matter `license: apache-2.0` (fetched `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/README.md`); HF API `cardData.license = apache-2.0` | Apache-2.0 |
| Base model `hexgrad/Kokoro-82M` (sha f3ff357, modified 2025-04-10) | Front matter `license: apache-2.0`; README: "With Apache-licensed weights, Kokoro can be deployed anywhere from production environments to personal projects." and "This is an Apache-licensed model, and Kokoro has been deployed in numerous projects and commercial APIs. We welcome the deployment of the model in real use cases." | Commercial use stated |
| Training data (same README) | "trained exclusively on permissive/non-copyrighted audio data"; synthetic audio from closed TTS, "No synthetic audio from open TTS models or custom voice clones"; CC BY audio listed: Koniwa tnc (CC BY 3.0, under 1 h), SIWIS (CC BY 4.0, under 11 h) | Disclosed. The CC BY items are attribution-type; the model card does not ask users for attribution of outputs. The project owner may still want a credit line. |
| `kokoro-js` 1.2.1 | `package.json` `license: Apache-2.0`, LICENSE file is Apache 2.0 | OK |
| `phonemizer` 1.2.1 | `package.json` `license: Apache-2.0`, LICENSE file is Apache 2.0. Its description is "converts text to phones using eSpeak NG" and it embeds eSpeak NG compiled to WASM. eSpeak NG is GPL-3.0 upstream; this was not re-read from the eSpeak NG repository from here. | Package says Apache-2.0; the owner should confirm the embedded eSpeak NG is acceptable (already flagged in `models-audio.ts`). |
| `@huggingface/transformers` 3.8.1 (nested in kokoro-js) and 4.3.1 (app) | `license: Apache-2.0` | OK |
| `onnxruntime-web` 1.31.0-dev, `onnxruntime-node` 1.30.0 | `license: MIT` | OK |
| `idb-keyval` 6.3.0 | Apache-2.0 | OK |

Only Kokoro is shipped. Voice cloning models (Chatterbox, Pocket TTS) stay `research` in `modelCapabilityRegistry.ts`; they are not wired and not shipped.

## Model sizes (Hugging Face API file listing, bytes)

`onnx/model_quantized.onnx` (shipped, q8) 92,361,116 (about 92 MB; UI says 93 MB), `onnx/model.onnx` fp32 325,532,232, `model_fp16` 163,234,740, `model_q4` 305,215,966, `tokenizer.json` 3,497, `config.json` 44, `voices/af_heart.bin` 522,240 (about 0.5 MB per voice, fetched on first use of that voice).

## Measurements (real model, real inference)

Run: `node scripts/bench-local-voice.mjs <models dir>` on this sandbox: Node 22.23.5, 4 cores, 16 GB, onnxruntime-node CPU, q8 weights downloaded from Hugging Face, voice `af_heart`. Machine was shared with other agents, so the timings varied between two runs.

| Line | Speed | Audio seconds | Sample rate | RMS | Peak | Silent | Inference ms (run 1 / run 2) | Real-time factor (run 1 / run 2) |
|---|---|---|---|---|---|---|---|---|
| "Hi Alex!" | 1.0 | 1.63 | 24000 | 0.0634 | 0.466 | no | 1208 / 3730 | 0.74 / 2.30 |
| "Hi Alex, I made this for ABC Roofing in Austin. Book your free estimate today." | 1.0 | 5.97 | 24000 | 0.0696 | 0.888 | no | 3632 / 10305 | 0.61 / 1.72 |
| "Hi Nguyen, this is for Cholula Foods." | 1.0 | 3.00 | 24000 | 0.0689 | 0.467 | no | 1613 / 2753 | 0.54 / 0.92 |
| "Hi Alex!" | 1.25 | 1.30 | 24000 | 0.0632 | 0.591 | no | 686 / 1866 | 0.53 / 1.44 |
| long line | 1.25 | 5.03 | 24000 | 0.0690 | 0.751 | no | 3065 / 6233 | 0.61 / 1.24 |
| "Hi Nguyen, ..." | 1.25 | 2.58 | 24000 | 0.0687 | 0.422 | no | 2720 / 4941 | 1.06 / 1.92 |

Model load from local disk: 775 to 802 ms. Speed control works (1.25 gives audio about 15 to 20 percent shorter). Output is valid, 24 kHz mono, not silent.

## What was verified and what was not

Verified: the licence statements above (read live); the model downloads and runs; durations, sample rate and non-silence of real output; the new logic (respelling precedence, whole-word replace, dedupe, retry, cancel with partial results, cache key changes with speed, segment replace speaks only the changed sentence, placement report) with a stand-in engine; the Outreach mount and restore tests still pass; `draft.test.js`, `voiceCache.test.js`, `lipsync.test.js`, `localVoiceEngine.test.ts` pass.

NOT verified:
- **Browser inference speed.** The numbers above are Node CPU, not the browser WASM or WebGPU path the app uses. No browser or WebGPU here. Do not quote them as browser performance.
- **Pronunciation quality.** Whether "Nguyen = win" sounds right was not listened to (no ears here); the code only substitutes the text the user types.
- The Voice step UI was not rendered in a real browser; the panel is tested in jsdom. `tests/e2e/outreach-scale/outreach-speech.spec.js` was not run (needs a dev server and browser).
- Full lint, full test suite and build were not run (shared memory). `npm run check:docs` currently reports README.md, `docs/STUDIOS_AND_PAGES.md` and `docs/STUDIO_FEATURE_CATALOG.md` out of date after the new `outreach.json` lines; `npm run docs:studios` was not run here (not allowed in this slice) and must be run before a PR.

## Checklist section 20: status after this slice

| Item | Status |
|---|---|
| Prospect name, business name, location, product, service, offer, CTA voiceovers | Done locally (line chips; skipped for a prospect without the detail) |
| Pronunciation overrides per name | Done as a typed respelling map per prospect and per campaign; no automatic phonetics |
| Speed control, voice selection | Done (0.6 to 1.5; 12 English voices) |
| Multilingual | Not available: the verified model's phonemizer accepts English only (see `modelCapabilityRegistry.ts`). The studio says so and refuses a non-English local campaign. |
| Preview | Done, free |
| Batch with progress, cancel, retry, cache by (text, voice, speed) | Done (retry once per line, then "Generate again" retries only failed because successes are cached) |
| Replace a selected speech segment | Done at sentence level, saved as that prospect's greeting |
| Synchronize with the recorded video | Greeting plays at 0:00 over the opening seconds as before; a report shows fit and opening-pause warnings. There is no free start offset. |
| Download and cache controls, size note | Done (consent before download, Remove model, Forget made greetings) |
| Low-device fallback message | Done from reported WebAssembly, memory, cores, WebGPU, IndexedDB |
| Local model licence verified | Done (above), with the eSpeak NG note |
| Local inference performance | Measured in Node only; browser not measured |

Gaps: browser speed measurement, a start offset or ducking of the recording under the greeting, word-level (not sentence-level) segment replace, non-English voices, and an unpaid cloning option (none is permitted and verified).
