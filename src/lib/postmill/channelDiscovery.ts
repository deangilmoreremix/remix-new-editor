/**
 * AG-01 host side: read the signed-in customer's connected MuAPI accounts, with the customer's own key, in the customer's own browser,
 * so the Postmill agent's original `integrationList` tool can list them (services/postmill/patches/0008-smartvideo-channel-sync.patch).
 *
 * Nothing here is sent to the Postmill service except what `toChannelSnapshot` returns (ids, platforms, names, usable flag): the bridge
 * (`channels.snapshot`) carries it to the Postmill frontend, which posts it to its own backend. The key is read from `getApiKey`, used by
 * the transport for the one MuAPI request, and never logged, returned or put in a message. With no key saved, NO request is made and the
 * answer is `no_key`.
 *
 * Not verified against live MuAPI (see docs/postmill/evidence/ag-01).
 */
import { createProxyMuapiTransport, type MuapiTransport } from '../../../services/postmill/muapi/src/transport'
import { discoverChannels, toChannelSnapshot, type ChannelSnapshot } from '../../../services/postmill/muapi/src/publish/channels'
import { muapi } from '../muapi'
import { apiKeyManager } from '../apiKeyManager.js'

/** The signed-in Clerk user id: the MuAPI `external_user_id` the connected accounts are stored under. */
export const currentClerkUserId = (): string | null => (globalThis as { window?: { Clerk?: { user?: { id?: string } } } }).window?.Clerk?.user?.id ?? null

export interface ReadChannelsInput {
  /** The MuAPI transport the rest of the host already uses (`createPostmillHost(...).services.transport`). */
  transport: MuapiTransport
  /** MuAPI `external_user_id` (the Clerk user id unless the host overrides it). */
  externalUserId: string | null | undefined
  getApiKey: () => string | null | undefined
  signal?: AbortSignal
  now?: () => Date
}

/** One read of the customer's accounts, as the snapshot the bridge sends. Never throws: failures are statuses. */
export async function readCustomerChannels(i: ReadChannelsInput): Promise<ChannelSnapshot> {
  const at = (i.now ?? (() => new Date()))().toISOString()
  // No key: say so without touching the network (the transport would also refuse; this makes it independent of it).
  if (!i.getApiKey()) return { status: 'no_key', accounts: [], ignored: 0, fetchedAt: at }
  // No signed-in identity to look the accounts up under: nothing to ask MuAPI.
  if (!i.externalUserId) return { status: 'provider_error', accounts: [], ignored: 0, fetchedAt: at }
  return toChannelSnapshot(await discoverChannels(i.transport, i.externalUserId, { signal: i.signal, now: i.now }))
}

/**
 * What the Social page's bridge host uses: the same `muapi-proxy` transport as `createPostmillHost`, the saved BYOK key and the Clerk id.
 * Built per call so a key saved after the page loaded is picked up, and nothing is read until Postmill asks.
 */
export function createBrowserChannelDiscovery(over: Partial<Pick<ReadChannelsInput, 'getApiKey' | 'externalUserId'>> & { transport?: MuapiTransport; fetch?: Parameters<typeof createProxyMuapiTransport>[0]['fetch'] } = {}) {
  return (signal?: AbortSignal): Promise<ChannelSnapshot> => {
    const getApiKey = over.getApiKey ?? (() => apiKeyManager.getMuapiKey())
    const transport = over.transport ?? createProxyMuapiTransport({ getApiKey, proxyUrl: muapi.proxyUrl as string, fetch: over.fetch })
    return readCustomerChannels({ transport, externalUserId: over.externalUserId ?? currentClerkUserId(), getApiKey, signal })
  }
}
