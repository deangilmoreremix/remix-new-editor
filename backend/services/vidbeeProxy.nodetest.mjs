/* global process, Buffer, setTimeout */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { installVidBee, isAllowed, isSameOriginMutation, userKey } from './vidbeeProxy.js';

describe('vidbee gate access', () => {
  it('is free for every signed-in user when each user gets a private library (VIDBEE_PER_USER=1)', () => {
    const prod = { NODE_ENV: 'production', VIDBEE_PER_USER: '1' };
    assert.equal(isAllowed({ id: 'u1', paid: true }, prod), true);
    assert.equal(isAllowed({ id: 'u1', paid: false }, prod), true);
    assert.equal(isAllowed({ id: 'u1' }, prod), true);
    assert.equal(isAllowed({ id: 'u1', paid: true }, { NODE_ENV: 'production' }), false);
    assert.equal(isAllowed({ id: 'u1' }, { NODE_ENV: 'development' }), true);
    assert.equal(isAllowed({ id: 'u1' }, {}), false);
    assert.equal(isAllowed({ id: 'u1' }, { VIDBEE_PER_USER: '1' }), true);
  });
  it('never lets a guest or a missing user in, even in development', () => {
    for (const env of [{ NODE_ENV: 'production', VIDBEE_PER_USER: '1' }, { NODE_ENV: 'development' }]) {
      assert.equal(isAllowed(undefined, env), false);
      assert.equal(isAllowed({}, env), false);
      assert.equal(isAllowed({ id: '' }, env), false);
      assert.equal(isAllowed({ id: 'guest_123' }, env), false);
      assert.equal(isAllowed({ id: 'u1', guest: true }, env), false);
      assert.equal(isAllowed({ id: 'u1', is_anonymous: true }, env), false);
    }
  });
  it('ignores the old VIDBEE_ALLOWED_USERS list', () => {
    const env = { NODE_ENV: 'production', VIDBEE_PER_USER: '1', VIDBEE_ALLOWED_USERS: 'u1' };
    assert.equal(isAllowed({ id: 'other' }, env), true);
  });
});

/** Send one real HTTP request to an app and return the status and lower-cased headers. */
const request = (app, method, path, headers) =>
  new Promise((resolve, reject) => {
    const server = http.createServer(app).listen(0, '127.0.0.1', () => {
      const req = http.request({ host: '127.0.0.1', port: server.address().port, method, path, headers }, (res) => {
        res.resume();
        res.on('end', () => server.close(() => resolve({ status: res.statusCode, headers: res.headers })));
      });
      req.on('error', reject);
      req.end();
    });
  });

const withEnv = async (vars, run) => {
  const before = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.entries(vars).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  try { return await run(); } finally {
    Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  }
};
/** POST /api/vidbee/session as `user` and return status, headers and the JSON body. */
const postSession = (user) => new Promise((resolve, reject) => {
  const app = express();
  let authCalls = 0;
  installVidBee(app, { auth: (req, _res, next) => { authCalls += 1; req.user = user; next(); }, cors: cors() });
  const server = http.createServer(app).listen(0, '127.0.0.1', () => {
    http.request({ host: '127.0.0.1', port: server.address().port, method: 'POST', path: '/api/vidbee/session' }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => server.close(() => resolve({ status: res.statusCode, headers: res.headers, body: body ? JSON.parse(body) : null, authCalls })));
    }).on('error', reject).end();
  });
});

