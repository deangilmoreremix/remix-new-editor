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
| **Local translation** (OPUS-MT, text): en to es/fr/de and es/fr/de to en; names protected, editable output, attribution for the CC-BY pair | Built, unit-tested and **verified in Chromium** (all six pairs) | `localAI/translation/LocalTranslationEngine.ts`, `guided/TranslatePanel.tsx` |
| **Batch spoken lines**: one personalized line per saved contact, pause / resume / cancel / retry, duplicate skip, checkpoints and recovery after reload | Built, unit-tested and **verified in Chromium** (pause, duplicate, failure, reload recovery, transcribed results) | `localAI/batch/*`, `guided/BatchSpeechPanel.tsx` |
| **Pronunciation overrides** ("Nguyen = win") in Smart Speech's Local voice, saved with the voice | Built, unit-tested and **verified in Chromium** | `lib/editor/agent/smartSpeech*.js`, `localSpeech.js` |
| **Audio to face animation** (speech to 52 ARKit blendshapes, 30 fps; Apache-2.0 ONNX model) | Built, unit-tested and **verified in Chromium**; the model's channel order was measured, not assumed | `localAI/face/AudioToFaceEngine.ts` |
| **Face tracking** for a photo (MediaPipe, 478 landmarks): face picker, too-small / cut-off / turned-away checks | Built, unit-tested and **verified in Chromium** (one still image; not tracking across video frames) | `localAI/face/FaceTrackingEngine.ts` |
| **Talking photo (basic, experimental)**: authorized photo + typed or uploaded speech to a WebM with the mouth moving and an "AI-generated" label | Built, component-tested and **run end to end in Chromium**; the look is crude (see below) | `localAI/face/talkingPhoto.ts`, `guided/TalkingPhotoPanel.tsx` |
| **Face tracking across video frames**: follows one face by continuity, per-frame confidence and flags (lost, jump, small, edge, turned, multiple faces), range check ("is it safe to process this part?"), box smoothing, cached analysis | Built, unit-tested and **verified in Chromium on three real face videos plus a no-face video** | `localAI/face/VideoFaceTracker.ts` |
| **Speech before/after comparison**: A/B switch that keeps the same words, scrubber, "hear a replaced part: before then after" | Built, unit-tested and **verified in Chromium with real audio** | `guided/SpeechCompare.tsx`, `localAI/audio/compareMap.ts` |
| **Batch talking-photo videos**: one authorized photo, one video per saved contact, same queue (pause, cancel, retry, duplicates), face model loaded once | Built, unit-tested and **verified in Chromium** (3 contacts, 2 videos + 1 clear failure; each video's audio transcribes to the right names). Experimental, same basic look | `localAI/batch/videoBatch.ts`, `guided/BatchTalkingPhotoPanel.tsx` |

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
| Free real-person lip sync (MuseTalk and others) | Researched, **blocked** | **Stays disabled.** Premium lip sync is untouched. Hugging Face search: MuseTalk has MIT-tagged builds only for Apple MLX (no ONNX or browser build); the Wav2Lip ONNX variants carry licence `other` or none; LatentSync is openrail++ and not browser-ready. The Apache-2.0 audio-to-face model generates no pixels, so it cannot re-render a real person's mouth. Original Wav2Lip weights are non-commercial and excluded. No candidate passes. |
| Partial lip sync pipeline on existing video | Blocked | Face tracking across frames is built (above), but no model can re-render a real person's mouth (see free lip sync). |
| Prepared 3D avatars (TalkingHead, HeadTTS, Avatarz), realistic photo animation | Not done | The basic talking photo is built; realistic animation and 3D avatars are not. The audio-to-face weights could drive a 3D avatar rig, but no rig, avatar or licence was assessed. Ampixa TalkingHead is a prototype and is not to be presented as production-ready. |
| Voice cloning | **Researched, not integrated** | Licences read from Hugging Face: Chatterbox MIT; Pocket TTS CC-BY-4.0 (attribution) with an Apache-2.0 web port. Chatterbox's quantized ONNX is about 1 GB and targets WebGPU, which the sandbox lacks. Pocket TTS web is about 190 MB of INT8 ONNX on WebAssembly (a plausible CPU option) but needs a 1,300-line custom inference worker ported and its README does not say where the ONNX files are hosted. Cloned-voice similarity cannot be judged by transcription, so it needs a listening test. `VoiceAuthorizationService` is in place so cloning cannot be enabled without recorded consent. |
| Spoken translation / multilingual dubbing | Researched, **blocked** | Text translation is done. Kokoro ships Spanish, French, Italian, Portuguese, Hindi, Japanese and Chinese voices (and no German one), but kokoro-js's `phonemizer` accepts English dialects only (`es` and `fr-fr` are rejected: valid ids are `en`, `en-gb`, `en-us` and variants), so those voices cannot be used. A multilingual phonemizer such as espeak-ng WASM is GPL-3.0 and would need your approval. |
| Batch rendering of the full Remotion composition, and publishing | Not done | The batch produces spoken audio and talking-photo videos. Rendering a whole composition and publishing remain with the existing per-contact export and link flows. |
| Persisting the picker selection in the saved project | Not done | Held in browser storage per source (it survives reloads); no schema change, so every existing saved project opens as before. |
| OpenHiggsBolt (SmartVideo GO) | Ported; engines run-tested | Same registry, engines, panels and tests ported (feature page under `docs/features/personalization/`). Kokoro, audio-to-face, translation and face detection were run in Chromium inside OHB's Next dev server; the full modal UI was not. OHB's CSP needed `storage.googleapis.com` for the face model. `package-lock.json` there is stale (pnpm lock updated). |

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
| **Translation**, all six pairs through the real engine | Names restored exactly (twice in one script), amounts translate naturally (`15% de descuento`), the German run carries its CC BY 4.0 attribution. About 2.6-4.7 s to load a pair on first use including download, then 1-1.6 s per short script (single runs, sandbox CPU) |
| Raw `{{variable}}` braces sent to the translator | **Unsafe**: Spanish produced a runaway garbage loop, German dropped a brace. `[1]` / `XQ1X` placeholders survived in all three, so the engine uses placeholders for names and resolves other variables first |
| A name left inline in the text to translate | Gets translated (`Zed Plumbing` to `Zed Plombin`, `Zed Sanitär`), which is why names are protected |
| Curly apostrophe in French | `Hello, Sam, I, created…` until quotes were straightened; fixed and unit-tested |
| Domain words | Can be wrong (`free budget` for "presupuesto", `free date` for "Termin"), which is why translated text is editable and never auto-applied |
| **Batch**, 5 seeded contacts, one duplicate, one missing a value | Pause held (the running job finished, the rest stayed queued), duplicate skipped, the incomplete contact failed with a clear message, 3 of 4 done |
| Batch audio transcribed back | `Hi Samantha, I made this video for Z Plumbing.` / `Hi Maria, … Pine Street Dental.` / `Hi Omar, … Haddad Roofing.` (each prospect heard their own names) |
| Batch recovery after a page reload mid-run | The interrupted-batch prompt appeared, "Resume it" finished every job. That finished jobs are not redone is covered by a unit test, not shown in the browser run |
| **Pronunciation** | Without an override the voice said `Newian Cleaners`; with `Nguyen = win` it said `win cleaners` |
| **Audio-to-face model** (146.5 MB, Apache-2.0) | Downloaded in 3.3 s, loaded in 1.1 s, 8 s of audio animated in 2.8 s (faster than real time on the sandbox CPU, WebAssembly). Output channel order is **alphabetical**: Apple's order read `jawOpen` as all zeros |
| Does its output follow speech? | Yes: `mouthLowerDown` r about 0.6 with loudness, `jawOpen` r 0.51, mouth activity about 5x lower in silence. `jawOpen` peaks at only 0.18, so renderers scale it. This shows the signal tracks speech, not that it looks right |
| **Face tracking** on the app's own portrait | 1 face, 478 landmarks, 188 ms, passes the size/edge/turned checks |
| **Talking photo end to end** through the real panel | Permission box gates the photo input and the run button; three prompts (face model 3.8 MB, voice 93 MB, face animation 147 MB) each appear before their download; a 5.47 s `talking-photo.webm` was produced in 29.5 s including all downloads; the mouth region of the recorded file changes frame to frame (up to 26.6 mean pixel difference) |
| Look of the talking photo | **Crude.** Mouth-flap, not realistic lip sync: the open mouth reads as a dark shape and the closed frame is the original photo. Only one small (132 px), broadly smiling portrait was tested. Frames were sent to the owner to judge |
| MediaRecorder WebM | Has no duration header (browsers show no length until seeked); re-muxing, for example with mediabunny, would fix it and is not done |
| Spoken Spanish / French through Kokoro | **Not possible with this stack** (English-only phonemizer, see the not-built table) |
| **Video face tracking** on real footage (8 s at 5 fps each) | Selfie vlog (hand and food crossing the face), beauty close-up (duck and bottle in front) and a festival travel vlog: the face was found in 100% of frames, no jumps, about 26-33 ms per frame. A fox video with no face: 0% coverage, "lost for 7.6 s in a row", and the range check refuses it with plain reasons. A repeat run was served from the cache in 0 ms |
| Video tracking with two faces, or a jump to another person | Covered by unit tests only; no real footage with two faces was tested |
| **A/B speech comparison** with real audio | Switching from A at 3.01 s while playing landed B at 3.08 s (0.03 s shift plus switch latency), A paused and B kept playing; "before then after" played A about 1.5 s, a 0.3 s pause, then B about 1.5 s, never both at once. A real-browser run found and fixed a bug the jsdom tests missed (a deferred read of the audio event) |
| **Batch talking-photo videos**, 3 contacts | 2 done and 1 failed (the contact missing a value) in 39 s wall clock including model downloads; stored WebMs were VP9+Opus, 3.88 s and 4.14 s; each audio transcribed to the right prospect's names; Save downloads `Samantha_Lee.webm` |
| WebGPU in the sandbox | Not available (`navigator.gpu` is missing, even with software-rendering flags), so nothing GPU-only could be tested |

### The spoken-name replacement is experimental: what was measured

The pipeline (transcribe, pick words, make variables, re-speak them, splice into the original audio) works mechanically and the template comes out exactly as the brief's example (`Hi {{firstName}}, I created this video specifically for {{businessName}}.`). Quality depends on cutting at the right place, and that is where it falls short today:

| Test (same source sentence, three Whisper models) | Finding |
|---|---|
| Whisper word start times vs the real audio | **Late by roughly 0.2-0.4 s on all of tiny, base and small**, and the last words can collapse (`dental. 4.96-4.96`). Larger models are somewhat better (base about 0.1 s better than tiny; small about the same as base) |
| Splice with **exact** boundaries (source assembled from separate parts) | Good: `Hi, Maria, I created this video specifically for Pine Street Dental.`, zero timing drift, no warnings, nothing cut off |
| Splice with **automatic** boundaries (base model) | Not reliable: `Hide Samantha created this video specifically for Z plumbing.` (the cut started late and removed the "I") |

Consequences built into the product: the transcript editor defaults to the more accurate base model, lets the person **nudge each cut and play the original part** before building, uses a boundary the person set exactly (no snapping), grows a longer name into real pauses instead of cutting it off, and reports any resulting timing shift. The registry labels it **Experimental**. It should not be called production-ready until it has been checked on real footage with real speakers; tested only on synthetic voices so far.

### Not verified

- The picker, speech, translate and batch panels inside the **full** Personalization Modal flow (they were mounted standalone and in jsdom; reaching the editor step needs a stubbed business and video).
- A batch video run longer than three contacts, in a background tab (recording runs in real time and needs the tab visible), and resuming an unfinished video batch after a reload (finished videos are kept, the batch is not resumable).
- Real recorded speech (all source audio so far is synthetic) and the spoken-name replacement on real footage.
- The talking photo on other photos (only one small portrait was tested), on non-smiling faces, and with real recorded audio; and how it looks to a viewer.
- WebGPU, and any browser other than Chromium.
- Preview/export parity of the added voiceover track beyond the existing audio mixer's own tests.
- Translation quality beyond one marketing sentence per pair, and any language pair other than the six listed.
- Everything in "Not built in this change".

### Modal parity with SmartVideo GO (added later)

- The picker is now offered in **step 3 (Personalize)** and a "Your personalization options" block in **step 4 (Preview and approve)** says what is part of the approved video and what is a separate download, with the original/personalized speech compare when speech is built. Same component and tests in both apps (`guided/PersonalizationOptions.tsx`).
- Ported to SmartVideo GO: "My templates" and the website brand kit; ported here: the "From the website" colour swatches. Both apps now show the raw footage on the Before side.
- Still different on purpose: remix opens the host Smart Speech modal (it also offers paid voices, chosen explicitly), SmartVideo GO uses the in-panel local Kokoro voice. Colours are each app's own.
- Not verified: the new blocks in a real browser with real built speech, translation or talking-photo output.


## Browser test results (steps 3 and 4)

Real Chromium, landing "Personalize this demo", each option ticked in step 3 and reviewed in step 4.

| Option | Result |
| --- | --- |
| Spoken line through Smart Speech on Local, add, approve, stale after change | Pass |
| Translate (en to fr, `{{business_name}}` resolved, "Separate download" in step 4) | Pass |
| Talking photo practice (face found, "AI-generated" label, no upload) | Pass |
| Batch speech (3 contacts, finished, Clear, interrupted batch offered again after reload) | Pass. Pause and Cancel were too fast to hit in the browser; covered by queue unit tests |
| Transcript variables, build, add, A/B compare in step 4 | Pass with a generated speech clip (the demo clip only has music) |
| Advanced editing, Overlays & Create shows the picker and panels; step 4 does not mount them twice | Pass |
| Batch videos (2 contacts finished, Save video, Clear) | Pass |
| Batch Pause, Resume, Cancel, Retry (30 contacts) | Pass |
| Anonymous visitor (no bypass cookie) | Pass: footer says "Sign in to create" and goes to the sign-in page. Step 4 in Simple mode still shows the "Generate with AI" buttons (same as SmartVideo GO) |

Bugs found and fixed: transcript editor used the opened demo instead of the video picked in step 2; the before/after comparison vanished when leaving step 3; step 4 asked for spoken audio when only translate was ticked.
