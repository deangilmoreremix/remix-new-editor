# Video Outreach Studio — enhancement checklist

Master file for the checklist "Video Outreach Studio — Coding Agent Master Checklist" (sections 1 to 25). Generated from one table, so the counts below match the rows. Branch: `claude/outreach-quote-fix-179690050417602`. Production: nothing here has been deployed, so **nothing is PRODUCTION VERIFIED**.

## How to read the statuses

- **Complete and verified**: implemented, and an automated test or a real-browser run on this branch exercises it. Network services (the Scrapling worker, voice, lip-sync, storage, database) were stand-ins, so "verified" means the studio's own behaviour, not a live service.
- **Missing or not verified**: not built, or built but not tested individually. The note says which.
- **PARTIAL**: part of it works; the note says what is missing.
- **BROKEN**: none known. One bug found while building the speech coach (cut tools not loaded yet) was fixed and is covered by the real-browser test.
- **BLOCKED**: needs a model, licence check, deployment or decision that was not available.
- **PRODUCTION VERIFIED**: none.

## Totals

| Status | Lines |
|---|---|
| Complete and verified | 375 |
| PARTIAL — Requires additional implementation | 84 |
| Missing or not verified | 124 |
| BLOCKED — Requires a technical dependency or decision | 9 |
| BROKEN — Requires repair | 0 |
| PRODUCTION VERIFIED | 0 |
| **All checklist lines** | **592** |

So the checklist is **not complete**: the lines that are not "Complete and verified" are listed below with the reason.

| Section | Verified | Partial | Missing / not verified | Blocked |
|---|---|---|---|---|
| 1. Development instructions | 7 | 2 | 2 | 0 |
| 2. Part A: business discovery and personalization (Scrapling) | 32 | 1 | 4 | 0 |
| 3. Part A: Scrapling-powered video outreach personalization | 23 | 3 | 0 | 0 |
| 4. Part B: screen and camera recording | 8 | 0 | 20 | 0 |
| 5. Part B: teleprompter and script-assisted recording | 11 | 2 | 4 | 0 |
| 6. Part B: intelligent face framing (MediaPipe) | 17 | 0 | 0 | 0 |
| 7. Part B: eye contact analysis and correction | 9 | 0 | 1 | 4 |
| 8. Part B: background removal and virtual backgrounds | 10 | 2 | 9 | 0 |
| 9. Part B: presenter touch-up and video enhancement | 15 | 2 | 5 | 0 |
| 10. Part B: audio enhancement | 21 | 2 | 1 | 0 |
| 11. Part B: presenter speech coaching | 14 | 1 | 1 | 0 |
| 12. Part B: free transcription and automatic captions | 27 | 3 | 3 | 0 |
| 13. Part B: video editing and advanced playback | 21 | 5 | 4 | 0 |
| 14. Part B: recording recovery and local storage | 7 | 1 | 5 | 0 |
| 15. Part B: local video rendering and export | 14 | 6 | 4 | 0 |
| 16. Part C: personalized thumbnails | 33 | 2 | 3 | 0 |
| 17. Part D: personalized video landing pages | 22 | 5 | 6 | 0 |
| 18. Part D: interactive video and lead conversion | 5 | 5 | 11 | 0 |
| 19. Part D: video outreach analytics | 14 | 3 | 10 | 0 |
| 20. Part E: personalized speech and voiceovers | 0 | 12 | 7 | 0 |
| 21. Part E: personalized lip-sync and dubbing | 11 | 1 | 5 | 4 |
| 22. Part E: AI-powered personalized outreach content | 4 | 9 | 7 | 0 |
| 23. Part F: one recording, 100+ personalized outreach experiences | 38 | 7 | 3 | 0 |
| 24. Production testing | 11 | 8 | 9 | 1 |
| 25. Coding agent completion report | 1 | 2 | 0 | 0 |

## What was built in this pass

- **Campaign tiers and campaign-wide review** (section 23): a size card with a plain safety plan, a review table with approve, override and needs-an-asset, and an approved-only CSV and ZIP. See `src/lib/outreach/campaignReview.js`.
- **Speech coach** (section 11): pace, "um" sounds, repeats, long pauses, speaking against silence, a timeline, play-and-tick cuts into the existing cut list, and undo. `src/lib/outreach/speechCoach.js`, `src/components/outreach/SpeechCoachPanel.js`. The words are kept in `draft.speechWords` (this browser only; never published).
- **Storage usage** (section 14): a plain readout of how much browser storage the site is using. `modelManager.js` `storageSummary`.
- **Test harness**: `outreach-speech.spec.js` and a `draftExtra` option in `tests/e2e/outreach-scale/studio.js`.

## Blockers and decisions

1. **Live verification**: deploy the Scrapling worker and the Supabase migration, then run a real 5-site test (needs Beam credentials and your go-ahead). Until then, discovery and cloud sync are only stand-in tested.
2. **Model cards**: blendshapes, Hand Landmarker and Gesture Recognizer licences are unverified. No eye contact correction or browser lip-sync model was identified.
3. **New dependencies not added** (need a licence and bundle check first): RNNoise, WebLLM, OpenCV.js, React Konva, React Easy Crop. JSZip is not needed (a small zip writer is used).
4. **Hardware**: camera, screen and microphone paths were only run with fake devices.
5. **Browsers**: only Chromium was run. Safari, Firefox, Edge, Android and iPhone are untested.

## 1. Development instructions

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Audit the existing Video Outreach Studio; Identify completed, partially completed, broken and missing features (2) | Complete and verified | docs/video-pages-outreach-audit.md, docs/outreach-browser-api-audit.md, this file | - | - | None | Written from the code, not from memory; this file re-checks the checklist against the current branch. |
| Reuse existing Scrapling and Personalization Modal functionality; Do not create another backend or separate studio (2) | Complete and verified | netlify/functions/_personalization/app/api/personalization/discover-assets (+ cancel), src/lib/outreach/research/ | Scrapling on Beam | Server | None | The diff adds no new app, route, studio or backend. The worker source was copied into services/scrapling-worker so one repo owns it; nothing is deployed from here. |
| Reuse existing shared Beam and Supabase infrastructure (1) | PARTIAL — Requires additional implementation | research/client.js, research/cloudSync.js, supabase/migrations/20261211100000_outreach_research_sync.sql | Beam, Supabase | Server | None | Beam is reused. The Supabase migration is written and tested against a stand-in table but has never been applied to a database, so cloud sync has not run for real. |
| Prioritize free browser-based processing; Do not require AI credits for free browser features (2) | Complete and verified | speechCoach.js, faceFrame.js, speechPauses.js, modelManager.js | MediaPipe, ONNX Runtime Web, Whisper | Browser | None | The real-browser speech coach run recorded no request leaving localhost. The 300-contact run made no paid call with lip-sync off. |
| Preserve all existing working features (1) | Complete and verified | full vitest run | - | - | None | 5 files fail on this branch and on a clean develop with the same 15 tests (smartagentsdr-help build, content-library-source, Edit Studio all-models, apps, batch). Nothing new fails. |
| Verify commercial licensing for packages and model weights (1) | PARTIAL — Requires additional implementation | docs/outreach-browser-api-audit.md §2 | - | - | None | Checked: Silero VAD (MIT), Face Mesh and BlazeFace (Apache-2.0 model cards), packages table. Not found: model cards for blendshapes, Hand Landmarker, Gesture Recognizer. RNNoise, WebLLM and OpenCV.js were not added, so not checked. Remotion: owner accepted the free tier (under 3 people). |
| Test every feature individually (1) | Missing or not verified | - | - | - | None | Not achieved. Rows below say exactly what was and was not tested. Hardware features (camera, screen, microphone) were never run on real devices here. |
| Verify preview and export consistency (1) | Missing or not verified | editTools.js editProject | - | - | None | Preview and export share one edit recipe, but no frame-by-frame comparison was made. |

