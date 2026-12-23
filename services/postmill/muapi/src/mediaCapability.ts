/**
 * Postmill media-provider face of the generation adapter.
 *
 * Structurally compatible with `MediaCapability` in vendor/postmill/libraries/providers/kernel/src/domains/media.ts
 * (vendor code is never imported: it is excluded from the host builds). Every generate* call is a PAID call: it plans the single
 * request, asks `authorizationFor(plan)` for a SpendAuthorization bound to that exact plan, and refuses without one. Free mode
 * throws before anything else happens.
 */
import { FreeModeGenerationError, SpendAuthorizationError, UnsupportedOperationError, ValidationFailedError } from './errors'
import { listModelCapabilities, type GenerationOperation, type GenerationRequest } from './capabilities'
import type { MuapiGenerationAdapter } from './generationAdapter'
import type { GenerationPlan } from './planner'
import type { SpendAuthorization } from './spend'

export interface PostmillMediaProviderCapabilities {
  image: boolean
  video: boolean
  audio: boolean
  avatar: boolean
  tts: boolean
  stt: boolean
  upscale: boolean
  bgRemove: boolean
  inpaint: boolean
  outpaint: boolean
}

export interface PostmillMediaGenerateOptions {
  model?: string
  aspectRatio?: string
  durationSeconds?: number
  /** Source image URL: switches to image-to-image / image-to-video. */
  sourceUrl?: string
  input?: Record<string, string | number | boolean>
  [extra: string]: unknown
}

export interface PostmillMediaArtifactMetadata {
  provider?: string
  model?: string
  prompt?: string
  provenance?: string
}
export interface PostmillMediaJobSubmission {
  jobId: string
  artifactUrl?: string
  metadata?: PostmillMediaArtifactMetadata
}
export interface PostmillMediaGenerationResult {
  multi: boolean
  image?: string
  images?: string[]
  metadata?: PostmillMediaArtifactMetadata
}
export interface PostmillMediaPollResult {
  status: 'pending' | 'completed' | 'failed'
  artifactUrl?: string
  extraArtifactUrls?: string[]
  error?: string
  metadata?: PostmillMediaArtifactMetadata
}

export interface PostmillMediaCapabilityShape {
  readonly identifier: string
  readonly name: string
  readonly capabilities: PostmillMediaProviderCapabilities
  generateImage(prompt: string, options?: PostmillMediaGenerateOptions): Promise<PostmillMediaGenerationResult>
  generateVideo(prompt: string, options?: PostmillMediaGenerateOptions): Promise<PostmillMediaJobSubmission>
  generateAudio(prompt: string, options?: PostmillMediaGenerateOptions): Promise<PostmillMediaJobSubmission>
  generateAvatar(prompt: string, options?: PostmillMediaGenerateOptions): Promise<PostmillMediaJobSubmission>
  pollJob(jobId: string): Promise<PostmillMediaPollResult>
  listModels(operation: 'image' | 'video' | 'audio'): Promise<Array<{ id: string; label: string }>>
}

export interface MediaCapabilityOptions {
  adapter: MuapiGenerationAdapter
  /** Returns the approval for exactly this plan, or nothing. The UI's approval flow owns this; agents must not be able to mint it. */
  authorizationFor: (plan: GenerationPlan) => SpendAuthorization | null | undefined
  allowUnverified?: boolean
}

