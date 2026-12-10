/**
 * auth.js — Supabase JWT verification middleware for the Express backend.
 *
 * Verifies a Bearer token from the `Authorization` header by calling
 * `${SUPABASE_URL}/auth/v1/user` with the token. The endpoint returns the
 * user record (id, email, ...) if the JWT is valid.
 *
 * Tokens minted by netlify/functions/supabase-token.js (Clerk session exchanged
 * for an HS256 token signed with SUPABASE_JWT_SECRET) are not GoTrue sessions,
 * so /auth/v1/user rejects them with a 400. When SUPABASE_JWT_SECRET is set,
 * an HS256 token is verified locally first (signature, exp, aud) and the user
 * id is its `sub`; any other token still goes to /auth/v1/user.
 *
 * Environment variables:
 *   - SUPABASE_JWT_SECRET  (optional)  verifies HS256 tokens locally
 *   - SUPABASE_URL         (required)  e.g. https://xxxx.supabase.co
 *   - SUPABASE_ANON_KEY    (recommended) sent as the `apikey` header
 *   - SUPABASE_SERVICE_KEY (optional)   used instead of the anon key when
 *                                       available; lets the server call
 *                                       the auth endpoint from a non-browser
 *                                       context (the JWT still drives auth).
 *
 * Exports:
 *   - auth          : strict middleware — rejects with 401 if no/invalid token
 *   - optionalAuth  : attaches req.user if a valid token is present, otherwise
 *                     calls next() so the route can decide
 *
 * Both middlewares add a `req.requestId` (UUID) for correlation logging
 * and include it in 4xx/5xx responses.
 */

import crypto from 'node:crypto';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const SUPABASE_JWT_SECRET = process.env.SUPABASE_JWT_SECRET || '';
const AUTH_VERIFY_TIMEOUT_MS = Number(process.env.AUTH_VERIFY_TIMEOUT_MS || 5000);

// Dev bypass: allows testing authenticated routes without a Supabase JWT.
// Only active when NODE_ENV === 'development' and the request includes
// the header `x-dev-bypass: <DEV_BYPASS_SECRET>`.
const DEV_BYPASS_SECRET = process.env.DEV_BYPASS_SECRET || 'local-dev-only';
const NODE_ENV = process.env.NODE_ENV || 'development';
const DEV_BYPASS_ENABLED = NODE_ENV === 'development';

// Pick the strongest key available for the outbound call.
const API_KEY = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;

function log(level, event, fields = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

function extractToken(req) {
  const header = req.headers.authorization || req.headers.Authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function decodeSegment(segment) {
  const value = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
  // A JWT header and payload are JSON objects; anything else is not a token this check can judge.
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('jwt segment is not an object');
  return value;
}

// Verifies an HS256 token signed with SUPABASE_JWT_SECRET. Returns null when the
// token is not HS256 (so the caller falls back to GoTrue), else a verdict.
export function verifyLocalJwt(token, secret = SUPABASE_JWT_SECRET, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header;
  let payload;
  try {
    header = decodeSegment(parts[0]);
    payload = decodeSegment(parts[1]);
  } catch {
    return null;
  }
  if (!header || header.alg !== 'HS256') return null;
  const expected = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  const given = Buffer.from(parts[2], 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return { ok: false, status: 401, reason: 'local jwt: bad signature' };
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
    return { ok: false, status: 401, reason: 'local jwt: expired' };
  }
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes('authenticated')) {
    return { ok: false, status: 401, reason: 'local jwt: wrong audience' };
  }
  if (typeof payload.sub !== 'string' || !payload.sub) {
    return { ok: false, status: 401, reason: 'local jwt: no subject' };
  }
  // netlify/functions/guest-token.js signs anonymous guests with the same secret and audience. A guest is not a
  // signed-in user (GoTrue never knew them either), so this check must not let them through.
  if (payload.guest === true || payload.sub.startsWith('guest_')) {
    return { ok: false, status: 401, reason: 'local jwt: guest token' };
  }
  // sv_paid: netlify/functions/supabase-token.js sets it for buyers of SmartVideo full access (Clerk Billing or legacy).
  // Kept for routes that read it; SmartVidDownloader (services/vidbeeProxy.js) does not: it is free for every signed-in user.
  return { ok: true, user: { id: payload.sub, email: payload.email || null, paid: payload.sv_paid === true } };
}

async function verifySupabaseToken(token) {
  const local = verifyLocalJwt(token);
  if (local) return local;
  if (!SUPABASE_URL) {
    return { ok: false, status: 500, reason: 'SUPABASE_URL not configured' };
  }
  if (!API_KEY) {
    return { ok: false, status: 500, reason: 'SUPABASE_ANON_KEY not configured' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), AUTH_VERIFY_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: API_KEY,
      },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, reason: `Supabase auth returned ${res.status}` };
    }
    const user = await res.json();
    if (!user || !user.id) {
      return { ok: false, status: 502, reason: 'Supabase auth returned no user' };
    }
    return { ok: true, user: { id: user.id, email: user.email || null } };
  } catch (err) {
    const reason = err.name === 'AbortError'
      ? `Supabase auth timed out after ${AUTH_VERIFY_TIMEOUT_MS}ms`
      : `Supabase auth call failed: ${err.message}`;
    return { ok: false, status: 502, reason };
  } finally {
    clearTimeout(timer);
  }
}

function assignRequestId(req, res) {
  const requestId = crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  return requestId;
}

