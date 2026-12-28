# Piper phonemiser runtime (vendored)

`piper_phonemize.wasm` and `piper_phonemize.data` are used by `src/lib/editor/ml/vendor/piper/vits-web.js` (through `piper.worker.js`) to turn text into phonemes for the free Piper voices in Smart Speech. They are loaded only when a Piper voice is generated, from this app's own assets, so the voice no longer depends on a third-party CDN answering.

- Source: the unmodified `build/` files of the npm package `@diffusionstudio/piper-wasm` version `1.0.0` (the version `vits-web` pins and previously loaded from `cdn.jsdelivr.net`); source: https://github.com/diffusion-studio/piper-wasm .
- SHA-256: `piper_phonemize.wasm` b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6 (635,212 bytes); `piper_phonemize.data` 29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c (18,077,249 bytes). A unit test checks both.
- Licence: the package declares MIT. The binary compiles **eSpeak NG (GPL-3.0-or-later)**, and `piper_phonemize.data` is the eSpeak NG pronunciation data, which is the same phonemiser this app already ships for Kokoro and Sherpa voices (see `THIRD_PARTY_NOTICES.md`).