## 2. Part A: business discovery and personalization (Scrapling)

Scrapling runs in the shared Beam worker. Quick reads are free; Deep and Complete use paid Beam time.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Enter a prospect's website URL; Import existing discovered business profiles; Support Quick discovery; Support Deep discovery; Support Complete discovery; Display discovery progress; Cancel and resume discovery; Avoid duplicate discovery jobs; Reuse approved business profiles across outreach campaigns; Support multiple prospect profiles (10) | Complete and verified | components/outreach/ResearchPanel.js, lib/outreach/research/{runner,state,store,client,cloudSync}.js, discover-assets route + cancel | Scrapling, Beam, Supabase | Server | Beam worker time (Deep and Complete only; asked first) | Tests: runner, state, store, panel, cloudsync, discoverAssetsBeam (tested against stand-ins, not a live worker). Live worker: BLOCKED (not deployed, no credentials). |
| Display discovered business information; Display discovered assets; Allow users to approve or reject assets; Allow users to edit discovered information; Preserve source attribution (5) | Complete and verified | ResearchPanel.js, research/{apply,profile}.js | - | Browser | None | Every fact carries sourceUrl, method and date. Tests: panel, apply, profile. |
| Discover business names; Discover business logos; Discover business colors; Discover business fonts; Discover business descriptions; Discover products; Discover services; Discover business offers; Discover testimonials; Discover contact information; Discover social media links; Discover existing business videos (12) | Complete and verified | research/{profile,brand}.js, services/scrapling-worker | Scrapling | Server | Beam worker time (Deep and Complete only; asked first) | Tests: profile, brand, branddeep, structured (tested against stand-ins, not a live worker). No real website was extracted in this environment. |
| Discover product images; Discover service images; Discover business location images; Discover team and employee images (4) | Complete and verified | research/profile.js ASSET_CATEGORIES, pictures.js | Scrapling | Server | Beam worker time (Deep and Complete only; asked first) | Asset categories include logo, product, service, team, storefront, office. tested against stand-ins, not a live worker. |
| Discover business headlines; Discover calls to action (2) | Missing or not verified | research/profile.js, opportunities.js | - | - | None | Mentioned in the profile and opportunity code; not verified against a real site, and not shown as their own fields. |
| Capture website screenshots using the existing browser-rendering pipeline (1) | Complete and verified | netlify/functions/site-shot, lib/outreach/browserCapture.js | Playwright/Chromium | Server | None | 100 and 300 sites captured in the scale test with a stand-in renderer; real capture not run. |
| Connect to the existing Personalization Modal (1) | PARTIAL — Requires additional implementation | discover-assets route (shared) | Beam | Server | None | Same backend and route. Outreach does not read profiles saved by the modal, and the modal does not read Outreach's. |
| Connect to existing Lead Finder contacts (1) | Missing or not verified | OutreachStudio.js "Add from Lead Finder" | - | - | None | Button and picker exist; not tested here. |
| Connect to existing List Builder contacts (1) | Missing or not verified | - | - | - | None | Not built in Outreach (only Lead Finder is wired). |

## 3. Part A: Scrapling-powered video outreach personalization

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Personalize prospect names; Personalize business names; Personalize video headlines; Personalize video text overlays; Personalize video introductions; Personalize video closing scenes; Personalize CTA overlays; Personalize offer overlays; Personalize contact information (9) | Complete and verified | lib/outreach/{editTools,scenes,draft}.js, research/personalize.js | Canvas, Remotion renderer | Browser | None | Tests: editTools, scenes, personalize, landing. Tokens fill from the contact or approved research only; a missing value uses the fallback. |
| Personalize business logos; Personalize website screenshots; Personalize product images; Personalize service images; Personalize video backgrounds (5) | Complete and verified | scenes.js, ScenesPanel.js, contactVideo.js | Canvas | Browser | None | Tests: scenes, scenespanel; 300-contact run for website backgrounds (stand-ins). |
| Personalize brand colors; Personalize brand fonts (2) | PARTIAL — Requires additional implementation | brandCardImage.js, thumbnail.js, webFonts.js, pageProfile.js | Canvas, CSS Font Loading | Browser | None | Colours and fonts are applied to the brand card, thumbnails and the page. Not applied to video overlays. A business's own custom font cannot be used without its file and licence. |
| Display the presenter over the prospect's website (1) | Complete and verified | draft.js background.mode "website", contactVideo.js | Canvas | Browser | None | Scale test: 100 and 300 contacts (stand-in renderer). |
| Display the presenter over prospect business images (1) | PARTIAL — Requires additional implementation | draft.js background, research selectedBackground | - | - | None | A chosen picture can be the background. Not run end to end. |
| Generate reusable branded outreach layouts (1) | Complete and verified | pageProfile.js saveProfile, research brand profiles | - | - | None | Saved page and brand profiles; tests: branddeep, scenespanel. |
| Automatically recommend suitable discovered assets; Automatically match approved assets to personalization fields (2) | Complete and verified | research/{recommend,apply}.js | - | - | None | Deterministic; tests: recommend, apply. |
| Preview personalization for individual prospects; Batch personalize outreach content; Support missing-field fallbacks; Prevent fabricated prospect information; Preserve the original recorded video (5) | Complete and verified | designPreview.js, draft.js, contactQa.js, research/profile.js | - | - | None | Fallbacks and the merge-field report tested (contactQa). Facts are only ever from the scan or the person. sourceVideo is never overwritten. |

## 4. Part B: screen and camera recording

