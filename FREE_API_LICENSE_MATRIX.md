# Free API and model licence matrix (Video Outreach and Video Pages)

Written 2026-12-17. This is a record of what the repository's own files say, not legal advice. Package licences were read from each package's `package.json` licence field in the main checkout's `node_modules` (installed versions may differ from this branch's lockfile). Model licences come from the slice notes in `docs/slices/` and the model catalogue; where a note says a licence was read from a model card on a date, that is repeated here and was **not** re-read for this document. Anything not read says "Not read".

The Status column uses the tracker's five statuses and describes the feature the item powers (see `SMARTVIDEO_OUTREACH_PAGES_IMPLEMENTATION_TRACKER.md`). The "Check" column says how well the licence itself is established.

## Items that need a person's decision before shipping

1. **`phonemizer` embeds eSpeak NG (GPL-3.0).** The package declares Apache-2.0; the embedded speech code is GPL-3.0 upstream. Needs licence sign-off (LM-02).
2. **MediaPipe Gesture Recognizer model licence is unverified** (LM-26). The studio tells the person so before download.
3. **`selfie_segmenter.tflite` has no recorded licence** (LM-27).
4. **FFmpeg core loaded from unpkg** has not had its licence read (LM-06).
5. **Remotion**: free tier accepted by the owner while the team is under 3 people (LM-08).
6. **Freesound** is blocked on terms (LM-31).

| Status | Rows |
|---|---|
| Verified in real browser | 6 |
| Unit-tested only | 19 |
| Implemented, not verified | 1 |
| Missing | 0 |
| Blocked | 5 |
| **All rows** | **31** |

## npm and Python packages

| ID | Package | Version | Licence | How read | Ships as | Open issue | Check | Status | Note |
|---|---|---|---|---|---|---|---|---|---|
| LM-01 | `kokoro-js` | 1.2.1 | Apache-2.0 | `package.json` licence field and LICENSE file (`docs/slices/voiceovers.md`) | npm dependency | No open issue for the package itself | Read from package | Unit-tested only | Powers OS-36 (local voiceovers). |
| LM-02 | `phonemizer` | 1.2.1 | Apache-2.0 (package field and LICENSE file) | Package field; description says it converts text to phones using eSpeak NG | npm dependency of `kokoro-js` (excluded from Vite pre-bundling in `vite.config.js`) | **Open issue: it embeds eSpeak NG compiled to WASM. eSpeak NG is GPL-3.0 upstream (stated in `docs/slices/voiceovers.md` and `src/cinegen/lib/local-ai/models-audio.ts`); the eSpeak NG repository was not re-read.** Someone with authority must confirm that distributing it is acceptable. | Package field read; embedded GPL code not cleared | Blocked | Blocker for shipping the local voiceovers (tracker OS-37). The same blocker applies to the OpenHiggsBolt port. |
| LM-03 | `@huggingface/transformers` | 4.3.1 (app); 3.8.1 nested in `kokoro-js` | Apache-2.0 | Package field | npm dependency | None | Read from package | Unit-tested only | OpenHiggsBolt pins 3.8.1. |
| LM-04 | `onnxruntime-web` | 1.31.0-dev.20260914-8d85527a0 | MIT | Package field and `public/models/silero-vad/NOTICE.txt` | npm dependency; wasm also copied to `public/models/silero-vad/` | The `.wasm`/`.mjs` in `public/` must match this version | Read from package | Unit-tested only |  |
| LM-05 | `@mediapipe/tasks-vision` | 1.2.0 | Apache-2.0 | Package field | npm dependency | Model files are separate downloads with their own terms (see LM-25 to LM-27) | Read from package | Verified in real browser |  |
| LM-06 | `@ffmpeg/ffmpeg`, `@ffmpeg/util` | 0.12.15, 0.12.2 | MIT | Package field | npm dependencies | The core (`@ffmpeg/core@0.12.6`) is not a dependency; it is loaded from unpkg at run time. Its licence (LGPL or GPL depending on the codecs built in) was **not** read. | Wrapper read; core not read | Verified in real browser | `docs/outreach-browser-api-audit.md` already flags auditing the core before bundling it. |
| LM-07 | `mediabunny` | 1.64.0 | MPL-2.0 | Package field | npm dependency | File-level copyleft: keep modified Mediabunny files open | Read from package | Unit-tested only |  |
| LM-08 | `remotion`, `@remotion/web-renderer`, `@remotion/player` | 4.0.540 | "SEE LICENSE IN LICENSE.md" (Remotion licence, not OSI) | Package field | npm dependency | The owner accepted the free tier because the team is under 3 people (`docs/outreach-browser-api-audit.md`). Revisit and buy a company licence if the team grows. | Terms accepted by owner; text not re-read here | Verified in real browser | `@remotion/media` has no licence field; `@remotion/effects`, `@remotion/transitions` and `@remotion/whisper-web` report UNLICENSED; `@remotion/light-leaks` reports "Remotion License". |
| LM-09 | `gifenc` | 1.0.3 | MIT | Package field | npm dependency | None | Read from package | Unit-tested only |  |
| LM-10 | `qrcode` | 1.5.4 | MIT | Package field | npm dependency | None | Read from package | Unit-tested only |  |
| LM-11 | `konva` | 10.14.0 | MIT | Package field and LICENSE file (`docs/outreach-browser-api-audit.md`) | npm dependency, loaded on demand | None | Read from package | Verified in real browser |  |
| LM-12 | `@page-editor/core` (alias of `@puckeditor/core`) | 0.24.2 | MIT | Package field | npm dependency | None | Read from package | Unit-tested only |  |
| LM-13 | `idb-keyval` | 6.3.0 | Apache-2.0 | Package field | npm dependency | None | Read from package | Unit-tested only |  |
| LM-14 | `web-push` | 3.6.7 | MPL-2.0 | Package field | npm dependency (server) | Server only | Read from package | Unit-tested only |  |
| LM-15 | `axe-core` | 4.14.1 | MPL-2.0 | Package field | dev dependency (tests only) | Not shipped | Read from package | Unit-tested only |  |
| LM-16 | `jszip` | 3.10.2 | MIT OR GPL-3.0-or-later | Package field | Transitive; Outreach uses its own zip writer (`src/lib/outreach/zipStore.js`) | Use under MIT | Read from package | Unit-tested only |  |
| LM-17 | `@supabase/supabase-js`, `cheerio`, `@crawlee/*`, `playwright-core` | 2.119.2, 1.2.0, 3.18.2, 1.65.1 | MIT, MIT, Apache-2.0, Apache-2.0 | Package field | npm dependencies | None | Read from package | Unit-tested only | Versions are those installed in the main checkout's `node_modules`, which may differ from the lockfile of this branch. |
| LM-18 | `scrapling[fetchers]` and the worker's Python packages (`fastapi`, `uvicorn`, `pydantic`, `supabase`, `httpx`) | 0.5.1 and pinned in `services/scrapling-worker/requirements.txt` | Not read | Not read for this document | Runs only on Beam | Unknown from the repo | Not read | Blocked | Worker is also blocked on deployment (tracker OS-07). |

