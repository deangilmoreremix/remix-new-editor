# Kokoro multilingual voices in the browser (Smart Speech, Local provider)

Spanish, French, Hindi, Italian and Brazilian Portuguese Kokoro voices run in the browser through the existing free "Local" provider.
The text goes through the eSpeak NG phonemizer (`@echogarden/espeak-ng-emscripten` 0.3.5, GPL-3.0, 24 MB data, own lazy chunk `vendor-espeak`, own worker),
and the resulting phonemes go to the Kokoro model (kokoro-js 1.2.1, 93 MB, main thread as before). Japanese and Mandarin Kokoro voices (merged from the kokoro-ja-zh work) run on the same Local provider through their own JavaScript front end and download (kokoroJaZh.js; evidence in `../kokoro-ja-zh`); both paths share the 93 MB Kokoro model. In the merged build the language dropdown offers en, es, fr, hi, it, pt, ja, zh.

## Results (real Chromium, real app on port 3208, no mocks)

| Language | Voice picked in the window | Preview | Exported MP4 (ffprobe) | Whisper on the MP4 | Whisper-small matrix (all voices of the language, browser) |
|---|---|---|---|---|---|
| Spanish | ef_dora | 3.97 s, mean -23.4 dB | h264 1080x1080 + aac, 6.25 s, 271,018 B | 0.98 ("Hola Alex, este video fue hecho solo para ti y para B.C. Roofing.") | ef_dora 0.98, em_alex 0.98, em_santa 0.92 |
| French | ff_siwis | 5.42 s, mean -20.2 dB | h264 1080x1080 + aac, 6.25 s, 285,184 B | 1.00 | ff_siwis 1.00 |
| Hindi | hf_alpha | 6.97 s, mean -16.3 dB | h264 1080x1080 + aac, 6.25 s, 283,100 B | 0.83 (Devanagari, small spelling differences in the borrowed name "ABC Roofing") | hf_alpha 0.84, hf_beta 0.78, hm_omega 0.78, hm_psi 0.81 |
| Japanese (merged build) | jf_alpha | - | h264 1080x1080 + aac, 6.25 s | 1.00 (character similarity) | see ../kokoro-ja-zh |
| Italian | not driven through the window | - | - | - | if_sara 0.96, im_nicola 0.96 |
| Brazilian Portuguese | not driven through the window | - | - | - | pf_dora 0.96, pm_alex 0.96, pm_santa 0.94 |

All 13 working non-English voices pass (threshold 0.7), so none is turned off. Download sizes: Kokoro model 93 MB plus 24 MB phonemizer (24,014,553 bytes) = 117 MB, shown in the voice library row ("Needs download (117 MB)") and in the consent prompts.

Consent and network (`results-es.json`, first language run): the first prompt was "This voice needs a one-time 24 MB download (eSpeak NG phonemizer, GPL-3.0) ... Download now?" at 23.97 s,
the 93 MB model prompt followed at 23.99 s, and the first request for the phonemizer data came at 33.41 s, after the person agreed. No paid speech host was contacted
(hosts seen: the app, huggingface.co and its CDN for the model, cdn.jsdelivr.net, fonts, www.remotion.pro licence check, cdn.muapi.ai static images; `paid` is empty in every `results-*.json`).
The language dropdown lists en, es, fr, hi, it, pt, ja, zh. The Spanish and Japanese runs were repeated on the merged build (Spanish Whisper 0.98; Japanese: first prompt "19 MB ... Japanese text dictionary", then the 93 MB model prompt, worker `kokoroJaZh.worker.js`, dispatch `{provider:'local', voice:'jf_alpha', language:'ja'}`, no paid host).

## Connection path (UI control to exported MP4)

