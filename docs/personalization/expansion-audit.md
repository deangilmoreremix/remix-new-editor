# Personalization expansion: audit and status

Scope of this change (PR 1 of the expansion): the shared foundation plus **free local voice and transcript tooling** in the existing
Personalization Modal. Everything else in the original brief is listed below as it really stands. Nothing here is a claim of "done" unless the
Status column says **Built and unit-tested**; items marked *not run in a real browser* have only been exercised with mocked models.

Sources: a read-only audit of this repo and of OpenHiggsBolt (SmartVideo GO), and reading the code named in each row.

## What was built in this change

| Area | Status | Where |
|---|---|---|
| Shared variable keys: state, country, product/service name, discount, price, booking URL | Built and unit-tested | `src/components/personalize/tokenSchema.js` |
| One token resolver for overlays, speech, captions and the registry | Built and unit-tested (moved, behaviour unchanged) | `tokenSchema.resolveTokensInText`, re-exported by `addons/overlayRender.js` |
| Variable registry: fallbacks, preview data, custom variables, per-occurrence overrides, missing-value validation, Lead Finder / client mapping | Built and unit-tested | `personalization/registry/variableRegistry.ts` |
| Personalization type registry (13 categories) with local / premium / planned status and device availability | Built and unit-tested | `registry/personalizationTypes.ts` |
| Model capability registry (what may be claimed, licence verified or not) | Built and unit-tested | `registry/modelCapabilityRegistry.ts` |
| "What to personalize" picker in the Personalize step (search, expandable, multi-select, shared by Simple and Advanced) | Built, component-tested and **rendered in real Chromium** (mounted standalone; not yet viewed inside the full modal flow) | `guided/PersonalizationTypePicker.tsx`, `registry/selectionStore.ts`, mounted in `guided/OverlayEditor.tsx` |
| **Local voice** provider in Smart Speech (free, in-browser, asks before downloading) | Built, unit-tested, and **run for real in Chromium** (see Verification) | `lib/editor/agent/localSpeech.js`, `smartSpeech.js`, `smartSpeechModal.js`, `audioGen.js` |
| Smart Speech opened from the Personalization Modal, voiced for the current business | Built and component-tested | `guided/SpokenPersonalizationPanel.tsx` |
| LocalVoiceEngine (cache, duration, consent gate, AI label, refuses unresolved variables) | Built and unit-tested | `localAI/voice/*` |
| Transcript to spoken variables ("John" to `{{firstName}}`), per-cut nudge and play, personalized soundtrack | **Experimental.** Built, unit-tested and run for real, but automatic word timing is not reliable enough on its own (see Verification) | `localAI/transcriptVariables.ts`, `localAI/audio/*`, `guided/TranscriptVariableEditor.tsx` |
| Audio replacement: crossfade, gain, trim, offset, fit/ripple, silence trimming, snapping cuts to quiet moments, undo/redo, speed suggestion | Built and unit-tested; splice quality verified with exact boundaries | `localAI/audio/audioReplacement.ts`, `editHistory.ts` |

## Existing features this change reuses (not rebuilt)

| Capability | Where it already lives | Classification |
|---|---|---|
| Personalization Modal, Simple and Advanced modes | `PersonalizationModal.tsx`, `guided/SimpleModeWizard.tsx`, `advanced/AdvancedWorkspace.tsx` | Implemented |
| Lead Finder, Asset Finder, "Use N Assets", drag and drop | `DemoPersonalizeProvider.tsx` (`importDiscoveredAssets`), `StepFindBusiness.tsx` | Implemented (untouched) |
| Recast, face replacement | `advanced/FullBodyRecastPanel.tsx`, `generationRouter.ts` | Implemented, premium (untouched) |
| Lip Sync Studio (premium) | `src/components/LipSyncStudio.js` | Implemented, premium (untouched) |
| AI Influencer Studio, Video Outreach Studio | `InfluencerStudio.js`, `OutreachStudio.js` | Implemented, premium (untouched) |
| Background removal (browser) | `backgroundRemoval/` (BiRefNet), `preview/cutout/` (MediaPipe) | Implemented |
| Image upscale, object detection (browser) | `localAI/engine.ts` | Implemented |
| Transcription (browser, word timestamps) | `localAI/engine.ts` `transcribeVideo` (Whisper tiny) | Implemented |
| Local speech engine and model manager (consent, cache, cancel) | `src/cinegen/lib/local-ai/audio-*` (Kokoro, Apache-2.0) | Implemented, reused |
| Smart Speech window (tokens, fallback line, per-contact voices, saved voices, viewer disclosure) | `lib/editor/agent/smartSpeech*.js` | Implemented, extended with a local provider |
| Audio mix preview and export | `preview/audioMix.ts`, `guided/AudioPanel.tsx` | Implemented (generated speech goes through it, so preview and export mix identically) |
| Remotion preview, export, captions | `preview/*`, `webExport.ts`, `captions/*` | Implemented |
| Interactive overlays, forms, landing pages, analytics | `lib/editor/addons`, `lib/landingPages`, `lib/editor/publish` | Implemented (hosting and analytics have operating costs) |
| Per-contact personalized links | `lib/editor/personalize/perContact.js` | Implemented |

