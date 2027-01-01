/**
 * PORT-FIX-01: the eight MuAPI platforms inside SmartSocial (YouTube, Instagram, TikTok, Facebook, LinkedIn, Pinterest, Threads, X).
 *
 * Pure and dependency-free except `../hash` and `../providerClassification`, so the very same file is carried VERBATIM into the Postmill
 * backend (libraries/nestjs-libraries/src/smartvideo/publish/muapiPublish.ts, created by patch 0060) and mirrored in the host
 * (services/postmill/muapi/src/publish/muapiPublish.ts). `muapi/test/muapiChannels.test.ts` fails if the copies drift, and requires the
 * rules below to equal the host's `PLATFORM_CAPABILITIES`.
 *
 * What a `muapi-<platform>` channel is in Postmill: a PLANNING channel. The customer picks it in the composer, writes a draft, puts it in
 * the calendar. It never publishes by itself, and Postmill's backend holds no MuAPI key. The only way it goes out is "Publish now" ->
 * the SmartVideo host approval dialog -> the host's existing MuAPI publish adapter (`publishApproved`). Postmill then records the outcome.
 * MuAPI exposes no analytics, comments, inbox or previews for these channels, so each says so (see `MUAPI_UNAVAILABLE`).
 */
import { describeProviderCapability, type ProviderCapabilityView, type ProviderConnectionState } from '../providerClassification'

export const MUAPI_PLATFORM_IDS = ['youtube', 'instagram', 'tiktok', 'facebook', 'linkedin', 'pinterest', 'threads', 'x'] as const
export type MuapiPlatform = (typeof MUAPI_PLATFORM_IDS)[number]

/** Provider identifier of a synced MuAPI account row (`muapi-<platform>`), the same as services/postmill/muapi/src/publish/channelRows.ts. */
export const MUAPI_CHANNEL_PREFIX = 'muapi-'
export const muapiChannelIdentifier = (platform: MuapiPlatform): string => `${MUAPI_CHANNEL_PREFIX}${platform}`

export interface MuapiPlatformRule {
  readonly id: MuapiPlatform
  readonly label: string
  /** Media kinds MuAPI accepts for the platform (host capabilities.ts). */
  readonly media: ReadonlyArray<'video' | 'image'>
  readonly titleMax?: number
  readonly captionMax?: number
}

/** Equal to the host's PLATFORM_CAPABILITIES (media, titleMax, captionMax); a host test fails on any difference. */
export const MUAPI_PLATFORM_RULES: Readonly<Record<MuapiPlatform, MuapiPlatformRule>> = Object.freeze({
  youtube: Object.freeze({ id: 'youtube', label: 'YouTube', media: Object.freeze(['video'] as const), titleMax: 100 }),
  instagram: Object.freeze({ id: 'instagram', label: 'Instagram', media: Object.freeze(['video', 'image'] as const) }),
  tiktok: Object.freeze({ id: 'tiktok', label: 'TikTok', media: Object.freeze(['video'] as const), titleMax: 150 }),
  facebook: Object.freeze({ id: 'facebook', label: 'Facebook', media: Object.freeze(['video', 'image'] as const) }),
  linkedin: Object.freeze({ id: 'linkedin', label: 'LinkedIn', media: Object.freeze(['video', 'image'] as const) }),
  pinterest: Object.freeze({ id: 'pinterest', label: 'Pinterest', media: Object.freeze(['video', 'image'] as const) }),
  threads: Object.freeze({ id: 'threads', label: 'Threads', media: Object.freeze(['video', 'image'] as const) }),
  x: Object.freeze({ id: 'x', label: 'X', media: Object.freeze(['video', 'image'] as const), captionMax: 280 }),
})

/** Postmill's `maxLength()` needs a number; where no limit is documented this says so instead of inventing one (host NO_KNOWN_LIMIT). */
export const MUAPI_NO_KNOWN_LIMIT = 100_000
/** The host adapter publishes one media file per post. */
export const MUAPI_MAX_MEDIA = 1

export const muapiPlatformOf = (identifier: unknown): MuapiPlatform | null => {
  if (typeof identifier !== 'string' || !identifier.startsWith(MUAPI_CHANNEL_PREFIX)) return null
  const p = identifier.slice(MUAPI_CHANNEL_PREFIX.length)
  return (MUAPI_PLATFORM_IDS as readonly string[]).includes(p) ? (p as MuapiPlatform) : null
}
export const isMuapiChannelIdentifier = (identifier: unknown): boolean => muapiPlatformOf(identifier) !== null
/** The customer-facing network name ("YouTube") for a `muapi-youtube` row. */
export const muapiLabelOf = (identifier: unknown): string | null => {
  const p = muapiPlatformOf(identifier)
  return p ? MUAPI_PLATFORM_RULES[p].label : null
}
/** Where the platform icon lives: the plain network id (the icon files are `/icons/platforms/<platform>.png`). */
export const muapiIconIdentifier = (identifier: unknown): string => muapiPlatformOf(identifier) ?? (typeof identifier === 'string' ? identifier : '')

/** What MuAPI cannot give SmartSocial for these channels. The UI shows this text instead of data. Never a fabricated number. */
export const MUAPI_UNAVAILABLE = Object.freeze({
  analytics: 'Analytics are not available for this platform: MuAPI does not provide them.',
  comments: 'Comments and replies are not available for this platform: MuAPI does not provide them.',
  inbox: 'The comments inbox is not available for this platform: MuAPI does not provide it.',
  preview: 'A platform-specific preview is not available for this platform. The general preview shows your text and media.',
  remoteDelete: 'Deleting a published post on the platform is not available from SmartSocial.',
} as const)
export type MuapiUnavailableFeature = keyof typeof MUAPI_UNAVAILABLE

