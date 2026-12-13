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

## Quality checks: what could not be verified here
- Black-frame sampling of the exported MP4 is unit-tested (`mediaStats.ts`, `exportQa.test.ts`) but not proven on a real file: this sandbox Chromium has no H.264 decoder, so the start, middle and end frames cannot be decoded and the panel says "not checked" (never "passed"). A real browser with WebCodecs H.264 is needed to see the pass or fail.
- The "Verify timing (downloads Whisper, 80 MB)" button is unit-tested and wired, but a real Smart Speech run followed by the button press (and the 80 MB download) was not repeated with the panel open.
- The Timeline Studio (CineGen) Quality check dialog is unit-tested (`timeline-qa.test.ts`) but was not driven in a browser. The legacy `TimelineEditorPage.jsx` is not routed in the live app, so it was not wired.
- Rendering in the sandbox browser tab is memory heavy: the tab was killed by the container's memory limit in several runs while other work shared the machine. The break-and-fix run therefore stops at the render dialog; the post-export list comes from a separate clean render (`docs/evidence/smart-speech/quality-checks/export-qa-checks.json`).
