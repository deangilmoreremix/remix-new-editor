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

## Audio loudness and mix (2026-12-13)
- **Pitch-preserving speed for narration: not built.** `soundtouchjs` is LGPL-2.1 (licence decision pending, above). Remotion's web renderer ships its own `toneFrequency` pitch shifter that could be paired with `playbackRate`; it was not evaluated for quality or licence terms here.
- **Limiter is per video frame (about 33 ms at 30 fps), not sample-accurate.** It lowers a whole frame (plus 3 frames ahead and 6 to release) where the sum would pass -1.5 dBFS. Measured: it keeps the export at -1.4 dBTP with no full-scale samples, but a big reduction (5.7 dB in the stress render) is a short audible dip. A sample-accurate limiter needs a hook in the renderer's mixer, which Remotion's web renderer does not expose.
- **Loudness is measured on the whole file, not on the trimmed part**, and on the stereo down-mix as delivered (a mono clip counts twice, +3 LU, as in the export).
- **Panel not clicked in a real browser:** the harness ran the same measurement and gain functions and the real export; the Audio panel buttons are covered by jsdom tests only.
- **Narration was not regenerated for this run:** the real Supertonic F1 clip from an earlier run was reused (the model crashed the tab under memory pressure from parallel builds).
- Evidence: `docs/evidence/smart-speech/audio-mix/`.
