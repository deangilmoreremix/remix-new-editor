# VO-06 parity: Video Outreach recording, audio enhancement, editing and export (remix-new-editor)

## VO-10 status (checked against the GitHub API on 2026-12-29; this section supersedes any older "pending merge" or "not applied" wording lower in this file)

Evidence levels: **implemented** (code present), **merged** (GitHub reports `merged: true` on the base branch), **build-verified**, **unit-tested**, **browser-verified**, **production-verified**. Nothing in VO-10 is production-verified. "Live-checked (synthetic)" below means run against the shared Supabase project with synthetic tokens or a SQL-simulated owner, not with a signed-in Clerk session. For code PRs, the tests and builds are the ones recorded in each PR and in the sections below; this docs update did not re-run them.

| # | VO-10 requirement | Status | Evidence level |
| --- | --- | --- | --- |
| 1 | Migration `20261229154350` (`unify_video_replies`, file `supabase/migrations/20261229120000_unify_video_replies.sql`) | Applied once to the shared Supabase project `bzxohkrxcwodllketcpz` | merged (RNE 706); applied live; not production-verified |
| 2 | Edge function `video-response` | Deployed as version 3; `verify_jwt` false by design (visitors upload without signing in; owner paths authenticate through the database with `owns_landing_page`) | deployed; live-checked (synthetic); not production-verified |
| 3 | Security verification of the video-reply store | Done with synthetic tokens and a SQL-simulated owner: forged and non-owner tokens refused, bucket private, duplicate submissions idempotent, WebM and MP4 accepted, owner approve and reject worked. **Not done:** a real signed-in owner path, a failed-upload retry | live-checked (synthetic) only |
| 4 | Pull requests | RNE 702, 703, 704, 706, 707, 708, 709, 710 merged into `develop`; OHB 558 to 563 and 567 merged into `main`; OHB 569 open (see the ledger below) | merged |
| 5 | Studio defects | Fixed and merged (OHB 563, 561; RNE 707, 708, 709, 710). The approval-speed item was investigated and needs no fix (see the approval-speed section below) | merged; unit-tested and build-verified as recorded per PR; approval speed: investigated, no fix needed (unit-measured, jsdom); not browser-verified in production |
| 6 | Thumbnail parity (30 layouts) | **Not done.** OHB already has 30 template styles; RNE's layout engine needs `konva`, a new dependency that is not allowed. Undecided; recommendation: skip | not implemented |
| 7 | Production workflow on `go.smartvid.app` / `smartvid.app` | **Not run.** Blocked: the QA account signs in with an emailed code | not production-verified |

### VO-10 merge ledger after PR 694 (read from `gh api repos/<owner>/<repo>/pulls/<n>` on 2026-12-29; RNE base `develop`, OHB base `main`)

| Change | RNE PR | RNE merge commit on `develop` | OHB PR | OHB merge commit on `main` |
| --- | --- | --- | --- | --- |
| Freesound API terms finding, and Freesound gating | 702 | `dcdab3fed86ebab5b99f34b5929a518ba237457a` | 558 (terms finding and Scrapling worker deploy runbook); 567 (gate every Freesound path behind `FREESOUND_COMMERCIAL_ENABLED`) | `ac2440670cf15f7cf2eb14ef43f9db2aa2a7c037`; `d362d9ad8a6a8d1b6505191966823109bce56b96` |
| Face-model licence note (owner holds the licence) | 703 | `6791d54bae7ba6da29cdb483caac3278135d7f73` | 559 | `ae69bb640e28a3ee38ba5d43ac73a991b90c1f3a` |
| One research-approval store | 704 | `c04f329310eff6c0e33d211956ee3340409cf435` | 560 | `269aaa90e2a7214acfa7047c80579cb2dca406f2` |
| Visitor video replies in one private store | 706 | `31f7cb5dfa47a3ec9e25078cd5e03ca3d9cc7a49` | 562 | `e61aee183f7fd49c6f18af4a07a6662bcb1707dc` |
| Personal pages, approval and preview (slice C and the slice B hand-over) | 707 | `4255933e6e279ac6ea9572c798654f1f3e862cf0` | 561 (approved price on the personal page) | `2e5810e5bb2cf2dc99b48cf4d9839576fba53fa8` |
| Lead Finder follows the OpenStreetMap policies (slice D1) | 708 | `bfbf865867f58337527ccee4fca0969239d09405` | (544, earlier) | |
| Engagement report: "Not measured" (slice D2 follow-up) | 709 | `dd75366916209f69de44fa40e672d58c831f5384` | 569 is **open, not merged** (head `deedba22354d43f3b334510981116d6068dbabd4`) | none |
| Static page cover (the still thumbnail, not the animation) | 710 | `39e5ea7cdf81c67a52ea6617051ae63dad893916` | none recorded | |
| Studio gaps (retry-failed, link hold, and others) | (707, 708, 709, 710 cover the RNE side) | | 563 | `07ea0f7a55a6cf9640b8360d16b1852543c4b160` |

### VO-10 limitations and open items (stated plainly)