describe('vidbee session is free for signed-in users', () => {
  it('opens a session for a signed-in user who has not bought anything', async () => {
    await withEnv({ NODE_ENV: 'production', VIDBEE_PER_USER: '1', VIDBEE_DISABLED: undefined }, async () => {
      const res = await postSession({ id: 'u1', paid: false });
      assert.equal(res.status, 200);
      assert.match(String(res.headers['set-cookie']), /^vidbee_session=/);
    });
  });
  it('refuses a guest with a plain 403: no cookie, no upgrade offer, no mention of buying', async () => {
    await withEnv({ NODE_ENV: 'production', VIDBEE_PER_USER: '1', VIDBEE_DISABLED: undefined }, async () => {
      const res = await postSession({ id: 'guest_abc' });
      assert.equal(res.status, 403);
      assert.equal(res.headers['set-cookie'], undefined);
      assert.equal(res.body.upgrade, undefined);
      assert.doesNotMatch(res.body.error, /full access|buy|upgrade/i);
    });
  });
  it('refuses every new session with 503 when VIDBEE_DISABLED=1, before checking the sign-in', async () => {
    await withEnv({ NODE_ENV: 'production', VIDBEE_PER_USER: '1', VIDBEE_DISABLED: '1' }, async () => {
      const res = await postSession({ id: 'u1' });
      assert.equal(res.status, 503);
      assert.equal(res.headers['x-smartvid-disabled'], '1');
      assert.equal(res.headers['set-cookie'], undefined);
      assert.equal(res.authCalls, 0);
    });
  });
});

