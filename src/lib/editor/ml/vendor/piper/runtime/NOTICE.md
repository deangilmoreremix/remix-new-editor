# Piper phonemiser runtime (vendored)

`piper_phonemize.wasm` and `piper_phonemize.data` are used by `src/lib/editor/ml/vendor/piper/vits-web.js` (through `piper.worker.js`) to turn text into phonemes for the free Piper voices in Smart Speech. They are served from this app's own assets and loaded only when a Piper voice is generated.

- Source of the files: the unmodified `build/` files of the npm package `@diffusionstudio/piper-wasm` version `1.0.0` (https://www.npmjs.com/package/@diffusionstudio/piper-wasm, repository https://github.com/diffusion-studio/piper-wasm), the version `@diffusionstudio/vits-web` 1.0.3 (MIT) pins.
- SHA-256: `piper_phonemize.wasm` b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6 (635,212 bytes); `piper_phonemize.data` 29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c (18,077,249 bytes). A unit test checks both.
- What is inside: piper-phonemize (MIT, Copyright (c) 2023 Michael Hansen) built with **eSpeak NG (GPL-3.0-or-later)** and the eSpeak NG pronunciation data (`piper_phonemize.data`), compiled with Emscripten 3.1.47 (MIT). The package itself declares MIT and ships no licence file.
- Licence texts: `public/licenses/third-party-audio.txt` (served at `/licenses/third-party-audio.txt`, linked from the Smart Speech windows) holds the GPL-3.0 text for eSpeak NG and the MIT texts for Piper and piper-phonemize.
- Corresponding source of the GPL part: eSpeak NG as built for Piper is https://github.com/rhasspy/espeak-ng (upstream https://github.com/espeak-ng/espeak-ng); the build recipe (espeak-ng, https://github.com/wide-video/piper-phonemize, Emscripten 3.1.47) is in the README of the npm package above. The files here are the package's own build output, unmodified, so the same recipe reproduces them.
- Replacing the runtime: the two file addresses are the only references (`vits-web.js`); put a rebuilt pair in this folder and rebuild the app.
- Open points are listed in `SMART_SPEECH_BLOCKERS.md` ("Redistribution notices").
