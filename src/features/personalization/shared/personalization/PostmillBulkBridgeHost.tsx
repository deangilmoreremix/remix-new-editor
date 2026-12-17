/**
 * Host side of the Postmill Bulk Create "Personalized video" output, as a mountable React component.
 *
 * Mount it ONLY on the page that embeds Postmill (SocialPage.js). While mounted it listens for the Postmill dialog's
 * messages (`startHostBridge`, services/postmill/bridge/src/hostAdapters.ts), mints the short-lived render token from this
 * app's own backend, offers the customer's saved videos as masters (postmillMasters.ts), renders rows one at a time with the
 * existing in-browser engine and uploads each finished MP4 through `uploadPersonalizationAsset`, so only https URLs go back
 * to Postmill. On unmount it detaches the listener and releases any blob URLs.
 *
 * It renders one small status line and nothing else. It never starts when the build has no bridge key / origins.
 */
import { useEffect, useRef, useState } from 'react'
import type { BridgeAppId } from '../../../../../services/postmill/bridge/src/protocol'
import type { HostVerifierConfig } from '../../../../../services/postmill/bridge/src/verifier'
import type { startHostBridge as StartHostBridge, HostBridgeOptions } from '../../../../../services/postmill/bridge/src/hostAdapters'
import { getApiKey as readStoredApiKey } from '../../lib/authConfig'
import { loadMasterCatalog, type PostmillMasterCatalog } from './postmillMasters'
import { POSTMILL_BRIDGE_APP_ID, POSTMILL_BRIDGE_TOKEN_ENDPOINT, bridgeConfigFromEnv } from './postmillBridgeConfig'
import type { DurableBridgeOptions } from './postmillDurableBridge'

export type PostmillBridgeStatus = 'starting' | 'ready' | 'no-masters' | 'not-configured' | 'error'

export interface IssuedBridgeToken { token: string; expiresAt: number }
export interface TokenRequest { appId: BridgeAppId; origin: string; batchId: string }

/** `issueToken` for the bridge: asks this app's backend, authenticated as the signed-in customer. Only token + expiry come back. */
export function createTokenIssuer(o: {
  endpoint: string
  getSessionToken?: () => Promise<string | null | undefined>
  fetchImpl?: typeof fetch
}): (req: TokenRequest) => Promise<IssuedBridgeToken> {
  return async (req) => {
    const session = await o.getSessionToken?.()
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (session) headers.Authorization = `Bearer ${session}`
    const res = await (o.fetchImpl ?? fetch)(o.endpoint, {
      method: 'POST', headers, credentials: 'same-origin',
      // Only what the server needs to bind the token. The customer is whoever the session says, never a field here.
      body: JSON.stringify({ appId: req.appId, origin: req.origin, batchId: req.batchId }),
    })
    if (!res.ok) throw new Error(`token endpoint answered ${res.status}`)
    const body = await res.json().catch(() => null) as { token?: unknown; expiresAt?: unknown } | null
    if (!body || typeof body.token !== 'string' || typeof body.expiresAt !== 'number') throw new Error('token endpoint answered with an unexpected body')
    return { token: body.token, expiresAt: body.expiresAt }
  }
}

export interface PostmillBulkBridgeHostProps {
  /** The signed-in customer's session token (Clerk) for the token endpoint. Omit where a session cookie authenticates instead. */
  getSessionToken?: () => Promise<string | null | undefined>
  appId?: BridgeAppId
  /** Verifier configuration; undefined = from this build's env, null = not configured (bridge stays off). */
  config?: HostVerifierConfig | null
  tokenEndpoint?: string
  loadCatalog?: () => Promise<PostmillMasterCatalog>
  /** The customer's own storage key for uploads (never sent over the bridge). Default: the key saved in Settings. */
  getApiKey?: () => string | null
  /**
   * Opt-in: keep every batch and finished MP4 in the browser batch store and let a reloaded page resume (postmillDurableBridge.ts).
   * Off by default, which keeps the in-memory bridge of hostAdapters.ts. Ignored when `startBridge` is given.
   */
  durable?: boolean | DurableBridgeOptions
  /**
   * AG-01: answers Postmill's `channels.request` with the customer's connected MuAPI accounts (ids, platforms, names; never the key).
   * Default: the signed-in customer's own key and Clerk id through the `muapi-proxy` route (src/lib/postmill/channelDiscovery.ts), read
   * only when Postmill asks. No key saved = `no_key`, no network call.
   */
  discoverChannels?: HostBridgeOptions['discoverChannels']
  /** Test seam; default loads the real bridge lazily so the render engine is only fetched on the page that needs it. */
  startBridge?: typeof StartHostBridge
  fetchImpl?: typeof fetch
  onStatus?: (status: PostmillBridgeStatus) => void
}

