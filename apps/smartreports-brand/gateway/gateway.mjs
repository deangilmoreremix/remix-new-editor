// Access gate in front of the vendored service (apps/smartreports).
//
// Upstream has no sign-in: it assumes one person on 127.0.0.1, its Settings page stores API keys, and audits spend Google and AI quota. So the
// service is never exposed directly. This gateway listens on the public port and forwards a request only for someone SmartVideo has let in:
//
//   1. The SmartReports page of smartvid.app or go.smartvid.app asks its own server for a way in (netlify/functions/smartreports-session.mjs,
//      app/api/smartreports/session/route.ts). That server checks the Clerk session and the paid access, then returns this gateway's
//      /_gate/exchange URL carrying a token signed for 60 seconds (ssoToken.mjs).
//   2. The page loads that URL in its iframe. The gateway verifies the token (signature, audience, expiry, never used before), sets a signed
//      session cookie and redirects to /audits.
//   3. Every other request needs that cookie. Without it: 401, and an in-frame page that asks the host page for a new way in.
//
// It also gives the vendored UI the SmartVideo look without editing it: theme.css (built by ../theme/build-theme.mjs) is served at
// /_gate/theme.css and a <link> to it is added to the head of every HTML page that passes through.
//
// The pod holds no Clerk keys: its only secret is SMARTREPORTS_SSO_SECRET (at least 32 characters, the same value on both SmartVideo sites).
// Settings (environment):
//   SMARTREPORTS_SSO_SECRET   shared signing secret; without it every request is refused
//   HOST_ORIGINS              comma-separated origins that may frame this service (the SmartVideo sites)
//   UPSTREAM_URL              the SmartReports server, default http://127.0.0.1:3001
//   PORT                      this gateway's port, default 3000
//   INSECURE_COOKIES=1        local testing over http only: omit the Secure flag
//   THEME_FILE                the stylesheet to inject, default ./theme.css next to this file (missing: the UI is left as upstream draws it)
//   BROWSER_WORKER_URL        where the browser worker listens (start.sh sets http://127.0.0.1:3002); without it the free audit skips screenshots and Lighthouse
//   SMARTREPORTS_UPSTREAM     1 = also proxy the retired upstream dashboard (rollback only); default 0: nothing is sent to UPSTREAM_URL
//   SMARTREPORTS_SITES        site names the signed API accepts in X-SR-Site, default smartvid,go
//   FREE_AUDIT=0              turn the free site audit (../free-audit) off (people's saved OpenAI keys still reach upstream's audits); FREE_AUDIT_DIR is where its finished audits are kept (default /data/free-audits)
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { Readable } from 'node:stream';
import { MAX_AUDIT_BODY, checkAuditBody } from './auditInput.mjs';
import { createNonceStore, mapApiPath, parseSites, verifyRequest } from './serverAuth.mjs';
import { MIN_SECRET_LENGTH, signSession, verifyKeyPush, verifySession, verifyToken } from './ssoToken.mjs';

export const COOKIE = 'pr_session';
const SESSION_SECONDS = 12 * 60 * 60;
const USED_MAX = 5000; // single-use token ids remembered at once (one instance, so memory is enough)
const MAX_BODY = 10 * 1024 * 1024; // the largest request body handed to SmartReports (a logo upload is the biggest thing it takes)
const UPSTREAM_IDLE_MS = 5 * 60 * 1000; // a request to SmartReports that goes this long without any traffic is abandoned (the person gets a 502)
const MAX_API_BODY = 1024 * 1024; // the signed API: the largest body it buffers (the routes' own limits are smaller: 64 KB of JSON, a 300 KB logo)
const API_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE']);
const API_MESSAGES = {
  SIGNATURE_INVALID: 'The request signature is missing or not valid.',
  STALE: 'The request is too old or its clock is off.',
  REPLAY: 'That request was already used.',
  SITE_NOT_ALLOWED: 'That site is not allowed.',
  BAD_REQUEST: 'The request is not valid.',
  TOO_LARGE: 'That request is too large.',
  NOT_FOUND: 'Not found.',
  NOT_CONFIGURED: 'This service is not configured.',
};
const HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);

export function cookieValue(header, name = COOKIE) {
  const m = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(String(header || ''));
  return m ? m[1] : null;
}

const MESSAGES = {
  SIGN_IN_REQUIRED: 'Open SmartReports from SmartVideo to sign in.',
  NOT_CONFIGURED: 'This service is not configured.',
  TOKEN_REJECTED: 'That sign-in link is not valid any more. Open SmartReports again from SmartVideo.',
};

