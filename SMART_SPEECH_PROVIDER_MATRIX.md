# Provider matrix

The full, current matrix (statuses, evidence, gaps) is in `SMART_SPEECH_API_INTEGRATION_MATRIX.md`. Summary of what is verified:

| Provider | Status | Languages | Voices | Timestamps | Execution |
|---|---|---|---|---|---|
| Supertonic 3 (Multilingual) | Verified | 31 | 10 | none native (aligned afterwards) | Browser WASM, 398 MB |
| Piper | Verified (not every voice generated) | 34 | 124 | none native | Browser WASM, per-voice download |
| HeadTTS (Timed voice) | Verified | American English | 20 | native word, phoneme, viseme | Browser WASM, 92 MB |
| Kokoro (Local voice) | Existing | English | 28 | none | Browser WebGPU/WASM |
| MiniMax / OpenAI | Existing, optional, paid, own key | per provider | per provider | none | Cloud; never used by the free path |
| Chatterbox, Qwen3-TTS | Blocked (worker not deployed) | - | - | - | Your own Beam worker, opt-in, paid |
| Sherpa-ONNX TTS, Matcha | Not started | - | - | - | - |
