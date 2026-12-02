/**
 * Model / engine capability registry for the Personalization Modal.
 *
 * Honesty rules (from the project brief):
 *  - `licenseVerified` is true ONLY when someone read the upstream model card / manifest. Anything else is false and the entry stays
 *    non-production until it is checked. Nothing here is a legal opinion.
 *  - `status` says what the product may claim: `production` = implemented AND tested here; `experimental` = implemented, not validated;
 *    `research` = candidate being evaluated, nothing shipped; `blocked` = must not be used (licence).
 *  - A language is only listed under `languages` when it has been verified against the actual local model.
 */

export type CapabilityId =
  | 'tts' | 'voice-cloning' | 'stt' | 'translation' | 'face-tracking' | 'lip-sync-local'
  | 'talking-photo' | 'avatar-3d' | 'segmentation' | 'upscale'

export type ModelStatus = 'production' | 'experimental' | 'research' | 'blocked'

export interface ModelCapability {
  id: string
  name: string
  capability: CapabilityId
  status: ModelStatus
  /** Runs in the user's browser with no per-operation inference fee. */
  local: boolean
  license: { id: string; verified: boolean; commercialUse: boolean | 'unknown'; note?: string }
  /** Verified languages only. Empty = not verified (do not advertise). */
  languages: string[]
  /** What this engine can and cannot do; the UI must not offer anything beyond it. */
  features: Partial<{ voiceSelection: boolean; cloning: boolean; speed: boolean; expressiveness: boolean; wordTimestamps: boolean; pronunciation: boolean }>
  sourceUrl: string
  notes: string
}

