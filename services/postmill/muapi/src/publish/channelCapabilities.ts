/**
 * One description of every publishing destination, for the Add Channel filter, the composer channel filter, the agent tools and the host
 * dialogs (patch 0022). It does not decide anything and builds no per-network workflow: MuAPI platforms come, read-only, from the
 * existing capability registry (`capabilities.ts`, unchanged), every other provider from the classification table
 * (`../providerClassification.ts`, the same file the Postmill backend carries). Connection status comes from the channel row.
 */
import { PLATFORM_CAPABILITIES, isPublishPlatform } from './capabilities'
import { actionCapabilitiesOf, type ProviderActionCapability } from '../providerActions'
import {
  PROVIDER_CLASSIFICATION, describeProviderCapability, type ProviderConnectionState, type ProviderConnectionStatus, type ProviderVerdict,
} from '../providerClassification'

export type ChannelMediaType = 'text' | 'image' | 'video'

export interface ChannelCapability {
  id: string
  label: string
  /** `muapi`: the host publishes through MuAPI. `native-approved`: Postmill publishes after a host-signed approval. `none`: not publishable. */
  publishRoute: 'muapi' | 'native-approved' | 'none'
  authentication: string
  /** The customer can connect it from inside the app (MuAPI `connect-url`, or the native dialog); otherwise it needs the MuAPI dashboard or is unavailable. */
  connectFromApp: boolean
  mediaTypes: ChannelMediaType[]
  maxMedia: number | null
  /** Text limit when known; MuAPI documents only some caption/title limits. */
  textLimit: number | null
  supportsText: boolean
  supportsImage: boolean
  supportsVideo: boolean
  comments: boolean
  replies: boolean
  /** PORT-FIX-02: what the upstream adapter implements beyond publish (reply, like, delete, thread, first comment). MuAPI platforms have none here. */
  actions: ProviderActionCapability
  verdict: ProviderVerdict
  connection: ProviderConnectionStatus
  reason: string
}

export function describeChannelCapability(id: unknown, state?: ProviderConnectionState | null): ChannelCapability | null {
  const base = describeProviderCapability(id, state)
  if (!base) return null
  if (base.publishRoute === 'muapi' && isPublishPlatform(base.id)) {
    const c = PLATFORM_CAPABILITIES[base.id]
    // MuAPI's own documented media list wins over the upstream native provider's (the native one is never registered).
    const mediaTypes: ChannelMediaType[] = [...(c.media.includes('image') ? (['image'] as const) : []), ...(c.media.includes('video') ? (['video'] as const) : [])]
    return {
      id: base.id,
      label: c.label,
      publishRoute: 'muapi',
      authentication: c.connectFromApp ? 'OAuth in the app (MuAPI connect)' : 'MuAPI dashboard connect',
      connectFromApp: c.connectFromApp,
      mediaTypes,
      maxMedia: 1,
      textLimit: c.captionMax ?? c.titleMax ?? null,
      supportsText: false,
      supportsImage: c.media.includes('image'),
      supportsVideo: c.media.includes('video'),
      comments: false,
      replies: false,
      actions: actionCapabilitiesOf(undefined),
      verdict: base.verdict,
      connection: base.connection,
      reason: base.reason,
    }
  }
  return {
    id: base.id,
    label: base.label,
    publishRoute: base.publishRoute,
    authentication: base.credential,
    connectFromApp: base.connectable,
    mediaTypes: ['text', ...(base.media.image ? (['image'] as const) : []), ...(base.media.video ? (['video'] as const) : [])],
    maxMedia: base.media.maxMedia,
    textLimit: base.media.maxLength,
    supportsText: true,
    supportsImage: base.media.image,
    supportsVideo: base.media.video,
    comments: base.comments,
    replies: base.replies,
    actions: actionCapabilitiesOf(base.publishRoute === 'native-approved' ? base.id : undefined),
    verdict: base.verdict,
    connection: base.connection,
    reason: base.reason,
  }
}

/** Every classified destination, MuAPI platforms first. */
export const listChannelCapabilities = (): ChannelCapability[] =>
  PROVIDER_CLASSIFICATION.map((e) => describeChannelCapability(e.id) as ChannelCapability).sort((a, b) => Number(b.publishRoute === 'muapi') - Number(a.publishRoute === 'muapi') || a.id.localeCompare(b.id))

/** The destinations the person can actually publish to through this system: MuAPI platforms and enabled native providers. */
export const publishableChannels = (): ChannelCapability[] => listChannelCapabilities().filter((c) => c.publishRoute !== 'none')
