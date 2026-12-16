# Blockers

- **No WebGPU in the sandbox:** WebGPU paths can only be unit-tested here.
- **github.com root returned 400:** engines distributed only through GitHub releases need another source (npm/HF).
- **kokoro-js is English only:** multilingual Kokoro needs a separate phonemizer.
- **HeadTTS is English only.**
- **Chatterbox, Qwen3-TTS:** no browser build; need a worker. Voice cloning out of scope. Client and worker spec are written (see Beam worker below); nothing has run on a GPU.
- **Supertonic licence:** OpenRAIL-M has use restrictions; the owner must confirm they are acceptable.
- **soundtouchjs is LGPL-2.1:** needs a licence decision before bundling.

## Translation to ar / zh / ja (2026-12-15): what works and what does not
Evidence: `docs/evidence/smart-speech/translation/` (README.txt explains how to read it). Real runs in headless Chromium through the same `translateLine`, registry, worker and quality check the Smart Speech Translate button uses.
**Works (passes the unchanged quality check; tokens, brand, URL, name and price kept):** en to ar, zh and ja, 3 test lines each, with M2M100 (480 MB) chosen automatically for these targets. Read by the person who wrote this note, not by a native speaker; every ar/zh/ja result still carries "this pair has not been read by a person".
- **ar:** all three lines read well, one odd phrase. **zh:** readable, stiff on two lines. **ja:** one line good; two lines use the "pieces" fallback (names and links kept, the words between translated separately) and read poorly.
What was wrong and is fixed:
- M2M100 had no length limit tied to the sentence and was run in padded batches: it ran on and appended French after Japanese. Now one sentence per call with a token cap (`ml.worker.js`).
- `[[n]]` / `ZQXnZQX` placeholders are dropped or garbled by the small models for these targets; `<n>`, `[n]` and the word itself ("literal") are tried first for ar/zh/ja, and Japanese tries stand-in names first (M2M100 copies them).
- The length check compared the Latin source (including the URL and token text) with CJK output, so a correct short Chinese line was rejected as "most of the sentence is missing". The source now has the protected words taken out, as the output already did. The thresholds are unchanged and the garbage tests still fail.
- `splitSegments` assumed placeholders sat in the order they were numbered; with two protected words in the "pieces" fallback this left `ZQX2ZQX` in the output. Fixed and tested.
- Prices stay in the sentence and the number must come back unchanged (a stand-in for a price was transliterated like a name).
Still not good:
- **OPUS-MT en-ar / en-zh (q8, 120 MB)** pass the check but read worse than M2M100 ("Reply to this video to confirm" became "the to video to confirmation" in Arabic with q8; the fp32 file of the same model read correctly but is 440 MB and still worse than M2M100 on the Arabic welcome line, so it was not added). They stay as the cheaper choice and as the fallback when the device reports too little memory.
- **en to ja has no usable OPUS-MT model:** `Xenova/opus-mt-en-jap` is trained on Bible text and returns unrelated sentences (`opus-en-jap-node.txt`). `opus-mt-en-ja` does not exist on the hub.
- **NLLB-200 (better ja) is CC-BY-NC-4.0:** non-commercial, so not usable here.
- **Memory:** M2M100 puts the browser tab at about 2.8 GB (measured). In this shared sandbox the tab was killed by the out-of-memory killer several times while other work ran; the app leaves M2M100 out when the browser reports less than 8 GB (`navigator.deviceMemory`, 40% budget; it reports no more than 8, and nothing in Firefox or Safari, where there is no limit); the small model is then used for ar/zh and ja has no provider. A worker-side fix (a smaller or sharded model) is not done.
- **The quality check cannot judge meaning.** The Arabic OPUS line above passes it. Only a native speaker can say a line is right; none of these pairs has been read by one.
- The dubbing flow still does not offer ar/zh/ja: it switches M2M100 off and was not run with these languages.
- **Chrome built-in Translator / LanguageDetector:** the APIs exist in this Chromium (v158) but `availability()` is `downloadable` for every pair, `create()` hung for 20 s with no download event (the language pack host is not reachable from here), and the detector is `unavailable`. The provider code only uses a pair that is already `available`, so no real browser translation was seen. Unverified.

