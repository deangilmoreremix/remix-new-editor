# Smart Speech API integration matrix

Statuses: NOT STARTED · INTEGRATION IN PROGRESS · INSTALLED BUT DISCONNECTED · CONNECTED BUT UNVERIFIED · PARTIALLY WORKING · IMPLEMENTED AND VERIFIED · EXISTING AND VERIFIED · BLOCKED BY EXTERNAL DEPENDENCY.
"Verified" means a real run in Chromium with real audio or video, checked with ffprobe and an independent recogniser. An installed package is not an integration. Evidence paths are under `docs/evidence/smart-speech/`; per-requirement detail is in `SMART_SPEECH_MASTER_CHECKLIST.md`.
Generated numbers (languages, voices) come from the code in `src/lib/editor/agent/{localVoices,piperVoices}.js`.

## Speech generation

| API / model | Source | Runtime | Languages | Voices | Status | UI entry point | Evidence | Remaining blocker or gap |
|---|---|---|---|---|---|---|---|---|
| Kokoro-82M via kokoro-js ("Local voice") | hexgrad/kokoro | Browser WebGPU/WASM worker | English (American, British) | 28 listed | EXISTING AND VERIFIED for generation; per-voice audio not checked for all 28 | Smart Speech > Local voice | existing | The 54 multilingual voices are NOT integrated: kokoro-js phonemizes English only. Needs a multilingual G2P (misaki / espeak-ng wasm) |
| HeadTTS ("Timed voice") | met4citizen/HeadTTS | Browser WASM worker | American English | 20 | IMPLEMENTED AND VERIFIED (generation, native word timing in the window); PARTIALLY WORKING for phoneme/viseme (collected, nothing consumes them) | Smart Speech > Timed voice | head/ | 92 MB, 8-bit: less intelligible than Supertonic (Whisper 0.83 vs 0.98). Word times not compared with an independent aligner |
| Supertonic 3 ("Multilingual") | Supertone/supertonic-3 | ONNX Runtime Web WASM worker | 31 | 10 presets | IMPLEMENTED AND VERIFIED (en, es, ja, ar generation; rendered MP4s) | Smart Speech > Multilingual | multilingual/, real-app/ | 398 MB OpenRAIL-M. WebGPU untested (no WebGPU here). Expression tags (laughter/breath/sigh) not exposed |
| Piper via @diffusionstudio/vits-web (vendored) | rhasspy/piper-voices | ONNX Runtime Web WASM worker + espeak-ng wasm | 34 | 124 | IMPLEMENTED AND VERIFIED (en rendered MP4s through the real app, zh/ar used in dubbing); other voices not individually tested | Smart Speech > Piper voices | real-app/, real-app-timeline/, dub-arzhja/, pronunciation/ | Not every one of the 124 voices was generated. "Schedule" is weak in en_US voices (pronunciation dictionary fixes it, 8/8 vs 0/8) |
| Sherpa-ONNX TTS (Kokoro multi-language int8, Piper lv) | k2-fsa/sherpa-onnx | Browser WASM worker (classic .js) | en, es, fr, hi, it, pt, zh | 45 verified of 55 | IMPLEMENTED AND VERIFIED in the real app for en-gb, es, zh (window to exported MP4, Whisper 1.00 / 0.97 / 0.76); the other voices verified through the same engine in Node | Smart Speech > Sherpa-ONNX | sherpa-onnx/ | 149 MB shared download plus a few MB per language, asked first. espeak-ng (GPL-3.0) is inside the wasm like Piper: owner decision pending. 10 voices off (ja x5, zh x4, lv) because Whisper did not hear them back |
| Matcha-TTS | shivammehta25/Matcha-TTS | via Sherpa-ONNX | - | - | BLOCKED BY EXTERNAL DEPENDENCY | none | - | The runtime supports it, but the vocoder file (hifigan) was not found on a reachable host; github.com is blocked |
| Chatterbox | resemble-ai/chatterbox | Beam worker (opt-in, paid) | - | - | BLOCKED BY EXTERNAL DEPENDENCY | Smart Speech > worker panel | client + worker unit tests only | Not deployed. Beam API returned 401 here; needs your approval for GPU spend. No browser build exists |
| Qwen3-TTS | QwenLM/Qwen3-TTS | Beam worker (opt-in, paid) | - | - | BLOCKED BY EXTERNAL DEPENDENCY | same | same | same |
| OpenAI TTS / MiniMax Speech (paid BYOK) | existing | cloud | per provider | per provider | EXISTING AND VERIFIED (untouched) | Smart Speech > provider | existing | Never used by the free path; checked by the no-paid-host assertion in every real-app spec |

