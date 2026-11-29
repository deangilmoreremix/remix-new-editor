/* global Netlify, Request, Response, Headers, URL, crypto, TextEncoder, AbortController, fetch, process */
/**
 * Netlify Edge Function: the SmartVidDownloader gate for smartvid.app (same job as backend/services/vidbeeProxy.js, but it
 * runs on Netlify so no separate backend is needed).
 *
 *   POST /api/vidbee/session  (Supabase bearer token)  → checks the user, sets a short-lived HttpOnly cookie
 *   ANY  /vidbee/*            (cookie required)         → streams to the Beam web edition (VIDBEE_WEB_URL)
 *
 * Settings (Netlify environment): VIDBEE_WEB_URL (Beam address), VIDBEE_GATE_TOKEN (same value as on Beam),
 * VIDBEE_SESSION_SECRET (signs the cookie), VIDBEE_PER_USER=1 (every signed-in user, each with a private library; must also be
 * set on Beam) or VIDBEE_ALLOWED_USERS="id,email" (only those users). With neither, nobody gets in.
 * The app and this function share one origin, so the cookie is SameSite=Lax and scoped to /vidbee.
 */
const COOKIE = 'vidbee_session';
const TTL_MS = 8 * 3600 * 1000;
const USER_HEADER = 'x-smartvid-user';
const RECONNECT_HEADER = 'X-SmartVid-Reconnect';
// Edge functions must start answering within about 40 s; leave room for the error page.
const FIRST_BYTE_MS = 35_000;
const enc = new TextEncoder();

const readEnv = (name) => {
  try { if (typeof Netlify !== 'undefined') return Netlify.env.get(name) || ''; } catch { /* fall through */ }
  return (typeof process !== 'undefined' && process.env?.[name]) || '';
};

const b64url = (s) => btoa(String.fromCharCode(...enc.encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};
const hmacHex = async (key, text) => {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const sameString = (a, b) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

/** Opaque per-user id (32 hex): same derivation as backend/services/vidbeeProxy.js `userKey`. */
export const userKey = (userId, env = readEnv) => hmacHex(env('VIDBEE_GATE_TOKEN') || env('VIDBEE_SESSION_SECRET'), `vidbee-user:${userId}`).then((h) => h.slice(0, 32));

export const issueSession = async (userId, env = readEnv, now = Date.now()) => {
  const body = `${b64url(String(userId))}.${now + TTL_MS}`;
  return `${body}.${await hmacHex(env('VIDBEE_SESSION_SECRET'), body)}`;
};
/** The user id inside a valid, unexpired session cookie, or null. */
export const readSession = async (token, env = readEnv, now = Date.now()) => {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || !env('VIDBEE_SESSION_SECRET')) return null;
  const want = await hmacHex(env('VIDBEE_SESSION_SECRET'), parts.slice(0, 2).join('.'));
  if (!sameString(parts[2], want) || !(Number(parts[1]) > now)) return null;
  try { return unb64url(parts[0]); } catch { return null; }
};

export const isAllowed = (user, env = readEnv) => {
  if (!user?.id) return false;
  const list = env('VIDBEE_ALLOWED_USERS').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return env('VIDBEE_PER_USER') === '1';
  return [user.id, user.email].filter(Boolean).some((v) => list.includes(String(v).toLowerCase()));
};

/** Browsers send Origin / Sec-Fetch-Site on cross-site writes; a write from another site must not ride the cookie. */
export const isSameOriginMutation = (request) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin' || site === 'none';
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host.toLowerCase() === new URL(request.url).host.toLowerCase(); } catch { return false; }
};

