# VO-06 parity: Video Outreach recording, audio enhancement, editing and export (remix-new-editor)

Source of the work: OpenHiggsBolt branch `feat/vo-06-complete`, commit `eb3448048e9366a794915a1701d7717be4a02d8b`
(`VO-06: strength test uses the whole stage latency of the denoise worklet`). Every item was checked against this repository
first (path mapping `apps/video-outreach/src/` to `src/`); only what was missing or broken is ported. RNE keeps its own
architecture (journal in `src/lib/outreach/recordingRecovery.js`, `storageGuard.js`, `rnnoise*.js`, Transformers.js 4.3.1 untouched).

Evidence levels used below: **unit** = vitest (jsdom, fakes), **lint** = eslint, **build** = `npm run build` (see the end for
what actually ran). **Nothing here was run in a real browser and nothing was run in production.** Behaviour that needs a real
camera, microphone, AudioWorklet, WebCodecs encoder, File System Access dialog, MediaInfo wasm or Web Locks across real tabs
is covered only by unit tests with fakes.

No new dependencies, tables, migrations, pricing or entitlement changes. No paid APIs, keys or server processing.

## Ported (was missing in RNE)

| Item | Where in RNE | Evidence |
| --- | --- | --- |
| One recording at a time across tabs (Web Lock `smartvideo-recording-session`, refused with a plain message; other studios without recovery are not held to it) | `acquireRecordingSession` in `src/lib/outreach/recordingRecovery.js`; taken in `RecorderModal.startRecording`, released in `stopAllStreams` | unit (`recordingSession.test.js`, `RecorderVo06.test.js`) |
| Only one window may recover or delete a given unfinished take | `claimRecovery` (library function) | unit; **not yet called from the Videos-page recover/discard buttons in `OutreachStudio.js`** (see gaps) |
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

## Remaining gaps (not done, not claimed)

- `claimRecovery` is ported and tested but not yet wired to the Videos-page recover/discard buttons; the existing duplicate guard in `OutreachStudio.js` still applies.
- `presenterFrameCss` (preview proportions identical to the finished video) is ported but RNE's preview still uses `camWindowStyle`.
- The saved presenter location is shared by every studio that opens the recorder (localStorage key `recorder-presenter`).
- No real-browser run of any item (camera/mic, WebCodecs probing, File System Access, MediaInfo wasm, real multi-tab Web Locks, the export runner). Browser compatibility is as documented per API (Web Locks, File System Access and Document Picture-in-Picture are Chromium-only or partial; each has a fallback in the code: no lock = every tab allowed, no picker = normal download).
- Export offers MP4/WebM at 720p/1080p only (what OHB verified); 4K, MOV, MKV are not offered.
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
