# Provider matrix

| Provider | Status | Languages | Voices | Timestamps | Execution | Notes |
|---|---|---|---|---|---|---|
| Supertonic 3 | Verified (CPU + Chromium WASM) | 31 | 10 presets | none native (aligned afterwards) | Browser WASM; WebGPU untested | 398 MB, OpenRAIL-M licence |
| Kokoro (existing) | Existing; 28 English voices listed, per-voice not verified | English only via kokoro-js | 28 | none | Browser WebGPU/WASM | |
| MiniMax / OpenAI (existing) | Existing, optional, paid, own key | per provider | per provider | none | Cloud | Never used by the free path |
| HeadTTS | Not started | English | - | native word/phoneme/viseme | - | MIT |
| Sherpa-ONNX / Piper | Not started | - | - | - | - | |
| Chatterbox, Qwen3-TTS | Blocked (client built, worker not deployed) | - | - | - | your own Beam worker, opt-in, paid, per-job consent | no browser build; no real audio yet, needs owner approval to deploy |