const readCookie = (request, name) => (request.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.[1];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const wantsPage = (request) => {
  const dest = request.headers.get('sec-fetch-dest');
  if (dest) return dest === 'iframe' || dest === 'document';
  return request.method === 'GET' && /text\/html/.test(request.headers.get('accept') || '');
};
const parentOriginOf = (request) => {
  const raw = new URL(request.url).searchParams.get('parent');
  if (!raw) return null;
  try { const u = new URL(raw); return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === raw ? u.origin : null; } catch { return null; }
};
const errorPage = (title, detail, parentOrigin, reconnect) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>SmartVidDownloader</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#e4e4e7;font:15px/1.5 system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
h1{font-size:20px;margin:0 0 8px;color:#fff}p{margin:0 0 20px;color:#a1a1aa;max-width:420px}
button{background:#d9ff00;color:#000;border:0;border-radius:12px;padding:10px 20px;font-weight:800;font-size:14px;cursor:pointer}</style></head>
<body><main><h1>${esc(title)}</h1><p>${esc(detail)}</p>${reconnect && parentOrigin ? `<button type="button" data-origin="${esc(parentOrigin)}" onclick="parent.postMessage({type:'smartviddownloader:reconnect'},this.dataset.origin)">Reconnect</button>` : reconnect ? '<p>Open SmartVidDownloader again from SmartVid.</p>' : ''}</main></body></html>`;
const fail = (request, status, text, title, detail, reconnect = false) => {
  if (wantsPage(request)) return new Response(errorPage(title, detail, parentOriginOf(request), reconnect), { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  const headers = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' };
  if (reconnect) headers[RECONNECT_HEADER] = '1';
  return new Response(text, { status, headers });
};
const json = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });

/** Ask Supabase who owns this access token (no signing secret needed here). */
const supabaseUser = async (token, env = readEnv, fetchImpl = fetch) => {
  const base = (env('SUPABASE_URL') || env('VITE_SUPABASE_URL')).replace(/\/$/, '');
  const anon = env('VITE_SUPABASE_ANON_KEY') || env('SUPABASE_ANON_KEY');
  if (!base || !anon || !token) return null;
  try {
    const res = await fetchImpl(`${base}/auth/v1/user`, { headers: { authorization: `Bearer ${token}`, apikey: anon } });
    if (!res.ok) return null;
    const u = await res.json();
    return u?.id ? { id: String(u.id), email: u.email || '' } : null;
  } catch { return null; }
};

export const handleSession = async (request, env = readEnv, fetchImpl = fetch) => {
  if (request.method !== 'POST') return json(405, { error: 'Use POST.' }, { allow: 'POST' });
  if (!env('VIDBEE_SESSION_SECRET')) return json(503, { error: 'SmartVidDownloader is not configured (VIDBEE_SESSION_SECRET).' });
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const user = await supabaseUser(token, env, fetchImpl);
  if (!user) return json(401, { error: 'Sign in to use SmartVidDownloader.' });
  if (!isAllowed(user, env)) return json(403, { error: 'SmartVidDownloader is not enabled for your account. Ask an admin to give you access.' });
  const cookie = `${COOKIE}=${await issueSession(user.id, env)}; Path=/vidbee; HttpOnly; Max-Age=${TTL_MS / 1000}; SameSite=Lax; Secure`;
  return json(200, { ok: true, path: '/vidbee/' }, { 'set-cookie': cookie });
};

export const handleProxy = async (request, env = readEnv, fetchImpl = fetch) => {
  const userId = await readSession(readCookie(request, COOKIE), env);
  if (userId === null) return fail(request, 401, 'Open SmartVidDownloader from the app to start a session.', 'Your session has ended', 'SmartVidDownloader sessions last 8 hours. Reconnect to keep downloading.', true);
  if (!isSameOriginMutation(request)) return new Response('Cross-site request blocked.', { status: 403 });
  const webUrl = env('VIDBEE_WEB_URL');
  if (!webUrl) return fail(request, 503, 'SmartVidDownloader is not configured (VIDBEE_WEB_URL).', 'SmartVidDownloader is not set up', 'The service address has not been configured on the server.');
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const h of ['cookie', 'authorization', 'host', 'x-vidbee-gate', 'x-smartvid-gate', USER_HEADER]) headers.delete(h);
  headers.set(USER_HEADER, await userKey(userId, env)); // replaces anything the visitor sent: the web edition trusts this header
  const gate = env('VIDBEE_GATE_TOKEN');
  if (gate) { headers.set('x-vidbee-gate', gate); headers.set('x-smartvid-gate', gate); }
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const hung = new AbortController();
  const timer = setTimeout(() => hung.abort(), FIRST_BYTE_MS);
  try {
    const res = await fetchImpl(new URL(`${url.pathname}${url.search}`, webUrl), { method: request.method, headers, body: hasBody ? request.body : undefined, duplex: hasBody ? 'half' : undefined, redirect: 'manual', signal: hung.signal });
    const out = new Headers(res.headers);
    out.delete('content-encoding');
    out.delete('content-length');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
  } catch {
    return fail(request, 502, 'SmartVidDownloader service is not running.', 'SmartVidDownloader is not available', 'The download service is starting or not responding. Try again in a minute.', true);
  } finally {
    clearTimeout(timer);
  }
};

export default async (request) => {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/vidbee/session') return handleSession(request);
  return handleProxy(request);
};

export const config = { path: ['/api/vidbee/session', '/vidbee', '/vidbee/*'] };