export function createMuapiMediaCapability(opts: MediaCapabilityOptions): PostmillMediaCapabilityShape & {
  prepare(kind: 'image' | 'video', prompt: string, options?: PostmillMediaGenerateOptions): GenerationPlan
} {
  const { adapter } = opts

  const requestFor = (kind: 'image' | 'video', prompt: string, o: PostmillMediaGenerateOptions = {}): GenerationRequest => {
    if (!o.model) throw new ValidationFailedError(['A model is required: this adapter does not pick a default model.'])
    const operation: GenerationOperation = kind === 'image' ? (o.sourceUrl ? 'image-to-image' : 'text-to-image') : o.sourceUrl ? 'image-to-video' : 'text-to-video'
    const { resolution, ...rest } = (o.input ?? {}) as Record<string, string | number | boolean>
    return {
      model: o.model,
      operation,
      prompt,
      imageUrls: o.sourceUrl ? [o.sourceUrl] : undefined,
      aspectRatio: o.aspectRatio,
      durationSeconds: o.durationSeconds,
      resolution: typeof resolution === 'string' ? resolution : undefined,
      params: Object.keys(rest).length ? rest : undefined,
    }
  }

  const prepare = (kind: 'image' | 'video', prompt: string, o?: PostmillMediaGenerateOptions): GenerationPlan => {
    if (adapter.mode === 'free') throw new FreeModeGenerationError(`generate ${kind}`)
    const req = requestFor(kind, prompt, o)
    const plan =
      adapter.mode === 'hybrid'
        ? adapter.plan({ rowKeys: ['single'], shared: req, allowUnverified: opts.allowUnverified })
        : adapter.plan({ rowKeys: ['single'], perRow: () => req, allowUnverified: opts.allowUnverified })
    if (plan.blockers.length) throw new ValidationFailedError(plan.blockers)
    return plan
  }

  const submit = async (kind: 'image' | 'video', prompt: string, o?: PostmillMediaGenerateOptions) => {
    const plan = prepare(kind, prompt, o)
    const auth = opts.authorizationFor(plan)
    if (!auth) throw new SpendAuthorizationError(['A spend authorization for this exact request is required for paid generation.'])
    const { record } = await adapter.submitJob(plan, plan.jobs[0].jobId, auth)
    return record
  }

  return {
    identifier: 'muapi',
    name: 'MuAPI',
    capabilities: { image: true, video: true, audio: false, avatar: false, tts: false, stt: false, upscale: false, bgRemove: false, inpaint: false, outpaint: false },
    prepare,
    async generateVideo(prompt, o) {
      const rec = await submit('video', prompt, o)
      return { jobId: rec.jobId, artifactUrl: rec.outputUrls[0], metadata: { provider: 'muapi', model: rec.model, prompt, provenance: 'muapi-generated' } }
    },
    async generateImage(prompt, o) {
      const rec0 = await submit('image', prompt, o)
      const rec = await adapter.waitForJob(rec0.jobId)
      if (rec.status !== 'succeeded') throw new ValidationFailedError([rec.error ?? `The image job ended as ${rec.status}.`], 'generation')
      return { multi: rec.outputUrls.length > 1, image: rec.outputUrls[0], images: rec.outputUrls, metadata: { provider: 'muapi', model: rec.model, prompt, provenance: 'muapi-generated' } }
    },
    async generateAudio() {
      throw new UnsupportedOperationError('Audio generation')
    },
    async generateAvatar() {
      throw new UnsupportedOperationError('Avatar generation')
    },
    async pollJob(jobId) {
      const rec = await adapter.pollJob(jobId)
      const metadata = { provider: 'muapi', model: rec.model }
      if (rec.status === 'succeeded') return { status: 'completed', artifactUrl: rec.outputUrls[0], extraArtifactUrls: rec.outputUrls.slice(1), metadata }
      if (rec.status === 'failed' || rec.status === 'cancelled') return { status: 'failed', error: rec.error ?? rec.status, metadata }
      // 'uncertain' stays pending on purpose: reporting it as failed would invite a blind retry and a second charge.
      return { status: 'pending', metadata }
    },
    async listModels(operation) {
      if (operation === 'audio') return []
      const ops: GenerationOperation[] = operation === 'image' ? ['text-to-image', 'image-to-image'] : ['text-to-video', 'image-to-video']
      return ops.flatMap((op) => listModelCapabilities({ operation: op, includeUnverified: opts.allowUnverified })).map((m) => ({ id: m.id, label: m.label }))
    },
  }
}
