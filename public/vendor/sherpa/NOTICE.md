# sherpa-onnx WebAssembly runtime (vendored)

Used by `src/lib/editor/ml/sherpa.worker.js` for on-device speech detection and transcription. Loaded only when a feature needs it.

- Source: https://huggingface.co/spaces/k2-fsa/web-assembly-vad-asr-sherpa-onnx-zh-zipformer-ctc at revision `9d5fc71d88ab1222ed1af2274fb194592af48455` (built by the k2-fsa team from https://github.com/k2-fsa/sherpa-onnx).
- Licence: Apache-2.0 (sherpa-onnx, the Next-gen Kaldi team). `sherpa-onnx-wasm-main-vad-asr.data` is the Silero VAD model (MIT, https://github.com/snakers4/silero-vad).
- Single thread, no SharedArrayBuffer: it needs no cross-origin isolation headers.
- Changes: `sherpa-onnx-wasm-main-vad-asr.js` has its preloaded-data table cut to the Silero VAD file (the upstream package also bundles a 367 MB Chinese model that this app does not use) and the data path made relative; `sherpa-onnx-wasm-main-vad-asr.data` is the first 643,854 bytes of the upstream data package (the Silero VAD model). The other files are unchanged.

SHA-256:
- 191d49596ccf40ba3004a6249015fe2edee77d564f58e148fb77e4d81cd43543  sherpa-onnx-wasm-main-vad-asr.js
- e4dead1d159c531282e635069fa9e028175dee71f3f90908186994655425b3ce  sherpa-onnx-wasm-main-vad-asr.wasm
- 9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6  sherpa-onnx-wasm-main-vad-asr.data
- 6297ed7520e0b4569486cd89be89045146728605418254fec4172194abc36c8d  sherpa-onnx-asr.js
- ca2b0844d1cfd375cbb7faba206e456c5140561578b67f5fc6e7510d09e75510  sherpa-onnx-vad.js

Speech models (Whisper tiny/base, SenseVoice) are not vendored: they are downloaded from Hugging Face at a pinned revision after the person agrees to the size shown (see `src/lib/editor/agent/sherpaModels.js`).