const preflight = { Origin: 'https://app.example.com', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization' };

describe('vidbee gate CORS order', () => {
  const auth = (req, res, next) => next();

  it('answers the session preflight with credentialed CORS (cookie can be set cross-origin)', async () => {
    const app = express();
    installVidBee(app, { auth, cors: cors() });
    const { status, headers } = await request(app, 'OPTIONS', '/api/vidbee/session', preflight);
    assert.equal(status, 204);
    assert.equal(headers['access-control-allow-origin'], 'https://app.example.com');
    assert.equal(headers['access-control-allow-credentials'], 'true');
  });

  it('lets a page on another origin read X-SmartVid-Disabled on the switched-off 503', async () => {
    await withEnv({ VIDBEE_DISABLED: '1' }, async () => {
      const app = express();
      installVidBee(app, { auth, cors: cors() });
      const { status, headers } = await request(app, 'POST', '/api/vidbee/session', { Origin: 'https://app.example.com', Authorization: 'Bearer t' });
      assert.equal(status, 503);
      assert.equal(headers['x-smartvid-disabled'], '1');
      assert.equal(headers['access-control-allow-origin'], 'https://app.example.com');
      assert.match(String(headers['access-control-expose-headers']), /X-SmartVid-Disabled/i);
    });
  });

  it('leaves the rest of the app on the global CORS handler', async () => {
    const app = express();
    installVidBee(app, { auth, cors: cors() });
    app.get('/other', (req, res) => res.json({ ok: true }));
    const { headers } = await request(app, 'GET', '/other', { Origin: 'https://app.example.com' });
    assert.equal(headers['access-control-allow-origin'], '*');
    assert.equal(headers['access-control-allow-credentials'], undefined);
  });

  it('the old order (global cors first) would block it: no credentials header', async () => {
    const app = express();
    app.use(cors());
    // what the code did before installVidBee existed
    const { createVidBeeRouters } = await import('./vidbeeProxy.js');
    app.use('/api/vidbee', createVidBeeRouters({ auth }).session);
    const { headers } = await request(app, 'OPTIONS', '/api/vidbee/session', preflight);
    assert.equal(headers['access-control-allow-credentials'], undefined);
    assert.equal(headers['access-control-allow-origin'], '*');
  });
});

describe('vidbee proxy cross-site protection', () => {
  const req = (method, headers) => ({ method, headers });
  it('blocks a cross-site POST', () => {
    assert.equal(isSameOriginMutation(req('POST', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example', host: 'api.example.com' })), false);
    assert.equal(isSameOriginMutation(req('POST', { origin: 'https://evil.example', host: 'api.example.com' })), false);
    assert.equal(isSameOriginMutation(req('POST', { origin: 'null', host: 'api.example.com' })), false);
  });
  it('allows VidBee\'s own pages and reads', () => {
    assert.equal(isSameOriginMutation(req('POST', { 'sec-fetch-site': 'same-origin', host: 'api.example.com' })), true);
    assert.equal(isSameOriginMutation(req('POST', { origin: 'https://api.example.com', host: 'api.example.com' })), true);
    assert.equal(isSameOriginMutation(req('POST', { origin: 'https://api.example.com', 'x-forwarded-host': 'api.example.com', host: 'internal:3000' })), true);
    assert.equal(isSameOriginMutation(req('GET', { 'sec-fetch-site': 'cross-site' })), true);
  });
});

describe('vidbee gate error responses', () => {
  const auth = (req, res, next) => next();
  it('shows the iframe a reconnect page when the session cookie is missing or expired', async () => {
    const app = express();
    installVidBee(app, { auth, cors: cors() });
    const page = await request(app, 'GET', '/vidbee/', { 'Sec-Fetch-Dest': 'iframe', Accept: 'text/html' });
    assert.equal(page.status, 401);
    assert.match(page.headers['content-type'], /text\/html/);
    const api = await request(app, 'GET', '/vidbee/api/tasks', { 'Sec-Fetch-Dest': 'empty', Accept: 'application/json' });
    assert.equal(api.status, 401);
    assert.match(api.headers['content-type'], /text\/plain/);
  });
  it('flags API calls (not the page) for reconnect when the session is gone', async () => {
    const app = express();
    installVidBee(app, { auth, cors: cors() });
    const api = await request(app, 'POST', '/vidbee/ipc/invoke', { 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Site': 'same-origin' });
    assert.equal(api.status, 401);
    assert.equal(api.headers['x-smartvid-reconnect'], '1');
    const page = await request(app, 'GET', '/vidbee/', { 'Sec-Fetch-Dest': 'iframe' });
    assert.equal(page.headers['x-smartvid-reconnect'], undefined);
  });
  it('flags API calls for reconnect when the VidBee service is down (502), but not blocked cross-site calls', async () => {
    const prevUrl = process.env.VIDBEE_WEB_URL;
    const prevEnv = process.env.NODE_ENV;
    // a port nothing listens on
    const closed = await new Promise((resolve) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
    process.env.VIDBEE_WEB_URL = `http://127.0.0.1:${closed}`;
    process.env.NODE_ENV = 'development';
    try {
      const app = express();
      installVidBee(app, { auth: (req, res, next) => { req.user = { id: 'u1' }; next(); }, cors: cors() });
      const session = await request(app, 'POST', '/api/vidbee/session', {});
      assert.equal(session.status, 200);
      const cookie = String(session.headers['set-cookie']).split(';')[0];
      const api = await request(app, 'GET', '/vidbee/api/tasks', { Cookie: cookie, 'Sec-Fetch-Dest': 'empty' });
      assert.equal(api.status, 502);
      assert.equal(api.headers['x-smartvid-reconnect'], '1');
      const page = await request(app, 'GET', '/vidbee/', { Cookie: cookie, 'Sec-Fetch-Dest': 'iframe' });
      assert.equal(page.status, 502);
      assert.match(page.headers['content-type'], /text\/html/);
      assert.equal(page.headers['x-smartvid-reconnect'], undefined);
      const blocked = await request(app, 'POST', '/vidbee/ipc/invoke', { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' });
      assert.equal(blocked.status, 403);
      assert.equal(blocked.headers['x-smartvid-reconnect'], undefined);
    } finally {
      if (prevUrl === undefined) delete process.env.VIDBEE_WEB_URL; else process.env.VIDBEE_WEB_URL = prevUrl;
      if (prevEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prevEnv;
    }
  });
  it('escapes the page text and only adds the button when asked', async () => {
    const { errorPage } = await import('./vidbeeProxy.js');
    const html = errorPage('<x>', 'a & b');
    assert.match(html, /&lt;x&gt;/);
    assert.match(html, /a &amp; b/);
    assert.doesNotMatch(html, /Reconnect<\/button>/);
    // The reconnect message goes only to the embedding app's origin; without one there is no button.
    const withOrigin = errorPage('t', 'd', { reconnect: true, parentOrigin: 'https://smartvid.app' });
    assert.match(withOrigin, /smartviddownloader:reconnect/);
    assert.match(withOrigin, /data-origin="https:\/\/smartvid\.app"/);
    assert.doesNotMatch(withOrigin, /'\*'/);
    assert.doesNotMatch(errorPage('t', 'd', { reconnect: true }), /Reconnect<\/button>/);
  });
  it('accepts only a plain http(s) origin as ?parent=', async () => {
    const { parentOriginOf } = await import('./vidbeeProxy.js');
    const q = (parent) => ({ query: { parent } });
    assert.equal(parentOriginOf(q('https://smartvid.app')), 'https://smartvid.app');
    assert.equal(parentOriginOf(q('http://localhost:3100')), 'http://localhost:3100');
    assert.equal(parentOriginOf(q('https://smartvid.app/path')), null);
    assert.equal(parentOriginOf(q('javascript:alert(1)')), null);
    assert.equal(parentOriginOf(q('*')), null);
    assert.equal(parentOriginOf({ query: {} }), null);
  });
});

describe('vidbee proxy upstream secret', () => {
  it('sends the shared secret upstream, drops a visitor-supplied one, and keeps blocking users without a session', async () => {
    const seen = [];
    const upstream = http.createServer((req, res) => { seen.push(req.headers); res.end('ok'); });
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    process.env.VIDBEE_WEB_URL = `http://127.0.0.1:${upstream.address().port}`;
    process.env.VIDBEE_GATE_TOKEN = 'gate-secret-xyz';
    process.env.VIDBEE_PER_USER = '1';
    try {
      const app = express();
      installVidBee(app, { auth: (req, _res, next) => { req.user = { id: 'u1', paid: true }; next(); }, cors: cors() });
      const get = (path, headers) => new Promise((resolve, reject) => {
        const server = http.createServer(app).listen(0, '127.0.0.1', () => {
          http.request({ host: '127.0.0.1', port: server.address().port, method: path === '/api/vidbee/session' ? 'POST' : 'GET', path, headers }, (res) => {
            res.resume(); res.on('end', () => server.close(() => resolve(res)));
          }).on('error', reject).end();
        });
      });
      const noSession = await get('/vidbee/', {});
      assert.equal(noSession.statusCode, 401);
      assert.equal(seen.length, 0);
      const session = await get('/api/vidbee/session', {});
      const cookie = String(session.headers['set-cookie']).split(';')[0];
      const ok = await get('/vidbee/transcripts', { cookie, 'x-vidbee-gate': 'attacker-value' });
      assert.equal(ok.statusCode, 200);
      assert.equal(seen[0]['x-vidbee-gate'], 'gate-secret-xyz');
      assert.equal(seen[0].cookie, undefined);
    } finally {
      upstream.close();
      delete process.env.VIDBEE_GATE_TOKEN;
      delete process.env.VIDBEE_WEB_URL;
      delete process.env.VIDBEE_PER_USER;
    }
  });
});

describe('vidbee proxy configuration', () => {
  it('refuses to guess the upstream address in production', async () => {
    const before = { env: process.env.NODE_ENV, url: process.env.VIDBEE_WEB_URL };
    process.env.NODE_ENV = 'production';
    delete process.env.VIDBEE_WEB_URL;
    try {
      const app = express();
      installVidBee(app, { auth: (req, _res, next) => { req.user = { id: 'u1', paid: true }; next(); }, cors: cors() });
      const call = (path, headers, method = 'GET') => new Promise((resolve, reject) => {
        const server = http.createServer(app).listen(0, '127.0.0.1', () => {
          http.request({ host: '127.0.0.1', port: server.address().port, method, path, headers }, (res) => { res.resume(); res.on('end', () => server.close(() => resolve(res))); }).on('error', reject).end();
        });
      });
      process.env.VIDBEE_PER_USER = '1';
      const session = await call('/api/vidbee/session', {}, 'POST');
      const cookie = String(session.headers['set-cookie']).split(';')[0];
      const res = await call('/vidbee/', { cookie });
      assert.equal(res.statusCode, 503);
    } finally {
      process.env.NODE_ENV = before.env;
      if (before.url) process.env.VIDBEE_WEB_URL = before.url;
      delete process.env.VIDBEE_PER_USER;
    }
  });
});

describe('vidbee per-user library id', () => {
  const env = { VIDBEE_GATE_TOKEN: 'k' };
  it('is a stable opaque 32-hex id that differs per user and hides the account id', () => {
    assert.match(userKey('u1', env), /^[a-f0-9]{32}$/);
    assert.equal(userKey('u1', env), userKey('u1', env));
    assert.notEqual(userKey('u1', env), userKey('u2', env));
    assert.ok(!userKey('u1', env).includes('u1'));
  });
  it('tells the web edition who is asking, ignoring a header the visitor made up', async () => {
    const seen = [];
    const upstream = http.createServer((req, res) => { seen.push(req.headers); res.end('ok'); });
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    process.env.VIDBEE_WEB_URL = `http://127.0.0.1:${upstream.address().port}`;
    process.env.VIDBEE_GATE_TOKEN = 'k';
    process.env.VIDBEE_PER_USER = '1'; // signed-in users, and only in per-user mode
    try {
      const callAs = async (id, extra) => {
        const app = express();
        installVidBee(app, { auth: (req, _res, next) => { req.user = { id, paid: true }; next(); }, cors: cors() });
        const send = (path, headers) => new Promise((resolve, reject) => {
          const server = http.createServer(app).listen(0, '127.0.0.1', () => {
            http.request({ host: '127.0.0.1', port: server.address().port, method: path.includes('session') ? 'POST' : 'GET', path, headers }, (res) => {
              res.resume(); res.on('end', () => server.close(() => resolve(res)));
            }).on('error', reject).end();
          });
        });
        const session = await send('/api/vidbee/session', {});
        await send('/vidbee/', { cookie: String(session.headers['set-cookie']).split(';')[0], ...extra });
      };
      await callAs('alice', { 'x-smartvid-user': 'f'.repeat(32) });
      await callAs('bob', {});
      assert.equal(seen[0]['x-smartvid-user'], userKey('alice', process.env));
      assert.equal(seen[1]['x-smartvid-user'], userKey('bob', process.env));
      assert.notEqual(seen[0]['x-smartvid-user'], seen[1]['x-smartvid-user']);
    } finally {
      upstream.close();
      delete process.env.VIDBEE_GATE_TOKEN;
      delete process.env.VIDBEE_PER_USER;
      delete process.env.VIDBEE_WEB_URL;
    }
  });
});

describe('vidbee session cookies from before the versioned cookie', () => {
  it('refuses a cookie signed the old way (without the version), even with the same secret', async () => {
    const crypto = await import('node:crypto');
    const upstream = http.createServer((_req, res) => res.end('ok'));
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    process.env.VIDBEE_SESSION_SECRET = 'same-secret-before-and-after';
    process.env.VIDBEE_WEB_URL = `http://127.0.0.1:${upstream.address().port}`;
    process.env.VIDBEE_PER_USER = '1';
    try {
      // A fresh module instance, so it reads the secret set above.
      const { installVidBee: install } = await import('./vidbeeProxy.js?old-cookie');
      const app = express();
      install(app, { auth: (req, _res, next) => { req.user = { id: 'u1', paid: true }; next(); }, cors: cors() });
      const body = `${Buffer.from('u1').toString('base64url')}.${Date.now() + 3600 * 1000}`;
      const oldSig = crypto.createHmac('sha256', 'same-secret-before-and-after').update(body).digest('hex');
      const old = await request(app, 'GET', '/vidbee/', { Cookie: `vidbee_session=${body}.${oldSig}` });
      assert.equal(old.status, 401);
      const session = await request(app, 'POST', '/api/vidbee/session', {});
      const cookie = String(session.headers['set-cookie']).split(';')[0];
      const fresh = await request(app, 'GET', '/vidbee/', { Cookie: cookie });
      assert.equal(fresh.status, 200);
    } finally {
      upstream.close();
      delete process.env.VIDBEE_SESSION_SECRET;
      delete process.env.VIDBEE_WEB_URL;
      delete process.env.VIDBEE_PER_USER;
    }
  });
});

describe('vidbee idle event streams', () => {
  /** An upstream that sends `chunks` (strings, or ms numbers to wait) on an SSE response, then stays open. */
  const sseUpstream = (chunks) => http.createServer(async (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const c of chunks) {
      if (typeof c === 'number') await new Promise((r) => setTimeout(r, c));
      else if (!res.writableEnded) res.write(c);
    }
  });
  const readStream = async (upstreamChunks, idleSeconds) => {
    const upstream = sseUpstream(upstreamChunks);
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    let upstreamClosed = false;
    upstream.on('connection', (s) => s.on('close', () => { upstreamClosed = true; }));
    return withEnv({ VIDBEE_WEB_URL: `http://127.0.0.1:${upstream.address().port}`, NODE_ENV: 'development', VIDBEE_SSE_IDLE_SECONDS: String(idleSeconds) }, async () => {
      const app = express();
      installVidBee(app, { auth: (req, _res, next) => { req.user = { id: 'u1' }; next(); }, cors: cors() });
      const server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const port = server.address().port;
      try {
        const session = await new Promise((resolve, reject) => http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/vidbee/session' }, (res) => { res.resume(); res.on('end', () => resolve(res)); }).on('error', reject).end());
        const cookie = String(session.headers['set-cookie']).split(';')[0];
        const started = Date.now();
        const body = await new Promise((resolve, reject) => {
          const req = http.request({ host: '127.0.0.1', port, path: '/vidbee/events', headers: { cookie } }, (res) => {
            let text = '';
            res.on('data', (c) => { text += c; });
            res.on('end', () => resolve(text));
          });
          req.on('error', reject);
          req.setTimeout(5000, () => { req.destroy(); resolve('TIMEOUT'); });
          req.end();
        });
        await new Promise((r) => setTimeout(r, 50));
        return { body, elapsed: Date.now() - started, upstreamClosed };
      } finally {
        server.closeAllConnections?.();
        server.close();
        upstream.closeAllConnections?.();
        upstream.close();
      }
    });
  };

  it('closes a stream that only sends heartbeats, tells the browser not to reconnect by itself, and frees the downloader', async () => {
    const { body, upstreamClosed } = await readStream(['event: connected\ndata: {}\n\n', 50, ': heartbeat\n\n', 50, ': heart', 20, 'beat\n\n', 50, ': heartbeat\n\n'], 0.3);
    assert.notEqual(body, 'TIMEOUT');
    assert.match(body, /event: connected/);
    assert.match(body, /retry: 86400000\nevent: smartvid-idle/);
    assert.equal(upstreamClosed, true);
  });

  it('keeps a stream open while real events keep coming (a running download)', async () => {
    const progress = 'event: task-updated\ndata: {"p":1}\n\n';
    const { body, elapsed } = await readStream([progress, 200, progress, 200, progress, 200, progress], 0.35);
    // 4 events 200 ms apart: the stream outlives the 350 ms idle limit, then closes 350 ms after the last one.
    assert.equal((body.match(/task-updated/g) || []).length, 4);
    assert.ok(elapsed >= 900, `closed too early (${elapsed} ms)`);
    assert.match(body, /smartvid-idle/);
  });

  it('defaults to 10 minutes', async () => {
    const { streamIdleMs } = await import('./vidbeeProxy.js');
    assert.equal(streamIdleMs({}), 600000);
    assert.equal(streamIdleMs({ VIDBEE_SSE_IDLE_SECONDS: '60' }), 60000);
  });
});
