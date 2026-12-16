// Access gate in front of the vendored Phantom Reach service (apps/phantomreach).
//
// Upstream has no sign-in: it assumes one person on 127.0.0.1, and its Settings page stores API keys and its audits spend Google and
// AI quota. So the service is never exposed directly. This gateway listens on the public port and forwards a request to the service
// only when the caller is signed in with the host site's Clerk AND is a SmartVideo buyer. It is the same rule as the host app
// (src/lib/clerkEntitlements.js hasPaidAccess, netlify/functions/_shared/paidAccess.mjs):
//   - the Clerk Billing feature `smartvideo_full_access` in the session token's `fea` claim, OR
//   - user.public_metadata.legacy_access === true, read from the Clerk Backend API.
// Anything that cannot be checked (no token, bad token, Clerk unreachable or not configured) is refused: it never lets a request through.
//
// The Clerk session cookie (`__session`) is set on the site's own domain, so the service must run on a sibling subdomain of the site
// (for example phantomreach.example.com) for the browser to send it. Settings, all from the environment:
//   CLERK_PUBLISHABLE_KEY  the host site's publishable key (gives the Clerk frontend API, whose keys sign the session token)
//   CLERK_SECRET_KEY       the host site's secret key (legacy_access lookups)
//   HOST_ORIGINS           comma-separated origins allowed to hold the session (`azp`) and to frame this service
//   UPSTREAM_URL           the Phantom Reach server, default http://127.0.0.1:3001
//   PORT                   this gateway's port, default 3000
import http from 'node:http';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export const PAID_FEATURE = 'smartvideo_full_access';
const CLERK_API = 'https://api.clerk.com/v1';
const LOOKUP_TIMEOUT_MS = 5000;
const LEGACY_CACHE_MS = 60_000;
const LEGACY_CACHE_MAX = 1000;
const HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host']);

/** The Clerk frontend API domain inside a publishable key (`pk_live_<base64 of "domain$">`), or null. */
export function frontendApiFromKey(key) {
  const m = /^pk_(?:live|test)_(.+)$/.exec(String(key || ''));
  if (!m) return null;
  try { return Buffer.from(m[1], 'base64').toString('utf8').replace(/\$$/, '') || null; } catch { return null; }
}

/** The `fea` claim is "u:slug,o:slug"; a JWT template may instead give `features` as slugs or { slug }. */
export function claimsHavePaidFeature(claims, feature = PAID_FEATURE) {
  const slugOf = (e) => {
    if (e && typeof e === 'object') return String(e.slug || '');
    const s = String(e ?? '').trim();
    return s.includes(':') ? s.slice(s.indexOf(':') + 1) : s;
  };
  const list = (raw) => (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : raw ? [raw] : []);
  return [...list(claims?.fea), ...list(claims?.features)].some((e) => slugOf(e) === feature);
}

export function sessionToken(headers) {
  const bearer = /^Bearer\s+(.+)$/i.exec(String(headers.authorization || '').trim());
  if (bearer) return bearer[1].trim();
  const cookie = /(?:^|;\s*)__session=([^;]+)/.exec(String(headers.cookie || ''));
  return cookie ? decodeURIComponent(cookie[1]) : null;
}