## Models and assets

| ID | Model or asset | Licence | How read | Ships as | Open issue | Check | Status | Note |
|---|---|---|---|---|---|---|---|---|
| LM-20 | Silero VAD v5 `silero_vad.onnx` (2.2 MB) | MIT (Silero Team) | Model card and upstream LICENSE; text kept beside the file in `public/models/silero-vad/LICENSE-silero-vad.txt` | Committed in the repo | None | Read from primary source | Unit-tested only |  |
| LM-21 | RNNoise `rnnoise.wasm` (152,656 bytes) | BSD-3-Clause (xiph/rnnoise) + Apache-2.0 (shiguredo/rnnoise-wasm) + MIT (`@sapphi-red/web-noise-suppressor` 0.4.2) | Read on 2026-12-16 from the primary repositories; full texts in `public/models/rnnoise/LICENSES.txt` | Committed in the repo | The licence of the data RNNoise's weights were trained on was not read | Read from primary source | Unit-tested only | `docs/slices/rnnoise.md`. |
| LM-22 | Kokoro 82M weights (`onnx-community/Kokoro-82M-v1.0-ONNX`, base `hexgrad/Kokoro-82M`) | Apache-2.0 | Model card front matter and README, read live on 2026-12-16 (`docs/slices/voiceovers.md`) | Downloaded from huggingface.co after consent | Training data includes CC BY items (Koniwa tnc, SIWIS); the card does not ask for output attribution; the owner may still want a credit line | Read from primary source | Unit-tested only |  |
| LM-23 | SmolLM2 360M Instruct (`HuggingFaceTB/SmolLM2-360M-Instruct`, ONNX files in the same repo) | Apache-2.0 | Model card, read on 2026-12-16 (`docs/slices/local-llm.md`); `src/cinegen/lib/local-ai/catalog.ts` status `verified` | Downloaded from huggingface.co after consent | None for the weights | Read from primary source | Unit-tested only | Rejected for licence in the same evaluation: Llama 3.2 (community licence), Gemma (use restrictions), Qwen2.5-3B (research licence), LFM2.5 (revenue threshold). |
| LM-24 | Whisper tiny.en, tiny and base (ONNX, `onnx-community/*_timestamped`) | Apache-2.0 on the base model cards; the ONNX repos declare no licence field | `src/cinegen/lib/local-ai/catalog.ts` (`verified-base`) | Downloaded from huggingface.co after consent | The Outreach picker also offers Whisper small, which the catalogue does not list; the download dialog states Apache-2.0 but no recorded check of that model card was found | Base cards read; `small` not recorded | Implemented, not verified | Tracker OS-20. |
| LM-25 | MediaPipe Face Landmarker (3,758,596 bytes) and Pose Landmarker lite (5,777,746 bytes) | Apache-2.0 per the published model cards | `src/lib/outreach/vision/models.js` (`licence: 'verified'`) | Downloaded from Google's MediaPipe bucket after consent | None recorded | Read from primary source (per code comment) | Verified in real browser |  |
| LM-26 | MediaPipe Gesture Recognizer (8,373,440 bytes; also gives the hand points) | **Unverified**: its model card could not be opened when this was built | `src/lib/outreach/vision/models.js` (`licence: 'unverified'`); `docs/outreach-browser-api-audit.md` section 5 | Downloaded from Google's MediaPipe bucket after consent; the download question tells the person the licence is unverified | Find and read the model card; if the licence does not allow it, remove the address in `vision/models.js` | Not read | Blocked | Gesture controls are off by default (tracker OS-25). |
| LM-27 | MediaPipe selfie segmenter `selfie_segmenter.tflite` (249,537 bytes) | Not recorded in the repo | No document or comment in the repo states its licence | Committed in `public/recorder/models/` | Licence and source of this file are undocumented | Not read | Verified in real browser | The background removal feature (tracker OS-15) was run in real Chromium; the file's licence was not checked. |
| LM-28 | `Xenova/m2m100_418M` caption translation (about 480 MB) | MIT as declared in `src/lib/editor/ml/modelRegistry.js` | The registry entry; not re-checked against the model card here | Downloaded from huggingface.co after consent | None recorded | Declared in code, not re-read | Unit-tested only | NLLB is deliberately absent from the registry because its weights are CC-BY-NC. |
| LM-29 | Google Fonts (46 listed families) | SIL Open Font Licence or Apache-2.0 per the comment in `src/lib/outreach/webFonts.js` | Code comment only | Fetched by the browser by font name | A business's own unlisted font is never loaded (needs a file and licence) | Stated in code, not re-read | Unit-tested only |  |
| LM-30 | Openverse and Wikimedia Commons results | Per item: public domain, CC0, CC BY (and CC BY-SA for Openverse excluded on purpose) | Proxies keep only commercial-use licences and carry credit lines (`netlify/functions/_shared/mediaLicense.js`, `docs/free-api-licence-notes.md`) | Fetched on search; not stored in the repo | CC BY items must be credited where the licence needs it; provider terms were recalled, not all re-read | Observed responses and recalled terms | Unit-tested only |  |
| LM-31 | Freesound sounds and API | Per-sound Creative Commons licences; API terms say commercial use is negotiated case by case and downloads need OAuth2 | `docs/slices/freesound.md` (excerpts through a summarising fetch tool; quotes not independently diffed) and `docs/free-api-licence-notes.md` (page blocked with HTTP 403) | Not built | Written confirmation from Freesound (UPF) needed, or per-user OAuth2 | Partly read, unresolved | Blocked | Blocked; nothing built. |
| LM-32 | Wav2Lip, MuseTalk, LatentSync, SadTalker, LAM, ETH-XGaze, LivePortrait and similar candidates | Wav2Lip: non-commercial. MuseTalk: code MIT but ancillary models and HDTF data carry their own terms. LatentSync: OpenRAIL++. LAM audio2expression: Apache-2.0 but outputs blendshapes, not pixels. ETH-XGaze data: CC BY-NC-SA 4.0. LivePortrait: default pipeline uses non-commercial InsightFace models | Primary repositories and model cards, read on 2026-12-16 (`docs/slices/gaze-lipsync-evaluation.md`) | Nothing shipped | No candidate passes licence, size and effect gates | Read from primary source | Blocked | Eye-contact correction and browser lip-sync stay blocked (tracker OS-26, OS-27). |

## What this document could not determine

- The legal effect of any licence; only what each source says.
- The licence of the Scrapling Python package and its dependencies.
- The licence of the FFmpeg core build, the selfie segmenter file, and the Gesture Recognizer model.
- The terms of the Pexels and Pixabay APIs (not read).
