// netlify/functions/_shared/smartsalesToken.js
//
// Signs (and, as a reference implementation, verifies) the SmartSales AI single sign-on token.
//
// Wire format, shared with the app's PHP verifier (apps/decroche/host/overlay, HostSsoController):
//   base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, base64url(JSON claims)))
// Claims: { v:1, aud:'smartsalesai', iss:'remix', sub:<clerk user id>, email, name, iat, exp, jti }
//
// Kept as a few lines rather than imported from the vendored PHP, for the same reason as the AgentSDR token: the function must
// not depend on how Netlify bundles the app. `verifyToken` and `consumeTokenId` exist so the tests can prove the token the
// endpoint mints is the token the other side is documented to accept — including single use. They mirror the PHP code path;
// PHP itself is not executed by this test suite.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const AUDIENCE = 'smartsalesai';
// The framed app's key endpoint is cross-origin; Beam's wildcard CORS rules out cookies, so the shell authenticates the
// short-lived key push with this audience instead.
export const AUDIENCE_KEY = 'smartsales-key';
export const KEY_TOKEN_TTL_SECONDS = 300;
export const ISSUER = 'remix';
export const TOKEN_TTL_SECONDS = 60;

export function signToken(claims, secret) {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

/** Verifies signature, audience, issuer and expiry. Returns { ok, claims } or { ok:false, reason }. */
export function verifyToken(token, secret, nowMs = Date.now(), audience = AUDIENCE) {
  if (typeof token !== 'string' || !secret) return { ok: false, reason: 'malformed' };
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return { ok: false, reason: 'malformed' };
  const body = token.slice(0, dot);
  const signature = token.slice(dot + 1);

  const expected = createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: 'signature' };

  let claims;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  if (claims?.v !== 1) return { ok: false, reason: 'version' };
  if (claims.aud !== audience) return { ok: false, reason: 'audience' };
  if (claims.iss !== ISSUER) return { ok: false, reason: 'issuer' };

  const now = Math.floor(nowMs / 1000);
  if (typeof claims.exp !== 'number' || claims.exp < now) return { ok: false, reason: 'expired' };
  // Anything minted more than a couple of minutes in the future is not ours.
  if (typeof claims.iat !== 'number' || claims.iat > now + 120) return { ok: false, reason: 'issued_at' };
  if (!claims.sub || !claims.jti) return { ok: false, reason: 'claims' };

  return { ok: true, claims };
}

/**
 * Single-use token ids. In production this lives in the app's `cache.app` (see the host overlay); here it is the reference
 * behaviour the tests exercise: the first call for an id returns true, every later call before expiry returns false.
 */
export function createTokenStore() {
  const used = new Map();
  return function consumeTokenId(jti, expSeconds, nowMs = Date.now()) {
    const now = Math.floor(nowMs / 1000);
    for (const [id, exp] of used) if (exp < now) used.delete(id);
    if (used.has(jti)) return false;
    used.set(jti, expSeconds);
    return true;
  };
}
