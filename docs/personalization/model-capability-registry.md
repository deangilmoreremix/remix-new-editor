# Model capability registry and licence status

The source of truth is `src/features/personalization/shared/personalization/registry/modelCapabilityRegistry.ts`, and a test pins its rules.
This page explains how to read it. **It is not legal advice.** "Verified" means someone read the upstream model card or manifest; everything
else must be checked before it is used in production.

| Engine | Purpose | Status | Licence | Verified | Languages claimed |
|---|---|---|---|---|---|
| Kokoro 82M (kokoro-js) | Text to speech | production (shipped in CineGen, used by Smart Speech "Local voice") | Apache-2.0 | yes (read by `models-audio.ts` from the model card) | English only |
| Whisper tiny / base / small, timestamped | Transcription | production for captions (shipped); **word timing is approximate** (about 0.2-0.4 s late), so transcript-driven audio replacement is experimental | tiny declared MIT in `localAI/engine.ts`; the app's own consent prompt says Apache-2.0 for the Whisper models | **no** (cards not re-read here, and the two in-repo statements disagree) | none claimed |
| Chatterbox (Transformers.js demo) | Voice cloning | research | unknown | no | none |
| Pocket TTS (Kyutai) | Voice cloning | research | unknown | no | none |
| HeadTTS | Text to speech with visemes | research | unknown | no | none |
| OPUS-MT (Helsinki-NLP) | Translation | research | per language pair, unknown | no | none |
| MediaPipe Face Landmarker | Face tracking | research | unknown | no | none |
| MuseTalk (ONNX conversion) | Lip sync | research | code, weights and sub-models each unchecked | no | none |
| Wav2Lip original weights | Lip sync | **blocked** | non-commercial | no | none |
| Ampixa TalkingHead | Talking photo | research (prototype) | unknown | no | none |
| TalkingHead (3D avatar) + HeadAudio | Prepared avatar | research | unknown | no | none |

Rules enforced by tests:

- Only `production` engines can enable a feature; `research` and `blocked` entries cannot.
- A language appears under `languages` only after it is verified; today translation advertises none.
- No production lip sync, cloning, translation, talking-photo or avatar engine exists.

Open licence question for the project owner: Kokoro's phonemizer embeds eSpeak NG (GPL-3.0) compiled to WebAssembly. This was already flagged in
`src/cinegen/lib/local-ai/models-audio.ts`; it is unchanged by this work and still needs a decision before wider distribution.

Voice and likeness: voice cloning requires a recorded attestation (`VoiceAuthorizationService`); generated audio carries an "AI generated" label in
its metadata, and published videos already disclose AI voices to viewers (`personalVoice.usesAiVoice` covers any clip with speech settings, including the local provider).
