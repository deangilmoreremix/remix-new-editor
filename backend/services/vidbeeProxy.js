/**
 * VidBee gate — host glue for the vendored upstream VidBee web app (apps/vidbee).
 *
 * Upstream VidBee is single-tenant and has no login (it can browse server folders and change the
 * download directory), so it is only reachable through this gate:
 *   POST /api/vidbee/session  (Bearer auth, signed-in user)  → sets a short-lived HttpOnly cookie
 *   ANY  /vidbee/*            (cookie required)               → streams to the VidBee web server
 * Access: free for every signed-in SmartVid user (a verified, non-guest token; see netlify/functions/supabase-token.js),
 * and only when each user gets a private library (VIDBEE_PER_USER=1). The token's `sv_paid` claim is not read here.
 * Kill switch: VIDBEE_DISABLED=1 refuses new sessions with 503.
 * Each user gets a private library: the gate tells the web edition who is asking (`x-smartvid-user`, an opaque id
 * derived from the user id) and the web edition routes them to their own API with their own data and download folders.
 */
/* global URL */
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import cors from 'cors';
import express from 'express';

const COOKIE = 'vidbee_session';
const TTL_MS = 8 * 3600 * 1000;
const secret = process.env.VIDBEE_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.VIDBEE_SESSION_SECRET && process.env.NODE_ENV === 'production') {
  console.warn('[vidbee gate] VIDBEE_SESSION_SECRET is not set: sessions will end on every restart. Set it to a long random value.');
}
const target = () => new URL(process.env.VIDBEE_WEB_URL || 'http://127.0.0.1:3300');

// Versioned: cookies issued before the gate's checks were tightened no longer verify, so no rotation of VIDBEE_SESSION_SECRET is
// needed. A 'paid-v1' cookie still means "a verified, signed-in user", which is what access means now, so it stays valid.
// Bump the version to end every session at once.
const SESSION_VERSION = 'paid-v1';
const sign = (v) => crypto.createHmac('sha256', secret).update(`${SESSION_VERSION}.${v}`).digest('hex');
/** Opaque, stable per-user id (32 hex): names the user's data folders and never reveals the account id or email. */
export const USER_HEADER = 'x-smartvid-user';
export const userKey = (userId, env = process.env) =>
  crypto.createHmac('sha256', env.VIDBEE_GATE_TOKEN || env.VIDBEE_SESSION_SECRET || secret).update(`vidbee-user:${userId}`).digest('hex').slice(0, 32);
const issue = (userId) => { const exp = Date.now() + TTL_MS; const body = `${Buffer.from(String(userId)).toString('base64url')}.${exp}`; return `${body}.${sign(body)}`; };
/** The user id inside a valid, unexpired session cookie, or null. */
const readSession = (token) => {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const body = parts.slice(0, 2).join('.');
  const want = sign(body);
  const ok = parts[2].length === want.length && crypto.timingSafeEqual(Buffer.from(parts[2]), Buffer.from(want)) && Number(parts[1]) > Date.now();
  return ok ? Buffer.from(parts[0], 'base64url').toString() : null;
};
const readCookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.[1];

/** A verified, signed-in SmartVid user: not missing, not an anonymous guest (guest-token.js signs those with the same secret). */
export const isSignedInUser = (user) =>
  !!user && typeof user.id === 'string' && user.id.length > 0 && !user.id.startsWith('guest_') && user.guest !== true && user.is_anonymous !== true;

export const isAllowed = (user, env = process.env) => {
  // Free for every signed-in user; guests and missing users never get in.
  if (!isSignedInUser(user)) return false;
  // Only an explicit development run skips the private-library requirement; an unset NODE_ENV stays closed.
  if (env.NODE_ENV === 'development') return true;
  // Without private libraries every user would share one library, so it stays closed.
  return env.VIDBEE_PER_USER === '1';
};

/** Kill switch: VIDBEE_DISABLED=1 refuses new sessions (503) before any sign-in check. */
export const DISABLED_HEADER = 'X-SmartVid-Disabled';
export const isDisabled = (env = process.env) => env.VIDBEE_DISABLED === '1';

/**
 * The cookie is SameSite=None on HTTPS (SmartVidDownloader runs in an iframe), so the browser attaches it to cross-site requests.
 * State-changing requests must therefore come from VidBee's own pages: same origin as this host. A browser always sends
 * Origin (and Sec-Fetch-Site) on a cross-site POST; requests without either do not come from a web page.
 */
