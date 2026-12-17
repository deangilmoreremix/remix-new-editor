# Slice: local noise removal with RNNoise (Video Outreach)

Checklist section 10, "Advanced background noise removal" (RNNoise listed as not built). This slice builds it. The lead merges the
checklist and audit documents; neither was edited here.

## What already existed (reused, nothing duplicated)

- Live recording: `src/lib/recorder/levelStream.js` + `voiceLeveler.worklet.js` (an AudioWorklet with a safe pass-through). The new
  `rnnoiseStream.js` copies that wrapper pattern and runs before the leveler in `RecorderModal.jsx`.
- Finishing pass: `finishFilters.js` (recipe) and `mediaTools.js` `finishVideo` (FFmpeg.wasm). RNNoise is a model, not an FFmpeg
  filter, so it runs as a step inside `finishVideo` on the same FFmpeg instance, then the existing filters run on its result.
- Model pattern: `modelManager.js` keeps downloaded models in the Cache API with a remembered agreement. `rnnoise.js` uses the same
  idea (Cache API `outreach-rnnoise-v1`, agreement in `localStorage`, a way to remove both) for its one file.
- WAV writing: `voiceSample.js` `encodeWav`.

## What was built

| Piece | File |
| --- | --- |
| WebAssembly engine, no glue code, shared by worklet, browser and tests; offline `denoiseSamples` with strength mixing | `src/lib/outreach/rnnoiseEngine.js` |
| Model download (after agreement) + Cache API + removal, size note, WAV parsing, before/after preview | `src/lib/outreach/rnnoise.js` |
| Live AudioWorklet processor and its stream wrapper (fallback to the original stream on any failure) | `src/lib/recorder/rnnoise.worklet.js`, `rnnoiseStream.js` |
| Recorder settings: switch "Remove background noise (model)" (off), strength slider, confirm dialog stating the size before the download | `RecorderModal.jsx`, `recorder/audio.js` |
| Edit > Audio: Strength slider (0 = off), size note, "Listen: before and after" (12 s) | `EditorTools.js`, `OutreachStudio.js` (`denoisePreview` action) |
| Post-recording clean-up: `finish.rnnoise` (0..1), `cleanVideoSound` in `finishVideo`: FFmpeg extracts mono 48 kHz WAV, RNNoise, FFmpeg puts it back (picture stream copied), then the normal finishing runs; the sound is re-encoded to AAC | `finishFilters.js`, `mediaTools.js` |
| The model file and licences | `public/models/rnnoise/rnnoise.wasm`, `LICENSES.txt`; `THIRD_PARTY_NOTICES.md` |
| Guide text | `src/data/askKb/outreach.json` (Recorder audio settings, new "Remove background noise (Edit > Audio)") |

Off by default in both places. Fallbacks: no WebAssembly or AudioWorklet, model not agreed to, download failed, worklet not ready in
4 s, or any error: the live take is recorded with the original stream; Apply skips the step, finishes the rest and shows
"Background noise removal was skipped: ...". The worklet passes sound through unchanged until the model is ready.

Known behaviour: the live path delays the recorded sound by about 20 ms (one 480-sample frame to collect, and the model itself answers
one frame late). The picture is not delayed. The post-recording path is sample-aligned.

## Licence evidence (read from primary sources, 2026-12-16)

The file shipped is `dist/rnnoise.wasm` from npm `@sapphi-red/web-noise-suppressor@0.4.2` (npm `license` field MIT, last published
2026-11-22). It is a build of shiguredo/rnnoise-wasm 2022.2.0 of xiph/rnnoise. Only the `.wasm` is used; none of the package JavaScript.