## Audio loudness and mix (2026-12-13)
- **Pitch-preserving speed for narration: not built.** `soundtouchjs` is LGPL-2.1 (licence decision pending, above). Remotion's web renderer ships its own `toneFrequency` pitch shifter that could be paired with `playbackRate`; it was not evaluated for quality or licence terms here.
- **Limiter is per video frame (about 33 ms at 30 fps), not sample-accurate.** It lowers a whole frame (plus 3 frames ahead and 6 to release) where the sum would pass -1.5 dBFS. Measured: it keeps the export at -1.4 dBTP with no full-scale samples, but a big reduction (5.7 dB in the stress render) is a short audible dip. A sample-accurate limiter needs a hook in the renderer's mixer, which Remotion's web renderer does not expose.
- **Loudness is measured on the whole file, not on the trimmed part**, and on the stereo down-mix as delivered (a mono clip counts twice, +3 LU, as in the export).
- **Panel not clicked in a real browser:** the harness ran the same measurement and gain functions and the real export; the Audio panel buttons are covered by jsdom tests only.
- **Narration was not regenerated for this run:** the real Supertonic F1 clip from an earlier run was reused (the model crashed the tab under memory pressure from parallel builds).
- Evidence: `docs/evidence/smart-speech/audio-mix/`.

## Sherpa-ONNX (2026-12-13): what runs, what does not
Runs and verified in Chromium: VAD, offline ASR (Whisper tiny/base, SenseVoice), per-segment language tag, SenseVoice token times. Evidence: `docs/evidence/smart-speech/sherpa-run.txt`.
- **npm `sherpa-onnx` (2.0.4):** its wasm is the Node build (`sherpa-onnx-wasm-nodejs`, needs `fs`/Node glue); not usable in a browser. The runtime is vendored from the k2-fsa Hugging Face Space `web-assembly-vad-asr-sherpa-onnx-zh-zipformer-ctc` instead (12 MB, Apache-2.0; hashes and the two edits in `public/vendor/sherpa/NOTICE.md`). The Space bundles a 367 MB Chinese model; only the 0.6 MB Silero VAD part was kept.
- **Each Space build is one feature:** VAD+ASR, TTS, and speech enhancement are three separate 11-13 MB wasm files; the VAD+ASR build exports no TTS, enhancement, diarization, punctuation, tagging or standalone spoken-language-ID functions. Each extra feature means another vendored wasm (and for TTS a different worker).
- **Whisper through sherpa gives no word times:** `enableTokenTimestamps` returned nothing. Word times only from SenseVoice (zh, yue, en, ja, ko). Spanish, French, German, Arabic etc. get segment times only.
- **SenseVoice 2025-09-09 export is Cantonese-tuned** (tags everything yue, turns Japanese into Chinese characters): rejected, the 2024-07-17 export is used. SenseVoice's licence is the FunASR model licence (commercial use with attribution), not Apache/MIT: the owner should confirm. One real error seen: zh clip first two characters wrong.
- **Sizes:** Whisper tiny 104 MB, base 160 MB, SenseVoice 240 MB (int8). Large for a "free" feature; the person is asked each time with the size.
- **Not done: sherpa TTS (priority 2).** Not attempted. Reasons: Piper already covers 34 languages with the same Piper models; the languages Piper lacks need MMS voices (CC-BY-NC, excluded for a commercial product) or Kokoro-multi-lang (zh+en only, 380 MB plus an espeak-ng-data tree of hundreds of files), and the TTS wasm is another 13 MB build with a different worker. Hindi Piper voices (csukuangfj/vits-piper-hi_IN-*) exist but need espeak-ng-data fetched file by file.
- **Not done: speech enhancement** is proven to run (GTCRN 0.5 MB; SNR 0.5 -> 8.3 dB on synthetic noise) but needs its own 13 MB wasm and a UI home; not vendored. Diarization (pyannote 6 MB), punctuation (294 MB), audio tagging, source separation: not tried (the app already has pyannote and CLAP through Transformers.js).
- **No UI control yet:** nothing in the windows lets a person pick a sherpa model. Integration point today: `buildTtsTiming` uses SenseVoice word times for zh/yue/en/ja/ko once the person has agreed to that model (it never asks or downloads there); AutoSync/dubbing callers use `transcribeOnDevice`, `detectSpeechSegments` and `sherpaWordTranscriber` from `agent/sherpaSpeech.js`.
- **Not measured:** comparison with the existing Whisper-base timestamped path on the same audio (the browser ran out of memory when both models were loaded in one run).

