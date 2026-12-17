// netlify/functions/chatcut-session.js
//
// Single sign-on for the embedded ChatCut editor (OpenChatCut, apps/video-agent-studio, served from its own origin by the Beam
// supervisor in apps/video-agent-studio/beam). ChatCut has no login page and is a single-user editor: this endpoint is how a customer
// gets in, and the supervisor gives each one a private workspace (own folder, own settings and saved keys).
//
//   1. withClerkAuth verifies the caller's Clerk session JWT.
//   2. Access: SmartVideo full access (Clerk Billing feature `smartvideo_full_access`, or `legacy_access` in public metadata) by default.
//      CHATCUT_ACCESS=signed_in lets every signed-in account in instead.
//   3. Their primary email must be verified by Clerk.
//   4. It returns a URL on the ChatCut origin carrying a token signed for 60 seconds. The page loads it in its iframe; the supervisor
//      verifies it once, sets an 8-hour cookie and opens the person's own workspace. The workspace id is derived from the Clerk user id
//      there (a keyed hash), so no name or email is ever written to disk.
//
// Environment (Netlify): CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js), CHATCUT_SSO_SECRET (>= 32 random
// characters, the same value as the Beam secret of that name), CHATCUT_URL (https origin of the pod, e.g. https://chatcut.smartvid.app;
// VITE_CHATCUT_URL is used when it is not set), CHATCUT_ACCESS (optional: `full`, the default, or `signed_in`).

import { randomBytes } from 'node:crypto';
import { withClerkAuth } from './_shared/clerkAuth.js';
import { checkPaidAccess } from './_shared/paidAccess.js';
import { primaryVerifiedEmail } from './website-builder-session.js';
import { signToken } from './_shared/chatcutToken.js';

export const AUDIENCE = 'chatcut';
const CLERK_API = 'https://api.clerk.com/v1';
const TOKEN_TTL_SECONDS = 60;
const MIN_SECRET_LENGTH = 32;

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}

/** The pod's origin: https only (http://localhost is allowed outside production). */
export function chatcutOrigin(env = process.env) {
  const raw = (env.CHATCUT_URL || env.VITE_CHATCUT_URL || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && env.CONTEXT !== 'production';
    return u.protocol === 'https:' || local ? u.origin : null;
  } catch {
    return null;
  }
}

/** `full` (default): SmartVideo full access is required. `signed_in`: any signed-in account. */
export const accessMode = (env = process.env) => (String(env.CHATCUT_ACCESS || '').trim() === 'signed_in' ? 'signed_in' : 'full');

async function fetchClerkUser(userId, fetchImpl) {
  const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` },
  });
  if (!res.ok) throw new Error(`Clerk user lookup failed (${res.status})`);
  return res.json();
}

export function createHandler({ fetchImpl = fetch, now = () => Date.now() } = {}) {
  return async function chatcutSession(event) {
    if (event.httpMethod && event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

    const { userId, claims } = event.auth || {};
    if (!userId) return json(401, { error: 'not_signed_in' });

    const secret = process.env.CHATCUT_SSO_SECRET;
    const origin = chatcutOrigin();
    if (!process.env.CLERK_SECRET_KEY || !secret || secret.length < MIN_SECRET_LENGTH || !origin) {
      console.error('[chatcut-session] not configured (CLERK_SECRET_KEY, CHATCUT_SSO_SECRET >= 32 chars, CHATCUT_URL https)');
      return json(503, { error: 'not_configured' });
    }

    if (accessMode() === 'full') {
      const { paid, checkFailed } = await checkPaidAccess({ claims, userId }, { fetchImpl });
      if (!paid) return json(checkFailed ? 502 : 403, { error: checkFailed ? 'clerk_unavailable' : 'not_entitled' });
    }

    let clerkUser;
    try {
      clerkUser = await fetchClerkUser(userId, fetchImpl);
    } catch (err) {
      console.error('[chatcut-session]', err.message);
      return json(502, { error: 'clerk_unavailable' });
    }
    if (!primaryVerifiedEmail(clerkUser)) return json(403, { error: 'email_not_verified' });

    const iat = Math.floor(now() / 1000);
    // Only the Clerk id travels (no name or email): the pod needs nothing else to give the person their own workspace.
    const token = signToken(
      { v: 1, aud: AUDIENCE, iss: 'remix', sub: userId, iat, exp: iat + TOKEN_TTL_SECONDS, jti: randomBytes(16).toString('hex') },
      secret,
    );
    return json(200, { url: `${origin}/__sso?token=${encodeURIComponent(token)}` });
  };
}

export const handler = withClerkAuth(createHandler());
