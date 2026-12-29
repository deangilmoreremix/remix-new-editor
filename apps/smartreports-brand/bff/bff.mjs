// The part of "studio server -> Beam pod" that is the same on both sites. Each host (remix-new-editor: netlify/functions/smartreports-api.mjs,
// OpenHiggsBolt: app/api/smartreports/v1/[...path]/route.ts) does its own sign-in and paid-access check, then hands the request to forward().
//
// No imports on purpose: the signer is passed in (so a host can use its own copy of ../gateway/serverAuth.mjs) and this file can be copied byte for
// byte into a host's function folder. The wire format is in docs/SMARTREPORTS_NATIVE_STUDIO.md.

export const PREFIX = '/api/smartreports/v1';
export const MAX_BODY = 5 * 1024 * 1024; // the hosting platforms' own limit is 6 MB
export const POD_TIMEOUT_MS = 24_000;
export const UNAVAILABLE = 'The reporting service is waking up or unavailable. Try again in a moment.';
const NO_STORE = { 'Cache-Control': 'no-store' };
const READ = new Set(['GET', 'HEAD']);
const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const PASS_HEADERS = ['content-type', 'content-disposition', 'content-length', 'content-language'];

export const fail = (status, error, message) => Response.json({ error, message }, { status, headers: NO_STORE });

/** The pod's origin: https only, no user name or password (http://localhost is allowed outside production). */
export function podOrigin(raw, { production = true } = {}) {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    const u = new URL(text);
    const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && !production;
    return (u.protocol === 'https:' || local) && !u.username && !u.password ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * The part after /api/smartreports/v1, checked: plain path characters only, no dot segments, no doubled or encoded slashes, no backslashes.
 * Returns the path with its query string (still starting with "/"), or null.
 */
export function restOf(url) {
  const { pathname, search } = new URL(url);
  if (pathname !== PREFIX && !pathname.startsWith(`${PREFIX}/`)) return null;
  const rest = pathname.slice(PREFIX.length) || '/';
  if (rest === '/' || rest.length > 300) return null;
  if (!/^\/[A-Za-z0-9._~/-]*$/.test(rest) || rest.includes('//')) return null; // no percent signs: an encoded slash or dot cannot sneak in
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

export const isWrite = (method) => WRITE.has(String(method).toUpperCase());
export const isRead = (method) => READ.has(String(method).toUpperCase());

async function readBody(req) {
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_BODY) return null;
  const buf = Buffer.from(await req.arrayBuffer());
  return buf.length > MAX_BODY ? null : buf;
}

/**
 * @param {{ signRequest: Function, site: string, minSecret?: number, userShape?: RegExp, fetchImpl?: typeof fetch, now?: () => number }} deps
 * @returns {(args: { req: Request, rest: string, userId: string, secret: string, origin: string, openaiKey?: string }) => Promise<Response>}
 *   `rest` is restOf(req.url) (checked by the caller). The person is whoever the host verified; nothing in the browser's request can change that.
 */
export function createForwarder({ signRequest, site, fetchImpl = null, now = Date.now }) {
  return async function forward({ req, rest, userId, secret, origin, openaiKey = '' }) {
    const method = req.method.toUpperCase();
    const body = isWrite(method) ? await readBody(req) : Buffer.alloc(0);
    if (body === null) return fail(413, 'TOO_LARGE', 'That request is too large.');
    const path = `/_api/v1${rest}`;
    const send = () => (fetchImpl || globalThis.fetch)(`${origin}${path}`, { // looked up per call, so a host or a test can replace the global
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(POD_TIMEOUT_MS),
      headers: {
        ...signRequest({ secret, method, path, user: userId, site, body, openaiKey, now: now() }),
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