## Beam worker for Chatterbox and Qwen3-TTS (2026-12-13)
- **No existing backend to reuse:** the repo has no Beam integration and no function that serves open TTS models, so the worker is a new Beam app (`backend/beam/speech_worker`), deployed by the owner to their own workspace. The app never deploys or calls it unless the person turns it on and approves each job.
- **Beam is not authenticated in this sandbox:** `api.beam.cloud/v2/*` answered 401 "Authentication credentials were not provided", so nothing about the Beam account could be inspected, and nothing was deployed or run.
- **Not verified, needs the owner:** deployment (`beam deploy`, a GPU such as A10G billed per second, first job downloads several GB of weights), the Beam secret `SPEECH_WORKER_TOKEN`, and one real job per engine to hear and Whisper-check the output. Cost: estimate only, roughly a few cents per short line plus up to the keep-warm tail; the owner sets `USD_PER_HOUR` from their Beam price.
- **CORS and auth unverified:** the app calls the worker straight from the browser. Beam's own token auth (`authorized=True`) may reject the CORS preflight, so the deployment uses `authorized=False` with its own bearer check; anyone who learns the URL can still wake the container (cost). Needs one real browser call to confirm.
- **Model API calls unverified on a GPU:** `ChatterboxMultilingualTTS.generate(text, language_id, exaggeration, cfg_weight)` and `Qwen3TTSModel.generate_custom_voice(text, language, speaker, instruct)` were checked against the published packages (chatterbox-tts 0.1.7, qwen-tts 0.1.1) and model cards, not executed. Chatterbox V3 weights need a release that accepts `t3_model` (set `CHATTERBOX_T3_MODEL`).
- **Cancel:** a queued job never starts; a job already on the GPU cannot be interrupted, so it finishes and is billed, and the audio is discarded.
- **Dependency conflict:** chatterbox-tts pins transformers 5.2.0 and qwen-tts pins 4.57.3, so they are two deployments, not one.

