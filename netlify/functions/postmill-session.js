// netlify/functions/postmill-session.js
//
// Single sign-on into the shared Postmill service (social.smartvid.app). Postmill has no login of its own for SmartVideo
// customers: this endpoint is how they get in. It mirrors smartagentsdr-session.js.
//
//   1. withClerkAuth verifies the caller's Clerk session JWT (server side; the browser-supplied user id is never trusted).
//   2. The customer must already have full access: the Clerk Billing feature `smartvideo_full_access` in the session token's
//      `fea` claim, or `legacy_access` in their public metadata. No new product, no new price: existing customers keep access.
//   3. Their primary email must be verified by Clerk.
//   4. It checks that the Postmill service is awake (GET /api/health/live). The service sleeps when nobody is using it, and this call is
//      what starts it: while it is starting the answer is 202 {status:'starting', retry_after} and the page asks again. POSTMILL_WAKE_PROBE=off
//      skips the check.
//   5. It returns a URL on the Postmill origin carrying a handoff token signed (Ed25519) for 60 seconds with THIS app's own
//      private key. The Postmill identity broker (services/postmill/broker) verifies it with this app's public key only, so one
//      app can never mint the other's identities, and it namespaces the identity by app so customers are never merged.
//
// Environment (Netlify): CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js),
//   POSTMILL_SSO_PRIVATE_KEY  Ed25519 private key, PKCS8 PEM (newlines may be written as \n),
//   POSTMILL_URL              https origin of the shared service, e.g. https://social.smartvid.app,
//   POSTMILL_HOST_APP         this app's id in the broker's SSO_HOST_APPS (default below).

import { createPrivateKey, randomBytes, sign } from 'node:crypto';
import { withClerkAuth } from './_shared/clerkAuth.js';

export const DEFAULT_HOST_APP = 'smartvid';
export const FULL_ACCESS_FEATURE = 'smartvideo_full_access';
const CLERK_API = 'https://api.clerk.com/v1';
const TOKEN_TTL_SECONDS = 60;
export const HEALTH_PATH = '/api/health/live';
const PROBE_TIMEOUT_MS = 6000;
const RETRY_AFTER_SECONDS = 3;

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const b64u = (buf) => Buffer.from(buf).toString('base64url');

export function claimsHaveFeature(claims, feature = FULL_ACCESS_FEATURE) {
  const raw = claims?.fea;
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  return list.some((entry) => String(entry).trim().replace(/^[a-z]+:/, '') === feature);
}

export function primaryVerifiedEmail(user) {
  const emails = Array.isArray(user?.email_addresses) ? user.email_addresses : [];
  const primary = emails.find((e) => e.id === user?.primary_email_address_id);
  if (!primary?.email_address || primary.verification?.status !== 'verified') return null;
  return primary.email_address.trim().toLowerCase();
}

/** Existing full access only: the billing feature or legacy access. Nothing new is sold or granted here. */
export function hasPostmillAccess(claims, clerkUser) {
  return claimsHaveFeature(claims) || clerkUser?.public_metadata?.legacy_access === true;
}

/** The service origin: https only (http://localhost is allowed outside production). */
export function postmillOrigin(env = process.env) {
  const raw = (env.POSTMILL_URL || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && env.CONTEXT !== 'production';
    return u.protocol === 'https:' || local ? u.origin : null;
  } catch {
    return null;
  }
}

/** Is the service answering? Also what wakes it from sleep. The URL is the configured origin plus a fixed path, never anything from the caller. */
export async function serviceIsUp(origin, fetchImpl = fetch, timeoutMs = PROBE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${origin}${HEALTH_PATH}`, { signal: controller.signal, headers: { 'Cache-Control': 'no-cache' } });
    return res.ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function signHandoffJwt(privateKeyPem, claims) {
  const pem = String(privateKeyPem).replace(/\\n/g, '\n');
  const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const body = b64u(JSON.stringify(claims));
  return `${head}.${body}.${b64u(sign(null, Buffer.from(`${head}.${body}`), createPrivateKey(pem)))}`;
}

async function fetchClerkUser(userId, fetchImpl) {
  const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` } });
  if (!res.ok) throw new Error(`Clerk user lookup failed (${res.status})`);
  return res.json();
}

export function createHandler({ fetchImpl = fetch, probeImpl = fetch, now = () => Date.now() } = {}) {
  return async function postmillSession(event) {
    if (event.httpMethod && event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

    const { userId, claims } = event.auth || {};
    if (!userId) return json(401, { error: 'not_signed_in' });

    const key = process.env.POSTMILL_SSO_PRIVATE_KEY;
    const origin = postmillOrigin();
    if (!process.env.CLERK_SECRET_KEY || !key || !origin) {
      console.error('[postmill-session] not configured (CLERK_SECRET_KEY, POSTMILL_SSO_PRIVATE_KEY, POSTMILL_URL https)');
      return json(503, { error: 'not_configured' });
    }

    let clerkUser;
    try {
      clerkUser = await fetchClerkUser(userId, fetchImpl);
    } catch (err) {
      console.error('[postmill-session]', err.message);
      return json(502, { error: 'clerk_unavailable' });
    }

    if (!hasPostmillAccess(claims, clerkUser)) return json(403, { error: 'not_entitled' });
    const email = primaryVerifiedEmail(clerkUser);
    if (!email) return json(403, { error: 'email_not_verified' });

    // Only entitled, verified customers reach this point, so only they can wake the service.
    if (process.env.POSTMILL_WAKE_PROBE !== 'off' && !(await serviceIsUp(origin, probeImpl))) {
      return json(202, { status: 'starting', retry_after: RETRY_AFTER_SECONDS });
    }

    const name = [clerkUser.first_name, clerkUser.last_name].filter(Boolean).join(' ') || clerkUser.username || '';
    const iat = Math.floor(now() / 1000);
    let token;
    try {
      token = signHandoffJwt(key, {
        iss: process.env.POSTMILL_HOST_APP || DEFAULT_HOST_APP, aud: 'postmill', sub: userId, email, name,
        picture: clerkUser.image_url || null, org: claims?.org_id || null, ent: ['social'],
        iat, exp: iat + TOKEN_TTL_SECONDS, jti: randomBytes(16).toString('hex'),
      });
    } catch (err) {
      console.error('[postmill-session] cannot sign (check POSTMILL_SSO_PRIVATE_KEY):', err.message);
      return json(503, { error: 'not_configured' });
    }
    return json(200, { url: `${origin}/sso/handoff?token=${encodeURIComponent(token)}` });
  };
}

export const handler = withClerkAuth(createHandler());