function refuse(req, res, status, error, frameAncestors) {
  const message = MESSAGES[error] || 'Refused.';
  const headers = { 'Cache-Control': 'no-store', 'Content-Security-Policy': `frame-ancestors ${frameAncestors}` };
  if (String(req.headers.accept || '').includes('text/html')) {
    res.writeHead(status, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
    // Asks the SmartVideo page around this frame for a new way in (it answers at most a few times a minute).
    res.end(`<!doctype html><meta charset="utf-8"><title>SmartReports</title><body style="font:16px system-ui;background:#111214;color:#e8e8e8;display:grid;place-items:center;height:100vh;margin:0"><p>${message}</p><script>try{parent.postMessage({type:'smartreports:reauth'},'*')}catch(e){}</script>`);
  } else {
    res.writeHead(status, { ...headers, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error, message }));
  }
}

/** Reads the theme stylesheet: { css, link } or null when there is none. The link carries a content hash so a new theme is never served from cache. */
export function loadTheme(file) {
  try {
    const css = readFileSync(file, 'utf8');
    if (!css.trim()) return null;
    const v = createHash('sha256').update(css).digest('hex').slice(0, 12);
    return { css, link: `<link rel="stylesheet" href="/_gate/theme.css?v=${v}">` };
  } catch {
    return null;
  }
}

/** Adds the theme link at the end of <head> (after upstream's own stylesheets, so it wins). Returns the same string when there is no head. */
export function injectTheme(html, link) {
  const i = html.search(/<\/head>/i);
  return i < 0 ? html : html.slice(0, i) + link + html.slice(i);
}

/** The request handler: gate, then forward to the SmartReports server. */
/** The landing path after sign-in: /audits, or the free audit with a website (and optionally a name and town) filled in. */
export function auditTarget(params) {
  const site = String(params.get('audit') || '');
  if (!/^https?:\/\/[^\s]{1,2040}$/i.test(site)) return '/audits';
  const q = new URLSearchParams({ url: site });
  // eslint-disable-next-line no-control-regex
  for (const [k, n] of [['name', 80], ['place', 100]]) { const v = String(params.get(k) || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n); if (v) q.set(k, v); }
  return `/_gate/free-audit?${q}`;
}

function apiRefuse(res, status, error) {
  const body = JSON.stringify({ error, message: API_MESSAGES[error] || 'Refused.' });
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body), ...(status === 413 ? { Connection: 'close' } : {}) });
  res.end(body);
}

