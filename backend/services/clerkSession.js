/**
 * clerkSession.js — verify a Clerk session token (RS256) in the Express backend.
 *
 * App users sign in with Clerk, not Supabase Auth, so their tokens never verify
 * through Supabase `/auth/v1/user`. This checks the signature against the Clerk
 * instance's JWKS using node:crypto only (the backend package has no `jose`).
 *
 * JWKS location, first match wins:
 *   CLERK_JWKS_URL, CLERK_ISSUER (+ /.well-known/jwks.json), or the frontend API
 *   host encoded in CLERK_PUBLISHABLE_KEY / VITE_CLERK_PUBLISHABLE_KEY.
 * The issuer is checked whenever it is known. Never logs token material.
 */
import crypto from 'node:crypto';

const decodeB64 = (s) => Buffer.from(s, 'base64url');

function hostFromPublishableKey(key) {
  const m = /^pk_(?:test|live)_(.+)$/.exec(key || '');
  if (!m) return null;
  try {
    const host = Buffer.from(m[1], 'base64').toString('utf8').replace(/\$$/, '');
    return /^[a-z0-9.-]+$/i.test(host) ? host : null;
  } catch { return null; }
}

export function resolveClerkIssuer(env = process.env) {
  if (env.CLERK_ISSUER) return env.CLERK_ISSUER.replace(/\/+$/, '');
  if (env.CLERK_JWKS_URL) return env.CLERK_JWKS_URL.replace(/\/\.well-known\/jwks\.json$/, '');
  const host = hostFromPublishableKey(env.CLERK_PUBLISHABLE_KEY || env.VITE_CLERK_PUBLISHABLE_KEY);
  return host ? `https://${host}` : null;
}

export function createClerkVerifier({ env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now(), ttlMs = 10 * 60 * 1000 } = {}) {
  let cache = { keys: null, at: 0 };

  async function loadKeys(force) {
    const issuer = resolveClerkIssuer(env);
    if (!issuer) return null;
    if (!force && cache.keys && now() - cache.at < ttlMs) return cache.keys;
    const url = env.CLERK_JWKS_URL || `${issuer}/.well-known/jwks.json`;
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`JWKS ${res.status}`);
    const { keys } = await res.json();
    cache = { keys: Array.isArray(keys) ? keys : [], at: now() };
    return cache.keys;
  }

  /** @returns {Promise<{id:string,email:null,workspaceId:string}|null>} null when not a valid Clerk token. */
  async function verify(token) {
    try {
      const parts = String(token || '').split('.');
      if (parts.length !== 3) return null;
      const header = JSON.parse(decodeB64(parts[0]).toString('utf8'));
      if (header.alg !== 'RS256' || !header.kid) return null;
      const issuer = resolveClerkIssuer(env);
      if (!issuer) return null;
      const payload = JSON.parse(decodeB64(parts[1]).toString('utf8'));
      if (payload.iss !== issuer) return null;
      const t = Math.floor(now() / 1000);
      if (!(Number(payload.exp) > t - 5)) return null;
      if (payload.nbf && Number(payload.nbf) > t + 5) return null;
      if (!payload.sub) return null;

      let keys = await loadKeys(false);
      let jwk = keys?.find((k) => k.kid === header.kid);
      if (!jwk) { keys = await loadKeys(true); jwk = keys?.find((k) => k.kid === header.kid); } // key rotation
      if (!jwk) return null;
      const ok = crypto.verify(
        'RSA-SHA256',
        Buffer.from(`${parts[0]}.${parts[1]}`),
        crypto.createPublicKey({ key: jwk, format: 'jwk' }),
        decodeB64(parts[2]),
      );
      if (!ok) return null;
      return { id: payload.sub, email: null, workspaceId: payload.org_id || 'personal' };
    } catch { return null; }
  }

  return { verify };
}
