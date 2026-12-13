# Blockers

- **No WebGPU in the sandbox:** WebGPU paths can only be unit-tested here.
- **github.com root returned 400:** engines distributed only through GitHub releases need another source (npm/HF).
- **kokoro-js is English only:** multilingual Kokoro needs a separate phonemizer.
- **HeadTTS is English only.**
- **Chatterbox, Qwen3-TTS:** no browser build; need a worker. Voice cloning out of scope. Client and worker spec are written (see Beam worker below); nothing has run on a GPU.
- **Supertonic licence:** OpenRAIL-M has use restrictions; the owner must confirm they are acceptable.
- **soundtouchjs is LGPL-2.1:** needs a licence decision before bundling.

## Translation: ar, zh, ja (real run, 2026-12)
- **en→ar (OPUS-MT, 120 MB):** output was garbled (doubled words, stray punctuation). Not usable; the quality check now rejects it.
- **en→zh (OPUS-MT):** repeats one word until the length cap; rejected.
- **en→ja (M2M100, 480 MB, ~190 s):** mixed-language Latin/French fragments; rejected. There is no `Xenova/opus-mt-en-ja`.
- Cause: small quantised models do not cope with the placeholders / fragment fallback for these targets. Not fixed. A larger model (NLLB), the browser Translator API, or a worker are the next things to try. Until then these pairs show an error, never bad text.
- Evidence: `docs/evidence/smart-speech/translate-real-run.txt`. Pairs verified by a real run: en→es, en→fr, en→de only.

## Translation to ar / zh / ja: what was tried (2026-12-13)
Plain whole-sentence text translates well with OPUS-MT en-ar and en-zh ("مرحباً ... عيادة الأسنان", "嗨,莎拉,欢迎来到我们的牙科诊所"). The failures come from protecting names, tokens and links:
- bracket and ZQX placeholders are mangled; made-up proper-name stand-ins (new "names" style) are transliterated into Arabic or Chinese characters, so they cannot be put back;
- the models repeat themselves ("我叫…") on short fragments, which is what the around-the-names fallback sends;
- M2M100 (480 MB) gives mixed-language output on the same inputs;
- NLLB-200 600M q8 (about 900 MB) translates the first segment correctly and keeps the names ("您好,Zorvax,欢迎来到Qelmira.") but then does not stop and appends other-language text. Cutting at the first " - " would give usable text; not built, because 900 MB is a heavy download for a fix not yet checked on more lines.
Result: for these three the checker rejects the output and nothing wrong is spoken. Piper has ar and zh voices, so a person can type the line in that language.
Next, in order: NLLB with the cut and a protected-span re-insertion by alignment; the browser Translator API where a browser has it; an optional worker with a larger model.

## Beam worker for Chatterbox and Qwen3-TTS (2026-12-13)
- **No existing backend to reuse:** the repo has no Beam integration and no function that serves open TTS models, so the worker is a new Beam app (`backend/beam/speech_worker`), deployed by the owner to their own workspace. The app never deploys or calls it unless the person turns it on and approves each job.
- **Beam is not authenticated in this sandbox:** `api.beam.cloud/v2/*` answered 401 "Authentication credentials were not provided", so nothing about the Beam account could be inspected, and nothing was deployed or run.
- **Not verified, needs the owner:** deployment (`beam deploy`, a GPU such as A10G billed per second, first job downloads several GB of weights), the Beam secret `SPEECH_WORKER_TOKEN`, and one real job per engine to hear and Whisper-check the output. Cost: estimate only, roughly a few cents per short line plus up to the keep-warm tail; the owner sets `USD_PER_HOUR` from their Beam price.
- **CORS and auth unverified:** the app calls the worker straight from the browser. Beam's own token auth (`authorized=True`) may reject the CORS preflight, so the deployment uses `authorized=False` with its own bearer check; anyone who learns the URL can still wake the container (cost). Needs one real browser call to confirm.
- **Model API calls unverified on a GPU:** `ChatterboxMultilingualTTS.generate(text, language_id, exaggeration, cfg_weight)` and `Qwen3TTSModel.generate_custom_voice(text, language, speaker, instruct)` were checked against the published packages (chatterbox-tts 0.1.7, qwen-tts 0.1.1) and model cards, not executed. Chatterbox V3 weights need a release that accepts `t3_model` (set `CHATTERBOX_T3_MODEL`).
- **Cancel:** a queued job never starts; a job already on the GPU cannot be interrupted, so it finishes and is billed, and the audio is discarded.
- **Dependency conflict:** chatterbox-tts pins transformers 5.2.0 and qwen-tts pins 4.57.3, so they are two deployments, not one.