| Control | Handler (file:line) | Service | State | Preview | Export artefact |
|---|---|---|---|---|---|
| Provider "Local" and Language dropdown (`[data-k="language"]`) | `src/lib/editor/agent/smartSpeechModal.js:230` (markup), change handler in the same file | `speechRegistry.js` `PROVIDER_SETTINGS.local.languages` (`LOCAL_LANGUAGES`), `voiceLanguage` | window draft `d.language`, `d.voice` | voice `<select>` lists only that language's voices (`smartSpeechModal.js:228`) | - |
| Voice library, filter Language + Provider, "Use" | `src/lib/editor/agent/speechVoiceLibrary.js:249` (`case 'use'`), rows at `speechVoiceLibrary.js:136-150` | `speechRegistry.js` `listVoices`, `modelStatus` (117 MB, downloaded when Kokoro consent and phonemizer flag are set), `voiceDisabledReason` (ja/zh) | library state + window draft | row shows "Runs in your browser - Needs download (117 MB)" | - |
| "Preview" button | `smartSpeechModal.js:868-875` (`ensureAudio`, defined at `:528`) | `audioGen.js:66-71` -> `speechRegistry.js:340` `dispatchSpeech` (log entry `window.__smartSpeechDispatchLog` = `{provider:'local', voice, language, mode:'wasm'}`) -> `localSpeech.js:42-48` `generateLocalSpeech` | `ui.previewUrl` | `<audio class="speech-modal__audio">` plays the WAV (saved as `*-preview.wav`) | - |
| Consent for the 24 MB download | `kokoroPhonemizer.js:31` `ensurePhonemizerConsent` (called from `localSpeech.js:48` before the model consent) | `window.confirm` text with size and licence; "no" rejects with AbortError and the worker never starts | flag `remix.smartSpeech.kokoroPhonemizerOk` | - | - |
| Phonemes then model | `src/cinegen/lib/local-ai/audio-runtime.ts:169-172` (`kokoroRuntime.generate`) | `kokoroPhonemizer.js:39` `phonemize` -> `ml/mlClient.js:97,112` `runPhonemizerTask` -> `ml/kokoroPhonemizer.worker.js` (eSpeak NG, `kokoroPhonemes.js`) -> kokoro-js `tokenizer` + `generate_from_ids` | worker started (listed in `result-*.json` `workers`) | - | - |
| "Add" button | `smartSpeechModal.js:868`, add branch at `:879` onward | `useSpokenLine` / personalization provider `addAudioTrack` | audio track on the timeline of the Personalization Modal | - | - |
| Render (step 3 "Continue" / approve and render) | `tests/e2e/smart-speech-helpers.js:206` `renderFromStep3` drives the real buttons | the app's web export | exported file | - | `es-ef_dora.mp4`, `fr-ff_siwis.mp4`, `hi-hf_alpha.mp4` (+ `*-ffprobe.json`) |
| Per-line voice, mixed-language, CSV Voice column | same registry (`checkChoice`, `voicesFor`) | `speechRegistry.js` | recipient/line voice keys `local:<id>` | - | unit-tested only (`kokoro-multilingual.test.js`, `speech-voice-library.test.js`) |

## Honest notes

- The spec is `tests/e2e/smart-speech-extra-M-kokoro-multilingual.spec.js`, run one language per run (`SS_LANGS=es|fr|hi`) under `scripts/speech-live/run-locked.mjs`; each run starts a fresh browser context, so each shows the consent prompts again.
- The Whisper-base word-timing dialog ("Whisper base (about 80 MB)") was declined in these runs to keep memory down; the line is timed by estimate. SS_RENDER_SECONDS=6 clips the exported MP4 to about 6 s.
- The sandbox shares one 16 GB memory limit with several other agents; several attempts ended with "Page crashed" (renderer killed by the memory limit) and were repeated. One French attempt failed for a real reason: the phonemizer package had been removed from the shared node_modules by another job, and the app reported "The phonemizer has no ... voice"; after reinstalling the exact version the run passed. The earlier Node probe's French result (0.86) used the English fallback voice: in this build the French voice is `fr` (not `fr-fr`), and the code now refuses an unknown voice instead of silently keeping the previous one.
- misaki-js was not added: it only covers English (and an experimental Spanish), while eSpeak NG gives the same path for all five languages.
- Italian and Brazilian Portuguese were verified through the voice matrix (the app's own `generateAudio` in a real browser, Whisper-small), not through the Smart Speech window to an MP4.