The recorder is shared with other studios (components/modals/RecorderModal.jsx, lib/recorder). Verification here is unit-level with fake devices; no real camera, screen or microphone was used.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Screen-only recording; Camera-only recording; Screen and camera combined recording; Browser tab recording; Application window recording; Full-screen recording; Microphone recording; System audio recording where supported; Camera selection; Microphone selection; Recording resolution controls; Recording frame rate controls (12) | Missing or not verified | components/modals/RecorderModal.jsx, lib/recorder/{streams,session,startRecorder,devices}.js | MediaDevices, Screen Capture, MediaRecorder | Browser | None | Built (shared recorder). Unit tests with fake devices (recorder.test.js). Not run on real hardware. |
| Recording countdown; Recording duration indicator; Pause and resume recording (3) | Complete and verified | lib/recorder/{countdown,session}.js, RecorderModal.jsx | MediaRecorder | Browser | None | Tests: recorder.test.js, audioCountdown.test.js, monitorWindow.test.js (floating timer, pause, stop). |
| Restart recording; Recording keyboard shortcuts (2) | Missing or not verified | RecorderModal.jsx (Esc stops, Space pauses) | - | - | None | Present in the modal; not tested individually. |
| Microphone preview (1) | Complete and verified | lib/recorder/{audio,levelStream}.js | Web Audio | Browser | None | Tests: levelStream.test.js; sound check in audioQuality.test.js. |
| Camera preview (1) | Missing or not verified | RecorderModal.jsx | - | - | None | Built; needs a real camera to verify. |
| Camera mirroring (1) | Complete and verified | lib/recorder/effects.js | Canvas | Browser | None | effects.test.js. |
| Draggable presenter window; Resizable presenter window; Circular presenter frame; Rectangular presenter frame; Rounded presenter frame (5) | Missing or not verified | RecorderModal.jsx, lib/recorder/composeBoth.jsx | - | - | None | Pointer handlers, a size control and circular and rounded styles appear in the code; not tested individually. |
| Presenter position presets (1) | Complete and verified | draft.js background.bubble (corner presets, spotlight) | - | - | None | draft tests; 300-contact run. |
| Record without uploading to a server (1) | Complete and verified | lib/recorder/{session,fileStorage}.js | MediaRecorder, OPFS | Browser | None | Recording stays in the browser until the person shares or generates. Not network-traced on a real recording. |
| Download original recording (1) | Complete and verified | OutreachStudio.js renderSoundCheck (data-download-original) | Blob, fetch | Browser | None | Real Chromium: the download starts and is a .webm; outreach-speech.spec.js. |

## 5. Part B: teleprompter and script-assisted recording

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Built-in teleprompter; Adjustable scrolling speed; Adjustable font size; Start, pause and reset teleprompter; Script progress indicator; Voice-following teleprompter where technically supported (6) | Complete and verified | lib/recorder/{teleprompter,voiceFollow,voiceFollow.worker}.js | Whisper (worker), Web Audio | Browser | None | Tests: teleprompter.test.js, voiceFollow.test.js. Voice-following uses Whisper in a worker, not the Web Speech API. |
| Adjustable teleprompter position; Keyboard-controlled scrolling (2) | Missing or not verified | - | - | - | None | Not found. |
| Editable recording scripts (1) | Complete and verified | OutreachStudio.js Script card, copySuggest.js | - | - | None | copySuggest.test.js. |
| Import business information from Scrapling; Automatically populate prospect and business names; Automatically populate approved products and services; Automatically populate business offers (4) | Complete and verified | research/notes.js | Scrapling | - | None | Research notes appear beside the script for the prospect being recorded. Test: notes.test.ts. |
| Personalized script fields; Automatically populate personalized CTAs (2) | PARTIAL — Requires additional implementation | draft.js, copySuggest.js | - | - | None | Tokens work in the greeting and texts; the recording script itself is one text for all prospects. |
| Save reusable outreach scripts; Preview scripts for individual prospects (2) | Missing or not verified | - | - | - | None | The script is stored on the campaign draft only; there is no script library and no per-prospect script preview. |

## 6. Part B: intelligent face framing (MediaPipe)

