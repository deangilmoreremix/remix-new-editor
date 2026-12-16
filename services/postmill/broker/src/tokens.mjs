// Stateless signed tokens (HMAC-SHA256) and EdDSA handoff-JWT verification. Node built-ins only.
import { createHmac, createPublicKey, createPrivateKey, sign as edSign, verify as edVerify, timingSafeEqual } from 'node:crypto'

const b64u = (buf) => Buffer.from(buf).toString('base64url')
const fromB64u = (s) => Buffer.from(s, 'base64url')

export const nowSec = () => Math.floor(Date.now() / 1000)

/** HMAC-signed JSON token: `<payload>.<sig>`. `kind` is bound into the signature so a code can never be used as a cookie. */
export function signToken(secret, kind, claims, ttlSec, now = nowSec()) {
  const payload = b64u(JSON.stringify({ ...claims, k: kind, exp: now + ttlSec }))
  const sig = b64u(createHmac('sha256', secret).update(`${kind}.${payload}`).digest())
  return `${payload}.${sig}`
}

export function verifyToken(secret, kind, token, now = nowSec()) {
  if (typeof token !== 'string') return null
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const want = createHmac('sha256', secret).update(`${kind}.${payload}`).digest()
  const got = fromB64u(sig)
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  let claims
  try { claims = JSON.parse(fromB64u(payload).toString()) } catch { return null }
  if (claims.k !== kind || typeof claims.exp !== 'number' || claims.exp < now) return null
  return claims
}

/** Host-app side: mint the EdDSA handoff JWT (also used by tests). */
export function signHandoffJwt(privateKeyPem, claims) {
  const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }))
  const body = b64u(JSON.stringify(claims))
  const sig = edSign(null, Buffer.from(`${head}.${body}`), createPrivateKey(privateKeyPem))
  return `${head}.${body}.${b64u(sig)}`
}

const MAX_HANDOFF_TTL_SEC = 120

/**
 * Verify a handoff JWT from a host app. Returns `{ ok: true, claims }` or `{ ok: false, reason }`.
 * Each host app has its own public key, so one app can never mint another app's identities.
 */
export function verifyHandoffJwt(token, hostApps, { audience = 'postmill', now = nowSec() } = {}) {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) return { ok: false, reason: 'malformed' }
  let head, claims
  try { head = JSON.parse(fromB64u(parts[0]).toString()); claims = JSON.parse(fromB64u(parts[1]).toString()) } catch { return { ok: false, reason: 'malformed' } }
  if (head.alg !== 'EdDSA') return { ok: false, reason: 'bad-alg' }
  const app = hostApps[claims.iss]
  if (!app) return { ok: false, reason: 'unknown-app' }
  let valid = false
  try { valid = edVerify(null, Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey(app.publicKeyPem), fromB64u(parts[2])) } catch { valid = false }
  if (!valid) return { ok: false, reason: 'bad-signature' }
  if (claims.aud !== audience) return { ok: false, reason: 'bad-audience' }
  if (typeof claims.exp !== 'number' || claims.exp < now) return { ok: false, reason: 'expired' }
  if (typeof claims.iat !== 'number' || claims.exp - claims.iat > MAX_HANDOFF_TTL_SEC) return { ok: false, reason: 'ttl-too-long' }
  if (!claims.sub || typeof claims.sub !== 'string') return { ok: false, reason: 'no-subject' }
  if (!Array.isArray(claims.ent) || !claims.ent.includes('social')) return { ok: false, reason: 'not-entitled' }
  return { ok: true, claims }
}