export const isSameOriginMutation = (req) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin' || site === 'none';
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  try { return new URL(origin).host.toLowerCase() === host; } catch { return false; }
};

/** A page load (the iframe itself, not an API call or asset) gets a small page instead of bare text. */
const wantsPage = (req) => {
  const dest = req.headers['sec-fetch-dest'];
  if (dest) return dest === 'iframe' || dest === 'document';
  return req.method === 'GET' && /text\/html/.test(String(req.headers.accept || ''));
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/**
 * Error page shown inside the SmartVidDownloader iframe. "Reconnect" asks the parent app (MediaHubPage) to start a new
 * session. The message goes only to `parentOrigin` (the app passes it as `?parent=`); without one there is no button.
 */
export const errorPage = (title, detail, { reconnect = false, parentOrigin = null } = {}) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>SmartVidDownloader</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#e4e4e7;font:15px/1.5 system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
h1{font-size:20px;margin:0 0 8px;color:#fff}p{margin:0 0 20px;color:#a1a1aa;max-width:420px}
button{background:#d9ff00;color:#000;border:0;border-radius:12px;padding:10px 20px;font-weight:800;font-size:14px;cursor:pointer}</style></head>
<body><main><h1>${esc(title)}</h1><p>${esc(detail)}</p>${reconnect && parentOrigin ? `<button type="button" data-origin="${esc(parentOrigin)}" onclick="parent.postMessage({type:'smartviddownloader:reconnect'},this.dataset.origin)">Reconnect</button>` : reconnect ? '<p>Open SmartVidDownloader again from SmartVid.</p>' : ''}</main></body></html>`;
/**
 * API calls / assets get plain text. When the fix is a new session (`reconnect`), they also get `X-SmartVid-Reconnect: 1`:
 * the embedded app (brand/rebrand.mjs patch on the renderer's fetch) then asks MediaHubPage to reconnect, since it never
 * sees the HTML page above.
 */
export const RECONNECT_HEADER = 'X-SmartVid-Reconnect';
/** The embedding app's origin from `?parent=`, only if it is a plain http(s) origin. */
export const parentOriginOf = (req) => {
  const raw = req.query?.parent ?? new URL(req.originalUrl || req.url || '/', 'http://x').searchParams.get('parent');
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const u = new URL(raw);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === raw ? u.origin : null;
  } catch { return null; }
};
const fail = (req, res, status, text, title, detail, opts) => {
  if (wantsPage(req)) return res.status(status).type('html').send(errorPage(title, detail, { ...opts, parentOrigin: parentOriginOf(req) }));
  if (opts?.reconnect) res.setHeader(RECONNECT_HEADER, '1');
  return res.status(status).type('text').send(text);
};

/** How long a live stream (/events, /stream) may go without a real event before the gate closes it. */
export const streamIdleMs = (env = process.env) => {
  const seconds = Number(env.VIDBEE_SSE_IDLE_SECONDS);
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : 600) * 1000;
};
/** Sent before closing an idle stream: the browser waits a day before its own automatic reconnect (the page reconnects on user activity). */
export const IDLE_STREAM_END = 'retry: 86400000\nevent: smartvid-idle\ndata: {}\n\n';

/**
 * An open tab's event stream would keep the gate and the downloader pod awake forever (it sends a heartbeat every 15 s).
 * Close it once nothing but heartbeats (SSE comment lines, ":…") has come through for streamIdleMs(); a running download keeps
 * sending progress events, so it is never cut. Lines may be split across chunks, so the partial last line is carried over.
 */
export const cutIdleStream = (upstream, res, upReq, idleMs = streamIdleMs()) => {
  let carry = '';
  let timer = null;
  const cut = () => {
    upstream.unpipe(res);
    if (!res.writableEnded) res.end(IDLE_STREAM_END);
    upReq?.destroy();
  };
  const arm = () => { clearTimeout(timer); timer = setTimeout(cut, idleMs); };
  upstream.on('data', (chunk) => {
    const lines = (carry + chunk.toString('utf8')).split(/\r\n|\n|\r/);
    carry = (lines.pop() || '').slice(-4096);
    if (lines.some((line) => line.length > 0 && !line.startsWith(':'))) arm();
  });
  const stop = () => clearTimeout(timer);
  res.on('close', stop);
  upstream.on('end', stop);
  arm();
};

export function createVidBeeRouters({ auth }) {
  const session = express.Router();
  // Credentialed CORS for this one endpoint only (the cookie is scoped to /vidbee and is HttpOnly). X-SmartVid-Disabled is
  // exposed so a page on another origin can tell "switched off" from a cold start (src/lib/vidbeeSession.js).
  const sessionCors = cors({ origin: true, credentials: true, exposedHeaders: [DISABLED_HEADER] });
  session.options('/session', sessionCors);
  const refuseWhenDisabled = (_req, res, next) => {
    if (!isDisabled()) return next();
    res.setHeader(DISABLED_HEADER, '1');
    return res.status(503).json({ error: 'SmartVidDownloader is switched off for now. Try again later.', disabled: true });
  };
  session.post('/session', sessionCors, refuseWhenDisabled, auth, (req, res) => {
    if (!isAllowed(req.user)) {
      const error = isSignedInUser(req.user)
        ? 'SmartVidDownloader is not available on this server right now.'
        : 'Sign in with your SmartVid account to use SmartVidDownloader.';
      return res.status(403).json({ error });
    }
    const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', `${COOKIE}=${issue(req.user.id)}; Path=/vidbee; HttpOnly; Max-Age=${TTL_MS / 1000}; SameSite=${secure ? 'None; Secure' : 'Lax'}`);
    res.json({ ok: true, path: '/vidbee/' });
  });

  const proxy = (req, res) => {
    const userId = readSession(readCookie(req, COOKIE));
    if (userId === null) return fail(req, res, 401, 'Open SmartVidDownloader from the app to start a session.', 'Your session has ended', 'SmartVidDownloader sessions last 8 hours. Reconnect to keep downloading.', { reconnect: true });
    if (!isSameOriginMutation(req)) return res.status(403).type('text').send('Cross-site request blocked.');
    if (process.env.NODE_ENV === 'production' && !process.env.VIDBEE_WEB_URL) {
      return fail(req, res, 503, 'SmartVidDownloader is not configured (VIDBEE_WEB_URL).', 'SmartVidDownloader is not set up', 'The service address has not been configured on the server.', {});
    }
    const t = target();
    const secure = t.protocol === 'https:';
    const headers = { ...req.headers, host: t.host };
    delete headers.cookie; // never forward host-app credentials upstream
    delete headers.authorization;
    delete headers['x-vidbee-gate'];
    delete headers['x-smartvid-gate'];
    headers[USER_HEADER] = userKey(userId); // replaces anything the visitor sent: the web edition trusts this header
    // Shared secret: the web edition refuses requests that do not come through this gate (VIDBEE_GATE_TOKEN, same value
    // on both sides). Sent under both header names so either build of the web edition accepts it.
    if (process.env.VIDBEE_GATE_TOKEN) { headers['x-vidbee-gate'] = process.env.VIDBEE_GATE_TOKEN; headers['x-smartvid-gate'] = process.env.VIDBEE_GATE_TOKEN; }
    const up = (secure ? https : http).request({ hostname: t.hostname, port: t.port || (secure ? 443 : 80), method: req.method, path: req.originalUrl, headers }, (r) => {
      res.writeHead(r.statusCode || 502, r.headers);
      if (/text\/event-stream/i.test(String(r.headers['content-type'] || ''))) cutIdleStream(r, res, up);
      r.pipe(res);
    });
    // Give up on an upstream that has gone silent (live streams send keep-alives well inside this window).
    up.setTimeout(10 * 60 * 1000, () => up.destroy(new Error('upstream timeout')));
    up.on('error', () => { if (!res.headersSent) fail(req, res, 502, 'SmartVidDownloader service is not running.', 'SmartVidDownloader is not available', 'The download service is not responding right now. Try again in a minute.', { reconnect: true }); else res.destroy(); });
    res.on('close', () => up.destroy());
    req.pipe(up);
  };
  return { session, proxy };
}

/**
 * Mount the gate on an Express app in the one order that works:
 *  1. `/api/vidbee` (credentialed CORS for the session endpoint) BEFORE the global `cors()`. The global handler
 *     answers every OPTIONS preflight itself with `Access-Control-Allow-Origin: *` and no `Allow-Credentials`,
 *     which makes a browser on another origin block the cookie-setting POST.
 *  2. the global CORS handler.
 *  3. `/vidbee` (the proxy) before the body parsers, so request streams pass through untouched.
 */
export function installVidBee(app, { auth, cors: globalCors }) {
  const { session, proxy } = createVidBeeRouters({ auth });
  app.use('/api/vidbee', session);
  app.use(globalCors);
  app.use('/vidbee', proxy);
}

