/**
 * Channel discovery for the Postmill agent's `integrationList` tool.
 *
 * Runs in the HOST app's browser (where the customer's own MuAPI key lives, see transport.ts) and reports what MuAPI says is connected
 * under the customer's `external_user_id`. The Postmill backend never sees the key: the host only sends the resulting list of accounts
 * (ids, platforms, names) over the Postmill bridge, and the backend stores them as ordinary `Integration` rows
 * (see ./channelRows.ts and services/postmill/patches/0008-smartvideo-channel-sync.patch).
 *
 * Failures are values, not exceptions, because "MuAPI did not answer" must never be mistaken for "the customer has no accounts":
 * only `ok` and `empty` are authoritative (isAuthoritativeStatus). Messages are fixed strings; nothing from the transport error
 * (which can echo a response body) is passed on.
 */
import type { MuapiTransport } from '../transport'
import { MuapiAuthError, MuapiHttpError, MuapiNetworkError } from '../transport'
import { accountsPath, normalizeAccounts } from './accounts'
import {
  MAX_ACCOUNT_ID_LENGTH, MAX_CHANNELS, cleanChannelName, isChannelPlatform,
  type ChannelAccount, type ChannelSyncStatus,
} from './channelRows'

export * from './channelRows'

export interface ChannelDiscovery {
  status: ChannelSyncStatus
  /** Empty unless `status` is `ok`. */
  accounts: ChannelAccount[]
  /** MuAPI entries that were skipped (unknown platform, no id, duplicates, beyond the cap). */
  ignored: number
  /** Fixed, secret-free text for display and logs. */
  message: string
  /** ISO-8601, when the answer was received. */
  fetchedAt: string
}

/** What the host sends to Postmill over the bridge (`channels.snapshot`): the discovery without the display message. */
export interface ChannelSnapshot {
  status: ChannelSyncStatus
  accounts: Array<{ id: string; platform: ChannelAccount['platform']; name?: string; usable: boolean }>
  ignored: number
  fetchedAt: string
}

/** Only ids, platforms, names and the usable flag leave the browser; the key never reaches this layer. */
export function toChannelSnapshot(d: ChannelDiscovery): ChannelSnapshot {
  return {
    status: d.status,
    accounts: d.accounts.map((a) => ({ id: a.id, platform: a.platform, ...(a.name ? { name: a.name } : {}), usable: a.usable === true })),
    ignored: d.ignored,
    fetchedAt: d.fetchedAt,
  }
}

const MESSAGES: Record<ChannelSyncStatus, string> = {
  ok: 'Connected accounts were read from MuAPI.',
  empty: 'MuAPI reports no connected social accounts.',
  no_key: 'No MuAPI key is saved in this browser, so connected accounts could not be read.',
  rate_limited: 'MuAPI is rate limiting requests. Try again in a few minutes.',
  provider_error: 'MuAPI could not be read right now. Existing channels were left as they are.',
  unauthorized: 'MuAPI did not accept the saved key. Existing channels were left as they are.',
}

const result = (status: ChannelSyncStatus, now: () => Date, accounts: ChannelAccount[] = [], ignored = 0): ChannelDiscovery => ({
  status, accounts, ignored, message: MESSAGES[status], fetchedAt: now().toISOString(),
})

/** Same list shapes `normalizeAccounts` reads; anything else is NOT an empty list, it is an unexpected answer. */
function listOf(raw: unknown): unknown[] | null {
  if (Array.isArray(raw)) return raw
  const r = raw as { accounts?: unknown; data?: unknown } | null
  if (r && Array.isArray(r.accounts)) return r.accounts
  if (r && Array.isArray(r.data)) return r.data
  return null
}

export function classifyChannelError(err: unknown): Exclude<ChannelSyncStatus, 'ok' | 'empty'> {
  if (err instanceof MuapiAuthError) return 'no_key'
  if (err instanceof MuapiHttpError) {
    if (err.status === 401 || err.status === 403) return 'unauthorized'
    if (err.status === 429) return 'rate_limited'
    return 'provider_error'
  }
  if (err instanceof MuapiNetworkError || err instanceof Error) return 'provider_error'
  return 'provider_error'
}

export interface DiscoverChannelsOptions {
  signal?: AbortSignal
  /** Test seam. */
  now?: () => Date
}

/**
 * Read-only: one `GET social/ext/accounts?external_user_id=...` through the host's transport. With no key the transport raises
 * MuapiAuthError before anything is sent, so `no_key` costs no network call.
 */
export async function discoverChannels(transport: MuapiTransport, externalUserId: string, opts: DiscoverChannelsOptions = {}): Promise<ChannelDiscovery> {
  const now = opts.now ?? (() => new Date())
  if (!externalUserId) return result('provider_error', now)
  let raw: unknown
  try {
    raw = await transport.getJson(accountsPath(externalUserId), { signal: opts.signal, purpose: 'social' })
  } catch (err) {
    return result(classifyChannelError(err), now)
  }
  // The raw list is needed to tell "no accounts" from "an answer we do not understand".
  const discovered = normalizeAccounts(raw)
  const list = listOf(raw)
  if (!list) return result('provider_error', now)

  // A non-empty list from which nothing could be read is not "no accounts" either (a renamed field would look exactly like that).
  const unreadable = list.filter((a) => {
    const x = a as { platform_name?: unknown; platform?: unknown; id?: unknown; account_id?: unknown } | null
    const platform = x?.platform_name ?? x?.platform
    const id = x?.id ?? x?.account_id
    return typeof platform !== 'string' || !platform || id === undefined || id === null || id === ''
  }).length
  if (discovered.accounts.length === 0 && list.length > 0 && unreadable === list.length) return result('provider_error', now)

  const accounts: ChannelAccount[] = []
  const seen = new Set<string>()
  let ignored = discovered.ignored
  for (const a of discovered.accounts) {
    if (!isChannelPlatform(a.platform) || a.id.length > MAX_ACCOUNT_ID_LENGTH || seen.has(a.id) || accounts.length >= MAX_CHANNELS) { ignored++; continue }
    seen.add(a.id)
    const name = cleanChannelName(a.name)
    accounts.push({ id: a.id, platform: a.platform, usable: a.usable, ...(name ? { name } : {}) })
  }
  return result(accounts.length === 0 ? 'empty' : 'ok', now, accounts, ignored)
}
