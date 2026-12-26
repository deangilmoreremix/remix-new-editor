// netlify/functions/_shared/postmillActorAuth.js
//
// How this host (remix-new-editor = SmartVideo, app id `smartvid`) recognises ONE customer acting through the Postmill backend (agent
// tools). The Postmill backend sends `Authorization: Bearer <actor token>`: an Ed25519, 60-second token whose scope is exactly
// ['agent'], whose subject is the Clerk user id, signed with a key DEDICATED to this purpose (POSTMILL_AGENT_ACTOR_PRIVATE_KEY on the
// Postmill side). Here: POSTMILL_AGENT_ACTOR_PUBLIC_KEY (SPKI PEM) and POSTMILL_AGENT_ACTOR_ORIGINS (or POSTMILL_URL). Unset = 503.
// Signature, audience, issuer, origin, scope and lifetime are checked by services/postmill/host-core/src/actorToken.ts (the same code
// OpenHiggsBolt uses). This file adds the three host-specific parts:
//   1. checkUser: the subject must hold the paid entitlement, through the existing paid-access provider (_shared/paidAccess.js).
//      Unpaid, unknown user or a failed lookup are all refusals (fail closed).
//   2. A jti replay guard (below).
//   3. WHERE an actor token is accepted: ACTOR_READ_ROUTES, an exact method + path allow-list of read routes. Nothing else: every
//      write, publish, spend and bridge-token route keeps its own Clerk-only check and never calls this file.
//
// Billing-only customers: OpenHiggsBolt denies them (its paid check there is `public_metadata.legacy_access` only, because the Billing
// `fea` claim lives in the customer's own session token, which the server does not have). The same is true here: the actor token has no
// session claims, so checkPaidAccess({ claims: {}, userId }) answers from Clerk's `legacy_access` only. A customer whose access is
// ONLY Clerk Billing is therefore DENIED (fail closed) until a server-side Billing check exists. No difference from OHB.

import { actorVerifyConfigFromEnv, bearerOf, verifyActorToken } from '../../../services/postmill/host-core/src/actorToken.ts';
import { BRIDGE_AUDIENCE } from '../../../services/postmill/bridge/src/protocol.ts';
import { checkPaidAccess } from './paidAccess.js';

export const ACTOR_APP_ID = 'smartvid';

/** The only places an actor token is honoured. Everything is read-only; find-businesses is a POST only because it takes a search body (free OpenStreetMap data, saves nothing). */
export const ACTOR_READ_ROUTES = Object.freeze([
  'GET /api/postmill/agent-entitlement',
  'GET /api/assets/library',
  'GET /api/landing-pages',
  'GET /api/outreach/campaigns',
  'GET /api/personalization/business-profiles',
  'GET /api/personalization/bulk-campaigns',
  'POST /api/personalization/find-businesses',
]);

export function actorMayUseRoute(method, pathname) {
  const path = String(pathname || '').replace(/\/+$/, '') || '/';
  return ACTOR_READ_ROUTES.includes(`${String(method || '').toUpperCase()} ${path}`);
}

function payloadOf(token) {
  try {
    const part = String(token).split('.')[1];
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/**
 * Does this bearer value LOOK like an actor token (bridge-token audience and a `scope` array; Clerk session tokens have neither)?
 * Only used to choose which verifier a route runs; the token is never trusted for this. An actor-shaped token is never tried as a Clerk
 * session, and a Clerk token is never tried as an actor token.
 */
export function looksLikeActorToken(token) {
  const p = payloadOf(token);
  return !!p && p.aud === BRIDGE_AUDIENCE && Array.isArray(p.scope);
}

/**
 * jti replay guard. A Netlify function has no shared store without new infrastructure, so this is a per-instance memory: a token already
 * seen by THIS warm instance is refused until its own expiry. It does not span instances (a replay that lands on a different instance
 * inside the 60 seconds is only stopped by TLS and the short life; there is no early revocation). The Postmill backend mints a fresh
 * token per request, so a legitimate caller never trips it. At capacity it refuses new tokens (fail closed) rather than forgetting.
 */
export function createReplayGuard({ max = 5000, now = Date.now } = {}) {
  const seen = new Map(); // jti -> expiry (ms)
  return {
    /** true = first use (recorded); false = replayed or no room. */
    claim(jti, expSec) {
      const t = now();
      for (const [k, exp] of seen) if (exp <= t) seen.delete(k);
      if (typeof jti !== 'string' || !jti || seen.has(jti) || seen.size >= max) return false;
      seen.set(jti, Math.max(expSec * 1000, t + 1000));
      return true;
    },
    size: () => seen.size,
  };
}
const defaultGuard = createReplayGuard();

/**
 * Verify an actor token. Returns { ok: true, userId } or { ok: false, status, code }.
 * `paid` and `replay` are injectable for tests; production uses paidAccess.js and the module-level guard.
 */
export async function verifyActorRequest(authorization, { env = process.env, now = Date.now, fetchImpl, paid = checkPaidAccess, replay = defaultGuard } = {}) {
  const checkUser = async (userId) => {
    let r;
    try { r = await paid({ claims: {}, userId }, fetchImpl ? { fetchImpl } : {}); } catch { return { ok: false, code: 'check_failed' }; }
    if (r?.paid === true) return { ok: true };
    return r?.checkFailed ? { ok: false, code: 'check_failed' } : { ok: false, code: 'not_entitled' };
  };
  const cfg = actorVerifyConfigFromEnv(env, ACTOR_APP_ID, checkUser, now);
  if (!cfg) return { ok: false, status: 503, code: 'not_configured' };
  const token = bearerOf(authorization);
  const v = await verifyActorToken(token, cfg);
  if (!v.ok) return v;
  // The signature was verified above, so reading the claims back out of the payload is safe.
  const claims = payloadOf(token);
  if (!replay.claim(claims?.jti, Number(claims?.exp) || 0)) return { ok: false, status: 401, code: 'replayed_token' };
  return { ok: true, userId: v.userId };
}