export type MuapiConnectionStatus = 'connected' | 'needs_reconnect' | 'not_connected'
/**
 * MuAPI reports an account as usable or not. A row the host synced as unusable is `disabled` here; the customer reconnects it in
 * SmartVideo (MuAPI holds the connection). A row that is gone from MuAPI's list is removed by the next sync, i.e. `not_connected`.
 */
export const muapiConnectionOf = (state?: ProviderConnectionState | null): MuapiConnectionStatus => {
  if (!state || state.deletedAt) return 'not_connected'
  return state.disabled || state.refreshNeeded || state.inBetweenSteps ? 'needs_reconnect' : 'connected'
}

export interface MuapiChannelCapabilityView extends ProviderCapabilityView {
  publishRoute: 'muapi'
  connectable: false
  connection: 'connected' | 'needs_reconnect' | 'not_connected' | 'disabled'
  /** The platform this row belongs to (`youtube` for `muapi-youtube`). */
  platform: MuapiPlatform
  muapi: {
    media: ReadonlyArray<'video' | 'image'>
    maxMedia: number
    titleMax: number | null
    captionMax: number | null
    /** Features MuAPI does not provide, with the exact text the UI shows. */
    unavailable: Readonly<Record<MuapiUnavailableFeature, string>>
  }
}

/**
 * The capability view of a `muapi-<platform>` row: the classification table's `youtube` row (route `muapi`) with this account's
 * connection status and the honest list of what is not available. Null for any other identifier.
 */
export const describeMuapiChannel = (identifier: unknown, state?: ProviderConnectionState | null): MuapiChannelCapabilityView | null => {
  const platform = muapiPlatformOf(identifier)
  if (!platform) return null
  const base = describeProviderCapability(platform, state)
  if (!base) return null
  const rule = MUAPI_PLATFORM_RULES[platform]
  const status = muapiConnectionOf(state)
  return {
    ...base,
    id: muapiChannelIdentifier(platform),
    publishRoute: 'muapi',
    connectable: false,
    comments: false,
    replies: false,
    connection: status,
    platform,
    media: { text: true, image: rule.media.includes('image'), video: rule.media.includes('video'), maxMedia: MUAPI_MAX_MEDIA, maxLength: rule.captionMax ?? base.media.maxLength },
    muapi: {
      media: rule.media,
      maxMedia: MUAPI_MAX_MEDIA,
      titleMax: rule.titleMax ?? null,
      captionMax: rule.captionMax ?? null,
      unavailable: MUAPI_UNAVAILABLE,
    },
  }
}

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)(\?|#|$)/i
const IMAGE_EXT = /\.(jpe?g|png|gif|webp|avif|bmp)(\?|#|$)/i
export const muapiMediaKindOf = (path: unknown): 'video' | 'image' | null => {
  if (typeof path !== 'string') return null
  if (VIDEO_EXT.test(path)) return 'video'
  if (IMAGE_EXT.test(path)) return 'image'
  return null
}

const isHttps = (v: unknown): boolean => {
  if (typeof v !== 'string') return false
  try {
    return new URL(v).protocol === 'https:'
  } catch {
    return false
  }
}

const graphemeCount = (text: string): number => {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: 'grapheme' }) => { segment(s: string): Iterable<unknown> } }).Segmenter
  return Seg ? [...new Seg(undefined, { granularity: 'grapheme' }).segment(text)].length : [...text].length
}

export interface MuapiPostCheckInput {
  platform: MuapiPlatform
  /** Plain text of the post (HTML already removed). */
  text: string
  media: ReadonlyArray<{ path: string }>
  /** The post's own settings (the YouTube / TikTok `title`). */
  settings?: Record<string, unknown> | null
}

/**
 * Per-platform checks that need no network: one public https media file of a kind the platform accepts, and the platform's own text
 * limits. The host's payload builder repeats the strict checks at publish time; this is what the composer and the preview refuse early.
 * An empty list means the post can be sent to the person's approval dialog.
 */
export function checkMuapiPost(input: MuapiPostCheckInput): string[] {
  const rule = MUAPI_PLATFORM_RULES[input.platform]
  const out: string[] = []
  if (input.media.length === 0) out.push(`${rule.label}: a media file is required.`)
  if (input.media.length > MUAPI_MAX_MEDIA) out.push(`${rule.label}: only one media file per post is supported.`)
  for (const m of input.media) {
    if (!isHttps(m.path)) {
      out.push(`${rule.label}: every media file must be a public https link.`)
      continue
    }
    const kind = muapiMediaKindOf(m.path)
    if (kind === 'video' && !rule.media.includes('video')) out.push(`${rule.label} does not accept video here.`)
    else if (kind === 'image' && !rule.media.includes('image')) out.push(`${rule.label} does not accept images here (video only).`)
  }
  if (rule.captionMax !== undefined && graphemeCount(input.text) > rule.captionMax) {
    out.push(`${rule.label} posts can have at most ${rule.captionMax} characters. This one has ${graphemeCount(input.text)}.`)
  }
  const title = input.settings && typeof input.settings.title === 'string' ? input.settings.title : ''
  if (rule.titleMax !== undefined && title && graphemeCount(title) > rule.titleMax) {
    out.push(`${rule.label}: the title can have at most ${rule.titleMax} characters.`)
  }
  return out
}
