// netlify/functions/phantomreach-session.mjs
//
// Single sign-on for the embedded Phantom Reach (apps/phantomreach, served from its own origin by the Beam pod behind
// apps/phantomreach-brand/gateway). Phantom Reach has no login of its own: this endpoint is how a customer gets in.
//
//   1. The caller must be signed in with Clerk AND a SmartVideo buyer: the Clerk Billing feature `smartvideo_full_access`, or
//      `legacy_access` (the same rule as the page and as _shared/paidAccess.mjs). Anything that cannot be checked is refused.
//   2. It returns a URL on the Phantom Reach origin carrying a token signed for 60 seconds. The page loads it in its iframe; the gateway
//      verifies it, sets a session cookie and opens /audits. See apps/phantomreach-brand/README.md.
//
// One pod serves smartvid.app and go.smartvid.app: both sign with the same secret (OpenHiggsBolt: app/api/phantomreach/session/route.ts).
//
// Environment (Netlify): CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js), PHANTOMREACH_SSO_SECRET (>= 32 random
// characters, the same value as the Beam secret of that name), PHANTOMREACH_URL (https origin of the service, e.g.
// https://phantomreach.smartvid.app).
import { randomBytes } from 'node:crypto';
import { createPaidAccessCheck } from './_shared/paidAccess.mjs';
// One signer for both sides: the gateway in the pod verifies tokens with this same file.
import { MIN_SECRET_LENGTH, SSO_AUDIENCE, TOKEN_TTL_SECONDS, signToken } from '../../apps/phantomreach-brand/gateway/ssoToken.mjs';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** The service's origin: https only (http://localhost is allowed outside production). */
export function phantomreachOrigin(env = process.env) {
  const raw = String(env.PHANTOMREACH_URL || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && env.CONTEXT !== 'production';
    return u.protocol === 'https:' || local ? u.origin : null;
  } catch {
    return null;
  }
}

export function createHandler({ check = createPaidAccessCheck(), env = process.env, now = Date.now } = {}) {
  return async function phantomreachSession(req) {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: NO_STORE });

    const access = await check(req);
    if (!access.ok) return Response.json(access.body, { status: access.status, headers: NO_STORE });

    const secret = env.PHANTOMREACH_SSO_SECRET;
    const origin = phantomreachOrigin(env);
    if (!secret || secret.length < MIN_SECRET_LENGTH || !origin) {
      console.error('[phantomreach-session] not configured (PHANTOMREACH_SSO_SECRET >= 32 chars, PHANTOMREACH_URL https)');
      return Response.json({ error: 'not_configured' }, { status: 503, headers: NO_STORE });
    }

    const iat = Math.floor(now() / 1000);
    const token = signToken(
      { v: 1, aud: SSO_AUDIENCE, iss: 'smartvid', sub: access.userId, iat, exp: iat + TOKEN_TTL_SECONDS, jti: randomBytes(16).toString('hex') },
      secret,
    );
    return Response.json({ url: `${origin}/_gate/exchange?token=${encodeURIComponent(token)}` }, { headers: NO_STORE });
  };
}

let handler = null;
export default (req) => (handler ??= createHandler())(req);
