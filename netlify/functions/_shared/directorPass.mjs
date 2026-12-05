/**
 * The Director pass: a 5-minute token that tells the videoagent backend (backend/server.js, the agents the /director and
 * /video-agent pages run) "this is a verified SmartVideo buyer". The browser calls that backend directly for its agent
 * jobs (long runs, polling, result files), so the buyer check cannot sit in a proxy in front of it. Instead:
 *
 *   1. The page POSTs /api/director-pass with its Clerk session token, only when a buyer starts an agent.
 *   2. This function checks the Clerk session and the purchase with the one shared rule (paidAccess.mjs: the
 *      `smartvideo_full_access` feature claim, or public_metadata.legacy_access) — no Beam call, nothing woken.
 *   3. It answers an HS256 token { sub: <Clerk user id>, aud: "smartvideo-videoagent", ent: "smartvideo_full_access",
 *      iat, exp: iat + 300 } signed with VIDEOAGENT_PASS_SECRET.
 *   4. The backend verifies it (backend/middleware/auth.js requirePaidUser) before any agent run or provider-key spend.
 *
 * This keeps CLERK_SECRET_KEY off Beam and the buyer rule in one place. The pass is a bearer token for five minutes.
 */
import crypto from 'node:crypto';
import { createPaidAccessCheck } from './paidAccess.mjs';

export const PASS_AUDIENCE = 'smartvideo-videoagent';
export const PASS_ENTITLEMENT = 'smartvideo_full_access';
export const PASS_TTL_SECONDS = 300;
export const MIN_PASS_SECRET_LENGTH = 32;

const b64url = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

export function mintDirectorPass({ secret, userId, now = Date.now(), ttlSeconds = PASS_TTL_SECONDS }) {
  if (!secret || secret.length < MIN_PASS_SECRET_LENGTH) throw new Error('VIDEOAGENT_PASS_SECRET is missing or too short');
  if (!userId) throw new Error('no verified user');
  const iat = Math.floor(now / 1000);
  const head = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({ sub: userId, aud: PASS_AUDIENCE, ent: PASS_ENTITLEMENT, iat, exp: iat + ttlSeconds });
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

const NO_STORE = { 'Cache-Control': 'no-store' };

export function createDirectorPassHandler({
  checkAccess = createPaidAccessCheck(),
  secret = () => process.env.VIDEOAGENT_PASS_SECRET || '',
  now = Date.now,
} = {}) {
  return async function handle(req) {
    if (req.method !== 'POST') {
      return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405, headers: { ...NO_STORE, Allow: 'POST' } });
    }
    const access = await checkAccess(req);
    if (!access.ok) return Response.json(access.body, { status: access.status, headers: NO_STORE });
    let token;
    try {
      token = mintDirectorPass({ secret: secret(), userId: access.userId, now: now() });
    } catch (err) {
      console.error('[director-pass] not issued:', err?.message || err);
      return Response.json({ error: 'ACCESS_CHECK_UNAVAILABLE', message: 'Could not start the agents just now. Try again in a moment.', upgrade: false }, { status: 503, headers: NO_STORE });
    }
    return Response.json({ token, token_type: 'Bearer', expires_in: PASS_TTL_SECONDS }, { headers: NO_STORE });
  };
}
