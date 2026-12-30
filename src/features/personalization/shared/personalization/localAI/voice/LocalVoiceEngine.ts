/**
 * LocalVoiceEngine: personalized text-to-speech that runs in the user's browser (no per-operation inference fee, no upload).
 *
 * It composes existing pieces instead of re-implementing them:
 *   - model download/consent/cache/queue/cancel: `AudioModelManager` (src/cinegen/lib/local-ai/audio-manager.ts), injected;
 *   - variables: `registry/variableRegistry`;
 *   - WAV encoding / chunking / silence check: `src/cinegen/lib/local-ai/wav.ts`.
 *
 * Capabilities come from the model registry, not assumptions: the shipped engine (Kokoro) has voice selection, speed and
 * pronunciation-by-respelling, but NO cloning and NO expressiveness controls, and the engine says so.
 */
import { resolveTemplate, type ResolveOptions, type VariableProfile } from '../../registry/variableRegistry'
import { getModelCapability, type ModelCapability } from '../../registry/modelCapabilityRegistry'
import { applyPronunciations, type PronunciationDict } from './pronunciation'
import { cacheKey, memoryStore, type CachedAudio, type VoiceCacheStore } from './voiceCache'
import { aiAudioLabel, assertCanClone, type AiAudioLabel, type VoiceConsentRecord } from './VoiceAuthorizationService'
// @ts-ignore -- untyped JS module
import { LOCAL_VOICES } from '../../../../../../lib/editor/agent/localVoices.js'
import { audioStats, encodeWav } from '../../../../../../cinegen/lib/local-ai/wav'

export interface VoiceOption { id: string; label: string }

/** Kokoro voices: the same list Smart Speech offers (src/lib/editor/agent/localVoices.js). */
export const KOKORO_VOICES: readonly VoiceOption[] = (LOCAL_VOICES as ReadonlyArray<readonly [string, string]>).map(([id, label]) => ({ id, label }))

/** The slice of AudioModelManager this engine uses (so tests can inject a fake). */
export interface VoiceModelManager {
  getState(id: string): { status: string; consent: boolean; cached: boolean; progress: number; message: string; device?: string }
  grantConsent(id: string, opts?: { nonCommercialAck?: boolean }): void
  install(id: string, opts?: { device?: 'webgpu' | 'wasm' }): Promise<void>
  /** Optional: stop a running download / load (the real AudioModelManager has it). */
  cancelInstall?(id: string): boolean
  /** Optional: free the loaded model's memory, keeping the downloaded files (the real AudioModelManager has it). */
  unload?(id: string): Promise<boolean>
  /** Optional: notified when download/load state changes (the real AudioModelManager has it). */
  subscribe?(fn: () => void): () => void
  generate(
    id: string,
    req: { kind: 'tts'; text: string; voice: string; speed: number },
    onProgress?: (message: string, fraction?: number) => void,
  ): { promise: Promise<{ samples: Float32Array; sampleRate: number }>; cancel: () => void }
}

export type VoiceErrorCode = 'missing-variables' | 'empty-text' | 'silent-output' | 'unsupported-option' | 'cancelled'
export class VoiceError extends Error {
  constructor(public code: VoiceErrorCode, message: string, public detail?: string[]) {
    super(message)
    this.name = 'VoiceError'
  }
}

export interface SynthesizeRequest {
  /** Script with variables, e.g. "Hi {{first_name}}, this is for {{business_name}}." */
  script: string
  profile: VariableProfile | null | undefined
  voice?: string
  speed?: number
  pronunciations?: PronunciationDict
  resolve?: Omit<ResolveOptions, 'usePreviewData'>
  /** Preview with sample data when no prospect is chosen. Preview audio is flagged and must not be exported as final. */
  preview?: boolean
  /** Reference voice (cloning). Refused for engines that cannot clone or without recorded consent. */
  referenceVoice?: { consent: VoiceConsentRecord | null }
  onProgress?: (message: string, fraction?: number) => void
}

export interface SynthesizeResult {
  samples: Float32Array
  sampleRate: number
  durationSec: number
  /** The exact text that was spoken (after variables and pronunciation). */
  spokenText: string
  fromCache: boolean
  preview: boolean
  label: AiAudioLabel
}

export interface LocalVoiceEngineOptions {
  manager: VoiceModelManager
  modelId?: string
  /** Registry id used for capability lookup. */
  capabilityId?: string
  cache?: VoiceCacheStore
  voices?: readonly VoiceOption[]
  now?: () => number
}

