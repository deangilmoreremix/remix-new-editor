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

## Batch personalized MP4 videos (real run, 2026-12-13)
- **Memory:** the render page's browser process tree grew from about 1.3 GB to about 7 GB over 100 videos (JS heap stayed near 160 MB, so the growth is outside the JS heap: wasm, decoded audio, encoder buffers). In this shared 16 GB sandbox the browser was killed twice by the out-of-memory killer during the 100-recipient run; the checkpoints let it resume with nothing lost. Not fixed. A fresh page per N videos, or rendering in a worker, are the next things to try. The concurrency control is limited to 3 and the default is 1 for this reason.
- **Rendering is on the page main thread, one video at a time** (the export path allows a single render). "Optional worker execution" is not started.
- **Timing is estimated for Piper and Local voices.** Word-synchronised captions and visual sync are only applied when timing is verified, so batch videos made with these voices have none. Only the Head voice gives native timing; it was not run in a batch.
- **The default design has no offer or call-to-action text layer.** The offer is spoken (Whisper confirmed) but only shows on screen if the design has a text layer using the offer token; OCR found the offer on screen in 0 of 10 videos and the call to action in 5 of 10 (frames sampled at 3 moments).
- **Piper voice files are fetched from the unpinned `main` branch** of the voices repository (no checksum), so the model revision recorded in each manifest says "unpinned".
- **Speech cache hit rate is 0 by design on a first run:** the recipient is part of the cache key, so no two recipients share speech. Hits only happen when the same recipient is regenerated (retry, re-run).
- **Whisper-small misheard 1 of 10 first names ("Aisha" as "Asia") and one business name ("Blue Lake" as "Boo Lake"); the written script and manifest are correct.** The check therefore also scores which script each transcript is closest to (10 of 10 closest to its own).
- **Whole-project `tsc` cannot run** because of a syntax error in an unrelated file (`apps/director/...Sidebar.tsx`); the new files were checked with vitest and eslint only.
- **Playwright could not use the file chooser or the native save dialog headlessly:** ZIP streaming was tested with a file handle backed by the browser's private file system; CSV file upload was not driven (paste was).
- **Dev server cache:** worktrees sharing one `node_modules` share Vite's dependency cache, which produces 504 "Outdated Optimize Dep" errors when several dev servers run; a private `cacheDir` fixes it.
