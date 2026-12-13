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

## Dubbing (free, local): what is not done (2026-12-13)
- **No voice/music separation.** The original voice cannot be removed from a mixed track. The dub mutes or lowers (about 16 dB) the original inside each detected speech window, so music in those windows dips too (about 70% of the 14 s test clip, because narration fills most of it). A source-separation model (for example Demucs/MDX in a worker) is the next step; none was added.
- **Panel not driven in the full app.** The Spoken personalization > Dub panel is covered by jsdom tests, and the pipeline was run for real in Chromium, but the full app (dev server + Personalize modal) crashed the sandbox browser under memory pressure from other processes, so `tests/e2e/dub-local-app.spec.js` was written but not run to a pass.
- **Source language** is guessed from the transcript words (en, es, fr, de, it, ja, zh, ar, hi, ru); there is no acoustic language detection. The person can pick it.
- **Translation quality** is not judged by the checks: the French run mangled one word and dropped "now". Only en to es/fr/de (and back) are marked as read; every other offered pair carries the unread-pair warning. ar, zh, ja output is not offered.
- **Speakers** are not told apart; very long videos are limited to 10 minutes (whole-file decode).
- **MP4 copy path** needs a video codec the MP4/WebM container can carry as is (H.264, HEVC, VP9, AV1 in MP4); otherwise the panel says so and the dub is added to the project video for the app's own export.
