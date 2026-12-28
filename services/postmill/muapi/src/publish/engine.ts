/**
 * The publish engine port, and its adapter over the host app's EXISTING publish orchestrator and payload builder.
 *
 * The host apps already own payload building and the submit/poll/thumbnail flow:
 *   OpenHiggsBolt : src/shared/api/publishOrchestrator.ts (`publishOne`) + socialPayloads.ts (`buildPublishPayload`)
 *   remix         : src/features/personalization/shared/api/{publishOrchestrator,socialPayloads}.ts (same code)
 * This module does not reimplement either. The host passes those functions in at its composition root
 * (`createPublishEngineFromExisting`), so the code in this folder stays identical in both repos.
 */
import { extractYouTubeVideoId } from './youtube'
import type { Destination, PublishAsset, PublishCopy, PublishPlatform, PublishThumbnail } from './types'

export interface EngineInput {
  destination: Destination
  asset: PublishAsset
  copy: PublishCopy
  thumbnail?: PublishThumbnail
  /** The post was already accepted by MuAPI: only its result is checked again, nothing is submitted. */
  resumeRequestId?: string
  onSubmitted?: (requestId: string) => void
}

export type EngineOutcome =
  | { kind: 'published'; requestId: string; url?: string; externalId?: string; output?: unknown; note?: string }
  /** Definitely nothing went live (validation, an HTTP rejection by MuAPI, or the platform rejected the post). */
  | { kind: 'rejected'; error: string; requestId?: string }
  /** MuAPI accepted it (we hold a request id) but the result could not be confirmed. It may still go live. */
  | { kind: 'accepted_unconfirmed'; requestId: string; error: string }
  /** The submit may or may not have reached MuAPI (timeout, 5xx, network). It may be live. */
  | { kind: 'indeterminate'; error: string }

export interface PublishEngine {
  validate(input: Pick<EngineInput, 'destination' | 'asset' | 'copy' | 'thumbnail'>): { errors: string[]; warnings: string[] }
  publish(input: EngineInput): Promise<EngineOutcome>
}

/** The shape of the host's `PublishResult` (components/social-publishing/types). */
interface ExistingPublishResult {
  platform: string
  status: string
  url?: string
  error?: string
  accountId?: string
  requestId?: string
  output?: any
  note?: string
}

type SubmitFn = (apiKey: string, payload: Record<string, any>) => Promise<any>
interface ExistingDeps {
  publish: Record<string, SubmitFn>
  poll: (apiKey: string, requestId: string) => Promise<any>
  setYouTubeThumbnail?: SubmitFn
}

export interface ExistingPublishFunctions {
  /** `publishOne` from the host's publishOrchestrator. */
  publishOne: (
    destination: any,
    asset: any,
    copy: any,
    thumbnail: any,
    apiKey: string,
    deps: any,
    onSubmitted?: (requestId: string) => void,
    resumeRequestId?: string,
  ) => Promise<ExistingPublishResult>
  /** `buildPublishPayload` from the host's socialPayloads. */
  buildPublishPayload: (input: {
    platform: any
    accountId: string | number
    mediaUrl: string
    mediaType: 'video' | 'image'
    copy: any
    settings?: Record<string, any>
    thumbnailUrl?: string
  }) => { payload: Record<string, any> | null; errors: string[]; warnings: string[] }
  /** The host's real submit/poll functions (publishToYouTube ..., pollSocialResult, setYouTubeThumbnail). */
  deps: ExistingDeps
  getApiKey: () => string | null | undefined
}

const statusOf = (e: any): number | undefined => {
  const s = e?.response?.status ?? e?.status
  return typeof s === 'number' ? s : undefined
}

export function extractExternalId(platform: PublishPlatform, output: unknown, url?: string): string | undefined {
  const o = (output && typeof output === 'object' ? output : {}) as Record<string, unknown>
  for (const k of ['video_id', 'post_id', 'media_id', 'publish_id', 'external_id']) {
    const v = o[k]
    if (typeof v === 'string' && v) return v
    if (typeof v === 'number') return String(v)
  }
  if (platform === 'youtube') return extractYouTubeVideoId(output) ?? (url ? extractYouTubeVideoId({ url }) : null) ?? undefined
  return undefined
}

export function createPublishEngineFromExisting(existing: ExistingPublishFunctions): PublishEngine {
  return {
    validate({ destination, asset, copy, thumbnail }) {
      const built = existing.buildPublishPayload({
        platform: destination.platform,
        accountId: destination.accountId ?? '',
        mediaUrl: asset.url,
        mediaType: asset.type,
        copy,
        settings: destination.settings,
        thumbnailUrl: thumbnail?.imageUrl,
      })
      return { errors: built.errors, warnings: built.warnings }
    },

    async publish({ destination, asset, copy, thumbnail, resumeRequestId, onSubmitted }) {
      // Watch the real submit so a failure with no request id can be told apart: HTTP rejection (nothing started) versus a
      // timeout / 5xx / dropped connection (it may be live). The host's publishOne alone cannot say which.
      const trace: { called: boolean; threw: boolean; status?: number; requestId?: string } = { called: false, threw: false }
      const traced: Record<string, SubmitFn> = {}
      for (const [platform, fn] of Object.entries(existing.deps.publish)) {
        traced[platform] = async (apiKey, payload) => {
          trace.called = true
          try {
            const res = await fn(apiKey, payload)
            trace.requestId = String(res?.request_id || res?.id || '') || undefined
            return res
          } catch (err) {
            trace.threw = true
            trace.status = statusOf(err)
            throw err
          }
        }
      }
      const apiKey = existing.getApiKey() ?? ''
      const r = await existing.publishOne(destination, asset, copy, thumbnail, apiKey, { ...existing.deps, publish: traced }, onSubmitted, resumeRequestId)

      if (r.status === 'published') {
        const url = r.url
        return { kind: 'published', requestId: r.requestId ?? '', url, externalId: extractExternalId(destination.platform, r.output, url), output: r.output, note: r.note }
      }
      const error = r.error || 'Publishing failed.'
      if (r.requestId) return { kind: 'accepted_unconfirmed', requestId: r.requestId, error }
      if (resumeRequestId) return { kind: 'rejected', error, requestId: resumeRequestId }
      if (!trace.called) return { kind: 'rejected', error }
      if (trace.threw) {
        const definitive = trace.status !== undefined && trace.status >= 400 && trace.status < 500 && trace.status !== 408
        return definitive ? { kind: 'rejected', error } : { kind: 'indeterminate', error }
      }
      // Submit succeeded and gave an id, but the host cleared it: the platform rejected the post (nothing went live).
      if (trace.requestId) return { kind: 'rejected', error, requestId: trace.requestId }
      // Submit returned without an id: MuAPI's answer is unclear, so do not claim it did not go out.
      return { kind: 'indeterminate', error }
    },
  }
}
