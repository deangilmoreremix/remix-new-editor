/**
 * Per-platform publish capabilities, from the host's `socialPayloads` PLATFORM_SPECS (drift-tested). `confidence: 'basic'` means
 * MuAPI's docs name only a few fields for that platform; nothing undocumented is sent.
 */
import { PUBLISH_PRICE_USD } from '../pricing'
import type { Destination, PublishAsset, PublishPlatform } from './types'

export interface PlatformCapability {
  id: PublishPlatform
  label: string
  media: Array<'video' | 'image'>
  confidence: 'documented' | 'basic'
  titleMax?: number
  captionMax?: number
  /** Publish endpoint under /api/v1. */
  endpoint: string
  /** The apps can start the OAuth connect from inside the app; otherwise the account is connected in the MuAPI dashboard. */
  connectFromApp: boolean
  approxCostUsd: number
}

const cap = (c: Omit<PlatformCapability, 'approxCostUsd'>): PlatformCapability => ({ ...c, approxCostUsd: PUBLISH_PRICE_USD[c.id] })

export const PLATFORM_CAPABILITIES: Readonly<Record<PublishPlatform, PlatformCapability>> = Object.freeze({
  youtube: cap({ id: 'youtube', label: 'YouTube', media: ['video'], confidence: 'documented', titleMax: 100, endpoint: 'youtube-publish', connectFromApp: true }),
  instagram: cap({ id: 'instagram', label: 'Instagram', media: ['video', 'image'], confidence: 'documented', endpoint: 'instagram-publish', connectFromApp: true }),
  tiktok: cap({ id: 'tiktok', label: 'TikTok', media: ['video'], confidence: 'documented', titleMax: 150, endpoint: 'tiktok-publish', connectFromApp: true }),
  facebook: cap({ id: 'facebook', label: 'Facebook', media: ['video', 'image'], confidence: 'basic', endpoint: 'facebook-publish', connectFromApp: true }),
  linkedin: cap({ id: 'linkedin', label: 'LinkedIn', media: ['video', 'image'], confidence: 'basic', endpoint: 'linkedin-publish', connectFromApp: false }),
  pinterest: cap({ id: 'pinterest', label: 'Pinterest', media: ['video', 'image'], confidence: 'basic', endpoint: 'pinterest-publish', connectFromApp: false }),
  threads: cap({ id: 'threads', label: 'Threads', media: ['video', 'image'], confidence: 'basic', endpoint: 'threads-publish', connectFromApp: false }),
  x: cap({ id: 'x', label: 'X', media: ['video', 'image'], confidence: 'basic', captionMax: 280, endpoint: 'x-publish', connectFromApp: false }),
})

export const PLATFORM_IDS = Object.keys(PLATFORM_CAPABILITIES) as PublishPlatform[]
export const isPublishPlatform = (v: unknown): v is PublishPlatform => typeof v === 'string' && Object.prototype.hasOwnProperty.call(PLATFORM_CAPABILITIES, v)

/** Postmill's `maxLength()` needs a number; where the repo documents no limit this says so instead of inventing one. */
export const NO_KNOWN_LIMIT = 100_000

/** Capability-level checks that need no network. Payload-level checks (title length, public URL, ...) come from the host's payload builder. */
export function validateDestinationCapability(d: Destination, asset: Pick<PublishAsset, 'type'>): string[] {
  const errors: string[] = []
  const c = isPublishPlatform(d.platform) ? PLATFORM_CAPABILITIES[d.platform] : undefined
  if (!c) return [`Unsupported platform: ${String(d.platform)}.`]
  if (!d.accountId) errors.push(`Choose a connected ${c.label} account.`)
  if (!c.media.includes(asset.type)) errors.push(`${c.label} does not accept ${asset.type}s here (accepts: ${c.media.join(', ')}).`)
  return errors
}

/** https URL check for media paths (the host's payload builder does the strict public-host check at publish time). */
export const isPublicHttpsLike = (url: unknown): boolean => {
  if (typeof url !== 'string') return false
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return false
  }
}
