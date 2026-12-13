# Smart Speech Global & AutoSync: master checklist

Only IMPLEMENTED AND VERIFIED and EXISTING AND VERIFIED count toward completion. Commit: f53838b0 unless noted.

| ID | Feature | Status | Source / entry point | Evidence and remaining work |
|---|---|---|---|---|
| SS-ARCH-01 | SpeechProvider interface | IMPLEMENTED BUT NOT CONNECTED | localAI/speech/SpeechProvider.ts | Unit tests only; Supertonic path does not go through it yet. Remaining: wrap Kokoro + Supertonic as providers, route selection through the registry. |
| SS-ARCH-02 | SpeechProviderRegistry (capability-driven, free-only selection) | IMPLEMENTED BUT NOT CONNECTED | localAI/speech/SpeechProviderRegistry.ts | Unit tests only. Remaining: call it from the Smart Speech provider choice. |
| SS-ARCH-03 | Browser capability detection | IMPLEMENTED BUT NOT CONNECTED | localAI/speech/browserCapabilities.ts | Unit tests only. |
| SS-ARCH-04 | Local model manager (pinned revision, SHA-256, cache, delete) | CONNECTED BUT NOT VERIFIED | src/lib/editor/ml/supertonic.worker.js | Supertonic only: size+SHA-256 enforced, Cache Storage. Remaining: delete/usage UI, low-memory rules, other models. |
| SS-ARCH-05 | SpeechTimingPlan (canonical) | IMPLEMENTED BUT NOT CONNECTED | localAI/speech/SpeechTimingPlan.ts | Unit tests. Clips store a compact `tts.timing`; the full plan is not yet consumed by preview/export. |
| SS-ENG-01 | Supertonic 3, 31 languages, 10 voices, WASM | IMPLEMENTED AND VERIFIED | supertonic.worker.js, supertonicCore.ts, multilingualSpeech.js | Docs/evidence: 31 languages generated on CPU; en/es/ja/ar through the real worker in Chromium. Only voice F1 checked per language. WebGPU not testable here (no GPU). |
| SS-ENG-02 | Kokoro, 28 English voices listed | CONNECTED BUT NOT VERIFIED | localVoices.js | Voice list added; per-voice generation NOT yet verified. |
| SS-ENG-03 | Kokoro multilingual (54 voices) | BLOCKED BY EXTERNAL DEPENDENCY | - | kokoro-js phonemizer is English only; needs sherpa/eSpeak G2P (spike pending). |
| SS-ENG-04 | HeadTTS (native word/phoneme/viseme) | NOT STARTED | - | English only, MIT. Spike pending. |
| SS-ENG-05 | Sherpa-ONNX / Piper | NOT STARTED | - | Spike pending (npm package available; browser build unverified). |
| SS-ENG-06 | Chatterbox, Qwen3-TTS | BLOCKED BY EXTERNAL DEPENDENCY | - | No browser build; worker-only. Not started. |
| SS-LANG-01 | Language list from verified capabilities | IMPLEMENTED AND VERIFIED | docs/SMART_SPEECH_LANGUAGES.md (generated) | 31 languages; 29 Verified (>=0.92 Whisper similarity), Danish and Hindi flagged Review. |
| SS-UI-01 | Multilingual provider + language picker in Smart Speech window | IMPLEMENTED AND VERIFIED | smartSpeechModal.js, smartSpeech.js | Unit tests + real-modal screenshot. Language code badge added. |
| SS-UI-02 | Full voice library (search, filter, favourites, compare) | NOT STARTED | - |  |
| SS-ALIGN-01 | Alignment (native/transcribed/estimated, labelled) | CONNECTED BUT NOT VERIFIED | alignment/alignNarration.ts, speechTiming.js | Connected to the modal "add" path; estimated unless Whisper is already cached. No real-audio verification of word times yet. |
| SS-ALIGN-02 | WhisperX / Stable-TS / MFA / Silero VAD | NOT STARTED | - | Silence trim only (energy based). |
| SS-FIT-01 | Duration fitting chain | IMPLEMENTED BUT NOT CONNECTED | fitting/durationFit.ts | Unit tests only. Remaining: call at insert time, UI. |
| SS-SYNC-01 | Visual cues from spoken phrases | IMPLEMENTED BUT NOT CONNECTED | alignNarration.ts visualCues | Unit tests only. Remaining: Remotion layer start times. |
| SS-CAP-01 | Captions from resolved speech | IMPLEMENTED BUT NOT CONNECTED | alignNarration.ts captionCues | Cues stored in clip.tts.timing; not yet rendered from it. |
| SS-TRANS-01 | Token-safe translation | IMPLEMENTED BUT NOT CONNECTED | localAI/speech/protectedTokens.ts | Unit tests only; no UI, no Translator API hook. |
| SS-AUD-01 | Music ducking (attack/release/depth) | CONNECTED BUT NOT VERIFIED | preview/audioMix.ts, PersonalizationComposition.tsx | Unit tests; preview uses it. No UI controls, not verified in an exported MP4. |
| SS-AUD-02 | Denoise, separation, enhancement, stretch | NOT STARTED | - | Demucs/RNNoise/SoundTouch not started. |
| SS-REND-01 | Speech audio in exported MP4 (fast + full paths) | NOT STARTED | webExport.ts, preview/PersonalizationComposition.tsx | Code trace: export renders the same composition, which plays `audioTracks` through `<Audio>`, so narration placed in audioTracks should reach the MP4. Not yet verified on a real file, and the link from a timeline Smart Speech clip to the modal's audioTracks is unconfirmed. |
| SS-ANALYZE-01 | Video content analyzer (scenes, OCR, Florence/CLIP) | NOT STARTED | - |  |
| SS-MODE-01 | Script modes 1-11 | NOT STARTED | - | Add voiceover/personalize exist from before; none of the new modes. |
| SS-DUB-01 | Dubbing workflow | NOT STARTED | - |  |
| SS-SCRAPE-01 | Scrapling-driven narration + asset sync | NOT STARTED | - |  |
| SS-BATCH-01 | Multilingual batch, recipient-isolated cache | NOT STARTED | BatchPersonalizationQueue.ts (existing) | Existing queue not verified for this feature. |
| SS-QA-01 | Quality check panel | NOT STARTED | - |  |
| SS-TEST-01 | Playwright end-to-end with real MP4 | NOT STARTED | - |  |
| SS-WORKER-01 | Beam on-demand workers | NOT STARTED | - |  |
| SS-SEC-01 | No paid call in free path; no API keys exposed | CONNECTED BUT NOT VERIFIED | multilingualSpeech.js | Never falls back to a paid provider (unit test). Network assertion in a real browser not yet run. |
