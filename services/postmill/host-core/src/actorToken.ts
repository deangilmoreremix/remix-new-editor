/**
 * The actor token: how the Postmill BACKEND (the agent tools run there) authenticates to the SmartVideo host app as exactly ONE
 * customer. It is the existing bridge token (services/postmill/bridge/src/token.ts: compact EdDSA JWT, `aud`, `iss`, `exp`, `iat`,
 * `jti`, origin binding, alg dictated by the configured key) with a third scope, `agent`. No new token format, no new library.
 *
 * Mint (Postmill side, `createActorTokenMinter`):
 *   - The tools' guard first maps the Postmill actor to the host customer through the identity Postmill stored at sign-in
 *     (`<app>:<Clerk id>`, see AUTHENTICATION_AND_SSO.md; `hostUserFromProviderId`). The minter then re-confirms, against Postmill's own
 *     tables, that this Clerk id is an enabled member of this organization under THIS app's prefix, and only then signs. An identity
 *     of the OTHER SmartVideo app, or of no app, gets NO token: one person using both apps is two Postmill users.
 *   - Lifetime 60 seconds; a fresh token per request; `sub` is the Clerk user id; scope is exactly ['agent'].
 *   - The signing key is a DEDICATED key (POSTMILL_AGENT_ACTOR_PRIVATE_KEY), not the bridge private key. The bridge key can mint
 *     `generate` tokens with a spend claim; the Postmill process must never hold that.
 * Verify (host side, `verifyActorToken`):
 *   - Signature against POSTMILL_AGENT_ACTOR_PUBLIC_KEY, `aud`, `iss` = this app, origin = a configured Postmill origin, scope
 *     includes `agent`, not expired, not issued in the future, lifetime at most 120 seconds. A browser bridge token (scope render or
 *     generate, a different key) fails; an actor token fails in the browser bridge (scope).
 *   - Then `checkUser(sub)`: the host confirms with Clerk that this user exists and holds the paid entitlement, so a token for a
 *     deleted or unpaid customer is refused even though its signature is good (this is the "Clerk verified" step).
 * What it does not do: stop a replay of a stolen token inside its 60 seconds (TLS and the short life are the protection; there is no
 * jti store), or revoke tokens early.
 */
import { BRIDGE_AUDIENCE, normalizeOrigin, type BridgeAppId } from '../../bridge/src/protocol'
import { signBridgeToken, verifyBridgeToken } from '../../bridge/src/token'

/** Fixed `batchId` of every actor token (the bridge token has one batch per dialog; an actor token has none). */
export const ACTOR_TOKEN_BATCH_ID = 'agent-actor-token'
export const ACTOR_TOKEN_TTL_SEC = 60
export const MAX_ACTOR_TOKEN_TTL_SEC = 120
const HOST_USER = /^[A-Za-z0-9_.-]{3,128}$/
const IDENT = /^[A-Za-z0-9_.:@-]{1,128}$/

export interface PostmillActor { orgId: string; userId: string }

/** `smartvid:user_abc` -> `user_abc` when the identity belongs to THIS app; null for the other app, no prefix or a bad id. */
export function hostUserFromProviderId(providerId: unknown, appId: BridgeAppId): string | null {
  if (typeof providerId !== 'string') return null
  const prefix = `${appId}:`
  if (!providerId.startsWith(prefix)) return null
  const id = providerId.slice(prefix.length)
  return HOST_USER.test(id) ? id : null
}

export interface ActorMinterConfig {
  /** PKCS8 PEM (newlines may be written as \n). */
  privateKeyPem: string
  appId: BridgeAppId
  /** The Postmill origin the token is bound to (exact, https). */
  origin: string
  /** True only when this organization has an enabled member whose Postmill identity is `<app>:<actor.userId>`. Reads Postmill's own tables. */
  confirmCustomer(actor: { orgId: string; hostUserId: string }): Promise<boolean>
  now?: () => number
  ttlSec?: number
  randomId?: () => string
}

/** `actor.userId` is the HOST customer id (Clerk), as the tools hand it to every port after the guard mapped it. */
export function createActorTokenMinter(cfg: ActorMinterConfig): (actor: PostmillActor) => Promise<string | null> {
  const origin = normalizeOrigin(cfg.origin)
  if (!origin) throw new Error('actor token: origin is not a valid https origin')
  if (!cfg.privateKeyPem) throw new Error('actor token: no private key')
  const ttl = cfg.ttlSec ?? ACTOR_TOKEN_TTL_SEC
  if (!(ttl > 0) || ttl > MAX_ACTOR_TOKEN_TTL_SEC) throw new Error('actor token: ttl above the maximum')
  const key = { alg: 'EdDSA' as const, privateKey: cfg.privateKeyPem.replace(/\\n/g, '\n') }
  const now = cfg.now ?? Date.now
  const rid = cfg.randomId ?? (() => globalThis.crypto.randomUUID().replace(/-/g, ''))
  return async (actor) => {
    if (!actor || !IDENT.test(String(actor.orgId)) || !HOST_USER.test(String(actor.userId))) return null
    let known = false
    try { known = (await cfg.confirmCustomer({ orgId: actor.orgId, hostUserId: actor.userId })) === true } catch { return null }
    if (!known) return null
    const sub = actor.userId
    const iat = Math.floor(now() / 1000)
    return signBridgeToken(key, { iss: cfg.appId, aud: BRIDGE_AUDIENCE, iat, exp: iat + ttl, jti: rid(), batchId: ACTOR_TOKEN_BATCH_ID, origin, scope: ['agent'], sub })
  }
}