## Recognition and alignment

| API | Runtime | Status | Evidence / note |
|---|---|---|---|
| Whisper (tiny/base/small) via Transformers.js | WASM worker | IMPLEMENTED AND VERIFIED | "Verify timing" (asks before the 80 MB download), Dubbing, QA, test verification. Word times are labelled transcribed |
| Sherpa-ONNX ASR (Whisper tiny/base, SenseVoice) | WASM | PARTIALLY WORKING | verified in Chromium (sherpa/ evidence); no UI control; SenseVoice licence needs your decision |
| Sherpa-ONNX VAD (Silero) | WASM | PARTIALLY WORKING | verified on real clips; not exposed in the UI |
| HeadTTS native timing | in the engine | IMPLEMENTED AND VERIFIED | labelled native |
| Exported-MP4 cue timing | Whisper on the exported audio + frame differences | IMPLEMENTED AND VERIFIED | cues/: "book" heard 2.36 s, picture changes 2.42 s (0.06 s) |
| CTC forced aligner: wav2vec2 letter model through onnxruntime-web (en: Xenova/wav2vec2-base-960h 91 MB, es: XDcobra/wav2vec2-large-xlsr-53-spanish-ONNX 339 MB; both Apache-2.0, pinned revision + SHA-256) | WASM worker (ctcAlign.worker.js) | IMPLEMENTED AND VERIFIED (en + es, real Chromium: docs/evidence/smart-speech/alignment-analyzer-scrapling/README.md) | asks before the download with the size; labels timing forced with a confidence per word; "Align to script" in Smart Speech; hand-edited word times persist. Real Chromium: forced vs Whisper word starts differ by 0.15-0.16 s mean (max 0.31 s), Whisper later |
| WhisperX, Stable-TS, Montreal Forced Aligner | Python only | WORKER-ONLY (not browser) | They need PyTorch/Kaldi and Python; there is no browser build. Not faked: the registry lists them as rejected. Only a Python worker (Beam/own server) could run them |
| MMS forced aligner (MahmoudAshraf/mms-300m-1130-forced-aligner, 1100+ languages) | - | EXCLUDED | CC-BY-NC-4.0 licence (non-commercial); the project only ships free-to-use commercial-safe models |
| Speaker diarization, punctuation restoration, audio tagging, speech enhancement (Sherpa) | - | NOT STARTED | |

## Pronunciation

