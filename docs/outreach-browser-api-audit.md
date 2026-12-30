# Video Outreach: free browser enhancements, audit and status

Baseline: `develop` at the time of the audit, plus the Video Outreach redesign (PR 339).
Method: read-only code audit of `src/components/OutreachStudio.js`, `src/components/outreach/*`, `src/lib/outreach/*`, `src/lib/recorder/*`, `src/lib/captionStudio/*`, `src/lib/editor/ml/*`, `src/pages/WatchPage.jsx`, `src/lib/push/*`, `netlify/functions/*push*`, `supabase/functions/outreach-alerts`. Nothing here was measured in a live browser; "present" means the code exists and has tests, not that it was exercised on every browser.

Status key: **PRESENT** (exists, covered by tests or by reading the code), **PARTIAL** (exists, with the gap named), **ABSENT**, and in the last column who does the work: **added in this PR** / **next** / **blocked** (needs a model file, a new dependency licence check, or a backend change).

## 1. The 52 requirements

| # | Requirement | Status | Where it lives today | Gap | Plan |
|---|---|---|---|---|---|
| 1 | Audio quality analyzer | PARTIAL | `recorder/audio.js` (`levelFromSamples`, `clipsInSamples`, `levelHint`, `createLevelMeter`, `recordMicTest`) | No loudness, noise floor or post-take score | **added in this PR** (post-take sound check) |
| 2 | AudioWorklet gate/limiter/normalizer | ABSENT | Only the pitch worklet in `cinegen` | Needs a processor plus pass-through fallback | **added in this PR** (opt-in) |
| 3 | Local VAD | PRESENT | Silero v5 through `onnxruntime-web` (`openchatcut/audio/silero-vad.ts`), model shipped at `public/models/silero-vad/silero_vad.onnx`; Outreach uses it in `outreach/speechPauses.js` (`detectPauses`); the loudness check in `editor/ml/audio.js` is the fallback | Not used while recording; no per-take live indicator | **added in this PR** (pause removal) |
| 4 | One-click dead-air removal | PRESENT | `OutreachStudio.js` `editActions.removeSilences`, `outreach/editTools.js` `silencesToCuts`, `videoEdit.jsx` | Energy-based detector (see 3) | done |
| 5 | Face-aware auto framing | PARTIAL | `editTools.js` `ASPECTS`, `resolveAspect`; the face model already used by the image editor (`freeImageEdit/ai/faceLandmarker.js`, Apache-2.0 model fetched once from Google's bucket and cached; no file added to the repo) | One fixed face position for the whole video, not a moving track | **added in this PR** (4:5 earlier; face-aware now) |
| 6 | Eye-contact coaching | ABSENT | the same face model (478 landmarks, with irises) | Needs a gaze estimate and a summary | **added in this PR** (an estimate, not a judgment) |
| 7 | Camera gesture controls | PRESENT | `lib/outreach/vision/*`, `gestureControls.js`, `lib/recorder/presenterAssist.js`, `RecorderModal.jsx` ("Presenter help (optional)") | The Gesture Recognizer model's licence could not be verified (the download question says so); hold times and score limits are not calibrated on many people | **added** (off by default, sustained hold, every gesture-to-action mapping changeable) |
| 8 | Record-quality preflight | PARTIAL | `permissions.js`, `devices.js`, `recordMicTest`, `codec.js`, `wakeLock.js` | No single checklist | **added in this PR** |
| 9 | Floating recording monitor (PiP) | PARTIAL | `RecorderModal.jsx` document PiP for the teleprompter | Shows the script, not timer/level/stop | **added in this PR** |
| 10 | Insertable streams / WebCodecs live path | PARTIAL | WebCodecs for export (`captionStudio/burn.js`, `recorder/convert.js`) | Recording stays on MediaRecorder; assess only | assessed: not used (see section 5) |
| 11 | Existing recording modes preserved | PRESENT | `RecorderModal.jsx` `MODES`, `browserCapture.js`, full recorder | none | done |
| 12 | Accessible responsive recorder | PARTIAL | tablist/aria in `RecorderModal.jsx` | No focus trap, many tooltip-only buttons | **added in this PR** (focus trap, live region) |
| 13 | Local Whisper with consent/progress/cancel | PARTIAL | `captionStudio/transcribeClient.js` `ensureModelConsent`; `makeCaptions` progress + Stop | Native `confirm`, no model picker, no clear-model | **partly added** (model picker, clear); native confirm remains |
| 14 | Caption editing + SRT/VTT/TXT | PARTIAL | `renderCaptionsPanel`, `editActions.captionsFile`, `captionStudio` exporters | TXT not wired; no timing/split/merge | **added in this PR** |
| 15 | Burned-in subtitles | PRESENT | `editTools.js` `CAPTIONS`, `videoEdit.jsx` | Only via Apply edits | done |
| 16 | Translated caption tracks | PRESENT | `translateCaptionsTo`, `editor/ml/localAI.js`, WatchPage language select | Consent UX unchecked | done |
| 17 | Transcript search with seek | PARTIAL | WatchPage click-to-seek lines | No search box (studio or viewer) | **added in this PR** |
| 18 | Chapter suggestions + navigation | PRESENT | `editTools.js` `chaptersFromLines`, WatchPage `[data-chapters]` | Gap-based, not topic-based | done |
| 19 | Local script improvement | ABSENT | Only paid `aiWriter.js` | Deterministic templates now; local model later | **added in this PR** |
| 20 | Free email/page copy suggestions | PARTIAL | `DEFAULT_EMAIL`, `emailFor` | No free suggester | **added in this PR** |
| 21 | Teleprompter assistance | PRESENT | `recorder/teleprompter.js`, `voiceFollow.js` | No pace feedback | done |
| 22 | Smart thumbnail selection | ABSENT | `thumbnail.js` `frameTimes` | No scoring | **added in this PR** |
| 23 | GIF optimisation | PRESENT | `gifEncode.js`, `gif.worker.js`, `GIF_MAX_BYTES` | none | done |
| 24 | Aspect-ratio export | PARTIAL | `ASPECTS`, `renderSegments` | No 4:5; no "export a copy" | **partly added** (4:5) |
| 25 | Background removal / alpha | PARTIAL | `mediaTools.js` `preparePicture`, `videoMatte.js` | WebM alpha partly checked | **partly added** (VP9 format detection only; transparency itself is not tested) |
| 26 | Profile card themes | PARTIAL | `profileCard.js` single look + accent | No named themes | **added in this PR** |
| 27 | Personalised page previews | PRESENT | `designPreview.js` `attachDesignPreview({page,tokens})` | First contact only | done |
| 28 | Reusable brand overlays | PARTIAL | `editTools.js` overlays, stickers, brand kit | No saved presets | **added in this PR** |
| 29 | Per-contact MP4/WebM | PRESENT | `contactVideo.js` | One contact at a time | done |
| 30 | Personalised QR codes | ABSENT | `qrcode` 1.5.4 installed, unused | PNG/SVG + ZIP | **added in this PR** |
| 31 | Web Share | ABSENT | none in Outreach | Button in `ShareModal.js` | **added in this PR** |
| 32 | Clipboard helpers | PRESENT | `ShareModal.js` `copyText`/`copyHtml` | `window.prompt` fallback only | done |
| 33 | Viewer chapters + transcript search | PARTIAL | WatchPage chapters, transcript | Search missing | **added in this PR** |
| 34 | CTA toolkit / A-B config | PARTIAL | `draft.cta`, WatchPage CTA | No variants/templates | **partly added** (second text; per-text totals need a server change) |
| 35 | Landing personalisation preserved | PRESENT | `landingPage.js`, tests | none | done |
| 36 | Share packs CSV/ZIP | PARTIAL | `email.js` `mailMergeCsv` (with `csvCell` formula guard) | No ZIP | **added in this PR** |
| 37 | Contact CSV validation | PARTIAL | `draft.js` `parseCsv`, `makeContact`, `mergeContacts` | No email syntax check, silent dedupe | **added in this PR** |
| 38 | Merge-field QA | PARTIAL | `fillTemplate`, `contactValues` | No `link`, no per-contact QA screen | **added in this PR** |
| 39 | Campaign metrics | PARTIAL | `analyticsClient.js` milestones, `fetchVideoStats` | UI shows views/plays/clicks only; leads hidden | **added in this PR** |
| 40 | Follow-up prioritisation | PARTIAL | alert trigger, `ProspectTable` filters | No ranking | **added in this PR** |
| 41 | Owner notifications | PRESENT | `liveAlerts.js`, `outreach-alerts`, `push-dispatch` | Push toggle not in studio | **added in this PR** |
| 42 | Push API + VAPID | PRESENT | `push/pushClient.js`, `_shared/pushAdapter.js`, `public/sw.js` | none | done |
| 43 | Offline drafts / upload recovery | PARTIAL | localStorage `outreach-draft-v1`, `recorder/fileStorage.js` | No IndexedDB draft, no upload retry | **added in this PR** |
| 44 | Multi-tab protection | PRESENT | `tabGuard.js` | none | done |
| 45 | Bulk ops progress/cancel/retry | PARTIAL | `generateCampaign` stages + Stop | No retry-failed, no failure list | **added** (failure list, retry all failed, and Try again for one prospect on its own) |
| 46 | Privacy / consent | PARTIAL | voice consent, Whisper consent | No viewer-data notice | **added in this PR** |
| 47 | Workers / worklets | PARTIAL | several workers | Silence/thumbnail scoring/CSV on main thread | assessed: no worker needed (measured) |
| 48 | Capability dashboard | PARTIAL | `captionStudio/engines.js` `detectCapabilities` | No single view | **added in this PR** |
| 49 | Model download approval + clear | PARTIAL | `editor/ml/localAIPanel.js` (timeline only) | Not in Outreach | **partly added** (list and clear) |
| 50 | Performance presets | PARTIAL | `QUALITY`, `SILENCE` presets | No device presets | **added in this PR** |
| 51 | Accessibility | PARTIAL | partial ARIA | No live region, no focus trap | **added in this PR** (partial) |
| 52 | No duplicated UI | PARTIAL | shared Whisper, one push card | Several overlapping helpers | ongoing |

## 2. Licence and dependency inventory (from `node_modules`)

| Package | Version | Licence | Notes |
|---|---|---|---|
| `@mediapipe/tasks-vision` | 1.2.0 | Apache-2.0 | Models are separate downloads with their own terms |
| `@huggingface/transformers` | 4.3.1 | Apache-2.0 | Each model needs its own licence check |
| `onnxruntime-web` | dev build 1.31.0 | MIT | Transitive |
| `mediabunny` | 1.64.0 | MPL-2.0 | File-level copyleft: keep modified Mediabunny files open |
| `@remotion/web-renderer` | 4.0.540 | Remotion licence (not OSI) | **Accepted by the owner:** the team is under 3 people, which Remotion's free tier covers. Revisit and buy a company licence if the team grows past that |
| `@remotion/media` | 4.0.540 | no licence field | Same Remotion licence and the same owner decision as above |
| `gifenc` | 1.0.3 | MIT | |
| `qrcode` | 1.5.4 | MIT | Installed, now used for requirement 30 |
| `jszip` | 3.10.2 | MIT OR GPL-3.0-or-later | Use under MIT; transitive today |
| `fflate` | 0.8.3 | MIT | Transitive |
| `idb` | 7.1.1 | ISC | Transitive |
| `@ffmpeg/ffmpeg` | 0.12.15 | MIT | Core is not bundled; loaded from unpkg or `VITE_FFMPEG_CORE_BASE`. The core build's own licence (LGPL/GPL by codec) must be audited before bundling |
| `web-push` | 3.6.7 | MPL-2.0 | Server only |
| `onnxruntime-web` | 1.31.0-dev.20260914-8d85527a0 | MIT | Now declared in `package.json` (the lockfile already listed it). Its `.wasm`/`.mjs` in `public/models/silero-vad/` must match this version |
| Silero VAD model (`silero_vad.onnx`, 2.2 MB) | v5 ONNX from `onnx-community/silero-vad` | MIT (Silero Team; checked on the model card and upstream `LICENSE`, text kept beside the file) | Committed with a narrow `.gitignore` exception (`*.onnx` is otherwise ignored for local voice downloads). `@ricky0123/vad-web` is not used |

## 3. Paid or third-party calls in Outreach

Existing, opt-in, unchanged by this work:
- `aiWriter.js` `muapiGenerate` (paid text), used by `writeWithAI` and `translateTexts`.
- `lipsync.js` via `muapi.processLipSync` (paid), guarded by a cost confirm.
- Voice cloning and TTS via `generateAudio` / `voiceForContacts` (paid MuAPI), guarded by consent.
- Own backend: `/api/outreach/site-shot`, `/api/personalization/leads`.
- Third parties: Resend and Slack webhook (alerts), `huggingface.co` model downloads, `unpkg.com` ffmpeg core, Google STUN for live calls.

No requirement in this document adds a paid call. Everything labelled free in the table above runs in the browser or on existing infrastructure.

## 4. The credit-free path today

Record (camera, screen or both) -> silence cuts and trim -> local captions (Whisper in the browser, after an explicit model download) -> personalised text and graphics overlays -> preview -> landing page and per-contact links. Real costs that remain: Supabase storage and Netlify hosting for published videos, and bandwidth for model downloads.

## 5. Blocked items and the exact next action

| Item | Why blocked | Free fallback | Next action |
|---|---|---|---|
| 7 Gestures (licence only) | Built, but the Hand Landmarker and Gesture Recognizer model cards (so their licences) could not be found. The model is not in the repo; it is fetched once at runtime, after the studio asks, and the question says the licence could not be verified | Buttons and keys | Find and read both model cards; if the licence does not allow it, remove the model address in `vision/models.js` |
| 10 Real-time path | Insertable streams are Chromium only | MediaRecorder (kept) | Assessed: detected and reported in the Browser check, not used |
| Closed-browser notifications | Needs the existing push backend; cannot be client-only | In-app alerts | Already built (42); expose the toggle inside the studio |

## 6. What this PR added (checked)

| # | Added | Where | Evidence |
|---|---|---|---|
| 3 | Voice-aware pause removal: "Remove pauses" listens for speech (Silero, in the browser) and cuts the gaps between it, so a noisy room is handled and soft speech is not cut. Falls back to the loudness check, and says which was used, when the model cannot load, is unsure, or hears almost no speech (it never turns a speechless video into one big pause) | `speechPauses.js`, `OutreachStudio.js` `editActions.removeSilences`, model in `public/models/silero-vad/` | Unit tests (13); real Chromium on a 60 s speech sample (Silero's own MIT test file): model and runtime loaded from `/models/silero-vad/`, 16 pauses found (12.1 s of 60 s), 0.6 s for a repeat run, no console errors. First run downloads about 16 MB (runtime 14 MB + model 2.2 MB), then the browser keeps it. Not tried in Safari or Firefox, or on a recording with real background noise |
| 14 | Plain-text (.txt) caption export, next to .srt/.vtt | `OutreachStudio.js` `captionsFile('txt')`, panel buttons | Browser: download `Q4-outreach.txt` |
| 17 | Transcript search in the studio (hides non-matching lines, Enter jumps the preview) | `renderCaptionsPanel`, `outreach/transcriptSearch.js` | Browser: "look quick" -> 1 match; unit tests |
| 33 | Transcript search for viewers on the public page | `WatchPage.jsx`, `styles/watch.css` | Browser (stubbed data): 1 match / No matches / Enter seeks; `<b>x</b>` renders as text |
| 19, 20 | Free copy suggestions (headers, messages, buttons, email), script tightening and closing line helpers | `outreach/copySuggest.js`, "Free suggestions" in the editor | Unit tests; browser: applying a suggestion fills the header. **Deterministic wording only: no local language model was added.** |
| 22 | "Suggest best moments" for thumbnails (sharpness, lighting, contrast; no face detection, no conversion claims) | `outreach/thumbnailPick.js`, `ThumbnailDesigner.js` | Unit tests; browser screenshot of three ranked moments |
| 30 | Per-prospect QR codes (SVG and PNG, https links only) | `outreach/qrPack.js`, `ShareModal.js` | Unit tests; browser |
| 31 | Web Share button (only where `navigator.share` exists; link only, never files) | `ShareModal.js` | Unit tests |
| 36 | Share pack ZIP: links.csv (formula-safe), emails.txt, QR per prospect | `outreach/zipStore.js` (no new dependency), `qrPack.js`, Generate step | Browser: real download, `unzip -t` reports no errors |
| 37 | List checks: duplicates, unusual emails (syntax only), website problems, missing details; reversible duplicate removal | `outreach/contactQa.js`, "Check your list" on the Prospects step | Unit tests; browser: remove duplicates, then Undo restores all 4 |
| 38 | Merge-field QA for every prospect before generating | `contactQa.js` `mergeFieldReport`, "Check the personal fields" | Unit tests; browser |
| 40 | Follow-up order with the reason for every point, "Mark followed up" | `outreach/followUp.js`, Generate step | Unit tests; browser (list shows once activity exists) |
| 48 | Browser capability check (19 features), nothing requested | `outreach/capabilities.js`, "Browser check" tool in the editor | Unit tests; browser: 19 rows |
| 43 | Draft backup in IndexedDB (local to this browser, restore offered when the normal copy is empty), upload retry with a status message | `outreach/draftBackup.js`, `outreach/retry.js`, studio Videos page banner | Unit tests; browser: backup written, localStorage cleared, banner shown, restore brings the draft back |
| 45 | "Needs attention" list of prospects whose website capture or lip-sync failed (one row per prospect), with **Try again** on each row and "Try all the failed ones again". Try again redoes only that prospect: a website capture is free; lip-sync is one paid request, asked first in plain words; every other prospect keeps its link, thumbnail, lip-sync result and follow-up mark, and only the retried prospect's thumbnail is remade | Generate step; `prospectRetry.js`, `OutreachStudio.js` (`retryProspect`, `generateCampaign({ only })`), `lipsync.js` (`only`) | Unit tests (14, plus the lip-sync runner's `only`). Real Chromium (`tests/e2e/outreach-scale/outreach-retry.spec.js`): a fixed website is captured once, 0 voices, 0 lip-sync, no question, 4 files stored against 36 for a full run, 11 other prospects unchanged (a prospect whose site is still broken says so and charges nothing); a failed lip-sync is asked about, costs one request, the other 3 are unchanged, and the published video holds all 4 clips |
| 41 | Browser notifications toggle inside the studio (the existing push card and preferences, not a new push setup) | Generate step "Get notified" | Browser: card renders; the real subscribe flow needs a signed-in session and VAPID key and was **not exercised here** |
| 46 | Viewer-facing "What this page records" note that matches the analytics client (Do Not Track, Global Privacy Control, `?consent=`), plus the same facts for the owner | `WatchPage.jsx`, Generate step | Browser: four variants (personal link, plain link, consent off, anonymous) |
| 34 | A second button text on the landing page: each viewer sees one at random (remembered in the browser only in full tracking mode), and the click is recorded with the text that was clicked | `draft.js` `cta.abTest/labelB`, `WatchPage.jsx`, `OutreachStudio.js` | Unit tests; mounted-page tests for random pick, repeat visit and anonymous mode. Not built: per-text totals (the server only counts clicks per prospect) |
| 39 | Campaign results: leads, watched to the end, average watched, how many reached 25/50/75/100% | `outreach/campaignStats.js`, Results page | Unit tests. Uses the per-prospect progress the page already records; says so when the database does not report it |
| 28 | Saved overlay presets (text, name straps, logos, pictures, stickers), kept in this browser only | `outreach/overlayPresets.js`, `EditorTools.js` | Unit tests and tool-panel tests |
| 26 | Profile card looks: Classic, Midnight, Soft, Brand colour (the original look keeps its cache key) | `outreach/profileCard.js`, `OutreachStudio.js` | Unit tests |
| 24 | Portrait 4:5 shape (centre crop, 1080 x 1350) | `outreach/editTools.js` | Unit tests. Face-aware framing is item 5 below |
| 50 | Device presets (Light, Balanced, Best): file size and frames examined, with a suggestion from what the browser reports | `outreach/perfPresets.js`, `EditorTools.js` | Unit tests |
| 13, 49 | Speech model picker and a list of what is stored with Remove, inside the studio; the download question is the studio's own dialog (size, source, licence; Download / Not now / Escape) instead of the browser's confirm | `outreach/modelManager.js`, `outreach/AskDialog.js`, `captionStudio/transcribeClient.js` (`ensureModelConsent` takes an optional `ask`), `OutreachStudio.js` | Unit tests with a fake Cache API and for the dialog (roles, focus, Escape, outside click); real Chromium through the real studio: the dialog shows and the browser's own box does not, Not now stores nothing, Download stores the consent. The model itself was not downloaded (blocked in the test). Other studios still use the browser confirm |
| 8 | "Before you record" checklist (no camera or microphone is opened, no prompt) | `outreach/preflight.js`, Browser check panel | Unit tests |
| 1 | Sound check of a recording: voice level, distortion, background noise, a score and plain notes | `outreach/audioQuality.js`, Browser check panel | Unit tests. A guide only; no claim about replies |
| 12, 51 | Keyboard focus stays inside the share window and thumbnail designer and returns to the opener; the studio status line is announced | `outreach/focusTrap.js`, `ShareModal.js`, `ThumbnailDesigner.js`, `OutreachStudio.js` | Unit and mounted tests. The recorder already traps focus in its base dialog; tooltip-only recorder buttons were not audited again |
| 9 | Floating recording controls (time, level, Pause, Stop) in an always-on-top window | `recorder/monitorWindow.js`, `RecorderModal.jsx` | Unit tests with a fake window. Chromium only (Document Picture-in-Picture); not run in a real browser |
| 2 | "Even out my voice": noise gate, slow level normalizer and limiter in an AudioWorklet, off by default, recorded as usual when it cannot run | `recorder/voiceLeveler.js`, `voiceLeveler.worklet.js`, `levelStream.js`, `RecorderModal.jsx` | Unit tests; real Chromium with a fake microphone: the worklet loaded and a peak of 1.03 came out at 0.88 (ceiling 0.89). Not tried in Safari or Firefox |
| 5 | "Keep my face in the frame" (Look tool): finds the face in 12 frames in the browser and crops a chosen shape around it; shown whole, scaled to fill, and moved inside the overflow so no empty edge appears; "Centre crop instead" goes back | `outreach/faceFrame.js`, `editTools.js` (`faceOffset`, `look.faceFrame`, `look.focal`), `EditorTools.js`, `OutreachStudio.js` (`frameFace`) | Unit tests with synthetic landmarks; real Chromium with the real model on a real face video: face found at 0.299 where it truly sat (0.30), preview with the framing has the face centred and the plain centre crop cuts it off; the buttons run through the real studio. Not tried in Safari or Firefox, and only on one face |
| 6 | "Eye contact in your recording" (Browser check): a handful of frames, how often the irises and head point at the camera, where they looked away, "Not sure" when the face is unclear | `outreach/faceFrame.js` (`gazeOf`, `eyeContactSummary`), `OutreachStudio.js` (`renderEyeCheck`) | Unit tests with synthetic landmarks (looking, eyes aside, head turned, eyes down, no irises); real Chromium and the real model: a straight-on face reads 100% toward the camera. A look-away on a real face was not tested (no such video); the thresholds are a reasonable guess, not calibrated |
| 6 (VO-08) | Eye-contact tracking, live coaching, reports and teleprompter guidance: blink filter, hysteresis and dwell, reading vs down vs away, personal calibration (localStorage), sensitivity presets, live indicator with lens marker and throttled warnings in the recorder (off by default), report with timeline, consistency score, clickable ranges and teleprompter advice. Measures and coaches; does not correct eye contact | `outreach/gazeCoach.js`, `components/outreach/EyeContactReport.js`, `recorder/presenterAssist.js`, `recorder/teleprompter.js` (`width`), `RecorderModal.jsx`, `vision/loader.js` (`close(kind, mode)`) | Unit tests with synthetic landmarks (blinks, glances, flapping at the limit, reading sweeps, calibration shifts); real Chromium with a fake camera (no face): toggle, consent, model load, live loop 6.7 readings a second at a median 27.7 ms, calibration refusal, advice buttons, report on a real take ("Not sure", 0% coverage) and click-to-seek with synthetic frames. **Still untested on a real face**: look-away, downward gaze, reading, blinks and calibration quality; thresholds remain uncalibrated guesses. See `docs/vo-06-rne-parity.md` (VO-08) Status: merged (RNE 658, OHB 518). |
| 6 (VO-08, phase 2) | Experimental small gaze adjustment in the recorder: an optional switch in the Effects panel (off by default, never remembered as on, opt-in dialog every time) that slides each iris slightly toward the middle of the eyelid opening, fades out on blinks, head turns and large look-aways, and is baked into the take. Geometric only (no learned model, no new weights, no new dependency, no server) | `recorder/eyeCorrect.js`, `recorder/eyeCorrectRender.js`, `recorder/eyeLandmarker.js` (a user of the one shared Face Landmarker), `recorder/effects.js`, `vision/loader.js` (`hold`, `stamp`, `idleFor`), `RecorderModal.jsx`, `features/recorder/app/CameraEffects.tsx`, `Stream.tsx` | 46 unit tests; real Chromium with a fake camera playing a still portrait: off by default, no model request before the opt-in, exact dialog wording, status and badge, hold-to-compare, one landmarker with the live coach on, task freed on disable, strength 1 vs 0 takes differ only inside the eye boxes. **No real face, camera or GPU**: naturalness, glasses and real look-aways are unverified; keep it experimental and off by default. See `docs/vo-06-rne-parity.md` (VO-08 phase 2) Status: merged with VO-08 (RNE 658, OHB 518). |
| 6 (VO-09) | Name card + greeting cover (hold a still or their picture while the greeting plays, face-aware still choice, optional AI-personalized caption), "record the name yourself" clips (8 s cap, stale on rename, silent 0.1 s greeting), and the greeting-vs-mouth check (estimated, never edits pixels), with the integration rules and three advice buttons. Reads the face with the one shared Face Landmarker (`face`, IMAGE) and the shared face-model consent key; no lip-sync, no new model, dependency, table or paid call | `outreach/greetingCover*.js`, `outreach/stillScore.js`, `outreach/nameClips.js`, `outreach/mouthCheck.js`, `outreach/mouthGreetings.js`, `recorder/mouthScan.js`, `vision/mainFace.js`, `editor/addons/requiredValues.js`, `components/outreach/{GreetingCoverPanel,NameClipPanel,MouthCheckSection}.js`, `EyeContactReport.js`, `draft.js` | 9 new test files (154 tests) plus the neighbours (324 files, 3602 passed, 1 skipped); real Chromium on the built app (34 of 34 checks) with a fake camera, a still portrait, tone greetings and stand-in Clerk/Supabase: 5 prospects exported with the studio's export runner (3 exported and measured with ffprobe/ffmpeg), mouth check ok path, and the three advice buttons through an INJECTED risky verdict (a test-only stub, not a face). **No real face, device or production run**: the estimate's thresholds are guesses and "May look out of sync" has never come from a real face model. See `docs/vo-06-rne-parity.md` (VO-09) and `docs/vo-09-rne-chromium.json`. Repair pass: one shared name-clip eligibility rule, published-clip snapshot kept until republication, mouth-check cancellation and the cutaway drawn above the Multi-Cam camera bubble (no new API, model, dependency or paid call; evidence in `docs/vo-06-rne-parity.md`) Status: merged (RNE 673 as `c3826eed84bf751e8f65ba581f8651e477a394de`, OHB 528 as `062eddb0998cee845c3578bffc01019139f99f7b`). Known limitation: the optional "Short fade" between a recorded name clip and the shared recording does nothing on website-background layouts (cosmetic, unfixed). Real face, real device, cross-browser and production: none (VO-11, VO-12). |

Assessed, nothing built (10, 25, 47): the live capture path stays on MediaRecorder (insertable streams are detected and reported, not used); the WebM VP9 recording format is detected, but whether transparency survives recording and playback is not tested; a worker for the sound check is not needed (a 30 minute recording is measured in about 0.1 s on the main thread).

Not done (still **next** or **blocked** above): per-text button totals (34, needs a server) and the unverified licence of the hand and gesture model (7).

## 6. Presenter check, follow my face, presenter help, fonts and axe-core (added after the table above)

These use free models that run in the browser; nothing is uploaded. The models are not in the repo: each is fetched once from Google's model bucket after the studio asks, size-checked and cached. Face and posture model cards are Apache-2.0 (verified); the gesture model card was not found.

| What | Where | Evidence |
|---|---|---|
| Presenter check: face in view, head tilt and direction, smile, blinks, more than one person, hands in view or cut off with a timeline and Relaxed/Normal/Strict limits, pointing moments with "Add an arrow here", posture and shoulders, best thumbnail moments | `components/outreach/PresenterCheck.js`, `lib/outreach/{faceCoach,handCoach,poseCoach}.js`, `vision/*` | Unit tests; real Chromium with the real models through the real studio (`tests/e2e/outreach-scale/outreach-presenter.spec.js`): asks first, "Not now" downloads nothing, each model fetched once, nothing leaves localhost, no browser dialog, no page errors |
| Follow my face (smooth crop along the face track, optional hands and zoom) and face-centred thumbnails | `lib/outreach/reframe.js`, `editTools.js` (`look.track`), `thumbnail.js` (`focal`) | Unit tests; the same e2e run: 9:16 chosen, 34 track rows, the real face moved from x 0.335 to 0.652 |
| Presenter help while recording: live hints, and gesture controls (open palm pauses or resumes, thumbs up and down mark moments, closed fist stops, victory starts a countdown, pointing up advances the teleprompter, I love you is yours to set) | `lib/recorder/presenterAssist.js`, `lib/outreach/gestureControls.js`, `liveCoach.js`, `RecorderModal.jsx` | Unit tests; real Chromium with the real models and a fake camera showing still images: a held Victory recorded a mark, a held Closed fist stopped the take, an empty camera triggered nothing. Not tried with a real camera and person |
| Thumbnail fonts: 46 listed Google Fonts and system fonts (CSS Font Loading API, fails soft) | `lib/outreach/webFonts.js`, `thumbnail.js` | Unit tests with a fake font loader. The real Google endpoint was not called from here. A business's own unlisted font is still not drawn (needs the font file and its licence) |
| Accessibility audit | `components/outreach/__tests__/PresenterAccessibility.test.js` (axe-core, test-only dependency, MPL-2.0) | 7 tests, including one proving axe flags a bad snippet. This covers the new cards and the recorder's presenter help, not the whole app |

Found while testing in the real studio: "Follow my face" and "Add an arrow here" did nothing if the Edit tool had never been opened (the edit tools load on first use). Both now load them first.

Not built, on purpose: the Holistic Landmarker (the face, hand and pose models above already cover it) and TensorFlow.js (no gap it would fill). Thresholds were tuned on one face in Chromium; Safari and Firefox were not tried.


## Konva (added for editing the thumbnail on the picture)

- **Missing capability:** dragging, resizing and rotating items directly on the thumbnail preview. The preview is a Canvas picture, not a web page, so editor (the Video Pages page editor) does not apply.
- **Existing related code:** the thumbnail renderer (`src/lib/outreach/thumbnail.js`), the 30 layouts (`thumbnailLayouts.js`) and the designer (`components/outreach/ThumbnailDesigner.js`). Konva is used for the handles and pointer handling only; the preview and the export are still drawn by the thumbnail's own Canvas code (`thumbnailOverlay.js`), so editing and rendering cannot disagree.
- **Package:** `konva` 10.14.0 (plain Konva, not `react-konva`, because the designer is vanilla DOM and a React root inside it would add code for no benefit). Licence: MIT (checked in the package's LICENSE file).
- **Bundle impact:** about 197 KB minified (59 KB gzipped). It is loaded by a dynamic import only when "Edit on the picture" is turned on, so it adds nothing to the studio's first load. It is also listed in `optimizeDeps.include` so the dev server does not reload the page when it is first imported.
- **Technical benefit:** hit-testing, a transformer with rotation and snapping, touch support and drag handling that would otherwise be written and tested by hand.
- **Keyboard use:** every edit is also available as numbers and buttons in the designer (list and panel), so editing does not depend on the mouse.
