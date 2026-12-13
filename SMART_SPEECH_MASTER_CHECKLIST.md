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
| SS-ALIGN-01 | Word timing from Whisper (transcribed), labelled; consented download | IMPLEMENTED AND VERIFIED | alignment/alignNarration.ts, speechTiming.js | Real Whisper-base run matched 10/10 words, confidence 0.8, times plausible against the audio. Found and fixed a real bug (recogniser words carry spaces). Accuracy vs a gold alignment not measured. Estimated stays flagged and never moves visuals. |
| SS-ALIGN-02 | WhisperX / Stable-TS / MFA / Silero VAD | NOT STARTED | - | Silence trim only (energy based). |
| SS-FIT-01 | Duration fitting at insert time (trim silence, faster re-speak, opt-in extend, warn) | CONNECTED BUT NOT VERIFIED | agent/speechFit.js, smartSpeechModal.js, useSpokenLine.ts getTarget, TimelineEditorPage.jsx getTarget | Unit + window tests (re-speak at faster speed, warning requires second press, nothing cut). Not yet verified in a real exported MP4. Pitch kept by native model speed, not DSP stretch. |
| SS-SYNC-01 | Brand layers appear when their words are spoken | IMPLEMENTED AND VERIFIED | localAI/speech/applySpeech.ts, useSpokenLine.ts | Real render (Whisper-base word times): 'Hi Sarah' appears at ~1.0 s, 'Acme Dental' at ~2.3 s (spoken ~2.4 s); nothing at 0.6 s. Frames: docs/evidence/smart-speech/synced-frames.png. Applied only from verified timing. Harness calls planVisualSync directly; the modal wiring is unit-tested, not click-tested. |
| SS-CAP-01 | Captions from the spoken words, word highlight | IMPLEMENTED AND VERIFIED | applySpeech.ts speechCaptionCues, preview captions | Real render shows karaoke captions highlighting the spoken word (frames file above). Sentence breaks follow the script. Click-path through the modal not browser-tested. |
| SS-TRANS-01 | Token-safe translation | IMPLEMENTED BUT NOT CONNECTED | localAI/speech/protectedTokens.ts | Unit tests only; no UI, no Translator API hook. |
| SS-AUD-01 | Music ducking in the exported MP4 | IMPLEMENTED AND VERIFIED | preview/audioMix.ts | Exported MP4 music band: -27.3 dB before speech, lower during, -27.5/-27.2 dB after (restored); see docs/evidence/smart-speech/mp4-ducking-bands.txt. No UI controls yet (SS-AUD-03). |
| SS-AUD-02 | Denoise, separation, enhancement, stretch | NOT STARTED | - | Demucs/RNNoise/SoundTouch not started. |
| SS-REND-01 | Speech audio reaches the exported MP4 (composition audioTracks -> exportPersonalizedVideo) | IMPLEMENTED AND VERIFIED | preview/PersonalizationComposition.tsx, webExport.ts, scripts/speech-live/mp4-proof/ | Real Chromium render with a real Supertonic WAV: ffprobe = H.264 1920x1080 + AAC 48k stereo, both 8.0 s; extracted audio mean -28.2 dB, speech 1.0-4.65 s; Whisper heard the sentence (0.98). Evidence: docs/evidence/smart-speech/smart-speech-test.*. Harness drives exportPersonalizedVideo directly, not yet the modal buttons (auth). |
| SS-ANALYZE-01 | Video content analyzer (scenes, OCR, Florence/CLIP) | NOT STARTED | - |  |
| SS-MODE-01 | Script modes 1-11 | NOT STARTED | - | Add voiceover/personalize exist from before; none of the new modes. |
| SS-DUB-01 | Dubbing workflow | NOT STARTED | - |  |
| SS-SCRAPE-01 | Scrapling-driven narration + asset sync | NOT STARTED | - |  |
| SS-BATCH-01 | Multilingual batch, recipient-isolated cache | NOT STARTED | BatchPersonalizationQueue.ts (existing) | Existing queue not verified for this feature. |
| SS-QA-01 | Quality check panel | NOT STARTED | - |  |
| SS-TEST-01 | Playwright end-to-end with real MP4 | NOT STARTED | - |  |
| SS-WORKER-01 | Beam on-demand workers | NOT STARTED | - |  |
| SS-SEC-01 | No paid call in free path; no API keys exposed | CONNECTED BUT NOT VERIFIED | multilingualSpeech.js | Never falls back to a paid provider (unit test). Network assertion in a real browser not yet run. |