const LINES: Record<PostmillBridgeStatus, string> = {
  starting: 'Getting video rendering ready for Bulk Create…',
  ready: 'Bulk Create can render personalized videos here. Keep this tab open while a batch runs.',
  'no-masters': 'Bulk Create video output needs a saved personalized video to copy. Make one in Personalizer first, then reload.',
  'not-configured': 'Personalized video output for Bulk Create is not set up on this site yet.',
  error: 'Could not get video rendering ready for Bulk Create.',
}

export function PostmillBulkBridgeHost(props: PostmillBulkBridgeHostProps) {
  const [status, setStatus] = useState<PostmillBridgeStatus>('starting')
  const latest = useRef(props)
  latest.current = props
  const appId = props.appId ?? POSTMILL_BRIDGE_APP_ID

  useEffect(() => {
    let cancelled = false
    let stop: (() => void) | null = null
    const update = (s: PostmillBridgeStatus) => { if (!cancelled) { setStatus(s); latest.current.onStatus?.(s) } }
    ;(async () => {
      const p = latest.current
      const config = p.config === undefined ? bridgeConfigFromEnv(appId) : p.config
      if (!config) return update('not-configured')
      try {
        const catalog = await (p.loadCatalog ?? loadMasterCatalog)()
        if (cancelled) return
        const start = p.startBridge ?? (p.durable
          ? await (async () => {
            const { startDurableHostBridge } = await import('./postmillDurableBridge')
            const durable = p.durable === true ? {} : p.durable as DurableBridgeOptions
            return ((opts, win) => startDurableHostBridge(opts, durable, win)) as typeof StartHostBridge
          })()
          : (await import('../../../../../services/postmill/bridge/src/hostAdapters')).startHostBridge)
        if (cancelled) return
        stop = start({
          verifier: config,
          issueToken: createTokenIssuer({
            endpoint: p.tokenEndpoint ?? POSTMILL_BRIDGE_TOKEN_ENDPOINT,
            getSessionToken: () => (latest.current.getSessionToken ? latest.current.getSessionToken() : Promise.resolve(null)),
            fetchImpl: p.fetchImpl,
          }),
          masters: catalog.masters,
          resolveMaster: (masterId) => catalog.resolve(masterId),
          getApiKey: () => (latest.current.getApiKey ? latest.current.getApiKey() : readStoredApiKey()) || null,
          discoverChannels: p.discoverChannels ?? (async (signal) => {
            const { createBrowserChannelDiscovery } = await import('../../../../lib/postmill/channelDiscovery')
            return createBrowserChannelDiscovery()(signal)
          }),
        })
        update(catalog.masters.length > 0 ? 'ready' : 'no-masters')
      } catch {
        update('error')
      }
    })()
    return () => { cancelled = true; stop?.(); stop = null }
  }, [appId, props.config])

  // Finished videos are uploaded with the customer's own storage key; without one the adapter cannot deliver an https URL.
  const needsKey = status === 'ready' && !(props.getApiKey ? props.getApiKey() : readStoredApiKey())
  return (
    <div data-postmill-bridge-status={status} role="status" aria-live="polite" style={{ fontSize: 12.5, color: '#a1a1aa' }}>
      {LINES[status]}
      {needsKey ? ' Add your MuAPI key in Settings so finished videos can be delivered.' : ''}
    </div>
  )
}

export default PostmillBulkBridgeHost
