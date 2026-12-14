// netlify/functions/smartsales-session.js
//
// Single sign-on for the embedded SmartSales AI (apps/decroche, served from its own origin). The app has no login page for
// SmartVideo customers: this endpoint is how they get in.
//
//   1. withClerkAuth verifies the caller's Clerk session JWT.
//   2. The customer must have bought SmartSales AI: the Clerk Billing feature `smartsalesai` in the session token's `fea`
//      claim, or `legacy_access` in their public metadata.
//   3. Their primary email must be verified by Clerk.
//   4. It returns a URL on the app's origin carrying a token signed for 60 seconds. The page loads it in its iframe; the app
//      verifies the signature, redeems the token once, finds or creates the customer's own tenant and starts a session.
//      See apps/decroche/host/README.md and netlify/functions/_shared/smartsalesToken.js.
//
// Environment (Netlify): CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js), SMARTSALES_SSO_SECRET (>= 32
// random characters, the same value as the Beam secret of that name), SMARTSALES_URL (https origin of the pod, e.g.
// https://smartsales.smartvid.app; VITE_SMARTSALES_URL is used when it is not set).

import { randomBytes } from 'node:crypto';
import { withClerkAuth } from './_shared/clerkAuth.js';
import { claimsHaveFeature, primaryVerifiedEmail } from './website-builder-session.js';
import { signToken, TOKEN_TTL_SECONDS, AUDIENCE, AUDIENCE_KEY, KEY_TOKEN_TTL_SECONDS, ISSUER } from './_shared/smartsalesToken.js';

export const SMARTSALES_FEATURE = 'smartsalesai';
const CLERK_API = 'https://api.clerk.com/v1';
const MIN_SECRET_LENGTH = 32;

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) };
}

/** Bought it (Clerk Billing feature) or has legacy access. */
export function hasSmartSalesAccess(claims, clerkUser) {
  return claimsHaveFeature(claims, SMARTSALES_FEATURE) || clerkUser?.public_metadata?.legacy_access === true;
}

/**
 * Which plans include platform-funded model usage (the Beam AI_API_KEY). SMARTSALES_PLATFORM_KEY_PLANS is a comma-separated
 * list of Clerk Billing features added to the feature that grants access; leave it empty to include every buyer.
 *
 * Customers outside the list are not refused the studio: they are refused the *platform key*, so they must save their own
 * key (BYOK) in the app. That keeps an all-BYOK plan usable without paying for the platform's model calls.
 */
export function platformUsageAllowed(claims, env = process.env) {
  const plans = String(env.SMARTSALES_PLATFORM_KEY_PLANS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!plans.length) return true;
  return plans.some((plan) => claimsHaveFeature(claims, plan));
}

/** The app's origin: https only (http://localhost is allowed outside production). */
export function smartsalesOrigin(env = process.env) {
  const raw = (env.SMARTSALES_URL || env.VITE_SMARTSALES_URL || '').trim();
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
  return async function smartSalesSession(event) {
    if (event.httpMethod && event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

    const { userId, claims } = event.auth || {};
    if (!userId) return json(401, { error: 'not_signed_in' });

    const secret = process.env.SMARTSALES_SSO_SECRET;
    const origin = smartsalesOrigin();
    if (!process.env.CLERK_SECRET_KEY || !secret || secret.length < MIN_SECRET_LENGTH || !origin) {
      console.error('[smartsales-session] not configured (CLERK_SECRET_KEY, SMARTSALES_SSO_SECRET >= 32 chars, SMARTSALES_URL https)');
      return json(503, { error: 'not_configured' });
    }

    let clerkUser;
    try {
      clerkUser = await fetchClerkUser(userId, fetchImpl);
    } catch (err) {
      console.error('[smartsales-session]', err.message);
      return json(502, { error: 'clerk_unavailable' });
    }

    if (!hasSmartSalesAccess(claims, clerkUser)) return json(403, { error: 'not_entitled' });
    const email = primaryVerifiedEmail(clerkUser);
    if (!email) return json(403, { error: 'email_not_verified' });

    // The studio opens either way; the platform-funded key is what a plan may or may not include. A customer outside the list
    // is told to bring their own key rather than being charged to the platform silently.
    const platform = platformUsageAllowed(claims);

    const name = [clerkUser.first_name, clerkUser.last_name].filter(Boolean).join(' ') || clerkUser.username || '';
    const iat = Math.floor(now() / 1000);
    const ssoClaims = { v: 1, aud: AUDIENCE, iss: ISSUER, sub: userId, email, name, iat, exp: iat + TOKEN_TTL_SECONDS, jti: randomBytes(16).toString('hex') };
    const token = signToken(ssoClaims, secret);
    // Same signer, different audience and lifetime: only good for pushing the customer's key to their own workspace.
    const keyToken = signToken({ ...ssoClaims, aud: AUDIENCE_KEY, exp: iat + KEY_TOKEN_TTL_SECONDS, jti: randomBytes(16).toString('hex') }, secret);
    return json(200, {
      url: `${origin}/api/host/sso/exchange?token=${encodeURIComponent(token)}&brand=remix`,
      keyToken,
      platformKey: platform,
    });
  };
}

export const handler = withClerkAuth(createHandler());
