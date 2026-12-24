/**
 * Postmill social-provider face of the publish service.
 *
 * Structurally compatible with `SocialProvider` in vendor/postmill/libraries/providers/kernel/src/domains/social-provider.ts
 * (vendor code is never imported). One provider per platform (`muapi-<platform>`). Since patch 0022 `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` can only
 * narrow the code classification table and these ids are not in it, so this class is never registered by Postmill
 * (services/postmill/patches/0001-smartvideo-publish-gate.patch, 0022).
 *
 * `post()` is Postmill's publish entry point, and it carries no approval by itself. It only publishes when
 * `postDetails[0].settings.publishApproval` holds a valid Publish Now approval for exactly this content, and it refuses anything
 * that looks scheduled. Postmill's own calendar/autopost workflows are never registered by the carried patch; if one reached
 * this class anyway it would have no approval and would be refused.
 */
import { MuapiAdapterError, PublishFailedError, PublishRefusedError, PublishUncertainError, UnsupportedOperationError } from '../errors'
import { NO_KNOWN_LIMIT, PLATFORM_CAPABILITIES, PLATFORM_IDS, isPublicHttpsLike } from './capabilities'
import type { MuapiPublishService } from './service'
import type { Destination, PublishApproval, PublishContent, PublishPlatform, PublishTrigger } from './types'

/** Subset of Postmill's `PostDetails` / `MediaContent` / `PostResponse` (kernel domains/social-provider.ts). */
export interface PostmillMediaContent {
  type: 'image' | 'video'
  path: string
  alt?: string
  thumbnail?: string
  thumbnailTimestamp?: number
}
export interface PostmillPostDetails<T = any> {
  id: string
  message: string
  settings: T
  media?: PostmillMediaContent[]
  poll?: unknown
  firstComment?: string
}
export interface PostmillPostResponse {
  id: string
  postId: string
  releaseURL: string
  status: string
}

export interface PostmillSocialProviderShape {
  identifier: string
  name: string
  isBetweenSteps: boolean
  scopes: string[]
  editor: 'none' | 'normal' | 'markdown' | 'html'
  maxConcurrentJob: number
  maxLength(additionalSettings?: unknown): number
  checkValidity(posts: Array<Array<{ path: string; thumbnail?: string }>>, settings: unknown, additionalSettings: unknown[]): Promise<string | true>
  post(id: string, accessToken: string, postDetails: PostmillPostDetails[], integration: { id?: string; internalId?: string; organizationId?: string }, clientInformation?: unknown): Promise<PostmillPostResponse[]>
  authenticate(...args: unknown[]): Promise<never>
  refreshToken(...args: unknown[]): Promise<never>
  generateAuthUrl(...args: unknown[]): Promise<never>
}

