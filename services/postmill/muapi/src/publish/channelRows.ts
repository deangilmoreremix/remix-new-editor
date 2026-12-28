/**
 * Pure mapping from MuAPI connected accounts to Postmill `Integration` rows (the channel list the original `integrationList` agent tool
 * reads). No I/O, no transport, no framework: this file is carried VERBATIM (with `../hash`) into the Postmill backend by
 * services/postmill/patches/0008-smartvideo-channel-sync.patch, so the host and the backend compute exactly the same row ids.
 * `test/channelsPatch.test.ts` fails if the copy in the patch drifts from this file.
 */
import { sha256Hex } from '../hash'

/** Platforms MuAPI can hold (same set as PLATFORM_CAPABILITIES; test/channels.test.ts fails if the two ever differ). */
export const CHANNEL_PLATFORMS = Object.freeze({
  youtube: 'YouTube',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  pinterest: 'Pinterest',
  threads: 'Threads',
  x: 'X',
} as const)
export type ChannelPlatform = keyof typeof CHANNEL_PLATFORMS
export const isChannelPlatform = (v: unknown): v is ChannelPlatform => typeof v === 'string' && Object.prototype.hasOwnProperty.call(CHANNEL_PLATFORMS, v)

/** Outcome of one sync. Only `ok` and `empty` are authoritative enough to add or remove channels. */
export const CHANNEL_SYNC_STATUSES = ['ok', 'empty', 'no_key', 'rate_limited', 'provider_error', 'unauthorized'] as const
export type ChannelSyncStatus = (typeof CHANNEL_SYNC_STATUSES)[number]
export const isChannelSyncStatus = (v: unknown): v is ChannelSyncStatus => typeof v === 'string' && (CHANNEL_SYNC_STATUSES as readonly string[]).includes(v)
/** Statuses that reconcile the stored list with the reported one. Every other status must leave existing rows alone. */
export const isAuthoritativeStatus = (s: ChannelSyncStatus): boolean => s === 'ok' || s === 'empty'

export const MAX_CHANNELS = 200
export const MAX_ACCOUNT_ID_LENGTH = 128
export const MAX_ACCOUNT_NAME_LENGTH = 120
/** `muapi-<platform>`: the provider identifier of services/postmill/muapi/src/publish/socialProvider.ts. */
export const CHANNEL_PROVIDER_PREFIX = 'muapi-'
export const channelProviderIdentifier = (platform: ChannelPlatform): string => `${CHANNEL_PROVIDER_PREFIX}${platform}`
export const isChannelProviderIdentifier = (v: unknown): boolean => typeof v === 'string' && v.startsWith(CHANNEL_PROVIDER_PREFIX) && isChannelPlatform(v.slice(CHANNEL_PROVIDER_PREFIX.length))
/** Postmill's Integration.type for a social channel. */
export const CHANNEL_TYPE = 'social'

export interface ChannelAccount {
  /** MuAPI account id (becomes Integration.internalId; the publish provider reads it back as the account to publish to). */
  id: string
  platform: ChannelPlatform
  name?: string
  /** false = MuAPI reports it disconnected / inactive. */
  usable: boolean
}

export interface ChannelRow {
  /** Deterministic Integration.id: the same MuAPI account in the same organisation always maps to the same id. */
  id: string
  internalId: string
  providerIdentifier: string
  name: string
  type: typeof CHANNEL_TYPE
  disabled: boolean
  picture: null
  /** Never null: the original `integrationList` tool declares `display` as a string, and a null fails its whole output validation. */
  profile: string
}

export interface ChannelRowContext {
  /** The Postmill organisation. It is part of the id, so two customers can never produce (or overwrite) the same Integration.id. */
  orgId?: string
  /** `smartvid` | `go` (the host app). Part of the id; each host app has its own Postmill organisations anyway. */
  hostApp: string
}

/**
 * Integration.id is also used in URLs; upstream validates route ids with ParseCuidPipe (`/^[a-z0-9]{20,40}$/i`), so the id is
 * lowercase alphanumeric, 32 characters, and starts with `ss`. (An id such as `ss_...` would be refused by those routes.)
 */
export function channelRowId(accountId: string, ctx: ChannelRowContext): string {
  return `ss${sha256Hex(`smartvideo-channel|${ctx.orgId ?? ''}|${ctx.hostApp}|${accountId}`).slice(0, 30)}`
}

/** Control characters out, whitespace collapsed, capped. Returns undefined for an empty result. */
export function cleanChannelName(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()
  return s ? s.slice(0, MAX_ACCOUNT_NAME_LENGTH) : undefined
}

/**
 * Accounts -> rows. Order is preserved, duplicate account ids keep the first, platforms outside the allow-list are skipped.
 * Disconnected / inactive accounts are KEPT as `disabled` rows so their ids never change if they come back.
 */
export function toChannelRows(accounts: readonly ChannelAccount[], ctx: ChannelRowContext): ChannelRow[] {
  if (!ctx.hostApp) throw new TypeError('hostApp is required to build channel ids')
  const seen = new Set<string>()
  const rows: ChannelRow[] = []
  for (const a of accounts) {
    if (!a || typeof a.id !== 'string' || !a.id || a.id.length > MAX_ACCOUNT_ID_LENGTH || !isChannelPlatform(a.platform) || seen.has(a.id)) continue
    seen.add(a.id)
    const name = cleanChannelName(a.name)
    rows.push({
      id: channelRowId(a.id, ctx),
      internalId: a.id,
      providerIdentifier: channelProviderIdentifier(a.platform),
      name: name ?? CHANNEL_PLATFORMS[a.platform],
      type: CHANNEL_TYPE,
      disabled: a.usable !== true,
      picture: null,
      profile: name ?? CHANNEL_PLATFORMS[a.platform],
    })
    if (rows.length >= MAX_CHANNELS) break
  }
  return rows
}
