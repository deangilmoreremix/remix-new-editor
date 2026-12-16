# Sherpa-ONNX text to speech in Smart Speech

Status: working and connected for English (28 voices), Spanish, French, Hindi, Italian, Portuguese and Mandarin (4 of 8 voices). Japanese, 4 Mandarin voices and the Piper Latvian voice are generated but switched off because Whisper did not hear them back (never loosened: threshold 0.7).

## What existed before

- `public/vendor/sherpa` (VAD, offline speech recognition: Whisper tiny/base, SenseVoice), `src/lib/editor/ml/sherpa.worker.js`, `agent/sherpaSpeech.js`, `agent/sherpaModels.js`. Recognition only, no TTS. Recorded in `SMART_SPEECH_BLOCKERS.md` ("Not done: sherpa TTS").
- Unchanged by this work.

## Where the runtime came from (hosts tried)

| Source | Result |
|---|---|
| npm `sherpa-onnx` 2.0.4 (tarball 4.7 MB) | Node only: `sherpa-onnx-wasm-nodejs.wasm` (16.5 MB, Node glue). Not usable in a browser. No `sherpa-onnx-tts.js` / `.data`. |
| github.com | blocked (releases, raw files). |
| huggingface.co Space `k2-fsa/web-assembly-en-tts-pocket` rev `035f5f7a1b2450e869ab86cdfeaf7f0b8b449ab6` | downloadable. `sherpa-onnx-wasm-main-tts.wasm` (13,473,435 B, sha256 d60db524...) + glue + `sherpa-onnx-tts.js`. This is the generic TTS build (Vits/Piper, Matcha, Kokoro, Kitten, Supertonic; it also contains Pocket/ZipVoice cloning code, which this app does not call or expose). The Space's 198 MB `.data` (Pocket model) is NOT used. |
| Space `k2-fsa/web-assembly-zh-en-tts-zipvoice` | same wasm, byte-identical (cross-check). |
| model repos `csukuangfj/kokoro-int8-multi-lang-v1_0`, `csukuangfj/vits-piper-*`, `csukuangfj/matcha-icefall-*` | reachable (the Hugging Face API returns 429 if hammered). |

Vendored in `public/vendor/sherpa-tts/` (13 MB; hashes and the two edits are in `NOTICE.md`): glue with the data-package loader removed, the wasm unchanged, and `sherpa-onnx-tts.js` patched so the vits/matcha/kokoro helpers pass `dictDir` (upstream hard-codes ''). All three files are loaded by `src/lib/editor/ml/sherpa-tts.worker.js`; nothing vendored is unreferenced.

## Licences (owner decision needed on one)

- sherpa-onnx runtime and glue: Apache-2.0.
- Kokoro multi-language int8 v1.0 (`csukuangfj/kokoro-int8-multi-lang-v1_0`, rev 57adb37f...): Apache-2.0.
- Piper Latvian `aivars` (CC0): included, but fails verification (0.68), so it is off.
- **espeak-ng is GPL-3.0-or-later and is linked statically in the wasm; the espeak-ng-data files are GPL-3.0 too.** The app already ships espeak-ng for Piper (matrix: existing and verified), and the tracker already flags "GPL-3.0 eSpeak NG and 24 MB data need a decision" for the multilingual Kokoro. Needs the owner's decision before commercial release. Nothing here makes it better or worse than Piper.
- Not added because of licence: Hindi Piper `pratham`/`priyamvada` (CC-BY-NC-SA), `rohan` (IITM licence), Lithuanian `ingute` (RAIL, custom phonemiser), Indonesian `news_tts` (model card is for a Malayalam model), MMS (CC-BY-NC).
- Matcha: the runtime supports it but no Apache-2.0 vocoder file was reachable (github.com blocked, none found on Hugging Face in a rate-limited search). Row stays BLOCKED.

## Findings that shaped the design

- One engine per wasm start: espeak-ng is initialised once per process or worker, so a second language fails ("engine could not speak this text"). The worker refuses a second engine, and `sherpaTtsSpeech.js` restarts the worker when the engine changes. The Node runner starts one process per model+language.
- British English needs espeak language `en` (not `en-gb`); `en_dict` is always needed (without it fr/hi/ja gave wrong audio or a crash); the Mandarin profile needs `cmn_dict`, `lang/sit/cmn`, the lexicon, 3 fsts and `dict/*`.
- Memory: the engine needs about 650 MB (measured peak in Node) plus the page. The worker downloads straight into one buffer and drops the 130 MB model file from the wasm file system after the engine is created.