export function createHandler({ secret, upstream = 'http://127.0.0.1:3001', upstreamEnabled = false, sites = parseSites(), frameAncestors = "'self'", now = Date.now, secureCookies = true, theme = null, freeAudit = null, keys = null, lookup }) {
  const target = new URL(upstream);
  const nonces = createNonceStore();

  // The signed server-to-server API (/_api/v1/*), used by the SmartVideo sites' Netlify functions. No cookies are read or set here.
  const serveApi = (req, res, rawPath) => {
    if (!API_METHODS.has(req.method)) { apiRefuse(res, 400, 'BAD_REQUEST'); return; }
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > MAX_API_BODY) { apiRefuse(res, 413, 'TOO_LARGE'); return; }
    const chunks = []; let size = 0; let over = false;
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > MAX_API_BODY) { over = true; chunks.length = 0; apiRefuse(res, 413, 'TOO_LARGE'); return; }
      chunks.push(c);
    });
    req.on('error', () => { if (!res.headersSent) apiRefuse(res, 400, 'BAD_REQUEST'); });
    req.on('end', () => {
      if (over) return;
      if (!configured) { apiRefuse(res, 503, 'NOT_CONFIGURED'); return; }
      const body = Buffer.concat(chunks);
      const v = verifyRequest({ secret, method: req.method, path: req.url, headers: req.headers, body, sites, nonces, now: now() });
      if (!v.ok) { apiRefuse(res, v.status, v.error); return; }
      const mapped = mapApiPath(rawPath);
      if (!mapped || !freeAudit) { apiRefuse(res, mapped ? 503 : 404, mapped ? 'NOT_CONFIGURED' : 'NOT_FOUND'); return; }
      // Every signed request states the person's CURRENT key: present = store it, absent = remove whatever is held for this person (and only this person).
      if (keys) {
        if (v.openaiKey) { if (!keys.set(v.user, v.openaiKey)) { apiRefuse(res, 400, 'BAD_REQUEST'); return; } } else keys.set(v.user, '');
      } else if (v.openaiKey) { apiRefuse(res, 400, 'BAD_REQUEST'); return; }
      // The person's key is in the key store now; nothing downstream sees the header, any cookie or any Authorization.
      const headers = {};
      for (const [k, val] of Object.entries(req.headers)) if (!k.startsWith('x-sr-') && k !== 'cookie' && k !== 'authorization') headers[k] = val;
      headers['x-requested-with'] = 'smartreports'; // the route's browser-only check; the signature is what proves the caller here
      const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      const inner = Object.assign(Readable.from(body.length ? [body] : []), { method: req.method, url: mapped + query, headers, socket: req.socket });
      if (!freeAudit.handle(inner, res, { sub: v.user })) apiRefuse(res, 404, 'NOT_FOUND');
    });
  };
  const configured = typeof secret === 'string' && secret.length >= MIN_SECRET_LENGTH;
  const used = new Map(); // jti -> exp (seconds)

  const remember = (jti, exp) => {
    const t = Math.floor(now() / 1000);
    for (const [id, e] of used) if (e <= t) used.delete(id);
    if (used.size >= USED_MAX) return false; // refuse rather than forget: a flood of tokens cannot make a used one valid again
    used.set(jti, exp);
    return true;
  };

  return (req, res) => {
    // A request target that is not a valid URL (for example "//[") is a plain 400, not an exception that takes the whole pod down.
    let url;
    try { url = new URL(req.url, 'http://gateway'); } catch {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end('{"error":"BAD_REQUEST"}');
      return;
    }
    if (url.pathname === '/_gate/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
    // The raw path (not the normalised one): the signature covers exactly what was sent, and "..", "//" and encoded slashes must not be tidied into a match.
    const rawPath = String(req.url).split('?')[0];
    if (rawPath === '/_api/v1/health') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end('ok'); return; }
    if (rawPath.startsWith('/_api/')) { serveApi(req, res, rawPath); return; }
    if (!configured) { refuse(req, res, 503, 'NOT_CONFIGURED', frameAncestors); return; }

    if (url.pathname === '/_gate/exchange') {
      const claims = req.method === 'GET' ? verifyToken(url.searchParams.get('token'), secret, now()) : null;
      if (!claims || used.has(claims.jti) || !remember(claims.jti, claims.exp)) { refuse(req, res, 401, 'TOKEN_REJECTED', frameAncestors); return; }
      const exp = Math.floor(now() / 1000) + SESSION_SECONDS;
      // A studio can send a person straight to the free audit with the business filled in (?audit=<website>&name=&place=). The address is built here from
      // checked values only, so this can never be a way to send the browser somewhere else; it only fills the form, the person still presses Audit.
      const target = auditTarget(url.searchParams);
      res.writeHead(302, {
        Location: target,
        'Cache-Control': 'no-store',
        'Set-Cookie': `${COOKIE}=${signSession({ sub: claims.sub, exp }, secret)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secureCookies ? '; Secure' : ''}`,
        'Content-Security-Policy': `frame-ancestors ${frameAncestors}`,
      });
      res.end();
      return;
    }

    // Their own OpenAI key, from their site's server (signed; see ssoToken.mjs). Memory only, used for the free audit's written summary.
    if (url.pathname === '/_gate/key') {
      if (req.method !== 'POST' || !keys) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"error":"NOT_FOUND"}'); return; }
      let text = ''; let over = false;
      req.on('data', (c) => { text += c; if (text.length > 4096) { over = true; req.destroy(); } });
      req.on('end', () => {
        if (over) return;
        const c = verifyKeyPush(text.trim(), secret, now());
        const status = !c || used.has(c.jti) || !remember(c.jti, c.exp) ? 401 : keys.set(c.sub, c.key) ? 204 : 400;
        res.writeHead(status, { 'Cache-Control': 'no-store' });
        res.end();
      });
      return;
    }

    const session = verifySession(cookieValue(req.headers.cookie), secret, now());
    if (!session) { refuse(req, res, 401, 'SIGN_IN_REQUIRED', frameAncestors); return; }

    // The free site audit (../free-audit) lives under /_gate/free-audit, behind the same session as everything else.
    if (freeAudit && freeAudit.handle(req, res, session)) return;

    if (theme && url.pathname === '/_gate/theme.css' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'private, max-age=3600', 'Content-Length': Buffer.byteLength(theme.css) });
      res.end(req.method === 'HEAD' ? undefined : theme.css);
      return;
    }

    // The upstream dashboard is retired: unless SMARTREPORTS_UPSTREAM=1, nothing else is proxied anywhere.
    if (!upstreamEnabled) { res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Content-Security-Policy': `frame-ancestors ${frameAncestors}` }); res.end('{"error":"NOT_FOUND","message":"Not found."}'); return; }

    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) headers[k] = v;
    delete headers.authorization; // never handed on
    // A page we are going to rewrite has to arrive uncompressed (this hop is on the same machine, so it costs nothing).
    const wantsPage = Boolean(theme) && String(req.headers.accept || '').includes('text/html');
    if (wantsPage) headers['accept-encoding'] = 'identity';
    headers.cookie = String(req.headers.cookie || '').split(/;\s*/).filter((c) => c && !c.startsWith(`${COOKIE}=`)).join('; ');
    if (!headers.cookie) delete headers.cookie;
    headers['x-forwarded-for'] = req.socket.remoteAddress || '';
    headers['x-forwarded-user'] = session.sub; // overwrites any value the client sent
    // Internal x-pr-* headers are ours alone: whatever a browser sent is dropped, then the person's own saved OpenAI key (never anyone else's) is added
    // for starting an audit, where the patched SmartReports server (patches/per-person-openai.mjs) reads it. It stays in memory and on loopback.
    for (const k of Object.keys(headers)) if (k.toLowerCase().startsWith('x-pr-')) delete headers[k];
    if (keys && req.method === 'POST' && url.pathname === '/api/audit') {
      const personal = keys.get(session.sub);
      if (personal) headers['x-pr-openai-key'] = personal;
    }

    const forward = (buffered) => {
      const out = http.request({ hostname: target.hostname, port: target.port || 80, method: req.method, path: req.url, headers }, (up) => {
        const h = {};
        for (const [k, v] of Object.entries(up.headers)) if (!HOP.has(k) && k !== 'x-frame-options') h[k] = v;
        h['content-security-policy'] = [].concat(h['content-security-policy'] || [], `frame-ancestors ${frameAncestors}`).join('; ');
        const isPage = wantsPage && /^text\/html/i.test(String(h['content-type'] || '')) && !h['content-encoding'] && ![204, 304].includes(up.statusCode) && req.method !== 'HEAD';
        if (!isPage) { res.writeHead(up.statusCode || 502, h); up.pipe(res); return; }
        const parts = [];
        up.on('data', (c) => parts.push(c));
        up.on('end', () => {
          const body = Buffer.from(injectTheme(Buffer.concat(parts).toString('utf8'), theme.link));
          delete h['content-length'];
          h['content-length'] = String(body.length);
          res.writeHead(up.statusCode || 502, h);
          res.end(body);
        });
        up.on('error', () => res.destroy());
      });
      out.on('error', () => { if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'application/json' }); res.end('{"error":"UPSTREAM_UNAVAILABLE"}'); } else res.destroy(); });
      // Slow or stuck upstream: give up after a quiet spell instead of holding the person's connection (and ours) open for ever.
      out.setTimeout(UPSTREAM_IDLE_MS, () => out.destroy(new Error('UPSTREAM_TIMEOUT')));
      if (buffered) { out.end(buffered); return; }
      // Anything bigger than MAX_BODY is cut off before it fills SmartReports' memory or disk.
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size <= MAX_BODY) return;
        req.unpipe(out);
        out.destroy();
        if (!res.headersSent) { res.writeHead(413, { 'Content-Type': 'application/json', Connection: 'close' }); res.end('{"error":"TOO_LARGE"}'); }
      });
      req.pipe(out);
    };

    // Starting an audit: the typed website and Google Maps addresses must be public before anything is forwarded.
    if (req.method === 'POST' && url.pathname === '/api/audit') {
      const chunks = []; let size = 0; let over = false;
      req.on('data', (c) => {
        if (over) return;
        size += c.length;
        if (size > MAX_AUDIT_BODY) { over = true; res.writeHead(413, { 'Content-Type': 'application/json', Connection: 'close' }); res.end('{"error":"TOO_LARGE"}'); return; }
        chunks.push(c);
      });
      req.on('end', async () => {
        if (over) return;
        const body = Buffer.concat(chunks);
        const verdict = await checkAuditBody(body.toString('utf8'), { lookup });
        if (!verdict.ok) { res.writeHead(verdict.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(verdict.body)); return; }
        headers['content-length'] = String(body.length);
        forward(body);
      });
      return;
    }
    forward(null);
  };
}

