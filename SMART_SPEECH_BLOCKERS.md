# Blockers

- **No WebGPU in the sandbox:** WebGPU paths can only be unit-tested here.
- **github.com root returned 400:** engines distributed only through GitHub releases need another source (npm/HF).
- **kokoro-js is English only:** multilingual Kokoro needs a separate phonemizer.
- **HeadTTS is English only.**
- **Chatterbox, Qwen3-TTS:** no browser build; need a worker. Voice cloning out of scope.
- **Supertonic licence:** OpenRAIL-M has use restrictions; the owner must confirm they are acceptable.
- **soundtouchjs is LGPL-2.1:** needs a licence decision before bundling.