## Sizes

Shared Kokoro files about 149 MB (one-time, asked first, cached in the browser Cache API `remix-sherpa-tts-models`), plus a few MB per language (Mandarin about 19 MB). The prompt shows exactly the bytes still missing; consent is remembered per model and per language.

## Voice verification (Whisper-small, language forced, threshold 0.7)

`voice-matrix-sherpa.json` (55 rows; generated through the same wasm, catalogue and engine config as the app, Node):

| Language | Passed | Whisper agreement |
|---|---|---|
| en (US 20, UK 8) | 28/28 | 0.96 - 1.0 |
| es | 3/3 | 0.90 - 0.98 |
| fr | 1/1 | 0.90 |
| hi | 4/4 | 0.72 - 0.83 |
| it | 2/2 | 0.95 - 0.96 |
| pt | 3/3 | 0.98 |
| zh | 4/8 | passed 0.90 - 0.93; off: xiaoni 0.14, xiaoyi 0.59, yunjian 0.58, yunyang 0.69 |
| ja | 0/5 | 0.22 - 0.40 (all off) |
| lv (Piper via Sherpa) | 0/1 | 0.68 (off; Sherpa skips tie-bar phonemes) |

Failing voices are disabled in `src/lib/editor/agent/speechVoiceStatus.js` with the reason.

## Real-browser proof (Smart Speech window to exported MP4)

`tests/e2e/smart-speech-extra-M-sherpa.spec.js`, run through `scripts/speech-live/run-locked.mjs`. Path: Personalization modal, Step 3, Smart Speech, provider Sherpa-ONNX, language, voice library row, ask-first download prompt (text recorded), generate, preview, Add, render, ffprobe, Whisper with the language forced, paid-host check. Per case folders hold the preview WAV, screenshots, `result.json`, `run-log.json`, the MP4 ffprobe.

Run on 2026-12-16 (Chromium via the machine lock, own Vite server, no paid hosts contacted). Each case: consent dialog shown first (text recorded in `result.json`: "needs a one-time 156 MB download (Apache-2.0 ...) to this browser, then it works offline. The text you type stays on your device. Download now?"), engine invoked through the registry (`provider: sherpa`, `mode: wasm`, voice id recorded), Sherpa worker and wasm loaded from this app, model files from the pinned Hugging Face repo.

| Case | Voice | Generate + preview | Preview audio | Exported MP4 (ffprobe) | Whisper-small on the MP4, language forced |
|---|---|---|---|---|---|
| en-gb | kokoro-multi/bf_emma | 14.2 s (includes the one-time download) | 2.34 s, mean -22.8 dB | h264 1080x1080, aac, 8 s, mean -28.2 dB | 1.00 ("Hi Sarah, welcome to Acme Dental.") |
| es | kokoro-multi/ef_dora | 12.3 s | 2.31 s, mean -25.1 dB | h264, aac, 8 s, mean -30.5 dB | 0.97 ("Hola Sara, bienvenida a Acmedental.") |
| zh | kokoro-multi/zf_xiaoxiao | 26.4 s | 5.91 s, mean -19.0 dB | h264, aac, 8 s, mean -20.9 dB | 0.76 (only the foreign name "Alex" is transcribed in Latin letters; the rest matches) |

Notes: the first Chinese attempt used a line with a transliterated name and scored 0.33 because Whisper wrote traditional characters and a Latin name; the case now uses the same line as the voice matrix (which Whisper scores 0.93 on the clip). The threshold stayed at 0.7. The page was killed by the shared-memory limit several times while other agents ran at the same time (cgroup full; engine peak is about 650 MB), so the runs were repeated with a headroom check; after the Whisper-base word-timing download the Sherpa worker is released after 20 s idle to keep memory down.

## What is only unit-tested

Catalogue, consent keys and prompts, worker restart on engine change, registry integration, the idle release timer (not covered), and every voice not listed above: the other 52 voices are verified through the Node matrix (same wasm and models) but were not each driven through the browser window. The batch panel (`FreeProvider` type) does not offer Sherpa.
