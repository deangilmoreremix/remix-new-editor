# Blockers

- **No WebGPU in the sandbox:** WebGPU paths can only be unit-tested here.
- **github.com root returned 400:** engines distributed only through GitHub releases need another source (npm/HF).
- **kokoro-js is English only:** multilingual Kokoro needs a separate phonemizer.
- **HeadTTS is English only.**
- **Chatterbox, Qwen3-TTS:** no browser build; need a worker. Voice cloning out of scope.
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

## Video analyzer (Analyze video panel), 2026-12-13
- **Object, product and service recognition, "activity recognition", semantic visual matching, relevance scoring:** not built. The panel offers CLIP scene labels (about 90 MB) and Florence-2 captions (about 240 MB); both are opt-in automatic suggestions and say so. CLIP with generic labels is weak: on the presenter clip its best guess was a wrong label at 33%, so labels under 45% are dropped. Nothing matches scenes to the business or scores relevance.
- **WebGPU:** none in the sandbox, so CLIP and Florence-2 were run on WASM only (CLIP 12 s, Florence-2 48 s including the 240 MB download, one scene).
- **No-WebCodecs fallback:** the <video>-element reader (`structureFallback.ts`) is used when the worker cannot decode a file or the browser has no WebCodecs. It is unit-tested for its shared parts only; it was not run in a browser without WebCodecs here.
- **Motion template metadata in the real modal:** the template path (scenes from the template's own timing and text) is verified on the harness with a template object and unit-tested, but not with a catalog Motion template chosen in the real Personalization Modal.
- **Tesseract OCR** reads only English (`eng`) in this release; other languages would each need their own data download and a language choice.
- **Large videos:** files over 400 MB are refused; the whole file is read into memory once to hash it and hand it to the worker.
- **Real Personalization Modal run:** `tests/e2e/video-analyzer.spec.js` (APP_MODAL=...) opens the real app modal and drives the panel and the Smart Speech window. Run against a full `dev-ui-check` server it crashed the Chromium renderer twice ("Target crashed" / "Page crashed") while the machine was at about 14 of 16 GB shared by several agents, before reaching the panel. The same panel passes in real Chromium on the bare harness (`scripts/video-analyzer/harness`) and is unit-tested mounted through the modal's context and the real `useSpokenLine`. Re-run it on a machine with free memory.
- **Dev-server note:** the first load of the local-AI modules in a fresh `vite` dev server can trigger one "optimized dependencies changed" reload mid-analysis; the analysis then restarts from the saved stages. Not seen in a production build.
