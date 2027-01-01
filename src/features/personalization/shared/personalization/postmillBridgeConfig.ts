/**
 * Browser-side configuration of the Postmill Bulk Create render bridge (services/postmill/bridge).
 *
 * Two PUBLIC values, both set at build time (no secret is ever read here; the Ed25519 private key lives only in
 * netlify/functions/postmill-bridge-token.js):
 *   VITE_POSTMILL_BRIDGE_PUBLIC_KEY   Ed25519 public key, SPKI PEM (newlines may be written as \n).
 *   VITE_POSTMILL_BRIDGE_ORIGINS      comma-separated exact Postmill origins allowed to talk to this page,
 *                                     e.g. https://social.smartvid.app (no wildcards; http only for localhost, never in a production build).
 * If either is missing or invalid the bridge is NOT started (fails closed): the verifier is never given a default origin.
 */
import { normalizeOrigin, type BridgeAppId } from '../../../../../services/postmill/bridge/src/protocol'
import type { HostVerifierConfig } from '../../../../../services/postmill/bridge/src/verifier'

/** This app's id in the bridge. OpenHiggsBolt's copy of this file says 'go'. */
export const POSTMILL_BRIDGE_APP_ID: BridgeAppId = 'smartvid'
/** Same-origin endpoint that mints the token (netlify/functions/postmill-bridge-token.js). */
export const POSTMILL_BRIDGE_TOKEN_ENDPOINT = '/.netlify/functions/postmill-bridge-token'

/** Pure: raw env strings in, a verifier config or null out. */
export function buildBridgeVerifierConfig(
  appId: BridgeAppId,
  publicKey: string | undefined | null,
  origins: string | undefined | null,
  opts: { allowLoopbackHttp?: boolean } = {},
): HostVerifierConfig | null {
  const pem = String(publicKey ?? '').replace(/\\n/g, '\n').trim()
  if (!/^-----BEGIN PUBLIC KEY-----[\s\S]+-----END PUBLIC KEY-----$/.test(pem)) return null
  const list: string[] = []
  for (const raw of String(origins ?? '').split(',')) {
    const origin = normalizeOrigin(raw.trim())
    if (!origin) continue
    if (origin.startsWith('http:') && !opts.allowLoopbackHttp) continue
    if (!list.includes(origin)) list.push(origin)
  }
  if (list.length === 0) return null
  return { apps: { [appId]: { origins: list, key: { alg: 'EdDSA', publicKey: pem } } } }
}

/**
 * Whether this build offers Hybrid / Full AI in Bulk Create (VITE_POSTMILL_BRIDGE_PAID_GENERATION=1). Off by default. The server must
 * ALSO allow it (POSTMILL_BRIDGE_PAID_GENERATION, ceilings) before it signs any spend authorization, so this flag alone spends nothing.
 */
export function paidGenerationFromEnv(): boolean {
  return import.meta.env.VITE_POSTMILL_BRIDGE_PAID_GENERATION === '1'
}

/** The configuration baked into this build, or null when the bridge is not configured. */
export function bridgeConfigFromEnv(appId: BridgeAppId = POSTMILL_BRIDGE_APP_ID): HostVerifierConfig | null {
  const env = import.meta.env
  return buildBridgeVerifierConfig(appId, env.VITE_POSTMILL_BRIDGE_PUBLIC_KEY, env.VITE_POSTMILL_BRIDGE_ORIGINS, { allowLoopbackHttp: !env.PROD })
}
