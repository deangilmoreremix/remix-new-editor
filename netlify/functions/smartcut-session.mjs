// netlify/functions/smartcut-session.mjs
//
// POST /api/smartcut/session → { url, token }
//
// Single sign-on for the hosted SmartChat editor (apps/video-agent-studio, served from its own origin behind hosted/gate.mjs). The editor
// has no login page: this endpoint is how a customer gets in.
//
//   1. withClerkAuth verifies the caller's Clerk session JWT (401).
//   2. Paid only: the Clerk Billing feature `smartvideo_full_access`, or `legacy_access` in their public metadata (403).
//   3. It returns the editor's sign-in address and a one-use token, signed for 60 seconds and for that editor's origin alone. The page
//      loads the address in its frame and posts the token to it (postMessage, never in the address: whoever can choose the address of
//      a frame on this site could sign their own editor in there). The gate verifies it and sets its own session cookie.
//
// Environment (Netlify, server only): CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js), SMARTCUT_SSO_SECRET (>= 32
// random characters, the same value as the Beam secret of that name), SMARTCUT_URL (https address of the editor).

import { signToken } from '../../apps/video-agent-studio/hosted/token.mjs';
import { withClerkAuth } from './_shared/clerkAuth.js';
import { checkPaidAccess } from './_shared/paidAccess.js';

const MIN_SECRET_LENGTH = 32;

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}

/** The editor's origin: https only (http://localhost is allowed outside production). */
export function smartcutOrigin(env = process.env) {
  try {
    const u = new URL((env.SMARTCUT_URL || '').trim());
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && env.CONTEXT !== 'production';
    return u.protocol === 'https:' || local ? u.origin : null;
  } catch {
    return null;
  }
}

export function createHandler({ fetchImpl = fetch } = {}) {
  return async function smartCutSession(event) {
    if (event.httpMethod && event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

    const { userId, claims } = event.auth || {};
    if (!userId) return json(401, { error: 'not_signed_in' });

    const secret = process.env.SMARTCUT_SSO_SECRET;
    const origin = smartcutOrigin();
    if (!secret || secret.length < MIN_SECRET_LENGTH || !origin) {
      console.error('[smartcut-session] not configured (SMARTCUT_SSO_SECRET >= 32 chars, SMARTCUT_URL https)');
      return json(503, { error: 'not_configured' });
    }

    const { paid, checkFailed } = await checkPaidAccess({ claims, userId }, { fetchImpl });
    if (checkFailed) return json(502, { error: 'clerk_unavailable' });
    if (!paid) return json(403, { error: 'not_entitled' });

    return json(200, { url: `${origin}/_gate/exchange`, token: signToken(userId, secret, origin) });
  };
}

export const handler = withClerkAuth(createHandler());