| Processor | Status | Note |
|---|---|---|
| Layered pronunciation dictionary (builtin/global/language/provider/project/business/recipient) | PARTIALLY WORKING | connected to Piper, Timed, Multilingual, Local; real-app effect measured for one word (pronunciation/). The window has a dictionary editor (everyone / language / engine), import/export and a "Hear it as written" A/B button (DOM-tested, not yet driven in a real browser); no editor for the business and recipient layers |
| espeak-ng (inside Piper's wasm) | EXISTING AND VERIFIED | used by Piper; phonemes checked against espeak-ng 1.51 |
| URL / phone / currency spoken forms | PARTIALLY WORKING | speechScript.js toSpoken, English only, modes window only |
| Misaki, phonemizer, G2P-En, Open JTalk, pypinyin, Intl.* number/date speech forms | NOT STARTED | |
| Mixed-language speech (several providers stitched) | NOT STARTED | |

## Translation

| API | Status | Note |
|---|---|---|
| OPUS-MT (Helsinki-NLP) en/es/fr/de pairs | IMPLEMENTED AND VERIFIED | es, fr, de read by a person |
| M2M100-418M | IMPLEMENTED AND VERIFIED for en to ja/zh/ar (quality gate unchanged) | 480 MB; excluded under 8 GB device memory; fluency not read by a native speaker |
| Chrome Translator / Language Detector | CONNECTED BUT UNVERIFIED | exist in headless Chromium but return no translation / "unavailable" (translation/chrome-builtin-probe.json) |
| Qwen / SmolLM local instruction models ("From the video" narration) | IMPLEMENTED AND VERIFIED (opt-in) | SmolLM2-360M-Instruct q4 (391 MB incl. tokenizer), Transformers.js on WebAssembly in a plain-JS worker. Real run in the Personalization Modal (`tests/e2e/smart-speech-extra-H-llm-narration.spec.js`, evidence `docs/evidence/smart-speech/llm-narration/`): analyze uploaded video, confirm download (size shown), model loads and writes lines on-device (about 16-22 s per line in browser WASM on this CPU-only machine, single thread), fact check, approve, Piper speaks them, exported MP4 h264+aac, Whisper hears the lines, no paid host. Node CPU run over 3 videos: 1.1 s per line, load 2.5-6.7 s, 1 GB RSS. The checker rejects invented numbers, prices, names, claims AND any content word not in the facts: only 1 of 9 lines was accepted in the Node run (it rejected "premier", "finest", "Portland's", a made-up 24/7 and phone numbers). So it is a cautious rewriter, not a script writer; the template lines stay the default. No WebGPU path tested (none here). |

## Audio

| API | Status | Note |
|---|---|---|
| Web Audio / OfflineAudioContext (mix, ducking, limiter, loudness) | IMPLEMENTED AND VERIFIED | audio/ evidence; -16 LUFS measured with ffmpeg |
| SoundTouchJS 0.3.0 (pitch-preserving stretch, LGPL-2.1) | IMPLEMENTED AND VERIFIED | `src/lib/audio/timeStretch.js`; Smart Speech fit chain after the voice's own speed; real Timeline Editor export measured (audio-stretch-rnnoise/) |
| RNNoise via @jitsi/rnnoise-wasm 0.2.1 | IMPLEMENTED AND VERIFIED (narration and voiceover tracks) | `src/lib/audio/noiseReduce.js`; noise floor measured with ffmpeg astats in real exports (audio-stretch-rnnoise/). Original video sound is not cleaned |
| FFmpeg.wasm | NOT NEEDED | WebCodecs / Mediabunny cover the export; stretch and noise reduction run on PCM. Already a dependency of other tools |
| Wavesurfer.js, Demucs | NOT STARTED | |

## Video intelligence

| API | Status | Note |
|---|---|---|
| Mediabunny, Canvas, Tesseract.js, Florence-2, CLIP, Whisper-tiny (analyzer) | IMPLEMENTED AND VERIFIED (real Chromium, 3-scene clip and a presenter clip) | opt-in downloads with sizes shown; labelled as suggestions |
| PySceneDetect | NOT STARTED | shot detection is done in-browser instead |

## Rendering

H.264 + AAC MP4 through the existing `webExport` / timeline export: IMPLEMENTED AND VERIFIED at 720p (timeline) and 1080x1080 (modal). Default 1080p timeline export: IMPLEMENTED AND VERIFIED on a warm machine (h264 1920x1080 + aac, render 18 s; real-app-timeline-1080p/); it stalled at 0% in earlier cold, contended runs and that cause was not isolated. 4K, portrait and WebM matrix: NOT VERIFIED.
