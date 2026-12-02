/**
 * auth.js — Supabase JWT verification middleware for the Express backend.
 *
 * Verifies a Bearer token from the `Authorization` header by calling
 * `${SUPABASE_URL}/auth/v1/user` with the token. The endpoint returns the
 * user record (id, email, ...) if the JWT is valid.
 *
 * Environment variables:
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

/**
 * Verify the token the web app mints from a Clerk session (netlify/functions/supabase-token.js): HS256, signed with
 * SUPABASE_JWT_SECRET, aud/role "authenticated", sub = the Clerk user id (not a Supabase Auth user), so Supabase's
 * /auth/v1/user cannot vouch for it. Returns { id, email } or null. Never throws; null means "not one of ours / not valid".
 */
const MINTED_MAX_LIFETIME_S = 3600 + 60; // netlify/functions/supabase-token.js TTL plus a minute of slack
export function verifyMintedToken(token, { secret = process.env.SUPABASE_JWT_SECRET || '', now = Date.now() } = {}) {
  if (!secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (header?.alg !== 'HS256') return null; // pin the algorithm: never trust the token to pick its own
    const expected = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
    const given = Buffer.from(parts[2], 'base64url');
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (claims.aud !== 'authenticated' || claims.role !== 'authenticated') return null;
    if (typeof claims.sub !== 'string' || !claims.sub) return null;
    // Only our own minted shape is trusted locally. Native Supabase sessions (no workspace_id) go to /auth/v1/user so a
    // revoked or signed-out session is still refused.
    if (typeof claims.workspace_id !== 'string' || !claims.workspace_id) return null;
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now) return null;
    // The minter issues 1 hour tokens; refuse anything claiming a much longer life.
    if (typeof claims.iat !== 'number' || claims.exp - claims.iat > MINTED_MAX_LIFETIME_S) return null;
    // idp tells Clerk ids apart from Supabase UUIDs in req.user.id.
    return { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : null, idp: 'clerk' };
  } catch {
    return null;
  }
}

async function verifySupabaseToken(token) {
  const minted = verifyMintedToken(token);
  if (minted) return { ok: true, user: minted };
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