| Layer | Licence | Where read |
| --- | --- | --- |
| xiph/rnnoise (the network and its built-in model) | BSD-3-Clause. Copyright 2007-2017, 2024 Jean-Marc Valin; 2023 Amazon; 2017 Mozilla; 2005-2017 Xiph.Org Foundation; 2003-2004 Mark Borgerding. Commercial use allowed; copyright notice and disclaimer must be kept with binary redistributions; no use of Xiph.Org's name to endorse. | `https://raw.githubusercontent.com/xiph/rnnoise/main/COPYING` (full text in `public/models/rnnoise/LICENSES.txt`) |
| shiguredo/rnnoise-wasm (the WebAssembly build) | Apache-2.0 (header inside the shipped worklet: "@shiguredo/rnnoise-wasm 2022.2.0 ... @license Apache-2.0", author Shiguredo Inc.) | `https://raw.githubusercontent.com/shiguredo/rnnoise-wasm/develop/LICENSE` (also `master`, identical) |
| @sapphi-red/web-noise-suppressor 0.4.2 | MIT, Copyright (c) 2022 green | `LICENSE` inside the downloaded npm tarball, and the repository's `main/LICENSE` |

All three allow commercial use. They are bundled in `public/models/rnnoise/LICENSES.txt` next to the file, which is served with it, and
summarised in `THIRD_PARTY_NOTICES.md`.

Other candidates checked:

- `@jitsi/rnnoise-wasm` 0.2.1 (last published 2026-10-29): its `LICENSE` file is Apache-2.0 (the npm `license` field is empty and the
  package.json lists Apache-2.0 under `licenses`). The wasm is 112 KB but the usable `rnnoise-sync.js` embeds it as base64 in a
  1.93 MB file (2.08 MB unpacked). Not chosen: larger, and the embedded form cannot be fetched and cached on its own.
- `@timephy/rnnoise-wasm` 1.0.0 (2024-08-07, 1.97 MB unpacked): npm shows no licence field; its tarball was not downloaded or read.
  Not used.
- FFmpeg `arnndn`: needs a separate model file whose licence was not evaluated; not used.

Not verified: the licence of the data RNNoise's weights were trained on. The weights ship inside the BSD-3 repository and the
repository states no restriction, but the training data licence was not read.

## Sizes

| Item | Size |
| --- | --- |
| `public/models/rnnoise/rnnoise.wasm` (one-time download, cached) | 152,656 bytes (about 149 KB) |
| `rnnoise.wasm` sha256 | `8b60a2ab88fdae2d1a9f940249d0eb072f28ba8e796f7304347b4e07839c8853` |
| JavaScript added (engine, loader, worklet, stream wrapper) | about 18 KB source, loaded only when the option is used (dynamic imports) |
| Alternative SIMD build in the same package (`rnnoise_simd.wasm`) | 157,234 bytes; not used, the plain build was kept for one code path |

The size is stated before any download: in the recorder's confirm dialog, in Edit > Audio, and in the preview's confirm dialog.
The `.wasm` is in `public/`, so it is copied to `dist/` by the build; the build was not run here, so the deployed path was not checked.

## Measurements

Test clip: generated in `src/lib/outreach/__tests__/rnnoiseFixture.js` (no real recording is bundled). Eight seconds (six in the browser
run) of speech-LIKE sound (pulse train with pitch glide through formant filters, 4 syllables per run, pauses) plus room noise
(low-passed random noise, 120 Hz hum, hiss) at 0.02 RMS. It is synthetic. No real speech recording was available on this machine,
so these numbers show that the model removes steady noise between words and leaves a speech-like signal at the same level; they do not
show how a real voice sounds after cleaning, and nobody listened to the output.

Noise floor = RMS over four pauses. Speech = RMS over the syllables (includes the noise under them). dBFS.

Node, real WebAssembly module, `denoiseSamples` (vitest `rnnoiseEngine.test.js`; same numbers from a standalone run):

| Strength | Noise floor | Change | Speech | Change |
| --- | --- | --- | --- | --- |
| input | -33.9 | | -24.4 | |
| 0.5 | -39.8 | -5.9 dB | -24.9 | -0.5 dB |
| 0.8 | -47.2 | -13.3 dB | -25.1 | -0.7 dB |
| 1.0 | -64.7 | -30.8 dB | -25.2 | -0.8 dB |

(The noiseless version of the same speech measures -24.9 dBFS.) Output and input line up to within 1-2 samples (after the one-frame
lag was found and compensated; before the fix a strength below 1 lost up to 3.3 dB of speech to a comb effect, and the test now guards
the alignment).

Real Chromium 158 (Playwright, headless, `--no-sandbox`), 6 s clip, strength 1, harness served the repo's source files unbuilt:

| Path | Noise floor | Speech | Notes |
| --- | --- | --- | --- |
| input | -34.1 | -24.4 | |
| Live: real `AudioWorklet` (`rnnoise.worklet.js`), real time, captured by a second worklet | -65.8 (-31.7 dB) | -25.2 (-0.8 dB) | 958 samples (20 ms) of delay, as designed |
| Post-recording: `previewClean` (fetch + Cache API + wasm in the page, WAV blob decoded with `decodeAudioData`, result re-decoded) | -66.0 (-31.9 dB) | -25.2 (-0.8 dB) | 151 ms for 6 s including the first fetch; the second call worked from the Cache API with no agreement |

## Tests

- `src/lib/outreach/__tests__/rnnoiseEngine.test.js` (node env, real wasm): file size, start, frame, strength 0 untouched, odd length,
  noise floor falls more than 15 dB while speech stays within 3 dB, alignment, clamping.
- `src/lib/outreach/__tests__/rnnoise.test.js`: no download without agreement and no network call, download once then served from the
  cache, works when storage is blocked, bad downloads rejected, removal, WAV parsing, preview.
- `src/lib/outreach/__tests__/rnnoiseFinish.test.js`: recipe default/clamp, `cleanVideoSound` FFmpeg steps, `finishVideo` order and
  AAC re-encode, skip-and-notice on failure, no-audio case.
- `src/lib/recorder/__tests__/rnnoiseStream.test.js`, `rnnoiseWorklet.test.js`: every fallback returns the original stream; 48 kHz,
  model handed to the worklet; settings; the processor driven in 128-sample blocks with the real wasm, measured as above.
- `RecorderModal.test.js` (3 tests) and `EditorTools.test.js` (1 test) added.

Run: `npx vitest run --exclude ".claude/**"` on those files (and `finishFilters.test.js`, `RecorderModal.test.js`,
`EditorTools.test.js`): all pass. `npx eslint` on the changed files: no errors; the remaining warnings were already in those files, apart
from one `no-underscore-dangle` warning for the WebAssembly export name `__wasm_call_ctors`.

## What was NOT verified

- No real speech recording was cleaned and nothing was listened to. The "voice can sound thinner" warning in the UI is general knowledge about this kind of model, not something measured here. The preview and the strength slider exist so a person can judge.
- The FFmpeg.wasm path (`cleanVideoSound` then the finishing pass) was tested with a fake FFmpeg for control flow, and the same command
  lines were run with the native `ffmpeg` binary on a 48 s guide video (extract mono 48 kHz WAV, mux into Matroska with the picture
  copied, then to MP4 with AAC): exit 0 and the expected streams. It was not run in the real `@ffmpeg/core` wasm in a browser, and the
  `needsFinish`/Apply flow in `OutreachStudio.js` was not exercised in a running studio.
- The recorder UI (switch, confirm dialog, slider) was only tested through `RecorderModal` unit tests with a mocked stream module; not clicked in a
  browser, and no real microphone was used. The live worklet was fed a generated buffer, not a microphone.
- Not run: `npm run build` (so the file reaching `dist/` was not checked), full lint, full test suite.
- Only 48 kHz mono is processed: stereo is mixed to mono in the post-recording path (a stereo upload loses its stereo sound when this is on).
- Safari/Firefox were not tried; `AudioContext({ sampleRate: 48000 })` and `AudioWorklet` behaviour there is untested (any failure
  falls back to the normal sound).
- `npm run check:docs` currently fails because the studio catalog is out of date after the guide change: the lead must run
  `npm run docs:studios` and commit the regenerated `README.md`, `docs/STUDIOS_AND_PAGES.md`, `docs/STUDIO_FEATURE_CATALOG.md`.

## Suggested checklist wording (for the lead)

"Advanced background noise removal": built, off by default. Live in the recorder (AudioWorklet) and after recording in Edit > Audio
(strength, before/after listen). RNNoise (BSD-3-Clause) as a 149 KB wasm, downloaded after consent. Measured on a synthetic clip:
noise floor about 31 dB lower, speech about 0.8 dB lower, in a real Chromium AudioWorklet. Not judged on real speech by ear.