## Video analyzer (Analyze video panel), 2026-12-13
- **Object, product and service recognition, "activity recognition", semantic visual matching, relevance scoring:** not built. The panel offers CLIP scene labels (about 90 MB) and Florence-2 captions (about 240 MB); both are opt-in automatic suggestions and say so. CLIP with generic labels is weak: on the presenter clip its best guess was a wrong label at 33%, so labels under 45% are dropped. Nothing matches scenes to the business or scores relevance.
- **WebGPU:** none in the sandbox, so CLIP and Florence-2 were run on WASM only (CLIP 12 s, Florence-2 48 s including the 240 MB download, one scene).
- **No-WebCodecs fallback:** the <video>-element reader (`structureFallback.ts`) is used when the worker cannot decode a file or the browser has no WebCodecs. It is unit-tested for its shared parts only; it was not run in a browser without WebCodecs here.
- **Motion template metadata in the real modal:** the template path (scenes from the template's own timing and text) is verified on the harness with a template object and unit-tested, but not with a catalog Motion template chosen in the real Personalization Modal.
- **Tesseract OCR** reads only English (`eng`) in this release; other languages would each need their own data download and a language choice.
- **Large videos:** files over 400 MB are refused; the whole file is read into memory once to hash it and hand it to the worker.
- **Real Personalization Modal run:** `tests/e2e/video-analyzer.spec.js` (APP_MODAL=...) opens the real app modal and drives the panel and the Smart Speech window. Run against a full `dev-ui-check` server it crashed the Chromium renderer twice ("Target crashed" / "Page crashed") while the machine was at about 14 of 16 GB shared by several agents, before reaching the panel. The same panel passes in real Chromium on the bare harness (`scripts/video-analyzer/harness`) and is unit-tested mounted through the modal's context and the real `useSpokenLine`. Re-run it on a machine with free memory.
- **Dev-server note:** the first load of the local-AI modules in a fresh `vite` dev server can trigger one "optimized dependencies changed" reload mid-analysis; the analysis then restarts from the saved stages. Not seen in a production build.

## Dubbing (free, local): what is not done (2026-12-13)
- **No voice/music separation.** The original voice cannot be removed from a mixed track. The dub mutes or lowers (about 16 dB) the original inside each detected speech window, so music in those windows dips too (about 70% of the 14 s test clip, because narration fills most of it). A source-separation model (for example Demucs/MDX in a worker) is the next step; none was added.
- **Panel not driven in the full app.** The Spoken personalization > Dub panel is covered by jsdom tests, and the pipeline was run for real in Chromium, but the full app (dev server + Personalize modal) crashed the sandbox browser under memory pressure from other processes, so `tests/e2e/dub-local-app.spec.js` was written but not run to a pass.
- **Source language** is guessed from the transcript words (en, es, fr, de, it, ja, zh, ar, hi, ru); there is no acoustic language detection. The person can pick it.
- **Translation quality** is not judged by the checks: the French run mangled one word and dropped "now". Only en to es/fr/de (and back) are marked as read; every other offered pair carries the unread-pair warning. ar, zh, ja output is not offered.
- **Speakers** are not told apart; very long videos are limited to 10 minutes (whole-file decode).
- **MP4 copy path** needs a video codec the MP4/WebM container can carry as is (H.264, HEVC, VP9, AV1 in MP4); otherwise the panel says so and the dub is added to the project video for the app's own export.

## Quality checks: what could not be verified here
- Black-frame sampling of the exported MP4 is unit-tested (`mediaStats.ts`, `exportQa.test.ts`) but not proven on a real file: this sandbox Chromium has no H.264 decoder, so the start, middle and end frames cannot be decoded and the panel says "not checked" (never "passed"). A real browser with WebCodecs H.264 is needed to see the pass or fail.
- The "Verify timing (downloads Whisper, 80 MB)" button is unit-tested and wired, but a real Smart Speech run followed by the button press (and the 80 MB download) was not repeated with the panel open.
- The Timeline Studio (CineGen) Quality check dialog is unit-tested (`timeline-qa.test.ts`) but was not driven in a browser. The legacy `TimelineEditorPage.jsx` is not routed in the live app, so it was not wired.
- Rendering in the sandbox browser tab is memory heavy: the tab was killed by the container's memory limit in several runs while other work shared the machine. The break-and-fix run therefore stops at the render dialog; the post-export list comes from a separate clean render (`docs/evidence/smart-speech/quality-checks/export-qa-checks.json`).

## Batch personalized MP4 videos (real run, 2026-12-13)
- **Memory:** the render page's browser process tree grew from about 1.3 GB to about 7 GB over 100 videos (JS heap stayed near 160 MB, so the growth is outside the JS heap: wasm, decoded audio, encoder buffers). In this shared 16 GB sandbox the browser was killed twice by the out-of-memory killer during the 100-recipient run; the checkpoints let it resume with nothing lost. Not fixed. A fresh page per N videos, or rendering in a worker, are the next things to try. The concurrency control is limited to 3 and the default is 1 for this reason.
- **Rendering is on the page main thread, one video at a time** (the export path allows a single render). "Optional worker execution" is not started.
- **Timing is estimated for Piper and Local voices.** Word-synchronised captions and visual sync are only applied when timing is verified, so batch videos made with these voices have none. Only the Head voice gives native timing; it was not run in a batch.
- **The default design has no offer or call-to-action text layer.** The offer is spoken (Whisper confirmed) but only shows on screen if the design has a text layer using the offer token; OCR found the offer on screen in 0 of 10 videos and the call to action in 5 of 10 (frames sampled at 3 moments).
- **Piper voice files are fetched from the unpinned `main` branch** of the voices repository (no checksum), so the model revision recorded in each manifest says "unpinned".
- **Speech cache hit rate is 0 by design on a first run:** the recipient is part of the cache key, so no two recipients share speech. Hits only happen when the same recipient is regenerated (retry, re-run).
- **Whisper-small misheard 1 of 10 first names ("Aisha" as "Asia") and one business name ("Blue Lake" as "Boo Lake"); the written script and manifest are correct.** The check therefore also scores which script each transcript is closest to (10 of 10 closest to its own).
- **Whole-project `tsc` cannot run** because of a syntax error in an unrelated file (`apps/director/...Sidebar.tsx`); the new files were checked with vitest and eslint only.
- **Playwright could not use the file chooser or the native save dialog headlessly:** ZIP streaming was tested with a file handle backed by the browser's private file system; CSV file upload was not driven (paste was).
- **Dev server cache:** worktrees sharing one `node_modules` share Vite's dependency cache, which produces 504 "Outdated Optimize Dep" errors when several dev servers run; a private `cacheDir` fixes it.

## Timeline export at the default 1080p preset (open, cause not isolated)
Earlier timeline runs sat at "Rendering... 0%" for 20 minutes on the default 1080p/30 fps preset with the export runner posting no messages. With the Draft 720p preset and a warm dev server the same export finished in about 10 s. I did not retest the default preset after warming, so I cannot say whether it works in this sandbox (no GPU, shared 16 GB machine).