/** Builds the verifier + paid check from settings. Returns async (token) => { ok:true, userId } | { ok:false, status, error }. */
export function createAccessCheck({ publishableKey, secretKey, hostOrigins = [], fetchImpl = globalThis.fetch, now = Date.now, verify } = {}) {
  const domain = frontendApiFromKey(publishableKey);
  const issuer = domain ? `https://${domain}` : null;
  const jwks = domain ? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) : null;
  const verifyToken = verify || (async (token) => {
    const { payload } = await jwtVerify(token, jwks, { issuer, clockTolerance: 5 });
    return payload;
  });
  const cache = new Map(); // userId -> { legacy, until }

  async function legacyAccess(userId) {
    const hit = cache.get(userId);
    if (hit && hit.until > now()) return hit.legacy;
    if (!secretKey) throw new Error('CLERK_SECRET_KEY is not configured');
    const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Clerk user lookup failed (${res.status})`);
    const legacy = (await res.json())?.public_metadata?.legacy_access === true;
    const t = now();
    for (const [id, e] of cache) if (e.until <= t) cache.delete(id);
    while (cache.size >= LEGACY_CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(userId, { legacy, until: t + LEGACY_CACHE_MS });
    return legacy;
  }

  return async function check(token) {
    if (!token) return { ok: false, status: 401, error: 'SIGN_IN_REQUIRED' };
    if (!verify && !domain) return { ok: false, status: 503, error: 'NOT_CONFIGURED' };
    let claims;
    try { claims = await verifyToken(token); } catch { return { ok: false, status: 401, error: 'SIGN_IN_REQUIRED' }; }
    const userId = String(claims?.sub || '');
    if (!userId) return { ok: false, status: 401, error: 'SIGN_IN_REQUIRED' };
    // A token minted for another site must not open this one.
    if (hostOrigins.length && claims.azp && !hostOrigins.includes(claims.azp)) return { ok: false, status: 401, error: 'SIGN_IN_REQUIRED' };
    if (claimsHavePaidFeature(claims)) return { ok: true, userId };
    try {
      return (await legacyAccess(userId)) ? { ok: true, userId } : { ok: false, status: 403, error: 'PAYMENT_REQUIRED' };
    } catch {
      return { ok: false, status: 503, error: 'ACCESS_CHECK_UNAVAILABLE' }; // fails closed
    }
  };
}

const MESSAGES = {
  SIGN_IN_REQUIRED: 'Sign in to SmartVideo, then reload this page.',
  PAYMENT_REQUIRED: 'Phantom Reach is included with SmartVideo full access.',
  ACCESS_CHECK_UNAVAILABLE: 'Your access could not be checked just now. Try again in a moment.',
  NOT_CONFIGURED: 'This service is not configured.',
};

function refuse(req, res, { status, error }, frameAncestors) {
  const wantsHtml = String(req.headers.accept || '').includes('text/html');
  const message = MESSAGES[error] || 'Refused.';
  const headers = { 'Cache-Control': 'no-store', 'Content-Security-Policy': `frame-ancestors ${frameAncestors}` };
  if (wantsHtml) {
    res.writeHead(status, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><title>Phantom Reach</title><body style="font:16px system-ui;background:#111214;color:#e8e8e8;display:grid;place-items:center;height:100vh;margin:0"><p>${message}</p>`);
  } else {
    res.writeHead(status, { ...headers, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error, message, upgrade: status === 403 }));
  }
}

/** The request handler: gate, then forward to the Phantom Reach server. */
export function createHandler({ check, upstream = 'http://127.0.0.1:3001', frameAncestors = "'self'" }) {
  const target = new URL(upstream);
  return async (req, res) => {
    if (req.url === '/_gate/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
    const access = await check(sessionToken(req.headers));
    if (!access.ok) { refuse(req, res, access, frameAncestors); return; }

    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) headers[k] = v;
    delete headers.authorization; // the service has no use for the session; do not hand it on
    headers.cookie = String(req.headers.cookie || '').split(/;\s*/).filter((c) => c && !c.startsWith('__session=') && !c.startsWith('__client_uat')).join('; ');
    if (!headers.cookie) delete headers.cookie;
    headers.host = req.headers.host; // the service builds absolute URLs from the host the browser used
    headers['x-forwarded-for'] = req.socket.remoteAddress || '';
    headers['x-forwarded-user'] = access.userId; // overwrites any value the client sent

    const out = http.request({ hostname: target.hostname, port: target.port || 80, method: req.method, path: req.url, headers }, (up) => {
      const h = {};
      for (const [k, v] of Object.entries(up.headers)) if (!HOP.has(k) && k !== 'x-frame-options') h[k] = v;
      h['content-security-policy'] = [].concat(h['content-security-policy'] || [], `frame-ancestors ${frameAncestors}`).join('; ');
      res.writeHead(up.statusCode || 502, h);
      up.pipe(res);
    });
    out.on('error', () => { if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'application/json' }); res.end('{"error":"UPSTREAM_UNAVAILABLE"}'); } else res.destroy(); });
    req.pipe(out);
  };
}

export function createGatewayFromEnv(env = process.env) {
  const origins = String(env.HOST_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const check = createAccessCheck({ publishableKey: env.CLERK_PUBLISHABLE_KEY, secretKey: env.CLERK_SECRET_KEY, hostOrigins: origins });
  return http.createServer(createHandler({ check, upstream: env.UPSTREAM_URL || 'http://127.0.0.1:3001', frameAncestors: ["'self'", ...origins].join(' ') }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 3000);
  createGatewayFromEnv().listen(port, '0.0.0.0', () => console.log(`phantomreach gateway on :${port}`));
}
