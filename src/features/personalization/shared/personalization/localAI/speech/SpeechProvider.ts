/**
 * SpeechProvider: the one interface every speech engine (Kokoro, HeadTTS, Sherpa-ONNX, Supertonic, ...) implements.
 *
 * Honesty rules:
 *  - `capabilities` describes what the engine can do for a given voice and device; the UI shows nothing beyond it.
 *  - Timing is always labelled with where it came from (`TimestampSource`). `estimated` is never shown as verified alignment.
 *  - Providers here are free and local. A paid provider can never be chosen by the registry (`cost` is always 'free').
 */

export type TimestampSource = 'native' | 'forced' | 'transcribed' | 'estimated'

export type SpeechStyle =
  | 'professional' | 'friendly' | 'promotional' | 'conversational' | 'storytelling' | 'energetic' | 'calm'
  | 'corporate' | 'educational' | 'documentary' | 'customer-service' | 'sales' | 'outreach' | 'podcast'

export type ExecutionEnv = 'webgpu' | 'wasm' | 'worker'
export type VoiceGender = 'female' | 'male' | 'neutral'

export interface SpeechVoice {
  /** Unique within the provider. */
  id: string
  label: string
  /** BCP-47 language, e.g. 'en-US', 'es-ES'. */
  language: string
  gender: VoiceGender
  /** Regional accent label, e.g. 'American', 'British'. */
  accent?: string
  /** Only styles this voice can reliably produce. Empty = no style claim. */
  styles?: readonly SpeechStyle[]
  /** Voice-specific limits, when they differ from the provider's. */
  capabilities?: Partial<SpeechCapabilities>
}

export interface SpeechCapabilities {
  wordTimestamps: TimestampSource | null
  phonemeTimestamps: boolean
  visemes: boolean
  /** Playback-rate range the engine supports natively; null = no speed control. */
  speed: { min: number; max: number } | null
  pitch: boolean
  /** Inline expression tags such as [laugh]; empty = none. */
  expressionTags: readonly string[]
  pronunciation: boolean
}

export interface ProviderModelInfo {
  /** Pinned model revision (git sha or release tag). Never 'main'. */
  revision: string
  downloadMB: number
  license: { id: string; verified: boolean; commercialUse: boolean }
  sourceUrl: string
}

export interface WordTiming { word: string; startSec: number; endSec: number; /** 0..1 how sure the timing of this word is; a word the recogniser did not hear gets a low one. */ confidence?: number }
export interface PhonemeTiming { phoneme: string; startSec: number; endSec: number }
export interface VisemeTiming { viseme: string; startSec: number; endSec: number }

export interface SpeechGenerateRequest {
  text: string
  voice: string
  language: string
  speed?: number
  signal?: AbortSignal
  onProgress?: (message: string, fraction?: number) => void
}

export interface SpeechGenerateResult {
  samples: Float32Array
  sampleRate: number
  /** Measured from the samples, never from the request. */
  durationSec: number
  words?: WordTiming[]
  phonemes?: PhonemeTiming[]
  visemes?: VisemeTiming[]
  timestampSource: TimestampSource | null
}

export type SpeechErrorCode =
  | 'model-missing' | 'unsupported-language' | 'unsupported-voice' | 'device-lost' | 'out-of-memory'
  | 'silent-output' | 'cancelled' | 'failed'

export class SpeechError extends Error {
  constructor(public code: SpeechErrorCode, message: string, public provider?: string) {
    super(message)
    this.name = 'SpeechError'
  }
}

export interface SpeechProvider {
  readonly id: string
  readonly name: string
  readonly modelId: string
  readonly cost: 'free'
  readonly model: ProviderModelInfo
  /** Where the engine can run, best first. */
  readonly environments: readonly ExecutionEnv[]
  readonly capabilities: SpeechCapabilities
  /** 'production' only after real audio was generated and checked; see modelCapabilityRegistry. */
  readonly status: 'production' | 'experimental' | 'research' | 'blocked'
  listVoices(): readonly SpeechVoice[]
  /** Languages with at least one voice that has been verified to generate audio. */
  languages(): readonly string[]
  isInstalled(): Promise<boolean>
  install(onProgress?: (fraction: number, message: string) => void, signal?: AbortSignal): Promise<void>
  generate(req: SpeechGenerateRequest): Promise<SpeechGenerateResult>
  dispose(): void
}
