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
