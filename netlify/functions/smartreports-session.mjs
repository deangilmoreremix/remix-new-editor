// netlify/functions/smartreports-session.mjs
//
// POST /api/smartreports/session → { url }
//
// Mirrors OpenHiggsBolt's app/api/smartreports/session/route.ts: checks the
// Clerk session, validates the shared SSO env, mints a 60-second signed token
// for the SmartReports gateway, pushes the caller's own OpenAI key to the pod
// server-to-server, and returns the /_gate/exchange URL the frame loads.
//
// Environment: SMARTREPORTS_SSO_SECRET (>= 32 chars, same as Beam secret),
// SMARTREPORTS_URL (https origin of the Beam pod, e.g. the smartreports stub).
import { randomBytes } from 'node:crypto';
import { verifyClerkToken } from './_shared/clerkAuth.js';
import { MIN_SECRET_LENGTH, SSO_AUDIENCE, TOKEN_TTL_SECONDS, signToken } from './_shared/ssoToken.mjs';
import { pushUserKey } from './_shared/keyPush.mjs';

const noStore = { 'Cache-Control': 'no-store' };
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-OpenAI-Key',
  'Access-Control-Max-Age': '86400',
};

/** The service origin: https only (http://localhost allowed outside production). */
function smartreportsOrigin(env = process.env) {
  const raw = (env.SMARTREPORTS_URL || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && env.NODE_ENV !== 'production';
    return u.protocol === 'https:' || local ? u.origin : null;
  } catch {
    return null;
  }
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: { ...cors, 'Content-Length': '0' }, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: { ...cors, ...noStore }, body: JSON.stringify({ error: 'method_not_allowed' }) };
  }

  const secret = process.env.SMARTREPORTS_SSO_SECRET;
  const origin = smartreportsOrigin();
  if (!secret || secret.length < MIN_SECRET_LENGTH || !origin) {
    console.error('[smartreports-session] not configured (SMARTREPORTS_SSO_SECRET >= 32 chars, SMARTREPORTS_URL https)');
    return {
      statusCode: 503,
      headers: { ...cors, ...noStore, 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'not_configured' }),
    };
  }

  const auth = await verifyClerkToken(extractBearerToken(event));
  if (!auth) {
    return {
      statusCode: 401,
      headers: { ...cors, ...noStore, 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'UNAUTHENTICATED' }),
    };
  }

  const iat = Math.floor(Date.now() / 1000);
  const token = signToken(
    { v: 1, aud: SSO_AUDIENCE, iss: 'higgs', sub: auth.userId, iat, exp: iat + TOKEN_TTL_SECONDS, jti: randomBytes(16).toString('hex') },
    secret,
  );

  let userKey = null;
  const rawKey = getHeader(event.headers, 'x-openai-key');
  if (rawKey && /^sk-[A-Za-z0-9_-]{20,200}$/.test(String(rawKey))) userKey = String(rawKey);
  await pushUserKey({ origin, secret, sub: auth.userId, key: userKey });

  return {
    statusCode: 200,
    headers: { ...cors, ...noStore, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: `${origin}/_gate/exchange?token=${encodeURIComponent(token)}` }),
  };
}

function extractBearerToken(event) {
  const h = getHeader(event.headers, 'authorization');
  if (!h || !h.startsWith('Bearer ')) return null;
  return h.slice('Bearer '.length).trim();
}

function getHeader(headers, name) {
  if (!headers) return undefined;
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : undefined;
}