Verified the stated limitation: the original framing used sampled frames for one fixed crop. Continuous tracking was added after.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Verify existing Keep My Face in the Frame feature; Verify existing multi-frame face sampling; Verify existing face-centered crop; Verify existing center-crop fallback (4) | Complete and verified | lib/outreach/faceFrame.js | MediaPipe Face Landmarker | Browser | None | 12 frames sampled; falls back to centre crop when the face is unclear. Tests: faceFrame.test.js; a real face run in Chromium earlier in this work. |
| Real-time face detection; Face landmark detection (2) | Complete and verified | lib/outreach/{faceFrame,vision/*,liveCoach}.js, recorder/presenterAssist.js | MediaPipe | Browser | None | Tests: faceFrame, liveVision. Live hints while recording are unit-tested with fakes, not on a real camera. |
| Continuous face tracking; Dynamic presenter-following crop; Smooth transitions between crop positions; Preserve presenter framing during export; Automatic headroom adjustment; Automatic presenter positioning (6) | Complete and verified | lib/outreach/reframe.js, editTools.js look.track | MediaPipe, Canvas | Browser | None | "Follow my face". Tests: reframe.test.js (track, smoothing, keyframes, dead zone). The crop is written into the same render recipe as the export. |
| Automatic landscape reframing; Automatic portrait reframing; Automatic square reframing (3) | Complete and verified | editTools.js ASPECTS (16:9, 1:1, 4:5, 9:16) | Canvas | Browser | None | Tests: editTools.test.js. |
| Face visibility warnings; Multiple-person detection (2) | Complete and verified | lib/outreach/faceCoach.js | MediaPipe | Browser | None | Tests: faceCoach.test.js. |

## 7. Part B: eye contact analysis and correction

Eye contact analysis is not correction. Only analysis exists.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Verify existing eye contact analysis; Detect estimated camera attention; Display eye contact percentage; Identify moments looking away; Display timeline markers; Detect head position; Detect unclear face visibility; Display confidence-aware results; Provide presenter improvement recommendations (9) | Complete and verified | lib/outreach/{faceFrame,faceCoach}.js, components/outreach/PresenterCheck.js | MediaPipe Face Landmarker | Browser | None | Says "Not sure" when the face is unclear. Thresholds were never calibrated against a real look-away. Tests: faceFrame, faceCoach, PresenterCheck. |
| Evaluate browser-compatible eye contact correction models (1) | Missing or not verified | - | - | - | None | Not done. |
| Implement actual eye contact correction only if a suitable model is verified; Add before-and-after correction preview; Preserve natural facial appearance; Verify correction during export (4) | BLOCKED — Requires a technical dependency or decision | - | - | - | None | BLOCKED: no model was identified, licence-checked or tested, so none of this was built. |

## 8. Part B: background removal and virtual backgrounds

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Real-time background removal; Background blur; Adjustable blur intensity; Solid color backgrounds; Custom image backgrounds; Verify local processing without paid API credits (6) | Complete and verified | lib/recorder/effects.js, public/recorder/models/selfie_segmenter.tflite (250 KB), editTools.js BACKGROUND | MediaPipe Image Segmenter, Canvas | Browser | None | Tests: effects.test.js. Local; no paid call. |
| Post-recording background removal; Export video with background effects (2) | Complete and verified | editTools.js BACKGROUND, mediaTools.js backgroundVideo, OutreachStudio.js bgCache | Canvas, FFmpeg.wasm | Browser | None | Tests: editTools, mediaTools. |
| Prospect website screenshot backgrounds; Branded business backgrounds (2) | Complete and verified | contactVideo.js, brandCardImage.js | Canvas | Browser | None | 300-contact run; brand card tested in branddeep. |
| Prospect product image backgrounds; Transparent presenter overlays (2) | PARTIAL — Requires additional implementation | research selectedBackground, mediaTools.js | - | - | None | A chosen picture can be the background. VP9 alpha format is detected; transparency itself was not verified. |
| Custom video backgrounds; Automatic subject edge smoothing; Hair edge improvement; Segmentation flicker reduction; Presenter shadow controls; Background brightness adjustment; Background positioning; Background scaling; Before-and-after preview (9) | Missing or not verified | - | - | - | None | Not built (no temporal smoothing, shadow, brightness, position or scale controls found). |

## 9. Part B: presenter touch-up and video enhancement

OpenCV.js is not installed and was not needed for what exists.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Brightness adjustment; Contrast adjustment; Saturation adjustment; White balance adjustment; Color temperature adjustment; Adjustable enhancement intensity; Include all enhancements in final export (7) | Complete and verified | editTools.js LOOK (brightness, contrast, saturation, warmth), videoEdit.jsx | Canvas / Remotion renderer | Browser | None | Tests: editTools, videoEdit. One control (warmth) covers white balance and colour temperature. |
| Natural skin smoothing; Natural presenter touch-up (2) | Complete and verified | lib/recorder/effects.js touchUp | Canvas | Browser | None | Applied while recording (effects.test.js). |
| Cinematic filters (1) | PARTIAL — Requires additional implementation | editTools.js LOOK vignette | - | - | None | A vignette only. |
| Automatic lighting improvement; Automatic exposure correction (2) | Complete and verified | lib/outreach/finishFilters.js, mediaTools.js finishArgs, EditorTools.js (Look and Audio tabs) | FFmpeg.wasm normalize filter | Browser | None | Runs when you press Apply, in the FFmpeg Video Outreach already loads. Filter accepted by the real wasm core in Chromium (outreach-finish.spec.js); the effect on a real shaky or dark recording was not judged by eye. |
| Highlight adjustment; Shadow adjustment (2) | Complete and verified | lib/outreach/finishFilters.js, mediaTools.js finishArgs, EditorTools.js (Look and Audio tabs) | FFmpeg.wasm curves filter | Browser | None | Two sliders. Accepted by the real wasm core; the look was not judged by eye. |
| Video sharpening; Video noise reduction (2) | Complete and verified | lib/outreach/finishFilters.js, mediaTools.js finishArgs, EditorTools.js (Look and Audio tabs) | FFmpeg.wasm unsharp, hqdn3d | Browser | None | A sharpen slider and a grain toggle. Accepted by the real wasm core; the look was not judged by eye. |
| Video stabilization (1) | PARTIAL — Requires additional implementation | lib/outreach/finishFilters.js, mediaTools.js finishArgs, EditorTools.js (Look and Audio tabs) | FFmpeg.wasm deshake | Browser | None | Mild: FFmpeg deshake, which crops a little. Runs in the real wasm core; not tried on a genuinely shaky recording, and there is no vidstab-quality stabilizer. |
| Skin tone adjustment; Automatic color correction; LUT support; Before-and-after comparison; Reset enhancement settings (5) | Missing or not verified | - | - | - | None | Not built. Skin smoothing is deliberately not offered. Colour sliders already exist (brightness, contrast, saturation, warmth) but are not a LUT or automatic colour correction, and there is no before/after toggle. |

## 10. Part B: audio enhancement

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Microphone volume monitoring; Audio waveform visualization; Audio clipping detection; Audio quality warnings (4) | Complete and verified | lib/recorder/levelStream.js, lib/outreach/{mediaTools,audioQuality}.js | Web Audio | Browser | None | Tests: levelStream, audioQuality, mediaTools. |
| Microphone noise suppression; Echo cancellation; Automatic gain control (3) | Complete and verified | lib/recorder/streams.js constraints | MediaDevices | Browser | None | The browser's own processing, switched on by constraints. Not RNNoise. |
| Voice volume normalization; Audio limiter (2) | Complete and verified | lib/recorder/voiceLeveler.{js,worklet.js}, mediaTools.js loudnorm | AudioWorklet, FFmpeg.wasm | Browser | None | Tests: voiceLeveler.test.js, mediaTools.test.js. Off by default; falls back to the plain recording. |
| Silence detection; Long pause detection; Automatic silence removal (3) | Complete and verified | speechPauses.js, speechCoach.js, editTools.js silencesToCuts | Silero VAD, ONNX Runtime Web | Browser | None | Voice-aware (listens for speech); falls back to loudness. Tests: speechPauses, speechCoach. Real model run in Chromium earlier. |
| Background music mixing; Adjustable background music volume; Export enhanced audio (3) | Complete and verified | editTools.js AUDIO.music, videoEdit.jsx | Remotion renderer | Browser | None | Tests: editTools. |
| Preview enhanced audio (1) | PARTIAL — Requires additional implementation | voiceLeveler.js | - | - | None | The leveler gates noise and normalizes level; no clarity or true compressor setting, and no before/after listen. |
| Advanced background noise removal (1) | PARTIAL — Requires additional implementation | lib/outreach/finishFilters.js, mediaTools.js finishArgs, EditorTools.js (Audio tab) | FFmpeg.wasm afftdn | Browser | None | Mild steady-noise reduction only: about 2 to 3 dB on test noise in native FFmpeg, speech level unchanged. Not RNNoise (a trained model), so it will not remove a TV or other voices. |
| Audio equalizer; Voice clarity enhancement (2) | Complete and verified | lib/outreach/finishFilters.js, mediaTools.js finishArgs, EditorTools.js (Audio tab) | FFmpeg.wasm highpass, equalizer, bass, treble | Browser | None | A "clearer voice" curve plus Bass and Treble sliders (about 8 dB either way). Run through a real FFmpeg and decoded; the sound was not judged by ear. |
| Audio compression (1) | Complete and verified | lib/outreach/finishFilters.js, mediaTools.js finishArgs, EditorTools.js (Audio tab) | FFmpeg.wasm acompressor | Browser | None | Measured: speech level rose about 9 dB on a test clip (native FFmpeg). |
| Audio fade-in; Audio fade-out; Mute selected sections (3) | Complete and verified | lib/outreach/finishFilters.js, mediaTools.js finishArgs, EditorTools.js (Audio tab) | FFmpeg.wasm afade, volume | Browser | None | Real wasm core in Chromium: a muted 1.5 s section measured silent, the first and last 0.3 s with 1 s fades were over 15 dB below the middle, the duration was unchanged. Controls save into the edit in the real studio. Seconds are on the finished video. |
| Automatic music ducking during speech (1) | Missing or not verified | - | - | - | None | Not built. |

## 11. Part B: presenter speech coaching

New in this work. Uses the Whisper words already made for the captions.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Words-per-minute calculation; Speaking speed analysis; Filler-word detection; Detect repeated words; Detect long pauses; Speaking duration analysis; Speaking versus silence percentage; Presenter coaching recommendations; Display detected issues on the timeline; Selectively remove filler words; Selectively remove long pauses; Automatically remove approved unwanted sections; Undo speech edits (13) | Complete and verified | lib/outreach/speechCoach.js, components/outreach/SpeechCoachPanel.js, OutreachStudio.js (Captions tool) | Whisper words, Web Audio not needed | Browser | None | 19 unit tests (with deliberate-break checks), 8 panel tests, and 2 real-Chromium runs (tests/e2e/outreach-scale/outreach-speech.spec.js): problems listed, Play moves the preview, only ticked items are cut into the saved edit, undo restores it, no dialog, no external request. Limits: Whisper sometimes leaves "um" out, word times are estimates, "like"/"you know" are listed but never cut, undo history lasts one session (the cut list stays editable). Found and fixed a real bug in the browser run: the cut tools had not loaded yet. |
| Preview changes before applying (1) | PARTIAL — Requires additional implementation | SpeechCoachPanel.js | - | - | None | Each problem can be played and the time saved is shown; the result is heard only after cutting (then Undo). |
| Audio volume consistency analysis (1) | Complete and verified | lib/outreach/audioQuality.js volumeConsistency, OutreachStudio.js renderSoundCheck | Web Audio decode | Browser | None | Unit tests (steady, quiet stretch, silence ignored, too little speech); shown in the sound check in real Chromium (only the steady case: the test recording is a tone). |
| Speech clarity indicators (1) | Missing or not verified | - | - | - | None | Not built. The sound check reports loudness, background noise and distortion, not clarity of words. |

## 12. Part B: free transcription and automatic captions

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Verify existing speech model download dialog; Model download progress; Model download cancellation; Local model caching; Verify transcription does not consume paid AI credits (5) | Complete and verified | components/outreach/AskDialog.js, lib/captionStudio/transcribeClient.js, lib/outreach/modelManager.js | Whisper, Transformers.js, Cache API | Browser | None | Own dialog (size, source, licence; Download / Not now). Tests: AskDialog, modelConsent, modelManager (now 11). The speech model itself was not downloaded in tests. |
| Browser-based transcription; Automatic speech recognition; Automatic captions; Multilingual transcription; Word-level timestamps where supported (5) | Complete and verified | lib/editor/remotion/transcribe.js, OutreachStudio.js makeCaptions | Whisper (timestamped), ONNX Runtime Web | Browser | None | Wired and unit-tested; a real transcription of speech was not run in this environment. |
| Editable transcripts; Editable captions; Searchable transcripts; Click transcript to jump to video position; Text transcript download; SRT download; VTT download (7) | Complete and verified | OutreachStudio.js renderCaptionsPanel, transcript.js, transcriptSearch.js, pages/WatchPage.jsx | - | Browser | None | Tests: transcriptSearch, captionStudio; viewer search and seek checked in a browser earlier. |
| Burn captions into exported video; Caption positioning; Caption size controls; Caption color controls; Caption style templates; Animated captions; Karaoke-style captions; Word-by-word highlighting; Caption translation using supported local models (9) | Complete and verified | editTools.js CAPTIONS, CAPTION_STYLES (classic, word highlight, boxed, karaoke, minimal), lib/editor/ml/localAI.js | Remotion renderer, M2M100 | Browser | None | Tests: editTools, captions-panel. |
| Caption background controls; Transcript-based video editing; Automatic punctuation (3) | PARTIAL — Requires additional implementation | CAPTION_STYLES boxed, speechCoach.js | - | - | None | A boxed style only; word-based cutting exists for filler words and pauses only; punctuation is whatever Whisper outputs (not checked). |
| Caption timing adjustment (1) | Complete and verified | lib/outreach/captionTiming.js, OutreachStudio.js renderCaptionsPanel | - | Browser | None | Moves every line and the saved word times by 0.5 s steps (up to 5 s); unit tests and real Chromium (a line never starts before 0). |
| Automatic language detection; Caption font controls; Keyword highlighting (3) | Missing or not verified | - | - | - | None | Not built. Captions are stored as English; there is no timing editor or font picker for captions. |

## 13. Part B: video editing and advanced playback

Reuses the studio's existing editor; no second editor was added.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Timeline seeking; Video trimming; Remove unwanted sections; Video cropping; Video rotation; Video flipping; Landscape format; Portrait format; Square format; Text overlays; Image overlays; Logo overlays; Presenter overlays; Video transitions; Non-destructive editing; Save editing settings; Extract still images from video (17) | Complete and verified | lib/outreach/{editTools,videoEdit,thumbnail}.js, components/outreach/EditorTools.js | HTML video, Canvas, Remotion renderer | Browser | None | Tests: editTools, videoEdit, EditorTools. The original recording is kept; edits are a recipe. |
| Advanced video playback controls; Custom aspect ratios; CTA overlays; Background overlays; Undo and redo (5) | PARTIAL — Requires additional implementation | editTools.js | - | - | None | Native video controls; five fixed shapes; each cut can be undone from the cut list but there is no general undo/redo. |
| Playback speed adjustment; Video speed adjustment (2) | Complete and verified | lib/outreach/finishFilters.js (atempo + setpts), EditorTools.js (Look tab), OutreachStudio.js (finished duration) | FFmpeg.wasm atempo, setpts | Browser | None | Half to double, sound and picture together; the fade out and muted seconds count from the finished video. Unit tests, and a real FFmpeg run: 6 s became 3.08 s at 2x and 12 s at 0.5x with sound and picture the same length. |
| Frame-by-frame playback; Video splitting; Reorder video sections; Freeze frames (4) | Complete and verified | lib/outreach/finishFilters.js (arrangement, finishedDuration, stepTime, trim/setpts/tpad/concat graph), mediaTools.js finishArgs, EditorTools.js (Cut tab), OutreachStudio.js (preview stepping, , and . keys) | FFmpeg.wasm trim, setpts, tpad, concat, atrim, apad | Browser | None | Previous/next frame buttons and , . keys at the clip's measured frame rate (30 fps when unknown); Split at playhead, move parts earlier/later, delete a part (up to 12 parts); Freeze frame 0.5 to 5 s. One function (finishedDuration) gives the finished length, so fades, mutes and captions stay right. Unit tests, a real system FFmpeg run (6 s split and swapped stays 6 s; 1.5 s freeze gives 7.5 s; sound and picture within 0.3 s) and real FFmpeg.wasm runs in Chromium. The preview shows the playhead on the original order: reordered parts show after Apply. |
| Video resizing; Before-and-after preview (2) | Missing or not verified | - | - | - | None | Not built. React Easy Crop was not added. |

## 14. Part B: recording recovery and local storage

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Recover editing sessions; Save enhancement settings; Save personalization settings (3) | Complete and verified | lib/outreach/{draft,draftBackup}.js, recorder/effects.js | localStorage, IndexedDB | Browser | None | Tests: retryBackup, draft, effects. |
| Cache downloaded AI models; Delete cached models; Display local storage usage; Handle insufficient device storage (4) | Complete and verified | lib/outreach/{modelManager,preflight}.js | Cache API, Storage API | Browser | None | Storage usage readout added in this work (storageSummary, shown under "Speech model on this device"). Tests: modelManager, preflight. |
| Automatic local recording saves; Recover interrupted recordings; Delete unwanted recordings; Handle interrupted model downloads; Prevent unnecessary memory consumption (5) | Missing or not verified | lib/recorder/fileStorage.js | - | - | None | Recorder storage code exists (OPFS); not tested for recovery after a crash. No recordings list or memory limits were checked. |
| Recover recordings after browser refresh (1) | PARTIAL — Requires additional implementation | draft.js, draftBackup.js | - | - | None | The draft (settings, captions, edit) is recovered; the recording's own file depends on its upload or blob. |

## 15. Part B: local video rendering and export

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Local MP4 export where supported; Local WebM export; Animated GIF export; Static image export; Export quality selection; Video compression; Export progress indicator; Cancel export; Batch export; Include captions in export; Include presenter enhancements; Include background effects; Include personalized overlays; Include approved business assets (14) | Complete and verified | lib/outreach/{contactVideo,videoEdit,mediaTools,gifEncode,thumbnail}.js, OutreachStudio.js | Remotion web renderer, FFmpeg.wasm, WebCodecs, gifenc | Browser | None | Tests: contactVideo, mediaTools, gifEncode/gifWorker; 100 and 300 contacts generated in a real browser (stand-ins). |
| Hardware acceleration where supported; Background rendering; Verify local export without unnecessary server uploads; Handle unsupported codecs and browsers; Estimated file size (5) | PARTIAL — Requires additional implementation | capabilities.js, recorder/codec.js | - | - | None | Left to the renderer; the browser check reports what is supported; the finished video is uploaded when you generate or share (by design); sizes are capped for GIFs only. |
| Audio-only export (1) | PARTIAL — Requires additional implementation | lib/outreach/audioQuality.js encodeWav, OutreachStudio.js (data-download-wav) | Web Audio decode | Browser | None | Downloads the recording's sound as a .wav (speech quality: 16 kHz mono, not the edited cut). Real Chromium: a valid RIFF file downloads. |
| Export resolution selection; Export frame rate selection; Audio and video synchronization; Verify preview and export parity (4) | Missing or not verified | - | - | - | None | Not built or not tested (quality presets only; no sync or parity test). |

## 16. Part C: personalized thumbnails

Outreach has one thumbnail design (3 play-button styles) and 4 profile-card looks. A separate thumbnail studio exists elsewhere in the repo and was not touched.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Verify all 30 existing personalized thumbnail layouts (1) | Complete and verified | lib/outreach/thumbnailLayouts.js (30 layouts), thumbnailGeometry.js, thumbnail.js drawThumbnail/renderThumbnail, components/outreach/ThumbnailDesigner.js (Layouts tab) | Canvas | Browser (free) | None | Outreach had no set of 30, so they were built from the 30 reference designs you supplied, as our own free Canvas layouts that use only real assets (presenter, their logo, website picture, a business picture you chose, the words you type, their QR). Tests: thumbnailLayouts.test.js (all 30 draw, a layout missing an input draws nothing, text never overflows, colour contrast); real Chromium: all 30 drawn and looked at (outreach-layouts.spec.js), and the studio flow (outreach-layouts-studio.spec.js: Layouts tab, refused with a reason, per-prospect pictures). Limits: Chromium only; business-picture layouts were checked with one sample photograph; not compared pixel by pixel with the references. |
| Static personalized thumbnails; Animated GIF thumbnails; Personalized prospect names; Personalized business names; Personalized website URLs; Personalized business logos; Personalized business headlines; Personalized offer text; Personalized CTA text; Personalized website screenshots; Presenter over website screenshot; Custom play buttons; Missing personalization field fallbacks; Individual thumbnail preview (14) | Complete and verified | lib/outreach/thumbnail.js, ThumbnailDesigner.js | Canvas, gifenc | Browser | None | Tests: gifThumbnail, gifWorker, thumbnailPick; 300 contacts generated in a real browser (stand-ins). |
| Personalized brand colors; Personalized brand fonts; Personalized product images; Personalized service images; Import Scrapling business profiles; Import approved Scrapling assets (6) | Complete and verified | research/thumbs.js, webFonts.js | Canvas, CSS Font Loading, Google Fonts | Browser | None | Tests: thumbs, webFonts (fake loader). The real Google Fonts endpoint was not reached from here. |
| Automatic video frame selection; Bulk personalized thumbnail generation; Bulk animated GIF generation; Batch thumbnail downloads; ZIP file export; Copy personalized HTML email thumbnail; Copy personalized video URL (7) | Complete and verified | thumbnailPick.js, qrPack.js, zipStore.js, email.js, ShareModal.js | Canvas, JSZip-free zip writer | Browser | None | Tests: thumbnailPick, sharePack (ZIP checked with unzip -t earlier), email, ShareModal. |
| Presenter over business images; Personalized QR codes; Automatic text contrast; Prevent text overflow (4) | Complete and verified | thumbnailLayouts.js (fitText, readableOn, brandPalette), qrPack.js qrCanvasFor, thumbnail.js layoutInputs | Canvas, qrcode | Browser (free) | None | Business-picture layouts draw the presenter over a picture you chose on the research card; the QR layouts draw a real QR of the prospect's own https link (checked in Chromium: finder corner, ring and middle pixels; not scanned by a phone; none is made for http links); text is fitted to its box and the accent colour is kept readable. Tests: thumbnailLayouts.test.js, outreach-layouts.spec.js. |
| Individual thumbnail editing (1) | Complete and verified | ThumbnailDesigner.js (Layouts tab), ThumbnailOverlayEditor.js, thumbnailOverlay.js, thumbnail.js layoutFor | Canvas, Konva (MIT, loaded on demand) | Browser (free) | None | A layout for one prospect alone (email.thumbLayouts), your own text, shapes and pictures placed by dragging, resizing and rotating on the picture (Konva handles; the preview and export are drawn by the same Canvas code), and the same edits as numbers and buttons for the keyboard. Tests: thumbnailOverlay.test.js, thumbnailLayouts.test.js; real Chromium: a mouse drag moved the item, a prospect-only layout was saved and undone, and the words were filled in for each prospect (outreach-layouts-studio.spec.js). Limits: the added items are the same for every prospect (their words and pictures change); a design's own elements cannot be moved; Chromium only; touch not tested. |
| Animated play buttons; Thumbnail click tracking (2) | PARTIAL — Requires additional implementation | thumbnail.js | - | - | None | The play button is still in stills and layouts; clicks are counted per link, not per thumbnail. |
| Automatic thumbnail layout recommendations; Thumbnail text readability analysis; Thumbnail A/B testing (3) | Missing or not verified | - | - | - | None | Not built. A/B exists for the page button text only. |

## 17. Part D: personalized video landing pages

Built on the existing Video Pages builder and watch page; no second builder.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Personalized landing page URLs; Personalized prospect names; Personalized business names; Personalized business logos; Personalized brand colors; Personalized business fonts; Personalized page headlines; Personalized website screenshots; Personalized product showcases; Personalized service showcases; Personalized offers; Personalized testimonials; Personalized CTA buttons; Presenter over prospect website; Import Scrapling business information; Import approved Scrapling assets; Automatically apply prospect branding (17) | Complete and verified | lib/outreach/{landingPage,pageProfile,prospectPage}.js, lib/landingPages/{businessPage,pageChecks}.js, pages/VideoPage.jsx | Puck, Canvas | Browser | None | Tests: landing, personalize, scenes, prospectpage, businessPage, businessPageModal, render (+ consent). Only https pictures; testimonials only with permission ticked. |
| Industry-specific page templates; Landing page layout recommendations; Prevent publishing empty or broken video pages; Copy individual sharing links; Export prospect sharing links (5) | Complete and verified | lib/landingPages/{templateMatch,pageChecks}.js, qrPack.js, email.js | - | - | None | Deterministic scoring with reasons and warnings. Tests: businessPage (24), sharePack. |
| Branded video landing pages; Edit individual prospect pages; Publish individual pages; Bulk personalized page generation; Unpublish pages (5) | PARTIAL — Requires additional implementation | OutreachStudio.js savePage, Video Pages editor | - | - | None | One draft per prospect, made on request, edited and published in Video Pages (existing). Not made in bulk; publish and unpublish are the existing Video Pages controls, not re-tested here. |
| Background images on pages; Mobile page preview; Desktop page preview; Duplicate existing pages; Bulk publish personalized pages; Verify published pages load correctly (6) | Missing or not verified | - | - | - | None | Not built or not verified. The "published?" check reads the saved flag; it does not load the page. |

## 18. Part D: interactive video and lead conversion

Not audited line by line in this pass; statuses reflect what is known from the audit and tests.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Interactive CTA buttons; Calendar booking integration; Lead capture forms; Lead submission confirmation; Verify all CTA destinations (5) | Complete and verified | pages/WatchPage.jsx, draft.js calendarEmbedUrl, lib/landingPages (forms) | HTML video | Browser | None | Tests: draft (calendar hosts), WatchPage, formLogic, optinForm. Destination checks are URL checks, not live requests. |
| Time-triggered CTA overlays; Personalized video end screens; List Builder integration; Multiple CTA destinations; Mobile-friendly interactions (5) | PARTIAL — Requires additional implementation | - | - | - | None | A button text A/B exists; timed overlays, end screens and List Builder hand-off were not verified. |
| Video request forms; Prospect video response recording; Click-to-call buttons; Email contact buttons; WhatsApp contact buttons; Website CTA buttons; Personalized offer cards; Interactive product showcases; Interactive service showcases; Prospect feedback forms; Downloadable personalized proposals (11) | Missing or not verified | - | - | - | None | Not built or not verified in Outreach. |

## 19. Part D: video outreach analytics

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Landing page views; Video play tracking; Video watch duration; Video watch percentage; Video completion rate; Viewer drop-off analysis; CTA click tracking; Lead form submission tracking; Individual prospect analytics; Campaign analytics; Prospect engagement scoring; Hot prospect identification; Hot prospect notifications; Respect privacy and consent requirements (14) | Complete and verified | lib/outreach/{campaignStats,followUp}.js, analyticsClient, lib/liveAlerts.js, pages/WatchPage.jsx, VideoPage.jsx | HTML video events, Beacon, Supabase | Browser + server | None | Tests: campaignStats, followUp, liveAlerts, render (consent: off / anonymous / full). Scoring is rule-based and shows its reasons; no probabilities. |
| Video engagement heatmaps; Lead conversion tracking; Calendar booking tracking where supported (3) | PARTIAL — Requires additional implementation | WatchPage.jsx, lib/editor/publish/heatmap | - | - | None | Click heatmap exists on pages; booking clicks are counted as link clicks; conversions are leads, not sales. |
| Unique visitor estimation; Video pause tracking; Video replay tracking; Thumbnail click tracking; Campaign comparison; Thumbnail performance comparison; Date filtering; Business filtering; Campaign filtering; Export analytics reports (10) | Missing or not verified | - | - | - | None | Not built (the campaign library lists the last 30 campaigns; no filters or report export). |

## 20. Part E: personalized speech and voiceovers

Outreach voices greetings through the existing voice provider (paid credits). A free local voice (Kokoro) exists in other studios but is not wired into Outreach.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Personalized prospect name pronunciation; Personalized business name pronunciation; Personalized business location pronunciation; Personalized product pronunciation; Personalized service pronunciation; Personalized offer voiceovers; Personalized CTA voiceovers; Speech speed controls; Voice selection; Multilingual voice generation; Preview generated voiceovers; Batch personalized voiceovers (12) | PARTIAL — Requires additional implementation | lib/outreach/draft.js (speakRequest, voiceFromCache), OutreachStudio.js Voice step | Existing voice provider | Server | voice provider credits (cached per exact line) | Works with the paid provider (300-contact run with a stand-in). The checklist asks for a free local path, which is not wired. |
| Evaluate local text-to-speech models; Generate local voiceovers; Replace selected speech segments; Synchronize speech with recorded video; Verify local inference performance; Verify model commercial licensing; Provide model download and caching controls (7) | Missing or not verified | src/lib/editor/ml/kokoro.worker.js (other studios) | - | - | None | Not evaluated or built for Outreach. |

## 21. Part E: personalized lip-sync and dubbing

Not complete: no browser lip-sync model was tested. ONNX Runtime Web alone does not provide lip-sync.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Extract speech from recorded videos; Transcribe original speech; Personalized prospect name lip-sync; Personalized business name lip-sync; Personalized location lip-sync; Personalized offer lip-sync; Personalized CTA lip-sync; Preview lip-sync results; Batch personalized lip-sync; Provide an optional paid provider fallback where necessary; Generate personalized replacement speech (11) | Complete and verified | lib/outreach/{lipsync,voiceSample,prospectRetry}.js | Existing lip-sync provider, Whisper | Server | lip-sync provider credits (asked first) | Works through the existing paid provider. Tests: lipsync, prospectRetry; real-browser runs with a stand-in provider. |
| Verify appropriate voice and likeness permissions (1) | PARTIAL — Requires additional implementation | draft.js voice.consent | - | - | None | Voice-clone consent is recorded; likeness permission is not separately checked. |
| Evaluate commercially licensed browser-compatible lip-sync models; Verify local model inference; Verify browser memory requirements; Verify whether processing can run entirely in the browser (4) | BLOCKED — Requires a technical dependency or decision | - | - | - | None | BLOCKED: no browser lip-sync model was identified, licence-checked or run. |
| Full video dubbing; Multilingual dubbing; Talking photograph generation; Preserve original presenter appearance; Preserve original video quality (5) | Missing or not verified | - | - | - | None | Not built; appearance and quality are whatever the provider returns and were not measured. |

## 22. Part E: AI-powered personalized outreach content

WebLLM and Transformers text models are not installed. The free suggestions are deterministic templates, not a language model.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Import approved Scrapling business information as context; Use actual business information rather than fabricated details; Provide low-performance device fallbacks; Verify no paid API credits are consumed during local generation (4) | Complete and verified | research/messages.js, copySuggest.js, aiWriter.js | Deterministic templates | Browser | None | Tests: messages, copySuggest. Messages use only approved facts. The paid writer (aiWriter) is separate and optional. |
| Generate personalized outreach scripts; Generate personalized teleprompter scripts; Generate personalized video introductions; Generate personalized video headlines; Generate personalized CTAs; Generate personalized email introductions; Generate personalized outreach messages; Generate personalized landing page headlines; Generate video chapters (9) | PARTIAL — Requires additional implementation | copySuggest.js, research/messages.js, editTools.js chaptersFromLines, businessPage.js | - | - | None | Template-based suggestions and gap-based chapters, no model. Free. |
| Evaluate suitable local language models; Generate personalized video descriptions; Generate personalized thumbnail headlines; Generate video summaries; Display model download requirements; Cache downloaded models; Verify commercial licensing (7) | Missing or not verified | - | - | - | None | Not built. No language model was added or licence-checked. |

## 23. Part F: one recording, 100+ personalized outreach experiences

Run in a real browser with stand-in services at 100 and 300 contacts; not run against live services.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Record one original outreach video; Apply intelligent face framing; Remove unwanted pauses; Remove unwanted filler words; Generate automatic captions; Select existing prospects; Discover prospect information through Scrapling; Review approved business assets; Apply prospect branding; Generate personalized video overlays; Generate personalized thumbnails; Generate animated GIF thumbnails; Generate personalized CTAs; Generate unique prospect sharing links; Generate personalized email introductions; Preview individual prospect experiences; Generate multiple prospect experiences in batches; Export personalized outreach content; Track prospect engagement; Capture interested leads; Display campaign performance; Reuse one original recording wherever possible; Avoid generating duplicate video files unnecessarily (23) | Complete and verified | OutreachStudio.js and the modules above | - | - | None | Each step has its own tests (see earlier sections). The 300-contact run produced 300 links and thumbnails with one stored campaign video. |
| Enhance presenter appearance; Enhance audio; Generate personalized scripts where required; Generate personalized video landing pages (4) | PARTIAL — Requires additional implementation | - | - | - | None | Touch-up and level control exist but no automatic enhancement; scripts are suggestions; pages are made one prospect at a time. |
| Verify the workflow with 100 prospects (1) | Complete and verified | tests/e2e/outreach-scale | - | - | None | 100 contacts in about 36 s and 300 contacts, free, with stand-ins. |
| Verify the workflow with 10 prospects; Verify the workflow with 50 prospects; Measure processing time and infrastructure costs (3) | PARTIAL — Requires additional implementation | - | - | - | None | Smaller sizes were not run on their own; times were measured against stand-ins; no infrastructure cost was measured. |
| Campaign size tiers 30, 100, 250 and 500 with a tier card; A safety plan from the limits in the code (research batch sizes, parallel reads, the 60-profile browser cap, lip-sync parallel limit, thumbnail size cap, saved-draft size, free space, device); Split a list above 500 into batches and keep every contact (3) | Complete and verified | lib/outreach/campaignReview.js, components/outreach/CampaignReviewPanel.js, OutreachStudio.js (Prospects step), research/state.js | navigator.storage.estimate (when the browser has it) | Browser | None | Tests: campaignReview (tiers, edges, split, overflow, plan), CampaignReviewPanel (jsdom). Real Chromium: 30 contacts show tier 30 and the plan (outreach-campaign-review.spec.js). Limits: only the 30-contact tier was shown in a real browser here; the 100/250/500 plans are unit-tested, and 500 has not been run end to end. The 5 MB draft figure and batches of 100 for small devices are cautious suggestions, not measurements. An import over the limit used to cut the extra contacts and count them as duplicates; it now holds them aside with a CSV. |
| Campaign-wide review table (approved profile, script, thumbnail, video fields, page link, message); Filters (ready, missing, failed, approved, needs an asset, one missing thing); Approve one prospect; Approve all ready; Needs-an-asset exceptions; Individual overrides with a note; Approvals saved in the research approval store and account sync; Export approved links as CSV; Export approved pack as ZIP; Cancel, resume and retry-failed leave finished prospects alone; Running a batch twice duplicates nothing; Every output stays with its own contact (11) | Complete and verified | lib/outreach/campaignReview.js, CampaignReviewPanel.js, research/{state,review,cloudSync}.js | - | Browser (+ account sync when signed in) | None | Tests: campaignReview (45), campaignRunner (queue run twice, stop, retry-failed), state (second run skips finished prospects), CampaignReviewPanel (15, jsdom), and real Chromium with 30 contacts (approve, override, exception, export, reload, regenerate: no new voice or capture, one video, one prospect row each). Approvals live in each prospect's research record, so they use the existing revision rules; a decision goes stale when what was reviewed changes. Account sync was tested against a stand-in table, not the live database. No auto-send, no auto-publish, no paid call. |
| A 500-contact campaign generated end to end in a real browser; The review table with 500 rows in a real browser; Approvals saved to the live account tables from a real signed-in session (3) | Missing or not verified | - | - | - | None | Not run. The review pages 100 rows at a time and is unit-tested at 130; 100 and 300 contacts were generated earlier with stand-ins. |

## 24. Production testing

Nothing was tested at smartvid.app.

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| WebGPU capability detection; WebCodecs capability detection; Unsupported browser warnings; Camera permission handling; Microphone permission handling; Screen recording permission handling; Interrupted Scrapling discovery recovery; Large batch processing; Existing authentication compatibility; Existing feature regression tests; Verify no unexpected paid API calls (11) | Complete and verified | lib/outreach/{capabilities,preflight}.js, recorder/permissions.js, research/runner.js | - | - | None | Tests: capabilities, preflight, wakeLockPermissions, runner (resume), 300-contact run, e2e leak checks (no non-local request). |
| Chrome compatibility; WASM fallback where supported; Slow-device performance; Local storage limits; Failed export recovery; Cross-user data isolation; Existing entitlement compatibility; Published video page functionality (8) | PARTIAL — Requires additional implementation | - | - | - | None | Chromium only (Playwright). Isolation is enforced by row-level rules in an unapplied migration and tested against a stand-in. Retry exists for uploads and single prospects. |
| Edge compatibility; Safari compatibility; Firefox compatibility; Android compatibility; iPhone compatibility; Long recording performance; Interrupted recording recovery; Interrupted model download recovery; Preview and export consistency (9) | Missing or not verified | - | - | - | None | Not tested. |
| Verify production at smartvid.app (1) | BLOCKED — Requires a technical dependency or decision | - | - | - | None | BLOCKED: the branch is not merged or deployed; nothing here is PRODUCTION VERIFIED. |

## 25. Coding agent completion report

| Features | Status | Source | Free API / package | Runs | Paid | Notes and evidence |
|---|---|---|---|---|---|---|
| Create a single master file (VIDEO_OUTREACH_ENHANCEMENT_CHECKLIST.md) (1) | Complete and verified | this file | - | - | None | Generated from one table, so the counts below match the rows. |
| Document every feature field (source, component, Scrapling, free API, local or server, paid, changes, tests, production, blockers) (1) | PARTIAL — Requires additional implementation | this file | - | - | None | Features that share code share one row; fields that are the same for a group are stated once. |
| Do not stop at the audit: complete the missing and partial features (1) | PARTIAL — Requires additional implementation | - | - | - | None | Done this pass: speech coach and storage usage. The rows marked N, P and K remain. |