/** freeAudit: optional function (frameAncestors) => routes from ../free-audit/src/routes.mjs; left out, the gateway runs without the free audit. */
export function createGatewayFromEnv(env = process.env, { freeAudit = null, keys = null } = {}) {
  const origins = String(env.HOST_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const frameAncestors = ["'self'", ...origins].join(' ');
  let theme = loadTheme(env.THEME_FILE || new URL('./theme.css', import.meta.url));
  const audit = freeAudit ? freeAudit(frameAncestors) : null;
  // Every upstream page also gets the script that adds the sidebar link to the free audit.
  if (audit) theme = { css: theme ? theme.css : '', link: (theme ? theme.link : '') + '<script src="/_gate/free-audit/nav.js" defer></script>' };
  return http.createServer(createHandler({
    secret: env.SMARTREPORTS_SSO_SECRET,
    upstream: env.UPSTREAM_URL || 'http://127.0.0.1:3001',
    upstreamEnabled: env.SMARTREPORTS_UPSTREAM === '1',
    sites: parseSites(env.SMARTREPORTS_SITES),
    frameAncestors,
    secureCookies: env.INSECURE_COOKIES !== '1',
    theme,
    freeAudit: audit,
    keys,
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 3000);
  let freeAudit = null;
  let browserOn = false;
  // Each person's own OpenAI key (pushed to /_gate/key by their site's server, kept in memory). It is the main audits' AI key too, so it exists
  // whether or not the optional free site audit is on: FREE_AUDIT=0 must not switch off the AI in upstream's audits.
  let keys = null;
  try { keys = (await import('../free-audit/src/narrate.mjs')).createKeyStore(); } catch (e) { console.warn(`personal key store not loaded: ${e.message}`); }
  if (process.env.FREE_AUDIT !== '0') {
    try {
      const { createFreeAuditRoutes } = await import('../free-audit/src/routes.mjs');
      // Optional free-tier keys for the market-context lookups (YouTube, Census, GeoNames, FRED, BLS); each is off unless the operator set it.
      const { keyedConfig } = await import('../free-audit/src/public/keyed.mjs');
      const { createGuardedApi } = await import('../free-audit/src/public/api.mjs');
      const keyConfig = keyedConfig(process.env);
      // One shared public-data client for the site audit and the market scan, so their pauses between calls to one service add up correctly. With
      // SEC_EDGAR_CONTACT set (a name and an email, which the SEC requires) it also reads SEC EDGAR; without it that source stays off.
      const publicApi = createGuardedApi({ secContact: keyConfig.secContact });
      const edgar = Boolean(keyConfig.secContact);
      // The browser worker (screenshots, Lighthouse, colour contrast) is a separate local process; with no BROWSER_WORKER_URL the audit runs without it.
      let browser = null;
      try { browser = (await import('../free-audit/src/browser/client.mjs')).createBrowserClient(); } catch (e) { console.warn(`browser worker not used: ${e.message}`); }
      browserOn = Boolean(browser);
      // The written summary: a person's own OpenAI key (pushed to /_gate/key by their site's server, kept in memory), else the operator's local model.
      const { createNarrator, createSpeaker } = await import('../free-audit/src/narrate.mjs');
      const narrate = createNarrator({ keys, ollamaUrl: process.env.OLLAMA_URL || '', ollamaModel: process.env.OLLAMA_MODEL || 'llama3.2', openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini' });
      const speak = createSpeaker({ keys, model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts' });
      freeAudit = (frameAncestors) => createFreeAuditRoutes({ dir: process.env.FREE_AUDIT_DIR || '/data/free-audits', frameAncestors, auditOptions: { ...(browser ? { browser } : {}), keys: keyConfig, publicApi, edgar }, marketOptions: { keys: keyConfig, pub: publicApi, edgar }, narrate,
        // The video report's optional voiceover (the person's own OpenAI key only) and the Remotion licence key the operator holds ('free-license' by default).
        speak, keys, remotionLicense: process.env.REMOTION_LICENSE_KEY || 'free-license',
        // The optional Browser AI page stays off unless the operator names a host to load models from (BROWSER_AI_MODEL_HOST); BROWSER_AI_MODELS adds or supplies details for models.
        browserAi: { hostValue: process.env.BROWSER_AI_MODEL_HOST || '', modelsJson: process.env.BROWSER_AI_MODELS || '' } });
    } catch (e) { console.warn(`free site audit not loaded: ${e.message}`); }
  }
  createGatewayFromEnv(process.env, { freeAudit, keys }).listen(port, '0.0.0.0', () => console.log(`smartreports gateway on :${port}${freeAudit ? ` (free site audit on${browserOn ? ', with browser checks' : ''})` : ''}`));
}