## Not built in this change

| Requested capability | Classification | Notes |
|---|---|---|
| Free real-person lip sync (MuseTalk and others) | Needs AI model research, needs licence check | **Stays disabled.** Premium lip sync is untouched. ONNX Runtime Web alone is not lip sync. No model has been validated. Original Wav2Lip weights are non-commercial and are excluded. |
| Automatic face tracking, partial lip sync pipeline | Missing, needs browser implementation | MediaPipe is already a dependency (segmentation). |
| Talking photo, prepared avatars (TalkingHead, HeadTTS, Avatarz) | Missing, needs research and licence check | Ampixa TalkingHead is a prototype and is not to be presented as production-ready. |
| Voice cloning | Missing, needs research and licence check | No local engine has passed validation (Chatterbox, Pocket TTS are candidates). `VoiceAuthorizationService` is in place so cloning cannot be enabled without recorded consent. |
| Local translation and multilingual dubbing | Missing, needs research and licence check | OPUS-MT models are per language pair; none validated, so no language is advertised. Local TTS verified language: English only. |
| Batch queue (pause, resume, retry, checkpoints, duplicate detection) | Missing | Only per-contact links exist today. |
| Pronunciation overrides on screen | Engine only | `localAI/voice/pronunciation.ts` works; no screen exposes it, so the registry lists it as *coming later*. |
| Before/after comparison of speech and lip sync | Partial | Existing `BeforeAfterPreview` covers visuals only. |
| Persisting the picker selection in the saved project | Not done | Held in browser storage per source; no schema change, so every existing saved project opens as before. |
| OpenHiggsBolt (SmartVideo GO) | Not started | Needs its own feature page under `docs/features/` and a port; its dependencies are older (no Kokoro). |

## Verification status (honest)

Automated: `npx vitest run src/features/personalization src/lib/editor src/cinegen`, `npm run lint` (0 errors), `npm run test:smoke`, `npm run build`.

### Run for real in headless Chromium (Playwright against `vite`, models downloaded from Hugging Face)

Environment: a cloud sandbox, headless Chromium, CPU/WASM. **Single runs, not benchmarks.** They say nothing about typical user hardware.

| Check | Result |
|---|---|
| Smart Speech offers MiniMax, OpenAI and **Local**; no missing-key notice for Local | Confirmed |
| Download prompt (93 MB) appears before any model fetch; declining makes **0** Hugging Face requests and shows a clear message | Confirmed |
| Accepting, then speaking "Hi Sam, welcome to Zed Plumbing." | 2.97 s clip, 24 kHz, peak 0.58, RMS 0.065 (real audio, not silence). First call including download and load: 15.3 s. Repeat from the local cache: 3 ms |
| Whisper transcribes that clip back | "Hi Sam, welcome to Zed Plumbing." (tiny: 4.5 s including download) |
| Network during local speech | Only `huggingface.co` and its CDN (model files), and `cdn.jsdelivr.net` (ONNX Runtime WASM, a transformers.js default). All GETs, no request bodies, no MuAPI / OpenAI / ElevenLabs calls. The Netlify CSP sets only `frame-ancestors`, so these hosts are not blocked |
| The picker renders 13 categories; planned features are disabled with a reason | Confirmed |
| The engine, runtime, Kokoro and `localSpeech` code are separate lazy chunks | Confirmed in the build output (not loaded when the modal opens) |

### The spoken-name replacement is experimental: what was measured

The pipeline (transcribe, pick words, make variables, re-speak them, splice into the original audio) works mechanically and the template comes out exactly as the brief's example (`Hi {{firstName}}, I created this video specifically for {{businessName}}.`). Quality depends on cutting at the right place, and that is where it falls short today:

| Test (same source sentence, three Whisper models) | Finding |
|---|---|
| Whisper word start times vs the real audio | **Late by roughly 0.2-0.4 s on all of tiny, base and small**, and the last words can collapse (`dental. 4.96-4.96`). Larger models are somewhat better (base about 0.1 s better than tiny; small about the same as base) |
| Splice with **exact** boundaries (source assembled from separate parts) | Good: `Hi, Maria, I created this video specifically for Pine Street Dental.`, zero timing drift, no warnings, nothing cut off |
| Splice with **automatic** boundaries (base model) | Not reliable: `Hide Samantha created this video specifically for Z plumbing.` (the cut started late and removed the "I") |

Consequences built into the product: the transcript editor defaults to the more accurate base model, lets the person **nudge each cut and play the original part** before building, uses a boundary the person set exactly (no snapping), grows a longer name into real pauses instead of cutting it off, and reports any resulting timing shift. The registry labels it **Experimental**. It should not be called production-ready until it has been checked on real footage with real speakers; tested only on synthetic voices so far.

### Not verified

- The picker and the speech panel inside the **full** Personalization Modal flow (they were mounted standalone and in jsdom; reaching the editor step needs a stubbed business and video).
- Real recorded speech (all source audio so far is synthetic).
- WebGPU (the sandbox runs on WASM) and any browser other than Chromium.
- Preview/export parity of the added voiceover track beyond the existing audio mixer's own tests.
- Everything in "Not built in this change".