export interface MuapiSocialProviderDeps {
  service: MuapiPublishService
  /** Postmill organisation -> SmartVideo tenant. Default: `integration.organizationId`. */
  resolveTenantId?: (integration: { id?: string; internalId?: string; organizationId?: string }) => string | undefined
}

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)(\?|#|$)/i
const IMAGE_EXT = /\.(jpe?g|png|gif|webp|avif|bmp)(\?|#|$)/i

/**
 * The one mapping from a Postmill post to publish content. The Publish Now approval's `contentHash` is computed over THIS content,
 * so whoever creates an approval for a Postmill-originated post must hash `postmillPostToContent(...)`.
 */
export function postmillPostToContent(platform: PublishPlatform, tenantId: string, accountId: string, detail: PostmillPostDetails): PublishContent {
  const media = detail.media?.[0]
  const { publishApproval: _a, trigger: _t, title, ...destinationSettings } = (detail.settings ?? {}) as Record<string, any>
  const destination: Destination = { id: `${platform}:${accountId}`, platform, accountId, enabled: true, settings: destinationSettings }
  return {
    tenantId,
    postId: detail.id,
    asset: { type: media?.type ?? 'video', url: media?.path ?? '' },
    copy: { master: detail.message ?? '', platforms: {}, ...(typeof title === 'string' ? { title } : {}) },
    thumbnail: media?.thumbnail ? { imageUrl: media.thumbnail } : undefined,
    destinations: [destination],
    ...(detail.poll ? { poll: detail.poll } : {}),
  }
}

export function createMuapiSocialProvider(platform: PublishPlatform, deps: MuapiSocialProviderDeps): PostmillSocialProviderShape {
  const cap = PLATFORM_CAPABILITIES[platform]
  const connectViaMuapi = (): Promise<never> =>
    Promise.reject(new UnsupportedOperationError(`Connecting ${cap.label} through Postmill (accounts are connected and held by MuAPI in the host app)`))

  return {
    identifier: `muapi-${platform}`,
    name: `${cap.label} (via MuAPI)`,
    isBetweenSteps: false,
    scopes: [],
    editor: 'normal',
    maxConcurrentJob: 1,

    // Where the repo documents no limit this returns NO_KNOWN_LIMIT rather than inventing one.
    maxLength: () => cap.captionMax ?? cap.titleMax ?? NO_KNOWN_LIMIT,

    async checkValidity(posts) {
      for (const media of posts) {
        for (const m of media) {
          if (!isPublicHttpsLike(m.path)) return `${cap.label}: every media file must be a public https link.`
          const isVideo = VIDEO_EXT.test(m.path)
          const isImage = IMAGE_EXT.test(m.path)
          if (isVideo && !cap.media.includes('video')) return `${cap.label} does not accept video here.`
          if (isImage && !cap.media.includes('image')) return `${cap.label} does not accept images here (video only).`
        }
        if (media.length > 1) return `${cap.label}: only one media file per post is supported.`
      }
      if (posts.length > 1) return `${cap.label}: threads and multi-part posts are not supported.`
      return true
    },

    async post(id, _accessToken, postDetails, integration) {
      // `_accessToken` is deliberately unused: MuAPI holds the platform tokens; the host's own MuAPI key is used instead.
      if (postDetails.length !== 1) throw new PublishRefusedError('content_invalid', `${cap.label}: exactly one post part is supported.`)
      const detail = postDetails[0]
      const settings = (detail.settings ?? {}) as Record<string, any>
      const tenantId = (deps.resolveTenantId ? deps.resolveTenantId(integration) : integration.organizationId) ?? ''
      const accountId = String(integration.internalId ?? id ?? '')
      if (!detail.media?.[0]) throw new PublishRefusedError('content_invalid', `${cap.label}: a media file is required.`)

      const content = postmillPostToContent(platform, tenantId, accountId, detail)
      const { publishApproval, trigger } = settings

      const t: PublishTrigger = { source: typeof trigger?.source === 'string' ? trigger.source : 'sdk' }
      const result = await deps.service.publishNow({ content, approval: publishApproval as PublishApproval | undefined, trigger: t })
      const r = result.results[0]
      if (!r) throw new PublishFailedError(`${cap.label}: nothing was published.`)
      if (r.status === 'published' || r.status === 'duplicate') {
        return [{ id: detail.id, postId: r.externalId ?? r.requestId ?? detail.id, releaseURL: r.url ?? '', status: 'published' }]
      }
      if (r.status === 'uncertain') throw new PublishUncertainError(`${cap.label}: the post may be live; its outcome is unknown. Reconcile it before trying again.`, r.requestId)
      if (r.status === 'blocked') throw new PublishUncertainError(r.error ?? `${cap.label}: an earlier attempt must be reconciled first.`, r.requestId)
      throw new PublishFailedError(r.error ?? `${cap.label}: publishing failed.`)
    },

    authenticate: connectViaMuapi,
    refreshToken: connectViaMuapi,
    generateAuthUrl: connectViaMuapi,
  }
}

export function createMuapiSocialProviders(deps: MuapiSocialProviderDeps): Record<PublishPlatform, PostmillSocialProviderShape> {
  return Object.fromEntries(PLATFORM_IDS.map((p) => [p, createMuapiSocialProvider(p, deps)])) as Record<PublishPlatform, PostmillSocialProviderShape>
}

export { MuapiAdapterError }