export const MODEL_CAPABILITIES: readonly ModelCapability[] = [
  {
    id: 'kokoro-82m', name: 'Kokoro 82M (kokoro-js)', capability: 'tts', status: 'production', local: true,
    license: { id: 'apache-2.0', verified: true, commercialUse: true, note: 'Read from the model card by src/cinegen/lib/local-ai/models-audio.ts. phonemizer embeds eSpeak NG (GPL-3.0); owner must confirm distribution is acceptable.' },
    languages: ['en'],
    features: { voiceSelection: true, cloning: false, speed: true, expressiveness: false, pronunciation: true },
    sourceUrl: 'https://huggingface.co/hexgrad/Kokoro-82M',
    notes: 'Already shipped in CineGen (AudioModelManager: consent, cache, cancel, WebGPU->WASM fallback). Pronunciation = text substitution before synthesis. No voice cloning. The model also ships es/fr/it/pt/hi/ja/zh voices, but the kokoro-js phonemizer accepts English dialects only (es and fr-fr are rejected), so non-English speech is NOT available.',
  },
  {
    id: 'whisper-tiny-timestamped', name: 'Whisper tiny (word timestamps)', capability: 'stt', status: 'production', local: true,
    license: { id: 'mit', verified: false, commercialUse: 'unknown', note: 'Declared as MIT in localAI/engine.ts; the model card for onnx-community/whisper-tiny_timestamped was not re-read here.' },
    languages: [],
    features: { wordTimestamps: true },
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-tiny_timestamped',
    notes: 'Already shipped (localAI/engine.ts transcribeVideo). Language list intentionally empty until verified per language.',
  },
  {
    id: 'chatterbox-browser', name: 'Chatterbox (Transformers.js demo)', capability: 'voice-cloning', status: 'research', local: true,
    license: { id: 'mit', verified: true, commercialUse: true, note: 'Read from the Hugging Face tags of ResembleAI/chatterbox and onnx-community/chatterbox-ONNX. Output watermark behaviour not checked.' },
    languages: [],
    features: { cloning: true, expressiveness: true }, sourceUrl: 'https://github.com/resemble-ai/transformersjs-chatterbox-demo',
    notes: 'NOT validated. The quantized ONNX set is still about 1 GB (language model q4 354 MB, speech encoder about 590 MB, decoder about 530 MB) and the browser demo targets WebGPU; the test sandbox has no WebGPU (navigator.gpu is missing even with software flags), so speed, quality and memory could not be measured.',
  },
  {
    id: 'pocket-tts', name: 'Pocket TTS (Kyutai) via pocket-tts-web', capability: 'voice-cloning', status: 'research', local: true,
    license: { id: 'cc-by-4.0 (models), apache-2.0 (web port code)', verified: true, commercialUse: true, note: 'Models: huggingface.co/api/models/kyutai/pocket-tts tag cc-by-4.0 (attribution required). Web port code: Apache-2.0 as stated in its README (no LICENSE file in the repo, so confirm).' },
    languages: [],
    features: { cloning: true }, sourceUrl: 'https://huggingface.co/kyutai/pocket-tts',
    notes: 'NOT integrated. The web port runs on WebAssembly with about 190 MB of INT8 ONNX models, so it is a plausible CPU option, but it needs a 1,300-line custom streaming inference worker ported, and its README does not say where the ONNX files are hosted (the official repo ships safetensors). Cloned-voice similarity cannot be judged by transcription.',
  },
  {
    id: 'headtts', name: 'HeadTTS', capability: 'tts', status: 'research', local: true,
    license: { id: 'unknown', verified: false, commercialUse: 'unknown' }, languages: [],
    features: { voiceSelection: true }, sourceUrl: 'https://github.com/met4citizen/HeadTTS',
    notes: 'Candidate; useful mainly with TalkingHead (viseme output). Verify licence of code and bundled voices.',
  },
  {
    id: 'opus-mt', name: 'OPUS-MT (Helsinki-NLP, via Transformers.js)', capability: 'translation', status: 'production', local: true,
    license: { id: 'apache-2.0 / cc-by-4.0 (per pair)', verified: true, commercialUse: true, note: 'Read from huggingface.co/api/models/Helsinki-NLP/opus-mt-<pair>: en-es, en-fr, es-en, fr-en, de-en are apache-2.0; en-de is cc-by-4.0 and needs attribution (added automatically). The Xenova ONNX conversions carry no licence of their own and derive from these.' },
    languages: ['en', 'es', 'fr', 'de'], features: {}, sourceUrl: 'https://huggingface.co/Helsinki-NLP',
    notes: 'Text only. Verified in Chromium: en to es/fr/de and es/fr/de to en (names protected by placeholders; raw braces are unsafe). Domain words can be mistranslated (quote, appointment), so output is editable. Spoken translation is NOT offered: local voices are English only.',
  },
  {
    id: 'mediapipe-face-landmarker', name: 'MediaPipe Face Landmarker', capability: 'face-tracking', status: 'experimental', local: true,
    license: { id: 'unknown', verified: false, commercialUse: 'unknown', note: 'The @mediapipe/tasks-vision package is Apache-2.0; the face_landmarker.task model card was not read here.' },
    languages: [], features: {},
    sourceUrl: 'https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js',
    notes: 'Runs in Chromium on WebAssembly (CPU): one face, 478 landmarks, 188 ms on the 528 px test portrait; 3.8 MB model fetched from Google on first use after a prompt. Used by the talking photo, with size/edge/turned-away checks and a face picker.',
  },
  {
    id: 'audio2face-lam', name: 'Audio to face (LAM Audio2Expression, ONNX int8)', capability: 'talking-photo', status: 'experimental', local: true,
    license: { id: 'apache-2.0', verified: true, commercialUse: true, note: 'Read from the Hugging Face card of enconvo/avatar-lipsync-1-onnx (bases: myned-ai/wav2arkit_cpu, 3DAIGC/LAM_audio2exp, facebook/wav2vec2-base-960h). LICENSE and NOTICE ship with the model. Base-model licences were not separately checked.' },
    languages: [], features: {},
    sourceUrl: 'https://huggingface.co/enconvo/avatar-lipsync-1-onnx',
    notes: 'Speech audio to 52 ARKit blendshapes at 30 fps (146.5 MB). Measured in Chromium on WebAssembly: loads in about 1 s after a 3 s download, 8 s of audio animated in 2.8 s (faster than real time on the sandbox CPU). Channel order is ALPHABETICAL (Apple order read jawOpen as all zeros). Mouth channels follow loudness (lower-lip r about 0.6, jawOpen r 0.51) and are about 5x lower in silence; jawOpen peaks at only 0.18, so renderers must scale it. It drives a face rig or a photo; it generates no pixels, so it is NOT lip sync of an existing video.',
  },
  {
    id: 'musetalk-onnx', name: 'MuseTalk 1.5 (GPU server only)', capability: 'lip-sync-local', status: 'research', local: false,
    license: { id: 'mit', verified: true, commercialUse: 'unknown', note: 'Read: LICENSE in TMElyralab/MuseTalk is MIT and the Hugging Face model tag is license:mit. Dependencies read from their Hugging Face tags: sd-vae-ft-mse MIT, whisper-tiny Apache-2.0, DWPose Apache-2.0, face-parse-bisent weights WTFPL (a mirror). S3FD was not checked. The README says the weights were trained on HDTF and the HDTF owner should be asked about commercialization, so commercial use is not cleared.' },
    languages: [], features: {}, sourceUrl: 'https://github.com/TMElyralab/MuseTalk',
    notes: 'Needs a GPU server (it is not a browser model and has no ONNX build). Not deployed: the Beam SDK uses gRPC, which the build sandbox proxy does not allow, so nothing was run. Free real-person lip sync stays DISABLED; the existing premium lip sync provider is untouched. The owner must accept the HDTF caveat before any production use.',
  },
  {
    id: 'wav2lip-original', name: 'Wav2Lip (original weights)', capability: 'lip-sync-local', status: 'blocked', local: true,
    license: { id: 'non-commercial', verified: false, commercialUse: false, note: 'Standard Wav2Lip weights are not for commercial use. Must not be integrated.' },
    languages: [], features: {}, sourceUrl: 'https://github.com/Rudrabha/Wav2Lip', notes: 'Blocked by the brief.',
  },
  {
    id: 'ampixa-talkinghead', name: 'Ampixa TalkingHead', capability: 'talking-photo', status: 'research', local: true,
    license: { id: 'unknown', verified: false, commercialUse: 'unknown' }, languages: [], features: {},
    sourceUrl: 'https://github.com/ampixa/talkinghead',
    notes: 'Prototype. Its video-dubbing mode must not be presented as production-ready.',
  },
  {
    id: 'met4citizen-talkinghead', name: 'TalkingHead (3D avatar) + HeadAudio', capability: 'avatar-3d', status: 'research', local: true,
    license: { id: 'unknown', verified: false, commercialUse: 'unknown' }, languages: [], features: {},
    sourceUrl: 'https://github.com/met4citizen/TalkingHead',
    notes: 'Prepared-avatar animation (not photo animation, not existing-video lip sync). Later phase.',
  },
] as const

export const getModelCapability = (id: string) => MODEL_CAPABILITIES.find((m) => m.id === id)

/** What a PRODUCTION feature may enable: only entries that are production AND local. */
export function usableEngines(capability: CapabilityId): ModelCapability[] {
  return MODEL_CAPABILITIES.filter((m) => m.capability === capability && m.status === 'production')
}

/** What an EXPERIMENTAL feature may enable: production or experimental engines (never research or blocked). */
export function experimentalEngines(capability: CapabilityId): ModelCapability[] {
  return MODEL_CAPABILITIES.filter((m) => m.capability === capability && (m.status === 'production' || m.status === 'experimental'))
}

/** Languages that are actually verified for a capability (union of production engines). Empty means "do not advertise any". */
export function verifiedLanguages(capability: CapabilityId): string[] {
  return [...new Set(usableEngines(capability).flatMap((m) => m.languages))]
}