export class LocalVoiceEngine {
  readonly capability: ModelCapability
  private manager: VoiceModelManager
  private modelId: string
  private cache: VoiceCacheStore
  private voices: readonly VoiceOption[]
  private now: () => number
  private inflight = new Set<() => void>()

  constructor(opts: LocalVoiceEngineOptions) {
    const cap = getModelCapability(opts.capabilityId ?? 'kokoro-82m')
    if (!cap) throw new Error(`Unknown voice engine capability "${opts.capabilityId}".`)
    this.capability = cap
    this.manager = opts.manager
    this.modelId = opts.modelId ?? 'kokoro-82m-q8'
    this.cache = opts.cache ?? memoryStore()
    this.voices = opts.voices ?? KOKORO_VOICES
    this.now = opts.now ?? Date.now
  }

  listVoices(): readonly VoiceOption[] { return this.voices }
  supports(feature: keyof ModelCapability['features']): boolean { return !!this.capability.features[feature] }
  /** Model state for the UI: needs consent -> downloading -> ready. Nothing downloads until `prepare()`. */
  modelState() { return this.manager.getState(this.modelId) }

  subscribe(fn: () => void): () => void { return this.manager.subscribe ? this.manager.subscribe(fn) : () => undefined }

  /** Record the user's download consent and load the model (progress comes from the manager's state). */
  async prepare(opts: { device?: 'webgpu' | 'wasm' } = {}): Promise<void> {
    if (!this.manager.getState(this.modelId).consent) this.manager.grantConsent(this.modelId)
    await this.manager.install(this.modelId, opts)
  }

  /** Cancel every running synthesis, and the model download / load if one is running (a stop during the first download must not wait for it to finish). */
  cancelAll(): void {
    for (const c of [...this.inflight]) c()
    this.manager.cancelInstall?.(this.modelId)
  }

  /** Free the model's memory when the voice is not needed any more; the next use loads it from the browser's saved copy, without downloading. */
  async release(): Promise<boolean> { return (await this.manager.unload?.(this.modelId)) ?? false }

  async synthesize(req: SynthesizeRequest): Promise<SynthesizeResult> {
    if (req.referenceVoice) assertCanClone(this.supports('cloning'), req.referenceVoice.consent)

    const { text, missing } = resolveTemplate(req.script, req.profile, { ...req.resolve, usePreviewData: !!req.preview })
    if (missing.length) throw new VoiceError('missing-variables', `Fill in ${missing.join(', ')} before generating speech.`, missing)
    const spokenText = applyPronunciations(text, req.pronunciations).replace(/\s+/g, ' ').trim()
    if (!spokenText) throw new VoiceError('empty-text', 'Write something to say first.')

    const voice = req.voice && this.voices.some((v) => v.id === req.voice) ? req.voice : this.voices[0].id
    const speed = Math.min(1.5, Math.max(0.6, req.speed ?? 1))
    const key = cacheKey({ model: this.modelId, voice, speed, text: spokenText })

    const label = aiAudioLabel(this.capability.id, this.modelId, voice, this.now())
    const hit = await this.cache.get(key).catch(() => undefined)
    if (hit) return this.result(hit, spokenText, true, !!req.preview, label)

    const job = this.manager.generate(this.modelId, { kind: 'tts', text: spokenText, voice, speed }, req.onProgress)
    const cancel = () => job.cancel()
    this.inflight.add(cancel)
    try {
      const out = await job.promise
      const { rms } = audioStats(out.samples)
      if (!out.samples.length || rms < 1e-4) throw new VoiceError('silent-output', 'The voice returned silence. Try different text or another voice.')
      await this.cache.set(key, out).catch(() => undefined)
      return this.result(out, spokenText, false, !!req.preview, label)
    } catch (e) {
      if ((e as { code?: string })?.code === 'cancelled') throw new VoiceError('cancelled', 'Cancelled.')
      throw e
    } finally {
      this.inflight.delete(cancel)
    }
  }

  /** A normal 16-bit mono WAV the preview, waveform and export paths can read. */
  toWav(r: Pick<SynthesizeResult, 'samples' | 'sampleRate'>): Blob { return encodeWav(r.samples, r.sampleRate) }

  private result(a: CachedAudio, spokenText: string, fromCache: boolean, preview: boolean, label: AiAudioLabel): SynthesizeResult {
    return { samples: a.samples, sampleRate: a.sampleRate, durationSec: a.samples.length / a.sampleRate, spokenText, fromCache, preview, label }
  }
}
