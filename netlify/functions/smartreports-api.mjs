// netlify/functions/smartreports-api.mjs
//
// The SmartReports studio's server side on this site. The studio is part of the app's own page (no iframe, no separate site); everything it needs
// from the reporting service goes through here, same origin:
//
//   browser  -->  /api/smartreports/v1/<rest>  -->  this function  -->  the Beam pod's /_api/v1/<rest>  (signed, server to server)
//
// 1. The caller must be signed in with Clerk AND a SmartVideo buyer (the same check as every other studio: _shared/paidAccess.mjs). Anything that
//    cannot be checked is refused. The pod trusts only the person id this function signs, so one customer can never read another's reports.
// 2. Writes need the header X-Requested-With: smartreports and a same-site Origin, so another website cannot make a signed-in browser act.
// 3. The person's own OpenAI key (header X-OpenAI-Key, the BYOK convention of the other functions) is passed on to the pod only as a signed header
//    for that request. It is never logged, stored here or returned. There is no platform key and no fallback.
// 4. Nothing else of the browser's request is forwarded: no cookies, no Authorization, no X-SR-* headers. The answer is streamed back with a short
//    allowlist of headers (Set-Cookie is never one of them) and Cache-Control: no-store.
//
// Environment (Netlify): CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js), SMARTREPORTS_SSO_SECRET (>= 32 random characters,
// the same value as the Beam secret of that name) and SMARTREPORTS_URL (https origin of the pod). The wire format is in
// docs/SMARTREPORTS_NATIVE_STUDIO.md; the signer is a byte-identical copy of apps/smartreports-brand/gateway/serverAuth.mjs.
import { createPaidAccessCheck } from './_shared/paidAccess.mjs';
import { MIN_SECRET_LENGTH, USER_SHAPE, signRequest } from './_shared/srServerAuth.mjs';

export const config = { path: '/api/smartreports/v1/*' };

export const SITE = 'smartvid';
const PREFIX = '/api/smartreports/v1';
const MAX_BODY = 5 * 1024 * 1024; // Netlify's own limit is 6 MB
const POD_TIMEOUT_MS = 24_000; // the function itself is allowed 26 s (netlify.toml)
const NO_STORE = { 'Cache-Control': 'no-store' };
const READ = new Set(['GET', 'HEAD']);
const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const PASS_HEADERS = ['content-type', 'content-disposition', 'content-length', 'content-language'];
const UNAVAILABLE = 'The reporting service is waking up or unavailable. Try again in a moment.';

const fail = (status, error, message) => Response.json({ error, message }, { status, headers: NO_STORE });

/** The pod's origin: https only (http://localhost is allowed outside production). */
export function smartreportsOrigin(env = process.env) {
  const raw = String(env.SMARTREPORTS_URL || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && env.CONTEXT !== 'production';
    return (u.protocol === 'https:' || local) && !u.username && !u.password ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * The part after /api/smartreports/v1, checked. Only plain path characters; no dot segments, no doubled or encoded slashes, no backslashes.
 * Returns the path with its query string (still starting with "/"), or null.
 */
export function restOf(url) {
  const { pathname, search } = new URL(url);
  if (pathname !== PREFIX && !pathname.startsWith(`${PREFIX}/`)) return null;
  const rest = pathname.slice(PREFIX.length) || '/';
  if (rest === '/' || rest.length > 300) return null;
  if (!/^\/[A-Za-z0-9._~/-]*$/.test(rest) || rest.includes('//')) return null; // percent signs are not allowed: no encoded slash or dot can sneak in
  if (rest.split('/').some((part) => part === '.' || part === '..')) return null;
  if (search.length > 600 || /[\r\n\\]/.test(search)) return null;
  return rest + search;
}

/** A write must come from this site: the custom header cannot be added by a plain cross-site form, and a foreign Origin is refused. */
export function sameSiteWrite(req) {
  if (req.headers.get('x-requested-with') !== 'smartreports') return false;
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

async function readBody(req) {
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_BODY) return null;
  const buf = Buffer.from(await req.arrayBuffer());
  return buf.length > MAX_BODY ? null : buf;
}

export function createHandler({ check = createPaidAccessCheck(), env = process.env, now = Date.now, fetchImpl = fetch } = {}) {
  return async function smartreportsApi(req) {
    const method = req.method.toUpperCase();
    const write = WRITE.has(method);
    if (!READ.has(method) && !write) return fail(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
    const rest = restOf(req.url);
    if (!rest) return fail(404, 'NOT_FOUND', 'Not found.');
    if (write && !sameSiteWrite(req)) return fail(403, 'CROSS_SITE', 'This request was not made from the SmartReports studio.');

    const access = await check(req);
    if (!access.ok) return Response.json(access.body, { status: access.status, headers: NO_STORE });
    if (!USER_SHAPE.test(String(access.userId || ''))) return fail(403, 'PAID_ACCESS_REQUIRED', 'Your account could not be checked.');

    const secret = env.SMARTREPORTS_SSO_SECRET;
    const origin = smartreportsOrigin(env);
    if (!secret || secret.length < MIN_SECRET_LENGTH || !origin) {
      console.error('[smartreports-api] not configured (SMARTREPORTS_SSO_SECRET >= 32 chars, SMARTREPORTS_URL https)');
      return fail(503, 'NOT_CONFIGURED', 'SmartReports is not set up yet.');
    }

    const body = write ? await readBody(req) : Buffer.alloc(0);
    if (body === null) return fail(413, 'TOO_LARGE', 'That request is too large.');
    const key = (req.headers.get('x-openai-key') || '').trim();
    const path = `/_api/v1${rest}`;

    const send = () => fetchImpl(`${origin}${path}`, {
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(POD_TIMEOUT_MS),
      headers: {
        ...signRequest({ secret, method, path, user: access.userId, site: SITE, body, openaiKey: key, now: now() }),
        ...(body.length ? { 'content-type': req.headers.get('content-type') || 'application/octet-stream' } : {}),
        accept: req.headers.get('accept') || '*/*',
      },
      body: body.length ? body : undefined,
    });

    let up;
    try {
      up = await send();
    } catch {
      if (method !== 'GET') return fail(502, 'SERVICE_UNAVAILABLE', UNAVAILABLE);
      try { up = await send(); } catch { return fail(502, 'SERVICE_UNAVAILABLE', UNAVAILABLE); } // a sleeping pod can drop the first connection
    }
    if (up.status >= 300 && up.status < 400) return fail(502, 'SERVICE_UNAVAILABLE', UNAVAILABLE);
    const json = /^application\/json/i.test(up.headers.get('content-type') || '');
    if (up.status >= 500 && !json) return fail(502, 'SERVICE_UNAVAILABLE', UNAVAILABLE);

    const headers = new Headers(NO_STORE);
    for (const name of PASS_HEADERS) { const v = up.headers.get(name); if (v) headers.set(name, v); }
    headers.set('x-content-type-options', 'nosniff');
    return new Response(method === 'HEAD' ? null : up.body, { status: up.status, headers });
  };
}

let handler = null;
export default (req) => (handler ??= createHandler())(req);
