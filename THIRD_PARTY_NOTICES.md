# Third-party notices

## Background removal (Asset Finder)

On-device background removal in the Personalization Modal's Asset Finder uses:

- **@bg0/browser** 0.1.1 — Apache License 2.0. <https://github.com/opencoredev/bg0>
  Runs entirely in the user's browser (WebGPU, with a WebAssembly fallback); no server or paid API is involved.
- **BiRefNet** model weights (the `studioludens/birefnet-lite-512` ONNX export), downloaded by the browser
  from huggingface.co on first use (about 192 MB) and cached locally. BiRefNet is MIT licensed; see the
  model card and BG0's third-party notices for the full terms:
  <https://github.com/opencoredev/bg0/blob/main/THIRD_PARTY_NOTICES.md>
- **@huggingface/transformers** (3.x, installed as a nested dependency of @bg0/browser) — Apache License 2.0.

BG0's own documentation lists additional third-party components (for example HEIC decoding under the LGPL) in
other BG0 packages. Version 0.1.1 of `@bg0/browser` does not include them; if a later version is adopted,
re-check its notices and keep any required attribution and distribution terms.

## Smart Speech: Japanese and Mandarin Kokoro voices

The free Local voice (Kokoro-82M v1.0, Apache-2.0) speaks Japanese (jf_*, jm_*) and Mandarin (zf_*, zm_*) through text front ends written in JavaScript
(`src/lib/editor/ml/kokoroJaFrontend.js`, `kokoroZhFrontend.js`, `kokoroJaTable.js`, `kokoroJaWords.txt`). They are ports of the Japanese and Chinese text
front ends of **misaki** 0.7.x (hexgrad/misaki, Apache License 2.0: the kana-to-phoneme table, the pinyin initial/final tables and the word list).
They run only in the browser, in a worker, and only after the person agrees to the dictionary download. New dependencies:

- **@sglkc/kuromoji** 1.1.0 — Apache License 2.0 (a browser-friendly fork of kuromoji.js). Its dictionary is **mecab-ipadic-2.7.0-20070801**,
  Copyright 2000-2003 Nara Institute of Science and Technology (NAIST), used under NAIST's permissive licence (use, reproduction and distribution permitted
  provided the copyright notice and disclaimer are kept; the full text is in `node_modules/@sglkc/kuromoji/NOTICE.md`). About 17.7 MB, downloaded on first use of a Japanese voice.