export async function auth(req, res, next) {
  const requestId = assignRequestId(req, res);

  // Dev bypass for local testing
  if (DEV_BYPASS_ENABLED && req.headers['x-dev-bypass'] === DEV_BYPASS_SECRET) {
    log('info', 'auth.dev_bypass', { requestId });
    req.user = { id: 'dev-user', email: 'dev@local' };
    return next();
  }

  const token = extractToken(req);
  if (!token) {
    log('warn', 'auth.rejected', { requestId, reason: 'missing_or_malformed_authorization_header' });
    return res.status(401).json({ error: 'Unauthorized', requestId });
  }
  const result = await verifySupabaseToken(token);
  if (!result.ok) {
    log('warn', 'auth.rejected', { requestId, reason: result.reason, status: result.status });
    return res.status(401).json({ error: 'Unauthorized', requestId });
  }
  req.user = result.user;
  log('info', 'auth.verified', { requestId, userId: result.user.id });
  next();
}

export async function optionalAuth(req, _res, next) {
  const requestId = assignRequestId(req, _res);
  const token = extractToken(req);
  if (!token) {
    log('info', 'auth.skipped', { requestId, reason: 'no_token' });
    return next();
  }
  const result = await verifySupabaseToken(token);
  if (!result.ok) {
    log('warn', 'auth.rejected', { requestId, reason: result.reason, status: result.status });
    return next();
  }
  req.user = result.user;
  log('info', 'auth.verified', { requestId, userId: result.user.id });
  next();
}

export default auth;

// ─── Paid use: the Director pass ─────────────────────────────────────────────
//
// The agent routes the /director and /video-agent pages call (/videoagent, /api/agents, /api/videodb) run provider
// work and can spend the server's OpenAI and VideoDB keys, so they are for SmartVideo buyers only. The buyer rule lives
// in one place, Netlify's paidAccess.mjs (the `smartvideo_full_access` feature claim or public_metadata.legacy_access):
// POST /api/director-pass checks it and answers a 5-minute HS256 pass signed with VIDEOAGENT_PASS_SECRET
// (netlify/functions/_shared/directorPass.mjs). This middleware verifies that pass; it never calls Clerk, so no Clerk
// secret is needed on Beam. A Supabase session alone is not enough: it says who someone is, not that they bought.

export const PASS_AUDIENCE = 'smartvideo-videoagent';
export const PASS_ENTITLEMENT = 'smartvideo_full_access';
const MIN_PASS_SECRET_LENGTH = 32;
const PASS_MAX_TTL_SECONDS = 600;
const PASS_USER_ID_RE = /^[A-Za-z0-9_.:|-]{1,128}$/;

const b64urlJson = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/** The buyer ({ id }) in a valid, unexpired Director pass, or null. Never throws. */
export function verifyDirectorPass(token, secret, now = Date.now()) {
  try {
    if (!secret || secret.length < MIN_PASS_SECRET_LENGTH) return null;
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const header = b64urlJson(parts[0]);
    if (header.alg !== 'HS256') return null; // never "none" or another algorithm
    const want = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
    const got = Buffer.from(parts[2], 'base64url');
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
    const claims = b64urlJson(parts[1]);
    const t = Math.floor(now / 1000);
    const exp = Number(claims.exp);
    const iat = Number(claims.iat);
    if (!(exp > t) || !(iat <= t + 30) || exp - iat > PASS_MAX_TTL_SECONDS) return null;
    if (claims.aud !== PASS_AUDIENCE || claims.ent !== PASS_ENTITLEMENT) return null;
    if (typeof claims.sub !== 'string' || !PASS_USER_ID_RE.test(claims.sub)) return null;
    return { id: claims.sub, email: null };
  } catch {
    return null;
  }
}

/**
 * Express middleware: only a request with a valid Director pass gets through; it sets req.user = { id } (the Clerk
 * user id). 401 { upgrade: true } otherwise, so the page opens its upgrade screen. Without VIDEOAGENT_PASS_SECRET it
 * refuses everything (503), except with NODE_ENV=development set explicitly, where it lets local requests through.
 */
export function createRequirePaidUser({ secret = () => process.env.VIDEOAGENT_PASS_SECRET || '', now = Date.now, env = () => process.env.NODE_ENV } = {}) {
  return function requirePaidUser(req, res, next) {
    const requestId = assignRequestId(req, res);
    const key = secret();
    if (!key || key.length < MIN_PASS_SECRET_LENGTH) {
      if (env() === 'development') {
        log('warn', 'paid.dev_open', { requestId, reason: 'VIDEOAGENT_PASS_SECRET not set' });
        req.user = { id: 'dev-user', email: null };
        return next();
      }
      log('error', 'paid.not_configured', { requestId });
      return res.status(503).json({ error: 'ACCESS_CHECK_UNAVAILABLE', message: 'Could not check your purchase just now.', upgrade: false, requestId });
    }
    const user = verifyDirectorPass(extractToken(req), key, now());
    if (!user) {
      log('warn', 'paid.rejected', { requestId });
      return res.status(401).json({ error: 'SIGN_IN_REQUIRED', message: 'Sign in with your SmartVideo account to use this.', upgrade: true, requestId });
    }
    req.user = user;
    next();
  };
}

export const requirePaidUser = createRequirePaidUser();

/**
 * Runs `middleware` for every request except reads of the listed paths (strings match exactly, after trimming a
 * trailing slash; RegExps are tested), so a route's health check and capability URLs stay reachable.
 */
export function exceptOpenReads(openPaths, middleware) {
  const matches = (path) => openPaths.some((p) => (p instanceof RegExp ? p.test(path) : (path.replace(/\/+$/, '') || '/') === p));
  return (req, res, next) => (
    (req.method === 'GET' || req.method === 'HEAD') && matches(req.path || '/') ? next() : middleware(req, res, next)
  );
}