- **Leftover test files.** Three synthetic test uploads remain in the private bucket `page-video-responses`: `vo10testpageA01/883eeb919c5a4f46a3da141ddc963f00.webm`, `vo10testpageA01/b7a06659cb4c4469854944d02229a4e7.mp4` and `vo10testpageB01/2f978669914e4c6bba1814f1a50964ac.webm`. Storage SQL deletes are blocked, so the owner must delete them in the Supabase dashboard.
- **Paid lip-sync cost dialogs** are unit-tested with stand-ins only; no real paid call was made.
- **Freesound** stays disabled behind `FREESOUND_COMMERCIAL_ENABLED` until a written commercial agreement exists.
- **Face-model licence** is held by the owner (already recorded above).
- **Scrapling worker:** the live build is older than the source. Deploying it needs the owner's approval and `BEAM_DISCOVERY_URL`.
- **Real-face, real-device, Firefox, Safari and mobile checks** are carried to VO-11 and VO-12.
- **Thumbnail layout port** is not done (row 6 above).
- **Approval speed:** investigated, no fix needed (unit-measured, jsdom); no code was changed. One approval or typed research value runs `update()` in `ResearchPanel.js`, which saves the draft and rebuilds the whole step view, every prospect row included. Measured on RNE only (jsdom, the real studio on the Prospects step, `change` fired on one prospect's City field, `performance.now()` around the synchronous dispatch, 5 events per size, two runs): 24 to 50 ms at 30 prospects, 36 to 55 ms at 100, 96 to 110 ms at 300; the draft save alone was 0.05 to 0.4 ms. That is roughly 0.3 ms per prospect plus a fixed part, tens of milliseconds at 100 prospects, so the earlier 54 s against 272 s was most likely test-harness time. No fix: patching single rows in place would change the studio's render model and would save only a few tens of milliseconds. Not verified: OHB itself was inferred from identical code and not timed, jsdom is slower than a real browser, nothing above 300 prospects was measured, and the earlier 54 s and 272 s runs were not re-run.
- **Review coverage:** the Codex review never re-reviewed the final head of PR 707.
- **Sandbox test failures** (`PresenterAccessibility` axe stub, `discoveryModes`, `offerContactTask03a` phone stub, `serverBundleLoads` sparse checkout) were environment-related; they were not confirmed against a clean `develop`.
- **Offer end rule:** a bare date (for example `2026-12-31`) lasts through the end of that UTC day; a full timestamp ends at that instant. Offers saved earlier as midnight cannot be recovered.

**Status: merged.** remix-new-editor pull request 639 was merged into `develop` as `6e65b4096c86369826727e5ce89d760ecb3dbbbf` (head `d0ed39390`).
OpenHiggsBolt pull request 499 (the source of this port) was merged into `main` as `a91ec48ff2cb32119e327feb554fda59ec161bbf`.
Nothing in VO-06 is production-verified.
The merge ledger for VO-04 to VO-09, the limitations carried forward and the open owner decisions are in the section "Merge ledger VO-04 to VO-09 and open items" below.

Source of the work: OpenHiggsBolt branch `feat/vo-06-complete`, commit `eb3448048e9366a794915a1701d7717be4a02d8b`
(`VO-06: strength test uses the whole stage latency of the denoise worklet`). Every item was checked against this repository
first (path mapping `apps/video-outreach/src/` to `src/`); only what was missing or broken is ported. RNE keeps its own
architecture (journal in `src/lib/outreach/recordingRecovery.js`, `storageGuard.js`, `rnnoise*.js`, Transformers.js 4.3.1 untouched).

Evidence levels used below: **implemented** (code present), **unit** (vitest, jsdom/fakes), **build** (production build of the final tree),
**browser (synthetic)** (real Chromium against the real studio with Chromium's fake camera/microphone and ffmpeg-made clips; nothing
real was recorded) and **production = none**: nothing here was run in production. The browser run used the Vite dev server, not the
built `dist` (the build was run separately). Real hardware (a physical microphone, a screen share from a person, other browsers,
Safari/Firefox) was not exercised.

No new dependencies, tables, migrations, pricing or entitlement changes. No paid APIs, keys or server processing.

## Ported (was missing in RNE)

| Item | Where in RNE | Evidence |
| --- | --- | --- |
| One recording at a time across tabs (Web Lock `smartvideo-recording-session`, refused with a plain message; other studios without recovery are not held to it) | `acquireRecordingSession` in `src/lib/outreach/recordingRecovery.js`; taken in `RecorderModal.startRecording`, released in `stopAllStreams` | unit (`recordingSession.test.js`, `RecorderVo06.test.js`) |
| Only one window may recover or delete a given unfinished take | `claimRecovery` (library function) | unit; wired to the Videos-page Recover/Discard buttons (browser, synthetic) |
| Forced checkpoints when the page is hidden, frozen, closed or errors | `onCheckpointEvents`, `session.checkpoint()`, `startMediaRecorder().checkpoint` (`recorder.requestData()`); registered while a recovery take runs | unit |
| Microphone input gain -12..+12 dB with limiter, saved setting `micGain`, slider in Settings | `src/lib/recorder/gainStream.js`, `audio.js`, `RecorderModal.jsx` (applied before noise removal and the leveler; falls back to the plain mic) | unit |
| Original-vs-enhanced A/B in "Test my microphone" | `src/lib/recorder/micChain.js` (adapted to RNE's `rnnoiseStream`/`levelStream`), `RecorderModal.testMic` | unit (chain order, skipped stages, markup) |
| Teleprompter position (top/middle/bottom), floating window fills its window, `{{firstname}}`/`{{company}}` filled from a chosen prospect while reading (stored script keeps tokens), Resume/back-to-start while recording | `teleprompter.js`, `RecorderModal.jsx`, `OutreachStudio.openRecorder` passes `prospects` | unit |
| Presenter zoom and own brightness (recorded), presenter shape/place remembered | `effects.js` (`zoomRect`, `compositeFrame`), `presenterLayout.js` (`loadPresenter`/`savePresenter`/`presenterFrameCss`), `RecorderModal.jsx` | unit (settings, zoomRect, canvas calls); `presenterFrameCss` is ported and tested but RNE's live preview still uses its own `camWindowStyle` (see gaps) |
| Save a take with the File System Access picker where available, else download | `src/lib/recorder/saveFile.js`, `RecorderModal.saveRecording` | unit (picker, cancel, fallback) |
| Combined (screen + camera) render: scratch files cleaned out of private storage, bytes taken into memory first, `border-box` bubble | `composeBoth.jsx` (applied clean) | unit only for the helper's presence via the existing mocks; **not exercised** (Remotion renderer needs a real browser) |
| MediaInfo fixes: `readChunk(size, offset)` argument order (RNE had `(offset, length)`, so MediaInfo read the wrong bytes), duration in seconds not milliseconds, overall bitrate no longer overwritten by the audio track's, video codec stays the video codec; `summarizeMediaInfo` | `src/lib/editor/metadataExtractor.js` | unit against real MediaInfo output captured in the test (ffmpeg-made fixture if ffmpeg is present, else skipped) |
| Video details panel (duration, resolution, codecs, fps, bitrate, size, container, sample rate) | `src/lib/outreach/mediaDetails.js`, Cut tab in `EditorTools.js` | unit |
| Undo / redo of the edit recipe (non-destructive; slider drags are one step) | `editHistory.js`, `OutreachStudio.js` (`remember` before each change), buttons in `EditorTools.js` | unit |
| Voiceover insertion from a file or typed text spoken by local Kokoro (up to 8, placed at the playhead, volume, remove), mixed as an audio track so preview and render agree | `audioInserts.js`, `editTools.js`, `EditorTools.js`, `OutreachStudio.editActions.speakVoiceover` | unit (recipe, key, timeline track, UI) |
| Export tab: format (MP4/WebM) x resolution (720p/1080p) x fps (24/30/60) probed with `VideoEncoder.isConfigSupported`, size estimate, memory/storage warnings, storage blocker, one render at a time, Download edited video (File System Access picker or download) | `exportPlan.js`, `OutreachStudio.applyEdits`/`exportInfo`/`downloadEdit`, `EditorTools.js` | unit; a non-default output also forces the full renderer and changes the recipe key (older recipes unchanged) |
| Intro/outro clips uploaded so they survive a reload (`savedClip`/`uploadedClip`) | `editTools.js`, `OutreachStudio.js` | unit |
| FFmpeg: Stop during the run is a cancel, not a failure; a failed core load terminates the worker; core blob URLs revoked; abort after download stops before running | `mediaTools.js` (patch applied clean) | lint + existing `mediaTools.test.js`; the new branches have no dedicated test |
| Export runner iframe released after 60 s idle (reused for back-to-back exports, never interrupted) | `src/lib/editor/remotion/exportClient.js` | lint only (needs a real iframe/renderer) |
| Guide text for the above | `src/data/askKb/outreach.json`, generated docs via `npm run docs:studios` | `check:docs` (part of lint) |

## Already present in RNE (not duplicated)

| Item | Where |
| --- | --- |
| Recording recovery journal (IndexedDB via idb-keyval), kept until the take is used or discarded, recover/delete UI, duplicate-recovery guard | `recordingRecovery.js`, `OutreachStudio.js` |
| Periodic checkpoints (journal slice 3 s, tighter than OHB's 5 s) and the last piece flushed before Stop | `JOURNAL_SLICE_MS`, `startRecorder.js` |
| Storage quota warning and stop-safely-when-full | `storageGuard.js`, `RecorderModal.startRecording` / `onRecoveryProblem` |
| Camera/mic/screen selection, resolution (quality) and frame rate, level meter, countdown, pause/resume, duration, toggles, preview, retake, save, import into the editor, voice only | `RecorderModal.jsx` |
| Teleprompter, voice-follow, floating script window, local AI script writer | `RecorderModal.jsx`, `localWriter*.js` |
| RNNoise strength blend alignment | `rnnoise.worklet.js` already delays the original by one frame to match the engine's measured 479-sample lag (`rnnoiseEngine.js`) |
| Finishing-pass edits (noise removal, bass/treble, speed, reorder, freeze) take the full path, not the quick cuts path | `OutreachStudio.onlyCuts` already included `finishWanted(edit.finish)` |
| Local voice (Kokoro), Whisper captions, FFmpeg.wasm finishing, WebCodecs export via the Remotion web renderer | existing |

## Not applicable to RNE

| Item | Why |
| --- | --- |
| `rnnoiseDenoise.worklet.js` constant 479 to 1439 (`stageLatency`) | OHB's jitsi wasm build answers 959 samples late; RNE uses a different engine (xiph build, 479 measured) and already delays the dry signal by a full frame. |
| `recoveryJournal.js` raw-IndexedDB hardening (`startJournal` failed-write flag, `discardTake` removing the private-file entry, `storageStatus`) | RNE's journal is `recordingRecovery.js`: it already stops on a failed/quota write and reports it (`onProblem`), and checks room with `storageGuard.js`. |
| `editPath.js` (`isCutsOnly`) | RNE's `onlyCuts()` already covers finishing touches; only the output-choice term was added. |
| Evidence scripts, screenshots, `mcp/`, OHB-only docs and the repo-wide changes on that branch | OHB-specific. |

## Defects found in RNE

1. **MediaInfo read the wrong bytes**: `readChunk` was `(offset, length)` while mediainfo.js calls `readChunk(size, offset)`; durations were also divided by 1000 although MediaInfo already reports seconds, and the audio track's bitrate overwrote the overall bitrate. Fixed.
2. **Export runner never released**: the hidden renderer iframe stayed for the whole session after the first export. Fixed (idle release).
3. **FFmpeg Stop reported as a failure** and the core download's blob URLs were kept. Fixed.
4. **Two tabs could record at once** and fight over the camera and the recovery copies. Fixed.
5. **Intro/outro clips were lost on reload** (kept as local blob URLs). Fixed by uploading them.
6. **Combined-render scratch files** accumulated in the browser's private storage. Fixed.

## Repairs after review (this branch, second round)

| Defect | Fix | Regression test (failed before the fix) | Browser (synthetic) |
| --- | --- | --- | --- |
| Intro/outro clips lost when a campaign was opened or saved before the editor tools loaded | `savedClip` moved to `savedClip.js`, `persist` uses it directly | `outreach-studio-vo06-repairs.test.js` (2; 1 failed before) | |
| Undo/redo lost states after branching from an undone state; redo ignored the limit | `editHistory.js` compares with the real top of the past stack; redo goes through the cap | `editHistory.test.js` (+5; 3 failed before) | |
| A finished export stayed downloadable after switching campaign, recording or project | export owner/epoch; `dropExport()` on open/replace/add video; Download uses `currentExport()` | covered in `exportPlan.test.js`; browser check | download button absent in the other campaign: passed |
| Stop did not release the job guard, so Retry did nothing; the editor had no visible Stop | `createJobGuard.cancel()` frees the slot; Stop button in the editor's apply bar | `exportPlan.test.js` (+4; 4 failed before) | Stop then Retry produced a valid WebM: passed |
| A failed write left a partial file and the original error was replaced by a close error | `writeBlobToWritable` aborts the writable and rethrows the first error; no fallback download after a write failure | `exportPlan.test.js`, `teleprompterPresenter.test.js` (failed before) | picker write failure: original error shown, `abort()` once, no download: passed |
| A failed HTTP response was handed to MediaInfo | `readMediaDetails` checks `res.ok`; unknown tracks stay unknown (`null`) | `mediaDetails.test.js` (5; 2 failed before) | |
| The last recorder piece could be dropped when a timed piece was in flight at Stop | every `dataavailable` is written until the recorder's `stop` event | `stopTail.test.js` (3; 2 failed before) | |
| Videos-page Recover/Discard could run in two tabs | `withRecoveryClaim` around Recover and Discard | `recordingRecovery.test.js` (+9) | second window holds the lock: Recover refused, nothing deleted, then recovered: passed |
| A Screen + Camera take reopened as the camera file only | `recoverCombined` composes both files, falls back to camera with a note; the combined file keeps `hasAudio` | `recordingRecovery.test.js` | recovered 1920x1080 H.264 + AAC: passed |
| Voiceovers were mixed before the finishing pass, so reorder/freeze moved them off the picture | voiceovers mixed after the pass (`voiceoverMixArgs`) | `mediaTools.test.js` (new, no earlier state) | |
| Preview of the presenter window differed from the final video (`presenterFrameCss` unused) | the live preview uses `presenterFrameCss`, `container-type: inline-size` | `RecorderVo06.test.js` (3; failed before) | style uses `cqw`: passed |
| Presenter placement shared by every studio | storage key `recorder-presenter:<studio>`; the old shared key is only read as a fallback, never changed | `presenterLayout.test.js` (2; failed before) | scoped key written, shared key untouched: passed |
| Live sound ran 30 to about 97 ms behind the picture (one AudioContext and one stream hop per stage) | `liveChain.js`: gain + RNNoise + leveler in ONE context, chain delay told, picture held back by it (`delayVideo.js`, insertable streams, Chromium; elsewhere the picture is not delayed and the old offset remains) | `liveChain.test.js` (12, ported from the sibling app and adapted) | synthetic flash+tone fixture through the real recorder, sound-late vs chain-off: before +35 ms (noise) / +82 ms (all stages); after +0.4 (gain), +3.9 (noise), -5.7 (leveler), +3.0 ms (all); one run per setting, Chromium headless |
| Export runner idle release / FFmpeg abort branches had no dedicated tests; a silent runner never went idle after Stop | `CANCEL_GRACE_MS` rejects after 5 s | `exportClientIdle.test.js` (5; 1 failed before), `mediaToolsLoad.test.js` (4), `mediaTools.test.js` (abort, +3) | |

### Evidence of the checks on the final tree

See the pull request description for the exact commands, counts and exit codes. In short: full `npm run lint` exit 0; the full
`npm run build` (not stubbed by this branch; the build's own `stub-legacy-unresolved` plugin stubs 8 imports that are unresolved on
`develop` too) exit 0 in a worktree that has `public/` (minus about 1.35 GB of media folders, left out for disk space) and `apps/`;
vitest suites listed in the PR; Chromium (synthetic) 7 of 7.

## Remaining gaps (not done, not claimed)

- Draft persistence: existing storage (localStorage draft and library, IndexedDB backup, account sync) was inspected; no table or
  migration is needed for unpublished drafts, so none was created or proposed.
- Mic gain ordering against computer audio, voice-follow re-matching when the prospect changes, releasing the recording lock when the
  modal is destroyed late, and keeping the voiceover recipe key across edits were noted in review and not changed.
- The live-sync fix needs `MediaStreamTrackProcessor`/`Generator` (Chromium); Firefox and Safari record as before. The hop estimate (2.5 x the context's `baseLatency`) was calibrated on one synthetic Chromium run per setting, not on real devices.
- Real hardware and other browsers were not tested; the browser run used synthetic media on Chromium and the Vite dev server.
- Export offers MP4/WebM at 720p/1080p only; 4K, MOV, MKV are not offered.
- WebGPU, OffscreenCanvas and WebAssembly SIMD were not evaluated for new integration here.

## Free APIs and libraries used by this port

| Technology | Feature it powers | Status | Browser support | Limits |
| --- | --- | --- | --- | --- |
| MediaRecorder, getUserMedia, getDisplayMedia, Web Audio | recorder, mic gain/limiter, level meter | existing, extended | all current browsers | system audio capture depends on browser and OS |
| IndexedDB (idb-keyval) | recovery journal | existing | all | quota is per origin |
| Web Locks API | one recording at a time | new use | Chromium, Firefox, Safari 15.4+ | without it every tab is allowed |
| File System Access API (`showSaveFilePicker`) | saving takes and exports | new use | Chromium only | others use a download |
| StorageManager.estimate | storage warnings, export blocker | existing, extended | most | not reported everywhere; skipped when absent |
| WebCodecs `VideoEncoder.isConfigSupported` | export format probing | new use | Chromium, Safari 16.4+, Firefox 130+ | MP4/H.264 availability varies |
| MediaInfo.js (WebAssembly) | video details | existing, fixed | all with wasm | reads the local file only |
| Kokoro (local, existing) | typed voiceovers | existing | WebGPU or wasm | one-time model download |
| FFmpeg.wasm | finishing pass | existing, fixed | all with wasm | large core download |
| RNNoise (xiph, local) | noise removal | existing | AudioWorklet browsers | unchanged |

No API keys and no paid services are involved in any of the above.

## VO-06 carried forward

**To VO-11 (Firefox, Safari, mobile)**

- Live recording sync needs insertable streams (`MediaStreamTrackProcessor`/`Generator`): Chromium only. Other browsers keep the old, slightly late, live monitor.
- Web Locks are missing in old Safari, so two tabs can record at once there.
- The File System Access save path (`showSaveFilePicker`) is Chromium only; other browsers download.
- WebCodecs / `VideoEncoder` support and `MediaRecorder` codecs differ by browser (WebM VP8/VP9 and Opus in Chromium and Firefox, MP4 in Safari), so the export format and size options differ.
- VO-07: Ogg (Wikimedia Commons audio is mostly Ogg) may not decode on Safari, and the library, preview and export were never run on Firefox, Safari, Android or iPhone.

**To VO-12 (final production verification and parity)**

- Nothing in VO-06 or VO-07 has been run on go.smartvid.app or smartvid.app.
- Real camera, microphone and screen runs: every recording so far used Chromium's fake devices and canvas/ffmpeg stand-ins.
- The live-sync offset on real devices (only a synthetic Chromium fixture was measured).
- Screen + Camera recovery and the File System Access write path in a real browser.
- Re-run the full `npm run build` on the final `develop` and review the stubbed imports (the build's `stub-legacy-unresolved` plugin stubs many legacy imports: 101 `[STUB]` lines on the VO-07 build, none in a file changed by VO-06 or VO-07).
- VO-07: live Openverse verification from an unthrottled network (anonymous requests from the sandbox answered HTTP 429), and a real file download from `upload.wikimedia.org` (blocked by the sandbox proxy, HTTP 403).
- VO-07: Freesound stays disabled until its API terms are authorised for commercial use.

## VO-07 parity: free sound effects, background music and audio library (remix-new-editor)

Source of the work: OpenHiggsBolt branch `feat/vo-07-audio` (final commit `bd05b168`). Evidence levels: **unit**, **build**, **browser (synthetic)**
(real Chromium, real studio, real MP4 and WebM exports analysed with ffprobe and ffmpeg, but stand-in providers, storage and host page),
**live-provider** and **production = none** (see below). No new dependencies, tables, migrations, pricing or entitlement changes; no paid API,
no AI credits, no customer key, no Beam deployment, no server processing.

### What RNE already had, and what was missing

| Area | State in RNE before | Done here |
| --- | --- | --- |
| Stock picker | `StockMediaBrowser.js` (Pexels/Pixabay/Openverse images, normalized audio route); Outreach had none | not duplicated; the Outreach Audio tab got a lazy library pane |
| Openverse proxy | `netlify/functions/openverse.js`: normalized `/audio/search` (stock browser) and raw `/picker/audio/search` (`_shared/openversePicker.js`) | `excluded_source` pass-through added to the picker route only |
| Wikimedia Commons | images only | `/audio/search` and `normalizeCommonsAudio` (same licence rule as images) |
| Freesound | `docs/slices/freesound.md`: needs its own agreement for commercial use | stays off: provider flag false, nothing requested, Freesound-hosted Openverse results dropped on the server request and again in the client |
| Music in the editor | one uploaded file with a volume | music with start, trim, fades, repeat, mute, ducking and a licence record |
| Sound effects | none | up to the library limit, placed at a time, per-effect volume, mute, licence |
| Ducking | `duckingKeyframes` in `editor/agent/audioGen.js` (templates only) | `startLevel`/`endLevel` options so a looped piece joins without a fade; used by the studio mix |
| Generated sound | none for Outreach | `soundGen.js` (seeded, offline, WAV): effects, stingers, short music beds; original, no credit |
| Finishing pass | `finishVideo` mixes voiceovers after a re-arranged finish | effects go with the voiceovers (`deferredMix`, `voiceoversAfterFinish`) |
| Licence and credit | `_shared/mediaLicense.js` for images | per-asset licence record in `draft.edit.audio`, credits text with a Copy button |

### Ported files

`src/lib/outreach/audio/{audioLicense,audioMix,audioSearch,audioImport,soundGen}.js`, `src/components/outreach/{AudioLibraryPane,AudioControls}.js`,
changes in `src/lib/outreach/editTools.js`, `src/components/outreach/EditorTools.js`, `src/components/OutreachStudio.js`,
`src/lib/editor/agent/audioGen.js`, `netlify/functions/wikimedia.js`, `netlify/functions/_shared/openversePicker.js`, `src/data/askKb/outreach.json`;
tests beside the code plus `tests/e2e/outreach-scale/outreach-vo07-audio.spec.js` and `playwright.outreach-vo07.config.js`.

Differences from the OpenHiggsBolt version, found while porting:

- **Openverse route.** RNE's `/api/openverse/audio/search` is the stock browser's normalized route (parameter `query`, no `license` filter, different record shape). The client calls the raw `/api/openverse/picker/audio/search` route, so `excluded_source` was added there (the OpenHiggsBolt proxy has one route). Without this the library would have received HTTP 400.
- RNE's studio defers voiceovers with `arrangeWanted` (reorder or freeze); a speed-only change is not deferred, and the same rule now applies to effects.
- RNE has no `savedEdit.js` or `editPath.js`; the "defaults keep the quick cuts-only path" test now compares the audio recipe with `blankEdit()` (what `onlyCuts()` in the studio does).
- The old `EditorTools.test.js` case that uploaded through `[data-music-file]` now asserts the library entry points; the own-file upload is tested in `AudioLibrary.test.js`.

### Behaviour kept identical to OpenHiggsBolt

CC0, public domain and CC BY by default (BY-SA only when ticked; NC, ND and unknown never offered), `license_type=commercial,modification`, debounced
and de-duplicated search with an LRU cache and a hold on HTTP 429, https-only imports capped at 25 MB with retry and cancel, lazy-loaded library and
generator, ducking 35 % for new music (a saved recipe with music and no `duck` field keeps ducking off), the licence record stored in the existing draft
recipe (so templates and each prospect's version reuse it).

### Provider and licence matrix

| Provider | Key for customers | Offered licences | Evidence |
| --- | --- | --- | --- |
| Openverse | none (anonymous, server proxy; optional server token) | CC0, PDM, CC BY (BY-SA opt-in); Freesound excluded | unit + browser (stand-in). **Live: HTTP 429** from the sandbox ("Request was throttled", retry in about 41,000 s). Not verified live. |
| Wikimedia Commons | none | same allow-list from each file's licence metadata | unit + browser (stand-in). **Live search: HTTP 200** through the real handler for "piano" (18 results, 2 hidden by the licence rule) and "whoosh" (10 results); the real response carries `imageinfo[].duration` (for example 81.2 s), so the field is confirmed. The file host `upload.wikimedia.org` was blocked by the sandbox proxy (HTTP 403), so no real file was downloaded, previewed or exported. The first live results were CC BY-SA, which are hidden until share-alike is ticked. |
| Freesound | would need its own commercial agreement | n/a | disabled; no request |
| Generated | none | original, no credit | unit + browser (synthetic) |
| Uploads | none | "your own file" | unit + browser (synthetic) |

### Library limits

25 MB per imported file; https only; MP3, WAV, FLAC, Ogg/Opus, WebM audio (MIDI and tracker formats are refused); search results 20 per page; a 429 puts the
provider on hold for the Retry-After time (60 s when absent); music is capped by the recording length and looped when shorter.

### Evidence

| Item | Level | Result |
| --- | --- | --- |
| Search, licence rules, mix data, import, generator, picker UI, studio tab | unit | `src/lib/outreach/audio` (5 files, 47 tests), `AudioLibrary.test.js` (8 tests), proxy tests in `netlify/functions/__tests__` |
| `npm run lint` | lint | exit 0 (warnings only, none in changed files) |
| `npm run build` | build | exit 0; lazy chunks `soundGen` and the library pane are emitted; no `[STUB]` line names a file changed here |
| Library open, search, licence filter, credits, preview, add, replace with a generated loop, two effects, ducking default, reload | browser (synthetic) | `tests/e2e/outreach-scale/outreach-vo07-audio.spec.js`: 40 of 40 checks (`docs/vo-07-rne-chromium.json`); providers, storage and host page were stand-ins |
| Real MP4 (H.264 + AAC) and WebM (VP9 + Opus) exports, FFmpeg finishing pass (loudness) and a freeze-frame export (effects mixed after the finishing pass) | browser (synthetic) | all decode with no errors; effects at 5.000 s and 7.300 s (5.005 and 7.305 s on the freeze-frame export) by cross-correlation; ducking -9.09 dB and -9.01 dB under speech, 0 dB in the gap (35 % is -9.1 dB); loop repeats the start of the track 9.6 s later (correlation 1.000); fade-out reaches -45 dBFS; loudness -15.4 LUFS |
| Frame grid | browser (synthetic) | at 24 fps the second tile of a 9.6 s loop starts on frame 230 (9.583 s), 17 ms early; 30 fps lands on the frame. Inaudible, not changed |
| Production | none | not run |

### Remaining limits

- Live Openverse is unverified (429), live Wikimedia audio files are unverified (host blocked); the stand-in runs prove the studio, not the providers.
- Ogg decoding and mobile behaviour: VO-11. Production verification and real-device runs: VO-12.
- Share-alike results add a credit and licence obligation to the finished video.
- ZzFX and Tone.js were not added; the seeded generator covers effects, stingers and short beds without a dependency.

### Review fixes (follow-up to PR 651, branch `claude/vo-07-review-fixes`)

Review findings on PR 651 (two Codex comments) and on the OpenHiggsBolt twin (PR 505, about 37 comments) were each checked against this code. Evidence level of
every item below is **unit** (a regression test that failed before the fix) unless stated; the browser and build results are in the PR description.

| Finding | Fix |
| --- | --- |
| Speech that runs through a trimmed or cut recording lost its ducking | new `remapSpeech` intersects speech with the kept parts (`remapLines` stays as it was for captions) |
| A repeated search while loading joined an aborted request and hung on "Searching..." | an aborted shared request leaves `inflight` at once; the old promise cannot remove a newer entry |
| Ducking under voiceovers mixed in after the finishing pass sat on the wrong time | `finishedToSource` maps their ranges back through re-ordered parts, freeze and speed |
| A failed silence scan was cached as "no speech" | `createSpeechScan`: failures are not cached, one caller aborting does not poison the next, a notice says ducking is unavailable |
| `deferredMix` dropped effect trim and fades | it carries `trimIn`, `playFor`, `fadeIn`, `fadeOut`; `voiceoverMixArgs` applies them (voiceovers are mixed as before) |
| "Left out because of their licence" counted length and format exclusions, and was replaced on "Show more" | `searchAudio` returns `hidden` (licence/policy), `unsupported` and `tooLong`; the pane adds the counts across pages |
| Openverse picker route trusted client licence and source | `policy=library` (sent by this studio only) enforces the allow-list (CC0, PDM, CC BY; BY-SA only with `allow_share_alike=1`), `license_type=commercial,modification` and `excluded_source` including `freesound`; `source=freesound` and an all-NC licence list get HTTP 400. Callers that send no `policy` (personalization, cinegen pickers) behave as before |
| Wikimedia `AUDIO_MIME` left out AAC / M4A, and format rejections counted as licence-hidden | `audio/mp4`, `audio/aac`, `audio/x-m4a` accepted; `unsupported` is reported separately; Openverse MIDI / tracker files are counted as unsupported |
| Effect of unknown length ran to the end of the video; `trimIn` past the end of a file | unknown length plays at most 30 s; `trimIn` is clamped to a known length and an exhausted file yields no clip |
| Listen kept playing after its controls were removed | one solo sound at a time, stopped when its button leaves the page |
| Non-streaming download buffered before the size cap | a body without a reader is read only when `Content-Length` is declared and within the cap |
| Minor items | credits keyed by source as well as title; tab kept across redraws; Search is a submit button; preview start guarded by a token (no leaked object URL); playhead read when Add is pressed; own sound effect disabled at the limit; add-in-progress lock survives redraws; loop join keeps the ducked level; loops fill up to 1000 repeats; the provider's `Retry-After` is passed through the proxy |
| Tabs accessibility | `role=tabpanel`, `aria-controls` / `aria-labelledby`, roving tab stop, Left / Right / Home / End |
| Weak soundGen tests | pinned checksums for known seeds, loop seam measured as a sample step against the loop's steepest step, WAV size read from the header |

Declined or left as a limitation: fades spread across every repeat of a looped track (the first and last repeat carry the fades; a very short last repeat
fades faster than asked), and a finished add that is overtaken by a newer one is prevented by the lock rather than by comparing generations.

## VO-08: free browser-based eye-contact tracking, coaching and reports (remix-new-editor, phase 1)

Branch `claude/vo-08-eye-contact`. Scope of phase 1: tracking, live coaching, reports and teleprompter guidance, which **measure and coach and do not change the video**. Phase 2 (the last section below) ports the experimental small gaze adjustment from OpenHiggsBolt. Port instructions: `docs/vo-08-port-note.md`.

Evidence levels used below: **unit** (vitest, synthetic landmarks), **build** (full `npm run build`), **browser (synthetic)** (headless Chromium with a fake camera, which has no face), **real face** (none), **production** (none).

### Reused, not rebuilt

| Existing | Used for |
| --- | --- |
| `outreach/faceFrame.js` `gazeVector` (irises, head turn, downward gaze) | the per-frame input; `faceFrame.js` is unchanged, `eyeContactSummary` still exists |
| MediaPipe Face Landmarker through `vision/loader.js` (`@mediapipe/tasks-vision`, cached `face_landmarker.task`, Apache-2.0 per its model card) | the one tracking engine, live (VIDEO mode) and on recordings (IMAGE mode); it already returns the blink blendshapes. No second engine, no new dependency |
| `vision/scan.js` `scanVideo`, `vision/consent.js`, `liveCoach.js` `startLiveLoop`, `recorder/presenterAssist.js` | the recording scan, the one-time download question, the live loop at 8 readings a second, and the optional presenter-help wiring |
| `RecorderModal` live strip (`[data-live-strip]`) and teleprompter overlay | the indicator is a DOM overlay on the preview, like the teleprompter; the recorded stream never contains it |
| Existing Browser check card `renderEyeCheck` | extended (now `components/outreach/EyeContactReport.js`), no second panel |

### Completed

| Item | Where | Evidence |
| --- | --- | --- |
| Pure logic: sensitivity presets (relaxed 1.3x, standard 1x, strict 0.8x of the first check's limits), enter/exit limits 25% apart, minimum dwell (300 to 500 ms), blink filter (closures up to 400 ms never count; longer = "eyes closed", left out), reading detection (down for 2 s or more with at least 2 side-to-side sweeps; steady down stays "down"; sustained sideways stays "away"), personal calibration, per-second timeline, report, teleprompter advice | `outreach/gazeCoach.js` | unit: 34 tests (blinks, glances, flapping at the limit, reading vs down vs away, calibration shifts, refusal of bad calibrations, storage, throttled warnings, timeline, report, score) |
| Personal calibration (look at the lens 3 s; median offsets and a spread-based widening of the limits capped at 1.5x; refused when moving, too few frames or implausibly off-centre; localStorage; reset) | `gazeCoach.js`, `RecorderModal.jsx` | unit; browser (synthetic): with no face the calibration is refused with the right message and nothing is stored |
| Live coaching: toggle (OFF by default, remembered once switched on, consent question before the 4 MB face model), indicator with lens marker, sensitivity, calibrate and reset buttons, throttled warnings (only while recording, never in a blink, 2.5 to 5 s minimum, 8 to 20 s cool-down), models load only on enable and are freed on disable, stop and close | `RecorderModal.jsx`, `presenterAssist.js`, `vision/loader.js` (`close(kind, mode)`) | unit; browser (synthetic): default off with no model loaded; toggle asks, loads, shows the chip inside `.preview-viewport` (not a canvas), live loop 6.7 readings a second at a median 27.7 ms per reading on the fake camera; switching off or closing frees the face task |
| Teleprompter guidance: one-click "move to the top", "narrower", "smaller font" in the live strip and, after a take, "for your next take" in the report; new Width setting (full, medium, narrow) | `teleprompter.js`, `RecorderModal.jsx`, `EyeContactReport.js` | unit; browser (synthetic): clicking the live buttons changed and saved position, width and the overlay box style |
| Reports: % toward the camera, away, down, reading, consistency score, timeline bar, clickable ranges that seek the preview, recommendations, coverage and eyes-shut time, "Not sure" with no score when the eyes were clear in under 40% of the video; sensitivity re-reads the saved frames without a new scan | `EyeContactReport.js`, `OutreachStudio.js` | unit; browser (synthetic): real scan and real model on a take from the fake camera gives "Not sure" with 0% coverage (correct, there is no face); the range-click seek was run on a real `<video>` element with SYNTHETIC frames |

### Consistency score

`100 - 40*min(1, notLooking/0.5) - 35*min(1, longestRun/8 s) - 25*min(1, runsPerMinute/6)`, rounded and clamped to 0 to 100, over runs of away, down or reading that last at least 1 second. `notLooking` is the share of rated time (eyes clear) spent inside those runs (glances under 1 second are not counted; the percentages still include them). A run ends at looking, no face or closed eyes, so closed-eye time is never part of a run's length. All the constants are starting points, not fitted to real faces.

### Not verified (stated plainly)

- **Real faces: nothing.** The thresholds (0.14 gaze, 0.12 turn, 0.22 down, scaled by sensitivity), the blink threshold (blendshape score 0.6, eye-aspect ratio 0.12 as a fallback), the reading rule, the calibration widening reference (0.025) and the score weights were never run on a real face or a real recording of someone reading a script. Blink handling on real faces (including the lids lowering when looking down, which may be read as closure) is unverified. The unit tests prove the logic on synthetic landmarks only.
- The browser run used Chromium's fake camera, which shows no face, so the live indicator was only seen in "No face", and "looking", "away", "down" and "reading" were never seen live in a browser. The advice buttons were exercised by setting the state by hand.
- GPU: not available, the model ran on the CPU delegate. Timings above are for a model with no face in the picture; a face costs more.
- Long recordings are sampled up to 400 frames (6 a second for the first 67 seconds, thinner after), so line-by-line reading is detected only when frames are about 0.25 s apart or closer; a long video's reading shows as "down".
- The report is computed from the saved recording after the take, not carried over from the live session.
- Only `RecorderModal.jsx` (the Video Outreach recorder) has the live coach; the full Remotion Recorder (`features/recorder/app`) has its own teleprompter and was not changed.
- Chromium may contact `odml.pa.googleapis.com` on its own (seen in the headless run); the app's own requests went to `storage.googleapis.com` (face model) and itself (wasm, bundled).
- Production: nothing has been run on smartvid.app.

### Review fixes (three defects found in review)

1. **Consent.** The eye adjustment's session flag (`eyeSession` in `lib/recorder/effects.js`) is module state, so closing the recorder and reopening it without a page reload used to bring the correction back with no new opt-in. `mountRecorderStudio` (`features/recorder/mount.tsx`) now clears it when the studio opens and again when it closes, and the camera stream (`Stream.tsx`) stops a camera that finished starting after the studio closed, so the face model and pipeline are released. The quick recorder panel keeps its setting only on its own instance and `saveEffects` stores it as off, so a new panel starts off. Test: `src/features/recorder/__tests__/recorderEyeConsent.test.tsx`.
2. **Run length.** A look-away run no longer stays open across a closed-eye (or no-face) interval, so closed time is never counted as looking away. Test: `gazeCoach` "review fixes".
3. **Share penalty.** `notLookingShare` is the time inside runs of at least 1 second over rated time, so glances under 1 second no longer lower the score; the percentages still count every second. Test: `gazeCoach` "review fixes".

`gazeCoach.js` stays identical in both repositories except its header comment and the `gazeVector` import line.

### VO-08 phase 2: experimental small gaze adjustment (ported from OpenHiggsBolt)

An optional switch in the recorder's Effects panel, "Eye contact correction (experimental, small adjustments only)". Off by default, never remembered as on, opt-in dialog on every enable with the exact wording ("This alters how your eyes look in the recording. Experimental. Not available as automatic correction for large look-aways. Viewers may not be told unless you tell them."). It is a geometric adjustment, not a learned gaze-redirection model: each iris slides a little toward the middle of its eyelid opening (average of both eyes, 4% dead band, strength slider default 0.3, clamp 15% of half the eye width with a 25% ceiling, iris kept 35% of its radius clear of the lid, fades out as the look-away grows from 16% to 30% of the eye width). It fades out (450 ms in, 180 ms out) with a named reason on no face, eyes not clear, tracking paused or jumping, face at the picture edge, eyes under 12 px, head turn, head tilt, blink and a look-away that is too large. Pixels outside the eyelid opening are not touched.

| Piece | Where | Reuse |
| --- | --- | --- |
| Geometry and state (`createCorrector`, `planCorrection`, `statusLine`) | `src/lib/recorder/eyeCorrect.js` | copied from OpenHiggsBolt, no imports |
| Canvas 2D renderer (eyelid mask, warp, `createEyeRenderer`) | `src/lib/recorder/eyeCorrectRender.js` | copied, no imports |
| Face tracking | `src/lib/recorder/eyeLandmarker.js` | **not a second engine**: uses the studio loader (`vision/loader.js`) for its own one-face VIDEO task (`face1`) over the same cached, size-checked model file and the bundled wasm (no second engine, model or download). `gaze.js` from OpenHiggsBolt is **not** copied (`faceFrame.js` `gazeVector` already exists here and is unchanged) |
| Frame pipeline | `src/lib/recorder/effects.js` (`applyCameraEffects`) | adds the eye block; the corrected frame replaces the raw frame in the person mask, blur, background and compare steps, so the preview and the recording show the same picture |
| Control | `RecorderModal.jsx` Effects panel (Video Outreach recorder) and `features/recorder/app/CameraEffects.tsx` + `Stream.tsx` (the Recorder app's camera panel) | same wording, strength slider, hold-to-compare (preview only), live status line, page-only badge that is never drawn into the recording |
| Shared loader | `vision/loader.js` | adds `hold`, `stamp`, `idleFor` (see below); `close(kind, mode)` keeps its meaning |

**One face loop.** The live coach (`presenterAssist.js`, 8 readings a second through `vision.run`) and the adjustment use the same running `face:VIDEO` task. The adjustment holds the task (`vision.hold`) so a close asked for by the coach waits for the last release; `vision.stamp` keeps VIDEO timestamps growing across both users (MediaPipe rejects a timestamp that goes back); at the last release the task is freed unless the coach used it in the last 1.5 s. The adjustment looks at the face at 3 to 12 Hz (adaptive: slower when one inference takes long) and reuses the last result between looks.

**Fix found while porting.** `RecorderModal.refreshPreviewEffects` could start two pipelines at once (a redraw and a settings change both asked), leaving one running with nothing to stop it; with the adjustment on that orphan also held the face model and kept running inference. Refreshes now run one after another, and a pipeline finished after the modal closed is stopped.

**Differences from OpenHiggsBolt.**
- The adjustment has its own one-face VIDEO task (`face1` in `vision/loader.js`, numFaces 1), as in OpenHiggsBolt, over the same cached model file and bundled wasm. It used to share the live coach's 4-face task; a task made for more than one face re-detects every frame, and on a weak look-away the corrector sat under its dead band and did nothing. After the change the same still is corrected (status active, shift 1.4 px) and per-frame landmark time is lower (about 26 to 27 ms against 30 to 38 ms). The coach keeps its 4-face task (it counts people), so with both on two landmarker instances run and one model request is made. Measured on synthetic stills in headless Chromium, not on real faces. The adjustment edits the biggest face if a result ever holds several.
- Model, wasm and cache come from the existing loader (`fetchModelBytes`, size-checked, `mediapipeRuntime.js`) rather than a separate fetch; delegate is CPU, as there.
- Tests are in `src/lib/recorder/__tests__/eyeCorrect*.test.js` (`eyeFixtures.js` = the synthetic 478-point face) and `src/lib/outreach/__tests__/visionShared.test.js`.

**Evidence** (levels: unit, build, browser (synthetic), real face (none), production (none)). Raw results: `docs/vo-08-rne-eye-correction-chromium.json`.
- Unit: 42 new recorder tests (25 geometry and state, 7 renderer including a rendered synthetic eye where every pixel outside the mask is bit-identical, 10 pipeline and shared-landmarker) and 4 loader tests.
- Browser (synthetic): headless Chromium, software rendering, no GPU, fake camera playing a still portrait (and a copy with the irises slid sideways), model file served from disk to the app's model URL. Toggle off by default; the face model is not requested while off, while the dialog is open or after Cancel; the dialog wording is exact; after the opt-in the model is requested once, status "Small adjustment active (tracking 100%)", badge on the preview, storage holds `eyeCorrect:false`; hold-to-compare shows the raw camera only while held; with the live coach on at the same time there is one landmarker instance and one model request; the face task is freed when the adjustment is switched off (and after the modal is destroyed), with no hold left; with the default test pattern (no face) the status is "Bypassed: No face found (tracking 0%)". Three recorded takes (off, strength 0, strength 1): strength 1 against strength 0 differs by a mean of 0.83 grey levels inside the two eye boxes and 0.01 outside them (0.004 at the top and bottom, 0.006 in the corner under the page badge), so the badge is not in the recording and only the eyes changed.
- Not run in a browser: the Recorder app's camera panel (`CameraEffects.tsx`, `Stream.tsx`); it is a line-for-line port of the OpenHiggsBolt version, covered by lint and the build only.
- **Real faces: none.** The only face is one still portrait that looks photographic and is probably AI-generated (a repository asset), and a synthetic copy of it. No camera, GPU or recording of a person was available, so naturalness, glasses, glare, real look-aways and real eyelid motion were not seen. **Keep it experimental and off by default.**
- Performance: not re-measured here. OpenHiggsBolt measured one inference at about 27 to 50 ms on a software-rendered CPU (a dropped frame or two per look) and the geometry plus warp at 1 to 2 ms per frame. In this run the pipeline's own step cost 10 ms on average including the inference (31 ms one inference, looking every 300 ms).

**Licence record.** No new model, weights or dependency. `@mediapipe/tasks-vision` is Apache-2.0 (already a dependency). `face_landmarker.task` bundles BlazeFace short range, Face Mesh V2 and Face Blendshapes V2; their model cards state Apache-2.0 and give AR entertainment as the intended use, and say nothing about editing eye contact. Training-data provenance was not examined; this is not a legal review. **Owner confirmation (2026-12-29):** the owner stated that they hold the licence for the face model. That is the owner's statement, not something checked here: no licence text is stored in the repository and nobody reviewed its terms against Video Outreach use (eye-contact coaching, framing, greeting mouth check). Keep the licence document with the business records.

## VO-09: name card, greeting cover, record-the-name clips and the greeting-vs-mouth check (remix-new-editor, port from OpenHiggsBolt)

**Status: merged (RNE 673, OHB 528).** remix-new-editor pull request 673 was merged into `develop` as `c3826eed84bf751e8f65ba581f8651e477a394de` (2026-12-28T18:39:18Z); OpenHiggsBolt pull request 528 was merged into `main` as `062eddb0998cee845c3578bffc01019139f99f7b` (2026-12-28T16:09:36Z). Nothing in VO-09 is production-verified.

Ported from OpenHiggsBolt `feat/vo-09-integration` (head 3e329f36): A (name card + greeting cover), B (record the name yourself), C (greeting-vs-mouth check) and D (their integration rules and the advice buttons `name-card`, `cover`, `rerecord-name`). No lip-sync, no pixel change to a face or mouth, no new dependency, model, table or paid call; `lipsync.js` and the Lip Sync Studio are untouched.

RNE differences: the face reads go through the shared `vision/loader.js` (`vision.hold('face','IMAGE')`, `prepare`, `run`) and the consent is `ensureVisionConsent(['face'])` (key `outreach-vision-consent:face`, the same one the eye check uses), so there is one face model and one question. The new `vision/mainFace.js` picks the biggest face. Frames come from `faceFrame.js` `videoGrabber`. The scan does not close the loader afterwards (a running eye scan must not be broken), so the model stays loaded like after the eye check. The studio is vanilla DOM on the main page (OHB mounts it in an iframe).

**Evidence** (levels: unit, build, browser (synthetic), real face (none), production (none)). Raw results: `docs/vo-09-rne-chromium.json`.
- Unit: 154 new tests in 9 files; neighbouring suites (`src/lib/outreach`, `src/components/outreach`, `src/lib/recorder`, `src/features/recorder`, `src/lib/editor`) 324 files, 3602 passed, 1 skipped.
- Browser (synthetic), 34 of 34 checks: 5 prospects (a recorded name clip, no first name, stale after rename, two ordinary), cover = hold a still, name card on, one Generate; exported 3 prospects with `/export-runner.html` and measured them: durations equal the 12 s plan, the clip prospect has her own clip and no cover or caption, ordinary prospects have the card and the picture held until the end of their own greeting (Bob 2.43 s, no-name 1.77 s), the no-name prospect has no card; one face-model download and one consent question; mouth check ok path on a still portrait with the clip prospect counted as not checked; advice buttons through an INJECTED risky verdict (a test-only build stub of `mouthScan.js`).
- **Real faces, real devices, production: none.** Thresholds of the mouth estimate are guesses; "May look out of sync" has never come from a real face model.

### VO-09 rules in one place

- **Eligibility rule:** a recorded, current name clip is eligible when it is at most 8 s and its length plus 0.5 s fits in the shared recording, and only while paid lip-sync is off (with lip-sync on, `clipEligibility` returns ineligible with code `lipsync`: the two are alternatives). One rule is read by generation, the splice, preview, export, publication, the cover and the mouth check.
- **Pending-publish rule:** the published-clip snapshot is kept until a successful republication; added, replaced and removed clips show as pending, and the studio does not claim the published video changed until then.
- **Mouth-check cancellation:** a run belongs to its recording and greeting/campaign key and is aborted and cleared when either changes. The check is advisory and never edits pixels.
- **Cutaway above the camera:** the greeting cutaway is drawn above the second-camera (presenter) bubble, so the bubble is covered during the greeting and comes back afterwards.
- **Evidence levels:** unit, build and browser-synthetic only (headless Chromium, fake camera, still portrait). No real face, no real device, no cross-browser run, no production run.

### VO-09 repair (PR 673 review findings; remix-new-editor)

What changed (no new dependency, model, API key, table, entitlement or paid call; the presenter's mouth is never modified and nothing here is lip-sync):
- **One eligibility rule** (`nameClips.js` `clipEligibility`, `usableClips`, `ineligibleClips`, `hasUsableClip`): a recorded, current clip is eligible when it is at most 8 s and its length plus 0.5 s fits in the shared recording, and only while paid lip-sync is off (`clipEligibility` returns ineligible with code `lipsync` when `draft.voice.lipsync` is on) (measured as the campaign project measures it, `sharedVideoSeconds`). Voiceover generation, the splice, the campaign preview and export (same `buildCampaignProject` output), publication (`nameClipsPublished`), the greeting cover and the mouth check all read it. A clip that cannot fit no longer drops its prospect from AI greeting generation (the splice used to reject the whole splice for the longest clip, so that prospect heard the generic fallback). The panel and the generation report warn, and offer "Record a shorter clip" or "Use the AI greeting instead" (the default). Clips that fit are still used, with a slot as long as the longest of them.
- **Published recording removal/replacement**: `nameClipsPublished` is kept until a successful republication. `pendingClipChanges` reports added, replaced and removed clips (also a published clip that stopped fitting, or whose name changed); the row says the published video still plays the earlier clip, "Publish again" stays visible, and the studio does not claim the published video changed. A failed republication leaves the snapshot and the published video alone.
- **Mouth-check cancellation** (`MouthCheckSection.js`): a run belongs to its recording and greeting/campaign key; when either changes the run is aborted and cleared (also at render time), the button is enabled, a new check can start, and only the current run may store a result. Still advisory.
- **Greeting cutaway over the camera bubble**: with a background the camera is the second Multi-Cam track and `applyMultiCam` draws it above every picture. The cutaway clips now carry `aboveCamera`, which `timelineToComposition` passes on and `applyMultiCam` honours (second camera, then the cover). The plate has no fade so the bubble cannot show through. The same layer list feeds the editor preview, the export and the published player. Cutaway copy (panel, COVER_NOTE, Ask guide) now says: dark card plus the approved picture, no name unless the Name card is on.

**Evidence** (unit / build / browser-synthetic; real face, real device and cross-browser: none, carried to VO-11). Raw browser results: `docs/vo-09-repair-chromium.json`.
- Unit: 4 new files (45 tests: eligibility incl. mixed and too-short recording, panel publication flows, mouth-check cancellation, cutaway/camera layer order) plus updated copy assertions. Neighbouring suites (`src/lib/outreach`, `src/components/outreach`, `src/lib/editor`, `src/lib/recorder`, `src/features/recorder`) 328 files, 3637 passed, 1 skipped; the only failing file is `PresenterAccessibility.test.js`, which cannot import `axe-core` (not installed here, same on develop).
- Browser (synthetic), 30 of 30: exported MP4s of Ann (eligible clip), Bob (clip too long for the 4 s recording), Cy, Fox (no first name) and measured them with ffprobe/ffmpeg: Bob keeps his own AI greeting (550 Hz) and the dark cutaway covers the camera-bubble region during his greeting (luminance 13 against 84 with no cover) and the bubble is back afterwards; Ann has no cover and her own clip in the bubble; removal, failed republication, republication and replacement behave as above on the stand-in store; name card on and off; camera-only layout.
- Not run: real faces, real devices, other browsers, production; approved cutaway pictures in a browser; the preview player pixel-compared to the export (they share one composition builder, unit-checked only); a separate screen+camera recording (the recorder produces one file, so it takes the camera-only path).

## Merge ledger VO-04 to VO-09 and open items (docs-only tracker, checked against the GitHub API on 2026-12-28)

Every row was read from `gh api repos/<owner>/<repo>/pulls/<n>` (`merged`, `merge_commit_sha`, `merged_at`, `base.ref`). remix-new-editor (RNE) merges go to `develop`; OpenHiggsBolt (OHB) merges go to `main`.

| Step | RNE PR | RNE merge commit on `develop` | RNE merged at (UTC) | OHB PR | OHB merge commit on `main` | OHB merged at (UTC) |
| --- | --- | --- | --- | --- | --- | --- |
| VO-04 | 632 | `4de6c60c9019bd4da81eac5ad565db4bac7f8b74` | 04:13:19 | 489 | `5b0a23ef22872a7dce13881d17c4802d416a5393` | 18:49:56 |
| VO-05 | 633 | `05a458db555762016fb2b42d6496a14729eedf6e` | 04:13:48 | 493 | `c363e58da9d0e1b1ec8f01a859ce25a1d329bcd3` | 18:50:16 |
| VO-06 | 639 | `6e65b4096c86369826727e5ce89d760ecb3dbbbf` | 04:14:17 | 499 | `a91ec48ff2cb32119e327feb554fda59ec161bbf` | 04:33:00 |
| VO-07 | 651 | `9087bb4110ff5011fec2f4c1abd007f844c93b34` | 06:31:56 | 505 | `44c80310920e2e91ba3245e0629fd62374406ed1` | 06:27:06 |
| VO-07 review fixes | 653 | `dc77a5bc2294f947fe7be748f9be7ccf4f153fd0` | 07:59:07 | 510 | `9c6f550e7c5ad44304721faf44b87f9ec2b7ff15` | 07:59:30 |
| VO-08 | 658 | `10c0c4fdb8466ba66c5474689a0d50933d119414` | 11:51:44 | 518 | `545424d4cb1c996af47d2dfc6d2c056c6c722184` | 11:46:54 |
| Recorder "React is not defined" fix (OHB only) | none | none | none | 524 | `34d4bcffa2e1b01f29db7e0ef412112d98552871` | 15:02:21 |
| VO-09 | 673 | `c3826eed84bf751e8f65ba581f8651e477a394de` | 18:39:18 | 528 | `062eddb0998cee845c3578bffc01019139f99f7b` | 16:09:36 |
| Review fixes of VO-04 | 680 | `07ac954cf6dbfa525413697156cb9cce5178bea2` | 17:19:37 | none | none | none |
| Review fixes of VO-05 | 681 | `7059cdb65314fafeb6d616fde592a315db10ebb3` | 17:19:06 | 493 (the same fixes, ported from it) | `c363e58da9d0e1b1ec8f01a859ce25a1d329bcd3` | 18:50:16 |

All times are 2026-12-28. GitHub reports each of these pull requests as `merged: true`. PRs 632, 633 and 639 were merged within one minute of each other, and 489 and 493 were merged on `main` after 528.

### Known limitations carried forward

1. **"Short fade" between a recorded name clip and the shared recording does nothing on website-background layouts.** With a background the camera is the second Multi-Cam track, and `timelineToComposition` leaves that track out of transition pairing. Cosmetic only (the clip and the recording still play in order). Raised in review of PR 673 and not fixed.
2. **Deferred review items from PR 673 (state as of the VO-10 port, PR 694):** `speakLocal` (`src/lib/outreach/localVoiceover.js`, about line 330) attaches its abort listener (`signal.addEventListener('abort', ...)`, about line 339) only after it has awaited the engine and the consent, so an abort during that wait is not seen; it is checked once at the top only. Not fixed. The second item, a voice failure being dropped from the retry result, was open when PR 673 merged; the VO-10 port (PR 694) now records voice failures in `draft.voiceErrors` and `prospectRetry.js` counts them as failures (`OutreachStudio.js` voicing step, about line 3584), so it is no longer described as open here (not browser-verified).
3. **VO-11 (not done):** real-face calibration of the eye-contact thresholds and of the greeting-vs-mouth estimate, real devices, and Firefox, Safari and mobile.
4. **VO-12 (not done):** production verification of smartvid.app and go.smartvid.app; (face-model licence: no longer open; the owner states they hold the licence, see the licence record above); redeploying the Scrapling/Beam worker (needs the owner's approval and Beam credentials); the Freesound API terms (Freesound stays disabled until they are authorised for commercial use).

### Open owner decisions

- Two approval stores: **resolved in code** (RNE 704 and OHB 560, one store). The migration `20261229090000_unify_outreach_approval_stores.sql` (a rows-only copy) is **not applied**: checked live on 2026-12-29, it is not in the migration history of project `bzxohkrxcwodllketcpz`, and all four tables are empty (`outreach_prospect_reviews`, `outreach_business_profiles`, `outreach_research_approvals`, `outreach_research_profiles`: 0 rows, 0 owners), so the copy would move nothing today. Apply it only if rows appear in the old pair before cut-over; the apps read the old pair as a fallback.
- Two 30-layout thumbnail engines: **still undecided**, nothing ported. Recommendation recorded at the top of this file: skip.
- Two video-reply storage designs: **resolved in code and applied** (one private bucket `page-video-responses`; RNE 706 and OHB 562; migration applied once, see the top of this file).

## VO-05 review fixes (ported from OpenHiggsBolt PR 493)

Three defects in the research runner (`src/lib/outreach/research/`), found in review of the OpenHiggsBolt version and present here too:

1. **Refresh reused the service cache.** An explicit refresh, or a repeated "Look again" at the same kinds, still let the discovery route serve its stored result. `client.start` now takes `cacheReuse` and sends `cacheReuse: false` only when it is false; the runner passes it whenever the run is a refresh (a scoped scan always is). The route (`discover-assets/route.ts`) and the worker (`cache_reuse`, `app.py` discover) already honoured it, so no worker or route change was needed; a plain run sends nothing and behaves as before.
2. **Depth mislabel.** A Quick scan followed by a products-only Complete scan was stored as full-profile depth. A scoped scan now never changes the stored depth; what it covered is appended to `scans` (`{kinds, depth, at}`, last 10). A scoped scan with no earlier profile is stored `partial` and never answers a later full request.
3. **Scoped scan lost on reload.** `begin` now records `scope` (kind ids, at most 20) and `refresh` on the research record, and `resume()` installs the result through the same `install` helper as a direct run (merging only the chosen kinds, recording changes when it was a refresh). `scope` and `refresh` are job-only fields, so they are left out of what is synced to the account (`cloudSync.js` `TRANSIENT`).

Tests: `src/lib/outreach/__tests__/research/reviewfix3.test.ts` (6; all six fail on the previous code). Evidence: unit and build only; nothing was run against a live Scrapling worker, and the worker was not deployed.

## VO-10 A/B ported (batch reliability and approved business variables; remix-new-editor, port from OpenHiggsBolt)

Ledger (source of this port):
- OpenHiggsBolt pull request 537, merged into `main` as `06fea344d` (slice B: approved business variables, with its review fixes `9d4a2d77c`).
- OpenHiggsBolt pull request 539, merged into `main` as `ad27e10e0` (slice A: batch reliability, with its review rounds).
- Slice C is being built separately in OpenHiggsBolt only and is not part of this port.

Each item was diffed against this repository first (path mapping `apps/video-outreach/src/` to `src/`); RNE keeps its own architecture and VO-09 behaviour (name card, greeting cover, record-the-name clips with `hasUsableClip`/`usableClips`, mouth check, cutaway). No new dependency, table, migration, key or paid call; nothing is sent or published by the new code. Evidence: unit tests (below) and a production build; no browser run of the full Generate flow with Pause/Resume and no production run.

### Already in RNE (not touched)
`retryProspect`, `retryPlan`, `retryCostMessage`, `failedProspects`, `mergeRetriedLinks`, `generateCampaign({ only, payLipsync })`, `lipsyncContacts({ only })`, `captureSites({ only })`, `research/selectedItem.js`, the research approval state (`research/state.js` `approve`, kept across a rescan of the same site) and the page server's `sanitizeVariant` / `applyVariantToPuck` base.

### Slice A (OHB 539), ported
| Item | Where in RNE |
| --- | --- |
| New pure module: scope rule (`generationScope`), run record (`newBatch`, `restartItems`, `setStep`, `setState`, row text and counts, `pendingIds`, `isResumable`, `interrupted`), per-owner storage, `voiceEach`, `carryVariants`, `publishedVariantsOf`, `needsSpeechRequest`, `createDoneFlusher`, `scopeContacts`, `subsetNeedsSnapshot`, `composedFailed`, `droppedClips`, `windowChanged` | `src/lib/outreach/batchRun.js` (copied; the prospect cap `HARD_MAX` is RNE's `MAX_CONTACTS` from `draft.js` because RNE has no `bulkCampaign.js`) |
| Voice failures count as failures; retrying a failed voice also redoes the lip-sync that depends on it; `regeneratePlan`; `retryCostMessage` options (`lipsyncCached`, `localVoice`, `verb`) | `src/lib/outreach/prospectRetry.js` |
| `isLipsyncCached`; `lipsyncContacts` `beforeJob` (Pause hook) and `onContact` (per-prospect progress) | `src/lib/outreach/lipsync.js` (RNE already had `only`) |
| `sitesToCapture(draft, ids)` for a subset run; `saveDraft` returns whether it saved | `src/lib/outreach/draft.js` |
| Studio wiring: approved-only generation scope with the note and "Generate everyone instead"; per-prospect progress rows; Retry and Regenerate one prospect (`singleRunCost` asks before any paid speech or lip-sync request, also for a website-only retry with an unsaved greeting); Pause / Resume with a persisted run record and a Resume banner after a reload; `voiceEach` isolation so one voice failure is that prospect's (`draft.voiceErrors` feeds Needs attention); `carryVariants` / `publishedVariants` / `publishedLipsyncSeconds` so a subset run never changes another prospect's published greeting or lip-sync clip; `subsetNeedsSnapshot`, `windowChanged` and `droppedClips` stop before anything is paid or published; `createDoneFlusher` (a prospect is "done" only after its result was saved; `persist` now returns whether it saved); `captureProfiles(ids)` scoped and one failing card no longer stops the run; Pause holds inside website capture, profile cards, voicing, lip-sync and thumbnails | `src/components/OutreachStudio.js` (`generateCampaign`, `singleRunCost`, `retryProspect`, `regenerateProspect`, `resumeSavedRun`, `renderProgress`, `renderResumeBanner`, `renderAttention`, `makeThumbnails({ onItem })`) |
| Voiced-prospect rule | VO-09's `(lip-sync on) or not hasUsableClip` is kept, as a small `voicedContactsOf` helper in the studio, so a prospect whose own recorded clip plays is still never voiced or charged |

### Slice A, skipped
| Item | Why |
| --- | --- |
| `thumb/studioBridge.js` `hold` hook (Pause between composed-layout pictures) | RNE has no composed-layout thumbnail run (`thumb/studioBridge.js` does not exist), so there is nothing to hold; its Pause points are the per-prospect thumbnail loop. |
| `docs/features/studio/video-outreach-batch-reliability.md`, `docs/video-outreach/IMPLEMENTATION.md`, `docs/features/README.md` | OHB-only doc tree; the behaviour is recorded in `src/data/askKb/outreach.json` and here. |
| `scripts/e2e-outreach-vo10/batch.cjs` | Drives OHB's iframe-hosted studio; RNE has no equivalent harness. Not run. |
| OHB's name-clip helpers `voicedContacts`, `eligibleClips`, `publishedSnapshot` | RNE's VO-09 repair tracks name clips through `usableClips`, `hasUsableClip` and `nameClipsPublished`; they stay as they are. |

### Slice B (OHB 537), ported
| Item | Where in RNE |
| --- | --- |
| Nine approved variables (price, headline, call-to-action text, booking link, purchase link, phone, email, address, brand colour) with validation, approve / reject / take back, per-field trail (10), researched-price expiry (one day), candidates from the scan, drift warning, `variantFields` / `cleanVariantFields`, `variableLines`, `pageLinkKind` | `src/lib/outreach/research/approvedVars.js` (`profileRevisionOf` and the `[add: ...]` gap marker are local because RNE has no `review/approvals.js` or `research/itemShape.js`) |
| Tokens `price`, `headline`, `ctatext`, `bookinglink`, `purchaselink`, `businessphone`, `businessemail`, `businessaddress`, `brandcolor` fill scripts, emails and thumbnails; an approved link beats the chosen item's own link of the same token; unapproved ones are dropped with a reason | `research/personalize.js` (`researchValues`, `RESEARCH_TOKENS`) |
| "Details for pages and messages" card with its own approval history, mounted in the prospect's Research details | `src/components/outreach/ApprovedVarsCard.js`, `ResearchPanel.js`, `src/lib/outreach/review/trail.js` (variables only, see below) |
| Page server: allow-list for `price` / `priceMethod` / `priceReadAt` and `contact`, HTML stripped from text fields, `dropExpiredPrice` / `PRICE_TTL_MS`, `ContactDetails` and hero price label in `applyVariantToPuck`, expiry also in `getContactVariant`; booking-host rule shared in `enhance/calendarHosts.js` (`templates.js` re-exports `isCalendarUrl`) | `src/lib/landingPages/enhance/variants.js`, `enhance/calendarHosts.js`, `server/contactVariant.js`, `templates.js` |

### Slice B, skipped
| Item | Why |
| --- | --- |
| `research/facts.js` `provenance`, `research/messagePack.js` "Approved business details" | RNE has no `facts.js` or `messagePack.js` (the message preview is `research/messages.js`, which fills tokens through `researchValues` and so already picks the approved values up). `variableLines()` is exported and tested for when a message pack exists. |
| `personalPage.approvedProfileFor`, `prospectPage.buildProspectVariant` (`approvedVars` into the page variant) | RNE has no personal-page variant builder (`prospectPage.js` here builds a whole page from the research profile). `variantFields()` / `cleanVariantFields()` are the ready, tested hand-over; the server side that would receive a variant is ported and tested. Nothing unapproved can reach a page because nothing from here is sent to one. |
| `review/approvals.js` history (`stamp`, `trailOf`, `TRAIL_MAX`) and the ReviewPanel "Approval history" | RNE has no Review card or review records. The trail of approved variables is shown on the details card itself and `review/trail.js` is variables only. |
| `scripts/e2e-outreach-vo10b/render.cjs`, OHB docs | OHB-specific (the render test that feeds it is ported; its `E2E_OUT` writer was left out). |

### Tests (all of the new ones fail on the code before this port)
`src/lib/outreach/__tests__/batchRun.test.js` (41), `research/approvedVars.test.ts`, `research/approvedVarsPanel.test.ts`, `research/approvedVarsNoSend.test.ts`, `review-trail.test.ts`, `src/lib/landingPages/__tests__/approvedVariantFields.test.js`, `approvedVariantRender.test.jsx`; `prospectRetry.test.js` updated for the new `voice` field of a plan.

### VO-10 merge ledger and what is still to port (docs-only tracker, checked against the GitHub API on 2026-12-29)

Every row was read from `gh api repos/<owner>/<repo>/pulls/<n>` (`merged`, `merge_commit_sha`, `merged_at`, `base.ref`). RNE merges go to `develop`; OpenHiggsBolt (OHB) merges go to `main`. GitHub reports each of these pull requests as `merged: true`.

| VO-10 slice | RNE PR | RNE merge commit on `develop` | OHB PR | OHB merge commit on `main` | OHB merged at (UTC) | In RNE |
| --- | --- | --- | --- | --- | --- | --- |
| A: batch reliability | 694 (A and B together) | `608f9d52dd7480b42406dd443592b1d317655207` (2026-12-28T23:29:25Z) | 539 | `ad27e10e0323bfa608c00af5109c77416abb413e` | 2026-12-28T20:12:53Z | Yes, via 694 |
| B: approved business variables | 694 (same PR) | `608f9d52dd7480b42406dd443592b1d317655207` | 537 | `06fea344dc47e4e44859ee7aec38321254e49137` | 2026-12-28T19:45:06Z | Yes, via 694 |
| C: thumbnails on pages, draft pages review and sharing | 707 | `4255933e6e279ac6ea9572c798654f1f3e862cf0` | 543 | `17c8c33844a35e40a495538794e4e1401ba9c5d0` | 2026-12-28T20:53:56Z | Yes, via 707 (merged; see the C hand-over list below) |
| D1: Lead Finder follows the OpenStreetMap usage policies | 708 | `bfbf865867f58337527ccee4fca0969239d09405` | 544 | `992436fd161865c8ce0b832d86e79ca04493a3a1` | 2026-12-29T00:21:02Z | Yes, via 708 (merged) |
| D2: honest engagement analytics | 709 | `dd75366916209f69de44fa40e672d58c831f5384` | 541 | `ae6cc9ec115f6d81f20329fed2c1260c9dd8b089` | 2026-12-28T20:37:16Z | Yes, via 709 (merged) |

**Ported to RNE (A and B, via PR 694), with the documented skips (see the two "skipped" tables above):** slice A is ported except the composed-layout thumbnail Pause hook (RNE has no `thumb/studioBridge.js`). Slice B is ported except the pieces that need files RNE does not have: there is no personal-page variant builder, no Review card, no `research/facts.js` and no `research/messagePack.js`. So at PR 694 approved variables reached scripts, emails and thumbnails but not personal pages; the personal-page builder, preview and approval then arrived with PR 707 (see below).

### Slice D2 (OHB 541): honest engagement analytics (merged as RNE 709, `dd75366916209f69de44fa40e672d58c831f5384`)

Ported: the null-versus-0 report (`mapEngagement`, `mapThumbnails`, `reportRows`, `reportTotals`, `countText`, `rateText`, `LEGEND`), rates with denominators, the per-prospect Watch time column (CSV blank when not measured), button clicks labelled "not bookings", the thumbnail "not measured" state and `engagementReconcile.js` (all in `src/lib/outreach/engagementReport.js`, `engagementReconcile.js` and `src/components/outreach/EngagementReport.js`). Test: `tests/outreach/engagementHonesty.vitest.test.js` (synthetic data only).

Also done here (the known follow-up in OHB 541): `OutreachStudio.js` used to summarise a campaign whose stats were not loaded as all zeros, so the comparison table showed zeros. It now calls `campaignsForReport(...)` (new, in `engagementReport.js`), which passes no summary for a campaign that is not loaded or failed to load; `compareCampaigns` keeps it as an unmeasured row and the table shows "not measured" and "Numbers not loaded".

Skipped: `CampaignInsights.js` (the engagement card, with "Clicked to book" versus "Booking confirmed") and `engagement.js` (`buildEngagement`, `summarizeEngagement`, `scoreEngagement`, `bookingsConfirmed`) do not exist in RNE, so the booking-click versus confirmed-booking split has nothing to attach to here (RNE's landing-page analytics in `src/lib/landingPages/enhance/analyticsModel.js` is a different feature and was not part of OHB 541). Also skipped: `scripts/e2e-outreach-vo10d2/render.cjs` (OHB-specific browser proof) and OHB's docs pages (RNE records the change in the Video Outreach guide `src/data/askKb/outreach.json`).

**Still to port to RNE from slices A to D2:** nothing; all of them are merged into `develop` (see the ledger above and the "VO-10 status" section at the top).


### Slice D1 (OHB 544): Lead Finder follows the OpenStreetMap usage policies (merged as RNE 708, `bfbf865867f58337527ccee4fca0969239d09405`)

Ported from OHB 544 (including its later review fixes: 24 h Retry-After ceiling, remaining-backoff reporting, hints from current eligibility). RNE keeps one copy of the finder server code, under `netlify/functions/_personalization/src/server/businessDiscovery/`; OHB's `src/server` and `netlify/functions/_personalization` mirror collapse to that one place here, and OHB's `src/shared/personalization` maps to `src/features/personalization/shared/personalization`.

| Piece | RNE location |
| --- | --- |
| One shared Nominatim client (gate of at least 1.1 s, bounded cache, Retry-After memory, generic User-Agent), used by the finder geocoder, the business search and the Outreach site-shot map | `businessDiscovery/nominatimClient.ts`, `nominatimProvider.ts`, `nominatimSearchProvider.ts`, `nominatimRateGate.ts`, `app/api/outreach/site-shot/route.ts` |
| Overpass: one endpoint at a time with fallback, 1 s start gate, bounded cache, per-request timeout that covers the body read, result limit 50 | `businessDiscovery/overpassProvider.ts`, `startGate.ts`, `osmPolicy.ts` |
| `OSM_RATE_LIMITED` (502 with `retryAfterSeconds`) and the attribution in the find-businesses answer | `app/api/personalization/find-businesses/route.ts` |
| "© OpenStreetMap contributors (ODbL)" under results (Modal and guided step), opt-in trailing CSV row, and the Video Outreach CSV import skipping exactly that row | `OsmAttribution.tsx`, `PersonalizationModal.tsx`, `guided/StepFindBusiness.tsx`, `leadInsights.ts`, `src/lib/landingPages/csv.js` |

Tests: `businessDiscovery/__tests__/zz-osm-usage-policy.test.ts`, `zz-osm-review-fixes.test.ts`, the rewritten `zz-fix-lead-finder-resilience.test.ts`, `netlify/functions/_personalization/tests/osmSharedGeocoder.vitest.test.ts`, `outreachSiteShot.vitest.test.ts`, `__tests__/osmAttribution.test.tsx`, `src/lib/landingPages/__tests__/csv.test.js`. All are mocked-service tests: nothing reached the real Overpass or Nominatim.

Skipped: OHB's own docs pages (`docs/features/studio/video-outreach-lead-finder-osm-policy.md`, the IMPLEMENTATION.md section; RNE records this in the Lead Finder guide `src/data/askKb/leadfinder.json`) and the duplicate `src/server` mirror. The older lightweight finder backend `netlify/functions/_businessDiscovery.js` (used by `personalizer-api.js`) was only trimmed (the `z.overpass-api.de` alias dropped, the credit added to its answer); it already tries Overpass endpoints one at a time and caches.

**Still to port to RNE from slices A to D2:** nothing; all of them are merged into `develop` (see the ledger above and the "VO-10 status" section at the top).

**Ported by the slice C / B hand-over PR (`feat/vo-10-rne-pages-sharing`, merged as RNE 707, `4255933e6e279ac6ea9572c798654f1f3e862cf0`):**
- Personal-page variant builder: `src/lib/outreach/prospectVariant.js` (`buildProspectVariant`) and `personalPage.js` (`approvedProfileFor`, `factsStatusOf`, `planPersonalPage`, `createPageMaker`). It reads RNE's existing research records (`rec.approved`, `rec.overrides`, `rec.approved.vars`, the `outreach_research_*` store), so no second store and no new table. Only https / tel / mailto, supported calendar and checkout hosts, one-day researched-price expiry, owner approval required, nothing of another prospect; the sender's own button text wins over the approved call-to-action text.
- Slice C: the prospect's own thumbnail as the page's video poster (variant key `poster`) and og:image on their personal link only (`variantThumbnail`: https, 2048 or fewer, no credentials or secret query, not .gif; `enhance/publishing.js`, `netlify/edge-functions/page-meta.js`); `?preview=1` honoured only when the page server says the signed-in viewer owns the page, then nothing is recorded or submitted, including in the embedded `/watch` player (the page adds `consent=off&preview=1` to it only after that server check); for that verified owner the `contact` action also returns a held (link-revoked) prospect's own variant so the draft can be looked at before it is ticked, while anonymous, other-user and unverifiable-token requests get the generic page exactly as before (`landing-pages-server.js`, `server/contactVariant.js`); a personal page link keeps the campaign link's player parameters, but a link the server says is turned off (`held: true` in the `contact` answer) ignores them on the page and in the embedded player; approval changes are locked while Publish, Make drafts or an un-tick's revoke is running; a page is approved again whenever its content (values, not only labels) changes (`contentKey`); bulk draft pages with a tick table (`components/outreach/PageReview.js`, `PageReviewPanel.js`, `lib/outreach/pageShare.js`, `personalPagesState.js`, `personalPageHost.js`, `personalPagePublish.js`); Publish revokes every unticked link first and fails closed, with exact counts in its confirm; Update on a live page holds the link until ticked again; CSV, copy links, QR, email text; a test that the code sends nothing.
- Price on the page: RNE's default design holds a greeting in the hero label, so `applyVariantToPuck` now puts the price on the hero's list of short points ("Price: ...") when the label is taken.
- Adaptations: RNE has one live campaign page and each personal link is its `?c=` link, so a "draft" is made by switching that prospect's link off first and storing the variant behind it; the status is derived from the research record (RNE has no Review card). Skipped: OHB `thumb/studioBridge`, the bulk-driver glue and page migrations (RNE reuses its tables), and OHB-only docs and e2e scripts.
- Tests: `outreach/__tests__/personalPageVariant.test.js`, `pageShare.test.js`, `pageReviewPanel.test.js` and `landingPages/__tests__/personalPreview.test.js`.

**Limitations (the same honest list as the VO-10 slice documents):**
- The evidence is mocked or synthetic only: unit tests and a production build (for RNE), and stand-in or synthetic data in OHB.
- Nothing was verified against live Overpass or Nominatim, a live Supabase project, real traffic, or a deployed page.
- No browser run of the full Generate flow with Pause/Resume in RNE, and no production run of either app.
- Nothing in VO-10 is production-verified (VO-12 is not done).

## One approval store with OpenHiggsBolt (unify-approval-stores)

The shared Supabase project had two pairs of tables for the same job: this app's `outreach_research_profiles` / `outreach_research_approvals` and OpenHiggsBolt's `outreach_business_profiles` / `outreach_prospect_reviews`. **Survivor: this app's pair.** Checked read-only in the live database: all four tables exist with 0 rows, identical owner rule (`clerk_user_id` = JWT `sub`); the survivor has per-command policies and a trigger that makes the revision advance by exactly one, and its per-prospect `record` already holds approved facts, overrides, sources and review decisions (a superset of the other pair).

- `src/lib/outreach/research/approvalContract.js` is the shared contract (identical file in OpenHiggsBolt): table names, sha-256 row ids and the two keys Video Outreach adds beside this app's record (`approvalReview`, `businessApproval`). Each writer changes only its own key.
- `cloudSync.js` `pullApprovals` now ignores a row that has no finished research record (a row OpenHiggsBolt made only for its own keys), so it never appears as a prospect. A pulled record keeps the other app's key and writes it back unchanged.
- `supabase/migrations/20261229090000_unify_outreach_approval_stores.sql` (same file in OpenHiggsBolt) copies existing rows from the old pair into the survivor: insert only, `on conflict do nothing`, owner kept, no policy/grant/trigger change. **Status update 2026-12-29:** this file was merged with RNE 704 (`c04f329310eff6c0e33d211956ee3340409cf435`); it is **not applied**; checked live on 2026-12-29: not in the migration history, and all four approval tables are empty (0 rows, 0 owners), so the copy would move nothing today. Apply it only if rows appear in the old pair before cut-over; the apps read the old pair as a fallback (the migration applied for VO-10 is the video-replies one, recorded at the top of this file). The old tables stay readable (OpenHiggsBolt reads them as a fallback) and are not dropped.
- Tests: `src/lib/outreach/__tests__/research/unifiedstore.test.ts` (8; the "not shown as a prospect" case fails on the previous code).
- Not verified: nothing applied to the live database, no round trip between the two apps with real sign-ins. The same prospect is not matched across apps (each names prospects differently); businesses live under the reserved campaign `ohb_business`.