- **pinyin-pro** 3.29.5 — MIT. Pinyin and tone for Chinese text.
- **jieba-wasm** 2.4.0 — MIT (WebAssembly build of jieba-rs, with the jieba word dictionary). About 4 MB, downloaded on first use of a Mandarin voice.
- **opencc-js** 1.4.2 — MIT AND Apache-2.0, used only by the test and verification scripts (it reads Whisper's Traditional characters as Simplified when scoring); it is not part of the app bundle.

No GPL, LGPL or non-commercial component is involved (the MeCab program itself, which has a GPL/LGPL option, is not used: only its IPADIC dictionary data, through kuromoji).

## AgentSDR (shown in the app as SmartAgentSDR)

`apps/agentsdr/` contains AgentSDR from https://github.com/Kandid-ai/AgentSDR, licensed under the MIT License (copy in `apps/agentsdr/LICENSE`). See `apps/agentsdr/UPSTREAM.md`.

## Beam (backend hosting)

The Director backend (`apps/director/beam/`) and AgentSDR (`apps/agentsdr/beam/`) run as Beam Pods — serverless containers on https://beam.cloud. Beam is a proprietary platform; its use is governed by Beam's Terms of Service. The container images are built from each app's `beam/Dockerfile` and deployed with `beam deploy <app.py>:pod`.

## Warmbly dashboard

`apps/warmbly-web/` contains the dashboard from https://github.com/warmbly/warmbly, licensed under the Apache License 2.0 (copy in `apps/warmbly-web/LICENSE`). See `apps/warmbly-web/UPSTREAM.md` for the source commit and the local changes.

## Pitch shifting / time stretching (CineGen Media tools > Audio)

- **SoundTouch JS** v0.2.3 (`src/cinegen/vendor-soundtouch/time-stretch.ts`) — GNU Lesser General Public License v2.1 or later.
  Copyright (c) Olli Parviainen, Ryan Berdeen, Jakub Fiala, Steve 'Cutter' Blades. Taken unmodified from FreeCut
  (<https://github.com/walterlow/freecut>, commit `5ceeeb388eef5423640b7db157706274bf1b8165`). The licence text is in
  `src/cinegen/vendor-soundtouch/LICENSE-LGPL-2.1.txt`; the file is kept separate so it can be replaced (see the README next to it).
- **FreeCut** (MIT, Copyright (c) 2025 FreeCut): the pitch limits and semitone/cent maths of `src/shared/utils/audio-pitch.ts` and the idea of the
  SoundTouch preview worklet (`soundtouch-preview-processor.worklet.ts`) were adapted into `src/cinegen/lib/audio/pitch.ts` and
  `pitch-worklet.processor.js` (marked in their headers).


## Local AI (Port I1)

- **FreeCut** (<https://github.com/walterlow/freecut>, commit `5ceeeb388eef5423640b7db157706274bf1b8165`) — MIT, Copyright (c) 2025 FreeCut.
  Word-timing resolution, span chunking and overlap de-duplication for local Whisper transcription, and the CLIP semantic-search approach were adapted
  into `src/cinegen/lib/local-ai/` (attribution headers in each file). No FreeCut player, renderer or store code is used.
- **@huggingface/transformers** 4.3.1 — Apache License 2.0 (runs Whisper, CLIP and SmolVLM in the browser).
- Model weights are never bundled. They are downloaded on demand from huggingface.co after the user accepts each model's licence in
  Media tools > Local AI (name, size, licence and source URL are shown there). Verified licences: Whisper (Apache-2.0 on the model card of
  `openai/whisper-*`), CLIP ViT-B/32 (`Xenova/clip-vit-base-patch32`, MIT), SmolVLM-256M-Instruct (Apache-2.0). FreeCut's LFM2.5-VL captioner
  (LFM Open License v1.0, revenue-limited commercial use) is listed but disabled. Details: `docs/stage-11/PORT_I1_REPORT.md`.

## RNNoise background noise removal (Video Outreach)

`public/models/rnnoise/rnnoise.wasm` (152,656 bytes, sha256 `8b60a2ab88fdae2d1a9f940249d0eb072f28ba8e796f7304347b4e07839c8853`) is
the RNNoise noise-suppression network (xiph/rnnoise, BSD-3-Clause, Copyright Jean-Marc Valin, Amazon, Mozilla, Xiph.Org Foundation,
Mark Borgerding) built to WebAssembly by shiguredo/rnnoise-wasm 2022.2.0 (Apache-2.0, Shiguredo Inc.) and taken from the npm package
`@sapphi-red/web-noise-suppressor` 0.4.2 (MIT, Copyright (c) 2022 green). Only the `.wasm` file is used; none of the package's JavaScript
is. It is downloaded by the browser only after the user agrees. The three licence texts are in `public/models/rnnoise/LICENSES.txt`;
details in `docs/slices/rnnoise.md`.

## Email provider merge-tag list (Email tab / Share panel)

Providers marked "More providers (not checked)" in the email picker were imported from the provider list in
`lib/constants/campaigns/email-providers.js` of the upstream editor, <https://github.com/strategic-limited/remix-new-editor>
(author "Digital Strategies"; its `package.json` declares the ISC license, and the repository has no LICENSE file).
Only provider names and merge-tag syntax (opening/closing characters and the first name / last name / email fields) were
used. These entries have not been checked against the vendors' own documentation. The providers marked as checked were
written from vendor documentation instead.

The ISC license requires this notice to be kept with copies of the covered material.

## Embedded caption and brand fonts

The Caption Studio and the brand-font feature embed Latin-subset woff2 fonts from Fontsource packages as data inside the app, so previews and exports make no font request. Each font keeps its own licence (SIL Open Font License 1.1, except Permanent Marker, Apache-2.0), named in the first line of its file in `src/lib/captionStudio/fonts/data/`. Added with `scripts/build-caption-fonts.mjs`: Lora, Manrope, Figtree, Fraunces, Lexend, Nunito, Onest, DM Sans, Newsreader, Work Sans, Caveat, Fredoka, Baloo 2, Be Vietnam Pro, Cormorant Garamond, DM Serif Display and Patrick Hand. A website's own font files are never downloaded or reused: a website's font only decides which embedded font is nearest.

## Smart Speech audio tools: time stretch and noise reduction (`src/lib/audio/`)

- **soundtouchjs** 0.3.0 (npm, unmodified) — GNU Lesser General Public License v2.1. Pitch-preserving time stretch of a spoken line when the voice cannot
  go faster (`src/lib/audio/timeStretch.js`, the only importer). It is bundled as its own lazily loaded file (`vendor-soundtouch` in `vite.config.js`), so it
  can be replaced by changing that one module. The licence text and the notice shown in the app are in `public/licenses/third-party-audio.txt`
  (linked from the Audio mix panel and the Smart Speech window). Separate from the older vendored copy under `src/cinegen/vendor-soundtouch/`.
- **@jitsi/rnnoise-wasm** 0.2.1 (npm, unmodified) — Apache License 2.0 for the wrapper; **RNNoise** itself is BSD 3-Clause (Xiph.Org Foundation, Mozilla,
  Jean-Marc Valin). On-device background noise reduction (`src/lib/audio/noiseReduce.js`), loaded on demand as `vendor-rnnoise`.
- **@echogarden/espeak-ng-emscripten** 0.3.5 (npm, unmodified; **eSpeak NG** compiled to WebAssembly) — **GNU General Public License v3.0**. Turns text into phonemes
  for the non-English Kokoro voices on the free Local provider (Spanish, French, Hindi, Italian, Brazilian Portuguese) in `src/lib/editor/ml/kokoroPhonemizer.worker.js`
  (the only importer). It runs in its own worker and is bundled as its own lazily loaded file (`vendor-espeak` in `vite.config.js`); it is never loaded unless one of
  those voices is used, and its 24 MB data is downloaded only after the person agrees. It can be replaced by changing that one worker. The project owner approved
  adding this GPL-3.0 package (2026-12-16); the licence text and the notice shown in the app are in `public/licenses/third-party-audio.txt`. The English Kokoro
  path already used eSpeak NG through the `phonemizer` package (see the Kokoro entry above). The Kokoro model and voices stay Apache-2.0.

## Smart Speech "Multilingual voice": Supertonic 3 (`src/lib/editor/ml/supertonic.worker.js`)

- **Supertone/supertonic-3** (Hugging Face, pinned revision `3cadd1ee6394adea1bd021217a0e650ede09a323`) — **BigScience OpenRAIL-M** licence (not a plain open-source licence).
  Four ONNX model files (398 MB) and 10 preset voice styles, downloaded to the user's browser from huggingface.co only after an explicit yes, size and SHA-256 checked, never
  bundled in the app. Runs on-device with onnxruntime-web (MIT). **Use restrictions travel with the model**: it may not be used for the purposes in the licence's Attachment A
  (for example harming, defrauding or deceiving people, impersonation or deceptive synthetic media presented as real, discrimination, breaking the law), and anyone given the
  model must receive the same restrictions. Only the 10 preset voices are used; no voice is cloned or fine-tuned. Full text: https://huggingface.co/Supertone/supertonic-3.
  The owner has still to confirm these restrictions are acceptable for the product (see `SMART_SPEECH_BLOCKERS.md`).

## Piper phonemiser runtime (Smart Speech, `src/lib/editor/ml/vendor/piper/runtime/`)

- **@diffusionstudio/piper-wasm** 1.0.0 `build/piper_phonemize.wasm` and `.data` (npm, unmodified; declared MIT; piper-phonemize, MIT, Copyright (c) 2023 Michael Hansen, built with **eSpeak NG, GPL-3.0-or-later**).
  Served from the app's own assets instead of `cdn.jsdelivr.net`, only when a Piper voice is generated. Hashes, source and the corresponding-source pointers are in `src/lib/editor/ml/vendor/piper/runtime/NOTICE.md`;
  the licence texts (GPL-3.0, MIT) are in `public/licenses/third-party-audio.txt`. The loader code in `vendor/piper/` is from **@diffusionstudio/vits-web** 1.0.3 (MIT) and Piper (MIT, Copyright (c) 2022 Michael Hansen).
  The same eSpeak NG phonemiser is already shipped for the Kokoro and Sherpa voices above.

## HeadTTS "Timed" voice (Smart Speech)

- **@met4citizen/headtts** 1.4.0 — MIT, Copyright (c) 2025 Mika Suominen (`public/vendor/headtts/LICENSE`). Its English dictionary `public/vendor/headtts/en-us.txt` is derived from the CMU Pronouncing Dictionary 0.07
  (Copyright (C) 1993-2015 Carnegie Mellon University, BSD-style; the notice is the header of that file and must stay with it). HeadTTS needs no eSpeak or other GPL component.
- Runtime served from the app's own assets (no CDN request): **@huggingface/transformers** 4.3.1 (Apache-2.0, `transformers.min.js` unmodified) and **onnxruntime-web** 1.31.0-dev.20260914-8d85527a0 (MIT, the plain
  `ort-wasm-simd-threaded` pair also used by the aligner). `public/vendor/headtts/head-transformers.mjs` is the only app-written file; it points Transformers.js at those ONNX Runtime files.
- Model: `onnx-community/Kokoro-82M-v1.0-ONNX-timestamped` (Apache-2.0), downloaded from huggingface.co after the person agrees, then cached. Licence texts: `public/licenses/third-party-audio.txt`.

## Sherpa-ONNX free voices (Smart Speech)

The "Sherpa-ONNX" voices in Smart Speech run on the person's device through a WebAssembly build of sherpa-onnx text-to-speech:

- **sherpa-onnx** WebAssembly runtime (`public/vendor/sherpa-tts/`) — Apache License 2.0, the Next-gen Kaldi team (k2-fsa). Taken from the
  Hugging Face Space `k2-fsa/web-assembly-en-tts-pocket` (revision `035f5f7a1b2450e869ab86cdfeaf7f0b8b449ab6`) with two small, documented
  edits; hashes and the edits are in `public/vendor/sherpa-tts/NOTICE.md`. The binary statically contains **espeak-ng (GPL-3.0-or-later)**,
  onnxruntime (MIT), kaldifst/OpenFst (Apache-2.0) and cppjieba (MIT). The espeak-ng pronunciation data files the voices fetch at run time
  (`espeak-ng-data/`, GPL-3.0-or-later) come from the same Hugging Face repositories. The app already ships espeak-ng for Piper; the
  licence decision for it applies here too (see `SMART_SPEECH_BLOCKERS.md`).
- **Kokoro-82M** multi-language voice weights, int8 (`csukuangfj/kokoro-int8-multi-lang-v1_0`, revision `57adb37f`) — Apache License 2.0
  (hexgrad/Kokoro-82M; sherpa-onnx packaging). Downloaded by the browser from huggingface.co after the person agrees, then cached.
- **Piper Latvian "Aivars"** (`csukuangfj/vits-piper-lv_LV-aivars-medium`, revision `5dabfb05`) — voice data CC0 1.0, Piper runtime MIT.
  Downloaded after the person agrees.
- Voice models were checked against their model cards before being listed; the voices with non-commercial or unclear terms (for example
  the Piper Hindi voices under CC BY-NC-SA, the Lithuanian voice under a RAIL licence) are not offered.

## SmartReports service (PhantomReach)

`apps/smartreports` is the open-source [PhantomReach](https://github.com/calesthio/PhantomReach) project by calesthio, vendored unmodified at the commit pinned in `apps/smartreports-brand/brand.json` and licensed **AGPL-3.0**. Its `LICENSE` and copyright notices are kept as they are, and the SmartReports page links to this repository's copy of the source, which meets the licence's network-use source offer. The name, colours and a few visible strings are changed only at image build time (`apps/smartreports-brand/patches/`), never in the vendored files.

## SmartReports free site audit

`apps/smartreports-brand/free-audit` uses, unmodified:

- **cheerio** 1.x — MIT. <https://github.com/cheeriojs/cheerio>
- **jsdom** 26.x — MIT. <https://github.com/jsdom/jsdom>
- **axe-core** 4.x — Mozilla Public License 2.0 (file-level copyleft; used as published, not modified). Source: <https://github.com/dequelabs/axe-core>
- **playwright-core** 1.x — Apache License 2.0. <https://github.com/microsoft/playwright>
- **Lighthouse** 12.x — Apache License 2.0. <https://github.com/GoogleChrome/lighthouse>
- **Chromium** (installed in the container image, used headless) — BSD-style licences. <https://www.chromium.org/>
- **sharp** 0.34.x — Apache License 2.0; it ships the libvips image library as prebuilt binaries (LGPL-3.0-or-later), used unmodified. <https://github.com/lovell/sharp>
- **vader-sentiment** 1.x — Apache License 2.0 (the JavaScript port of VADER). <https://github.com/vaderSentiment/vaderSentiment-js>
- **pixelmatch** 8.x — ISC. <https://github.com/mapbox/pixelmatch>
- **docx** 9.x — MIT. <https://github.com/dolanmiu/docx>
- **pptxgenjs** 4.x — MIT. <https://github.com/gitbrent/PptxGenJS>
- **exceljs** 4.x — MIT. <https://github.com/exceljs/exceljs>
- **Transformers.js** (`@huggingface/transformers`) 4.3.2 — Apache License 2.0; **ONNX Runtime Web** 1.31.x — MIT (its WebAssembly runtime is served from the pod itself). **WebLLM** (`@mlc-ai/web-llm`) 0.2.89 — Apache License 2.0. They are bundled into separate files for the optional Browser AI page, which downloads nothing until a person asks. <https://github.com/huggingface/transformers.js>, <https://github.com/microsoft/onnxruntime>, <https://github.com/mlc-ai/web-llm>
- **Models for Browser AI** are not bundled and are fetched at the person's request from a host the operator names. The built-in list holds three, each Apache-2.0 by its base model's card (read 2026-12-28): DistilBERT SST-2 (`distilbert/distilbert-base-uncased-finetuned-sst-2-english`), Qwen2.5-0.5B-Instruct (`Qwen/Qwen2.5-0.5B-Instruct`) and SmolLM2-360M-Instruct (`HuggingFaceTB/SmolLM2-360M-Instruct`); the browser-ready conversions have no licence field of their own. An operator who adds a model states its licence (permissive only) and is responsible for it.
- **React** and **react-dom** 19.x — MIT; **esbuild** 0.25.x — MIT (build tool only; it is not in the running image). <https://github.com/facebook/react>, <https://github.com/evanw/esbuild>
- **Remotion** (`remotion`, `@remotion/web-renderer`, `@remotion/media`) 4.0.x — source-available under the Remotion licence, **not** an open-source licence: free for individuals and companies of up to three people, otherwise a paid company licence. The video report maker bundles it and renders in the visitor's browser; the operator must hold the licence that applies to them and may set its key in `REMOTION_LICENSE_KEY`. While rendering, Remotion's code sends its licence key, the page's host name and whether the render succeeded to `https://www.remotion.pro` (no audit data). <https://www.remotion.dev/license>

It runs on the server inside the SmartReports container and calls no paid or keyed API of its own. Optional lookups use free-tier keys the operator sets on the pod (YouTube Data API, US Census Bureau, GeoNames, FRED, BLS; each used under its own terms), and the voiceover and written summary use the signed-in person's own OpenAI key.
Public data the audit can read, each from its own public endpoint with no key and a generic client name, never any contact detail: OpenStreetMap (Nominatim and Overpass; map data © OpenStreetMap contributors, ODbL, shown with that credit), Wikidata (CC0), GLEIF, GDELT, and the public read endpoints of Bluesky and Mastodon. SEC EDGAR is off unless an operator supplies a contact string. Calls are spaced and cached to respect each service's usage policy.

## aid-studio (SmartDrama storyboard, assets, video and voice screens, and step bar)

`src/components/studios/MicroDramaStudio/aid/` holds view components, stylesheets, icons and small helpers copied from
https://github.com/shijue-aid/aid-studio (MIT, commit bef4539), with the text translated to English and some controls removed.
`aid.scoped.css` beside it is generated from those stylesheets by `scripts/build-microdrama-aid-css.mjs`. The files in `shim/` stand in
for modules those views import. Its logo is not used.

```
MIT License

Copyright (c) 2026 光子讯息(杭州)科技有限公司

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```