export interface ActorVerifyConfig {
  /** SPKI PEM of POSTMILL_AGENT_ACTOR_PRIVATE_KEY. */
  publicKeyPem: string
  appId: BridgeAppId
  /** Exact Postmill origins that may present a token. */
  origins: string[]
  now?: () => number
  /** Clerk check: does this customer exist and hold the paid entitlement? Any failure to find out must answer a refusal. */
  checkUser(userId: string): Promise<{ ok: true } | { ok: false; code: 'not_entitled' | 'unknown_user' | 'check_failed' }>
}
export type ActorVerdict = { ok: true; userId: string } | { ok: false; status: 401 | 403 | 502; code: string }

export const bearerOf = (header: unknown): string | null => {
  if (typeof header !== 'string') return null
  const m = /^Bearer\s+([A-Za-z0-9_.-]{20,4096})$/.exec(header.trim())
  return m ? m[1] : null
}

export async function verifyActorToken(token: unknown, cfg: ActorVerifyConfig): Promise<ActorVerdict> {
  if (typeof token !== 'string' || !token) return { ok: false, status: 401, code: 'missing_token' }
  const nowSec = Math.floor((cfg.now ?? Date.now)() / 1000)
  let claims: { sub?: string; exp: number; iat: number } | null = null
  for (const origin of cfg.origins.map(normalizeOrigin).filter((o): o is string => !!o)) {
    const v = await verifyBridgeToken(token, { alg: 'EdDSA', publicKey: cfg.publicKeyPem }, { appId: cfg.appId, origin, batchId: ACTOR_TOKEN_BATCH_ID, scope: 'agent', now: nowSec })
    if (v.ok) { claims = v.claims; break }
  }
  if (!claims) return { ok: false, status: 401, code: 'bad_token' }
  if (claims.exp - claims.iat > MAX_ACTOR_TOKEN_TTL_SEC) return { ok: false, status: 401, code: 'ttl_too_long' }
  // An actor token carries the agent scope and nothing else: a token that also holds render or generate is not one of ours.
  const scope = (claims as unknown as { scope?: string[] }).scope
  if (!Array.isArray(scope) || scope.length !== 1 || scope[0] !== 'agent') return { ok: false, status: 401, code: 'bad_scope' }
  const sub = claims.sub
  if (typeof sub !== 'string' || !HOST_USER.test(sub)) return { ok: false, status: 401, code: 'bad_subject' }
  let who: Awaited<ReturnType<ActorVerifyConfig['checkUser']>>
  try { who = await cfg.checkUser(sub) } catch { who = { ok: false, code: 'check_failed' } }
  if (!who.ok) return who.code === 'check_failed' ? { ok: false, status: 502, code: 'check_failed' } : { ok: false, status: 403, code: who.code }
  return { ok: true, userId: sub }
}

/** Host configuration from the environment; null when it is not (completely) configured, so the routes answer 503 instead of accepting anything. */
export function actorVerifyConfigFromEnv(env: Record<string, string | undefined>, appId: BridgeAppId, checkUser: ActorVerifyConfig['checkUser'], now?: () => number): ActorVerifyConfig | null {
  const publicKeyPem = String(env.POSTMILL_AGENT_ACTOR_PUBLIC_KEY ?? '').replace(/\\n/g, '\n').trim()
  const listed = String(env.POSTMILL_AGENT_ACTOR_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const fallback = [env.POSTMILL_URL].filter((o): o is string => !!o)
  const origins = (listed.length ? listed : fallback).map(normalizeOrigin).filter((o): o is string => !!o && (o.startsWith('https:') || env.CONTEXT !== 'production'))
  if (!publicKeyPem || !origins.length) return null
  return { publicKeyPem, appId, origins, checkUser, now }
}

/** The host's `GET /api/postmill/agent-entitlement`: 200 only for a verified actor token whose customer is paid. Used by the agent tools' entitlement check. */
export async function handleAgentEntitlement(authorization: unknown, cfg: ActorVerifyConfig | null): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!cfg) return { status: 503, body: { ok: false, error: 'not_configured' } }
  const v = await verifyActorToken(bearerOf(authorization), cfg)
  return v.ok ? { status: 200, body: { ok: true, entitled: true } } : { status: v.status, body: { ok: false, error: v.code } }
}
