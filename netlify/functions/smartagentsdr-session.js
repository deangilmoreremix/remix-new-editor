// netlify/functions/smartagentsdr-session.js
//
// Single sign-on for the embedded SmartAgentSDR (apps/agentsdr, served from its own origin). SmartAgentSDR has no login page: this
// endpoint is how a customer gets in.
//
//   1. withClerkAuth verifies the caller's Clerk session JWT.
//   2. The customer must have bought SmartAgentSDR: the Clerk Billing feature `smartagentsdr` in the session token's `fea` claim, or
//      `legacy_access` in their public metadata (which the QA test accounts have).
//   3. Their primary email must be verified by Clerk.
//   4. It returns a URL on the SmartAgentSDR origin carrying a token signed for 60 seconds. The page loads it in its iframe; the pod
//      verifies the signature, finds or creates the customer's own workspace and starts a session. See apps/agentsdr/host/README.md.
//
// Environment (Netlify): CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js), SMARTAGENTSDR_SSO_SECRET (>= 32 random
// characters, the same value as the Beam secret of that name), SMARTAGENTSDR_URL (https origin of the pod, e.g.
// https://agentsdr.smartvid.app; VITE_AGENTSDR_URL is used when it is not set).

import { randomBytes } from 'node:crypto';
import { withClerkAuth } from './_shared/clerkAuth.js';
import { claimsHaveFeature, primaryVerifiedEmail } from './website-builder-session.js';
import { signToken } from './_shared/smartagentsdrToken.js';

export const AGENTSDR_FEATURE = 'smartagentsdr';
const CLERK_API = 'https://api.clerk.com/v1';
const TOKEN_TTL_SECONDS = 60;
const MIN_SECRET_LENGTH = 32;

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}

/** Bought it (Clerk Billing feature) or has legacy access. */
export function hasAgentsdrAccess(claims, clerkUser) {
  return claimsHaveFeature(claims, AGENTSDR_FEATURE) || clerkUser?.public_metadata?.legacy_access === true;
}

/** The pod's origin: https only (http://localhost is allowed outside production). */
export function agentsdrOrigin(env = process.env) {
  const raw = (env.SMARTAGENTSDR_URL || env.VITE_AGENTSDR_URL || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && env.CONTEXT !== 'production';
    return u.protocol === 'https:' || local ? u.origin : null;
  } catch {
    return null;
  }
}

async function fetchClerkUser(userId, fetchImpl) {
  const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` },
  });
  if (!res.ok) throw new Error(`Clerk user lookup failed (${res.status})`);
  return res.json();
}

export function createHandler({ fetchImpl = fetch, now = () => Date.now() } = {}) {
  return async function smartAgentSdrSession(event) {
    if (event.httpMethod && event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

    const { userId, claims } = event.auth || {};
    if (!userId) return json(401, { error: 'not_signed_in' });

    const secret = process.env.SMARTAGENTSDR_SSO_SECRET;
    const origin = agentsdrOrigin();
    if (!process.env.CLERK_SECRET_KEY || !secret || secret.length < MIN_SECRET_LENGTH || !origin) {
      console.error('[smartagentsdr-session] not configured (CLERK_SECRET_KEY, SMARTAGENTSDR_SSO_SECRET >= 32 chars, SMARTAGENTSDR_URL https)');
      return json(503, { error: 'not_configured' });
    }

    let clerkUser;
    try {
      clerkUser = await fetchClerkUser(userId, fetchImpl);
    } catch (err) {
      console.error('[smartagentsdr-session]', err.message);
      return json(502, { error: 'clerk_unavailable' });
    }

    if (!hasAgentsdrAccess(claims, clerkUser)) return json(403, { error: 'not_entitled' });
    const email = primaryVerifiedEmail(clerkUser);
    if (!email) return json(403, { error: 'email_not_verified' });

    const name = [clerkUser.first_name, clerkUser.last_name].filter(Boolean).join(' ') || clerkUser.username || '';
    const iat = Math.floor(now() / 1000);
    const token = signToken(
      { v: 1, aud: 'smartagentsdr', iss: 'remix', sub: userId, email, name, iat, exp: iat + TOKEN_TTL_SECONDS, jti: randomBytes(16).toString('hex') },
      secret,
    );
    return json(200, { url: `${origin}/api/auth/sso/exchange?token=${encodeURIComponent(token)}&brand=remix` });
  };
}

export const handler = withClerkAuth(createHandler());
