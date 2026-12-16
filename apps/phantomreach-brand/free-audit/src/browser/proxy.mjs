// A forward proxy that only lets the headless browser reach the public internet.
//
// A browser follows redirects and loads scripts, images and frames by itself, so unlike plain page fetches it cannot go through safeFetch. Instead
// Chromium is started with --proxy-server pointing here (and with its habit of skipping proxies for localhost switched off), and every connection
// it makes is checked the way safeFetch checks one: web ports only, every address the host resolves to must be public, and the connection is made to
// that exact address. The Phantom Reach server (127.0.0.1:3001), the browser worker itself, the cloud metadata address and the private network are
// all unreachable from a page, whatever the page's scripts try.
// Tests can pass allowPrivate (true, or a list of exact hosts) for a local fixture site; nothing in the product ever sets it.
import http from 'node:http';
import net from 'node:net';
import { FetchError, WEB_PORTS, resolveHost } from '../safeFetch.mjs';

const HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade']);

export function createGuardProxy({ allowPrivate = false, lookup, onBlocked = () => {} } = {}) {
  const open = (host) => allowPrivate === true || (Array.isArray(allowPrivate) && allowPrivate.includes(String(host).replace(/^\[|\]$/g, '')));

  async function target(host, port) {
    const isOpen = open(host);
    if (!isOpen && !WEB_PORTS.has(port)) throw new FetchError('BLOCKED_PORT', 'port');
    return resolveHost(host, { allowPrivate: isOpen, lookup });
  }

  const server = http.createServer(async (req, res) => {
    let u;
    try { u = new URL(req.url); } catch { res.writeHead(400); res.end(); return; }
    if (u.protocol !== 'http:') { res.writeHead(403); res.end(); return; }
    try {
      const addr = await target(u.hostname, Number(u.port || 80));
      const headers = {};
      for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) headers[k] = v;
      const up = http.request({ host: addr.address, port: u.port || 80, method: req.method, path: u.pathname + u.search, headers, setHost: false }, (r) => {
        const h = {};
        for (const [k, v] of Object.entries(r.headers)) if (!HOP.has(k)) h[k] = v;
        res.writeHead(r.statusCode || 502, h);
        r.pipe(res);
      });
      up.on('error', () => { if (!res.headersSent) { res.writeHead(502); res.end(); } else res.destroy(); });
      req.pipe(up);
    } catch (e) { onBlocked(u.hostname, e.code); res.writeHead(403); res.end('blocked'); }
  });

  server.on('connect', async (req, client, head) => {
    const m = /^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/.exec(req.url || '');
    if (!m) { client.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
    const host = m[1] || m[2];
    try {
      const addr = await target(host, Number(m[3]));
      const upstream = net.connect(Number(m[3]), addr.address, () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head && head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      const end = () => { upstream.destroy(); client.destroy(); };
      upstream.on('error', end); client.on('error', end); upstream.on('close', () => client.destroy()); client.on('close', () => upstream.destroy());
      upstream.setTimeout(60_000, end);
    } catch (e) { onBlocked(host, e.code); client.end('HTTP/1.1 403 Forbidden\r\n\r\n'); }
  });

  return {
    server,
    listen: () => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port))),
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}
