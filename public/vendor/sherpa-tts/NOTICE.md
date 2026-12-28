# sherpa-onnx text-to-speech WebAssembly runtime (vendored)

Used by `src/lib/editor/ml/sherpa-tts.worker.js` for the free "Sherpa-ONNX" voices in Smart Speech. Loaded only when a Sherpa voice is generated.

- Source: https://huggingface.co/spaces/k2-fsa/web-assembly-en-tts-pocket at revision `035f5f7a1b2450e869ab86cdfeaf7f0b8b449ab6` (built by the k2-fsa team from https://github.com/k2-fsa/sherpa-onnx; the Space's `sherpa-onnx-wasm-main-tts.wasm` is byte-identical to the one in `web-assembly-zh-en-tts-zipvoice`).
- Licence: Apache-2.0 (sherpa-onnx, the Next-gen Kaldi team). The build statically links onnxruntime (MIT), espeak-ng (GPL-3.0-or-later, the same phonemiser Piper already ships in this app), kaldifst/OpenFst (Apache-2.0) and cppjieba (MIT).
- Single thread, no SharedArrayBuffer: it needs no cross-origin isolation headers.
- The binary also contains code for the Pocket and ZipVoice voice-cloning model types. This app never loads those models and exposes no cloning.
- Changes to the upstream files:
  - `sherpa-onnx-wasm-main-tts.js`: the call that preloads the Space's 198 MB `.data` package (a Pocket TTS model) is removed. The runtime starts empty; the worker writes the chosen voice model into its in-memory file system after the person agreed to the download. Everything else is unchanged.
  - `sherpa-onnx-tts.js`: the Kokoro, VITS and Matcha model-config helpers pass `config.dictDir` (upstream hard-codes an empty string, which leaves Chinese text segmentation without its dictionary). Everything else is unchanged.

SHA-256 of the files in this folder:
- 57597235b47f80992fc2bf3e4475bde08a656e446790c2449b8fc93547626f29  sherpa-onnx-wasm-main-tts.js
- d60db5247fa13e92ad291f8cb5cfe2f6823934c0fa430b177724929a587ab9fb  sherpa-onnx-wasm-main-tts.wasm (unchanged)
- 0f17fe23bc68c0fa5c485e7a69714d10fca95b52dcd57012a05aef83cb534218  sherpa-onnx-tts.js

Voice models are not vendored: they are downloaded from Hugging Face at a pinned revision after the person agrees to the size shown (see `src/lib/editor/agent/sherpaTtsModels.js`).
