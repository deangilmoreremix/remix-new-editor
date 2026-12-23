// Access gate for SmartChat on a public host (Beam). The editor has no sign-in: whoever reaches it shares its projects and saved
// API keys and can run its agents. This process takes the public port and forwards to the editor (loopback only) just for
// someone smartvid.app has let in:
//   /_gate/exchange?token=…  a 60 second, single-use token from netlify/functions/smartchat-session.mjs becomes a session cookie
//   everything else          needs that cookie, WebSocket upgrades included
// Host and Origin are passed through unchanged; the editor checks them itself (server/editor-auth.ts).
import http from 'node:http';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { MIN_SECRET_LENGTH, SESSION_AUDIENCE, signToken, verifyToken } from './ssoToken.mjs';

export const COOKIE = 'sc_session';
const SESSION_SECONDS = 12 * 60 * 60;

const cookieValue = (header) => new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(String(header || ''))?.[1] ?? null;
const otherCookies = (header) => String(header || '').split(/;\s*/).filter((c) => c && !c.startsWith(`${COOKIE}=`)).join('; ');

export function createGateway({ secret, upstreamPort = 5198, hostOrigins = [], now = Date.now }) {
  const configured = typeof secret === 'string' && secret.length >= MIN_SECRET_LENGTH;
  const used = new Map(); // jti -> exp; one instance (--max-replicas 1), so memory is enough
  const frameAncestors = `frame-ancestors ${["'self'", ...hostOrigins].join(' ')}`;
  const session = (req) => verifyToken(cookieValue(req.headers.cookie), secret, now(), SESSION_AUDIENCE);

  // A browser names the page that sent a write or opened a socket; only the editor's own pages may.
  const sameOrigin = (req) => {
    const origin = req.headers.origin;
    if (!origin) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  };

  const forwardHeaders = (req) => {
    const headers = { ...req.headers };
    const cookies = otherCookies(headers.cookie);
    if (cookies) headers.cookie = cookies; else delete headers.cookie;
    return headers;
  };

  const refuse = (req, res, status, error) => {
    const headers = { 'Cache-Control': 'no-store', 'Content-Security-Policy': frameAncestors };
    if (String(req.headers.accept || '').includes('text/html')) {
      res.writeHead(status, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>SmartChat</title><body style="font:16px system-ui;background:#050505;color:#e8e8e8;display:grid;place-items:center;height:100vh;margin:0"><p>Open SmartChat from SmartVideo to sign in.</p><script>try{parent.postMessage({type:"smartchat:reauth"},"*")}catch(e){}</script>');
      return;
    }
    res.writeHead(status, { ...headers, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error }));
  };

  const exchange = (req, res, url) => {
    const t = Math.floor(now() / 1000);
    for (const [id, exp] of used) if (exp <= t) used.delete(id);
    const claims = req.method === 'GET' ? verifyToken(url.searchParams.get('token'), secret, now()) : null;
    if (!claims?.jti || used.has(claims.jti)) return refuse(req, res, 401, 'TOKEN_REJECTED');
    used.set(claims.jti, claims.exp);
    const value = signToken({ aud: SESSION_AUDIENCE, sub: claims.sub, iat: t, exp: t + SESSION_SECONDS, jti: randomBytes(8).toString('hex') }, secret);
    // The editor is framed by another site, so the cookie must be SameSite=None; Partitioned keeps it to that one frame.
    res.writeHead(302, {
      Location: '/',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': frameAncestors,
      'Set-Cookie': `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${SESSION_SECONDS}`,
    });
    res.end();
  };

  const server = http.createServer((req, res) => {
    let url;
    try { url = new URL(req.url, 'http://gateway'); } catch { res.writeHead(400); res.end(); return; }
    if (url.pathname === '/_gate/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
    if (!configured) return refuse(req, res, 503, 'NOT_CONFIGURED');
    if (url.pathname === '/_gate/exchange') return exchange(req, res, url);
    if (!session(req)) return refuse(req, res, 401, 'SIGN_IN_REQUIRED');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !sameOrigin(req)) return refuse(req, res, 403, 'CROSS_ORIGIN');

    const out = http.request({ host: '127.0.0.1', port: upstreamPort, method: req.method, path: req.url, headers: forwardHeaders(req) }, (up) => {
      const headers = { ...up.headers };
      delete headers['x-frame-options'];
      headers['content-security-policy'] = [].concat(headers['content-security-policy'] || [], frameAncestors);
      res.writeHead(up.statusCode || 502, headers);
      up.pipe(res);
    });
    out.on('error', () => { if (res.headersSent) res.destroy(); else refuse(req, res, 502, 'EDITOR_UNAVAILABLE'); });
    res.on('close', () => out.destroy()); // a closed tab ends its event stream upstream too
    req.pipe(out);
  });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (!configured || !session(req) || !sameOrigin(req)) { socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); return; }
    const up = net.connect(upstreamPort, '127.0.0.1', () => {
      const lines = Object.entries(forwardHeaders(req)).flatMap(([k, v]) => [].concat(v).map((one) => `${k}: ${one}`));
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
      if (head.length) up.write(head);
      up.pipe(socket).pipe(up);
    });
    up.on('error', () => socket.destroy());
    socket.on('close', () => up.destroy());
  });
  server.requestTimeout = 0; // large uploads and long renders
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.OPENCHATCUT_PORT || 5199);
  createGateway({
    secret: process.env.SMARTCHAT_SSO_SECRET,
    upstreamPort: Number(process.env.OPENCHATCUT_INTERNAL_PORT || 5198),
    hostOrigins: (process.env.SMARTCHAT_HOST_ORIGINS || 'https://smartvid.app').split(',').map((s) => s.trim()).filter(Boolean),
  }).listen(port, '0.0.0.0', () => console.log(`[SmartChat] access gate on :${port}`));
}
