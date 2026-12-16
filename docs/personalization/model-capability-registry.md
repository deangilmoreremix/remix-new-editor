# Model capability registry and licence status

The source of truth is `src/features/personalization/shared/personalization/registry/modelCapabilityRegistry.ts`, and a test pins its rules.
This page explains how to read it. **It is not legal advice.** "Verified" means someone read the upstream model card or manifest; everything
else must be checked before it is used in production.

| Engine | Purpose | Status | Licence | Verified | Languages claimed |
|---|---|---|---|---|---|
| Kokoro 82M (kokoro-js) | Text to speech | production (shipped in CineGen, used by Smart Speech "Local voice") | Apache-2.0 | yes (read by `models-audio.ts` from the model card) | English only. The model ships es/fr/it/pt/hi/ja/zh voices, but kokoro-js's phonemizer is English-only, so they cannot be used (see the audit doc) |
| Whisper tiny / base / small, timestamped | Transcription | production for captions (shipped); **word timing is approximate** (about 0.2-0.4 s late), so transcript-driven audio replacement is experimental | tiny declared MIT in `localAI/engine.ts`; the app's own consent prompt says Apache-2.0 for the Whisper models | **no** (cards not re-read here, and the two in-repo statements disagree) | none claimed |
| Chatterbox (Transformers.js demo) | Voice cloning | research (not validated: about 1 GB, WebGPU, none available in the test sandbox) | MIT (read from the Hugging Face tags) | yes | none |
| Pocket TTS (Kyutai) via pocket-tts-web | Voice cloning | research (not integrated: about 190 MB INT8 ONNX on WebAssembly, needs a 1,300-line inference worker ported; ONNX hosting unclear) | models CC-BY-4.0 (attribution), web port code Apache-2.0 per its README (no LICENSE file) | yes | none |
| HeadTTS | Text to speech with visemes | research | unknown | no | none |
| OPUS-MT (Helsinki-NLP via Xenova ONNX) | Text translation | **production for text** (six pairs verified in Chromium) | en-es, en-fr, es-en, fr-en, de-en apache-2.0; en-de CC-BY-4.0 (attribution added automatically). The Xenova conversions have no licence tag of their own | yes (upstream tags) | en, es, fr, de |
| MediaPipe Face Landmarker | Face tracking | **experimental** (works in Chromium: 478 landmarks, 188 ms; used by the talking photo) | package Apache-2.0; the model card was not read | no | none |
| Audio to face (LAM Audio2Expression ONNX int8, `enconvo/avatar-lipsync-1-onnx`) | Speech to ARKit blendshapes (drives a photo or avatar; **not** lip sync of video) | **experimental** (verified in Chromium; output follows speech, look is basic) | Apache-2.0 (card); base-model licences not separately checked | yes (card) | language-independent in principle, none claimed |
| MuseTalk (ONNX conversion) | Lip sync | research | code, weights and sub-models each unchecked | no | none |
| Wav2Lip original weights | Lip sync | **blocked** | non-commercial | no | none |
| Ampixa TalkingHead | Talking photo | research (prototype) | unknown | no | none |
| TalkingHead (3D avatar) + HeadAudio | Prepared avatar | research | unknown | no | none |

Rules enforced by tests:

- Only `production` engines can enable a feature; `research` and `blocked` entries cannot.
- A language appears under `languages` only after it is verified in a browser; translation advertises English, Spanish, French and German (text only). Local speech is English only, so spoken translation is not offered.
- No production lip sync, cloning, talking-photo or avatar engine exists. Translation is the one verified addition.

Open licence question for the project owner: Kokoro's phonemizer embeds eSpeak NG (GPL-3.0) compiled to WebAssembly. This was already flagged in
`src/cinegen/lib/local-ai/models-audio.ts`; it is unchanged by this work and still needs a decision before wider distribution.

Voice and likeness: voice cloning requires a recorded attestation (`VoiceAuthorizationService`); generated audio carries an "AI generated" label in
its metadata, and published videos already disclose AI voices to viewers (`personalVoice.usesAiVoice` covers any clip with speech settings, including the local provider).


## MuseTalk 1.5 (real-person lip sync) - licence read, not deployed
- Read from the source: `LICENSE` in TMElyralab/MuseTalk is MIT; the Hugging Face model tag is `license:mit`.
- Dependencies (Hugging Face tags): sd-vae-ft-mse MIT, whisper-tiny Apache-2.0, DWPose Apache-2.0, face-parse-bisent weights WTFPL (a mirror). S3FD was not checked.
- Open question for the owner: the README says the weights were trained on HDTF and to ask the HDTF owner about commercialization. Commercial use is therefore **not cleared**.
- It needs a GPU server; there is no browser build. A Beam deployment was planned but could not be tried: the Beam SDK talks gRPC, which this build sandbox's proxy does not allow. Nothing was deployed or run. Free real-person lip sync stays disabled and the existing premium provider is untouched.
- Next step when someone with a normal network runs it: deploy MuseTalk on a Beam GPU endpoint, call it only after an explicit click (never as a silent fallback), and compare its output with the premium provider on the same clip.

## Browser talking photo rendering (updated)
The mouth is now a soft-edged opening with a tongue, a smaller maximum opening (5% of face height instead of 7%) and a very slight push-in and sway. Judged by eye on a 1024 px headshot: less harsh than before, still a 2D cartoon-like effect and not lip sync.
