import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { createGate } from './gate.mjs';
import { BusyError } from './pool.mjs';
import { signSession, signToken, userKey } from './token.mjs';

const SECRET = 'x'.repeat(40);
const HOST = 'editor.test';
const ORIGIN = `https://${HOST}`;
const SITES = ['https://smartvid.test', 'https://go.smartvid.test'];
const CSP = `frame-ancestors ${SITES.join(' ')}`;
const COOP = 'same-origin';
const BUSY = 'The editor is busy, try again in a few minutes';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

/** A gate in front of a fake editor. `editor(req, res)` answers; by default it echoes what it was sent. */
async function setup(t, { editor, acquire, upstreamPort, now, unreadBodyMs, quota, used = () => 0, free = 2 * 1024 ** 3,
  known = () => true, limitOptions } = {}) {
  const seen = [];
  const upstream = createServer((req, res) => {
    const record = { method: req.method, url: req.url, headers: req.headers, body: '', aborted: false };
    seen.push(record);
    req.on('aborted', () => { record.aborted = true; });
    req.on('error', () => {});
    if (editor) return editor(req, res, record);
    req.setEncoding('utf8').on('data', (chunk) => { record.body += chunk; });
    req.on('end', () => res.writeHead(200, { 'Content-Type': 'text/plain' }).end(`got ${record.body}`));
  });
  const port = upstreamPort ?? await listen(upstream);
  const pool = {
    acquired: [], held: 0, released: 0, stopped: [], exits: new Map(),
    down(key) { return new Promise((resolve) => this.exits.set(key, resolve)); },
    release(key) { this.stopped.push(key); },
    async acquire(sub) {
      this.acquired.push(sub);
      if (acquire) await acquire(sub);
      return { port, secret: 'editor-secret', key: userKey(sub) };
    },
    hold() {
      this.held += 1;
      return () => { this.released += 1; };
    },
  };
  const users = { has: known, usedBytes: used, freeBytes: () => free };
  const gate = createGate({ secret: SECRET, publicOrigin: ORIGIN, siteOrigins: SITES, pool, users, quota, limitOptions, now,
    unreadBodyMs });
  const gatePort = await listen(gate);
  t.after(() => {
    for (const server of [gate, upstream]) { server.close(); server.closeAllConnections(); }
  });
  return { gate, port: gatePort, pool, seen };
}

/** `user` adds that user's session cookie. */
function send(port, path, { method = 'GET', headers = {}, body, user } = {}) {
  const all = { host: HOST, ...headers };
  for (const name of Object.keys(all)) if (all[name] === undefined) delete all[name];
  if (user) all.cookie = [`__Host-sc_session=${signSession(user, SECRET, ORIGIN)}`, headers.cookie].filter(Boolean).join('; ');
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: all, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}

const write = (user, extra = {}) => ({ user, method: 'POST', body: 'data', headers: { origin: ORIGIN, 'x-sc-user': userKey(user), ...extra } });
/** Signs in the way the gate's own page does. */
const signIn = (port, token, headers = {}) => send(port, '/_gate/exchange', { method: 'POST', body: token, headers: { origin: ORIGIN, ...headers } });
const cookiesOf = (reply) => reply.headers['set-cookie'] ?? [];

async function until(check) {
  for (let i = 0; i < 200; i += 1) {
    if (check()) return;
    await sleep(10);
  }
  assert.fail('condition not met in time');
}

test('/health is 200, skips the Host check and never touches the pool', async (t) => {
  const { port, pool } = await setup(t);
  const reply = await send(port, '/health', { headers: { host: 'internal:8080' } });
  assert.equal(reply.status, 200);
  assert.equal(reply.headers['content-security-policy'], CSP);
  assert.equal(pool.acquired.length, 0);
});

test('any other path without a session is 401 and never reaches the pool', async (t) => {
  const { port, pool, seen } = await setup(t);
  const expired = signSession('alice', SECRET, ORIGIN, Date.now() - 13 * 3600 * 1000);
  const cookies = [undefined, '__Host-sc_session=nonsense', '__Host-sc_session=%E0%A4%A', `__Host-sc_session=${expired}`,
    `__Host-sc_session=${signSession('alice', 'y'.repeat(40), ORIGIN)}`, `__Host-sc_session=${signToken('alice', SECRET, ORIGIN)}`, ';;;=;"', '__Host-sc_session'];
  for (const cookie of cookies) {
    for (const path of ['/', '/media/a.mp4', '/health/x', '/export/job']) {
      const reply = await send(port, path, { headers: cookie ? { cookie } : {} });
      assert.equal(reply.status, 401, `${cookie} ${path}`);
      assert.equal(reply.body, 'Reopen SmartCut to keep editing');
      assert.equal(reply.headers['x-sc-gate'], 'reopen');
      assert.equal(reply.headers['content-security-policy'], CSP);
    }
  }
  assert.equal(pool.acquired.length, 0);
  assert.equal(seen.length, 0);
});

test('a wrong Host is 421', async (t) => {
  const { port, pool } = await setup(t);
  for (const host of ['evil.test', 'editor.test.evil.test', 'x.app.beam.cloud', '127.0.0.1']) {
    const reply = await send(port, '/', { user: 'alice', headers: { host } });
    assert.equal(reply.status, 421, host);
    assert.equal(reply.headers['content-security-policy'], CSP);
  }
  assert.equal(pool.acquired.length, 0);
});

test('the sign-in page says nothing of a token, and runs only its own script in a frame of the sites', async (t) => {
  const { port, pool } = await setup(t);
  const reply = await send(port, '/_gate/exchange');
  assert.equal(reply.status, 200);
  assert.match(reply.headers['content-type'], /^text\/html/);
  assert.equal(reply.headers['cache-control'], 'no-store');
  assert.equal(reply.headers['referrer-policy'], 'no-referrer');
  const policy = reply.headers['content-security-policy'].split('; ');
  assert.equal(policy[0], "default-src 'none'");
  assert.equal(policy.at(-1), CSP);
  const script = /<script>([\s\S]*)<\/script>/.exec(reply.body)[1];
  assert.ok(policy.includes(`script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'`));
  // An address with a token in it, as it once was, signs nobody in and does not use the token up.
  const token = signToken('alice', SECRET, ORIGIN);
  const old = await send(port, `/_gate/exchange?token=${token}`, { headers: { origin: ORIGIN } });
  assert.deepEqual([old.status, old.body, cookiesOf(old)], [200, reply.body, []]);
  assert.equal((await send(port, `/_gate/exchange?token=${token}`, { method: 'POST', headers: { origin: ORIGIN } })).status, 401);
  assert.equal((await signIn(port, token)).status, 204);
  assert.equal(pool.acquired.length, 0);
});

test('exchange sets the session, and a token works once', async (t) => {
  const { port, pool } = await setup(t);
  const token = signToken('alice', SECRET, ORIGIN);
  const reply = await signIn(port, token);
  assert.equal(reply.status, 204);
  assert.equal(reply.headers['cache-control'], 'no-store');
  const session = cookiesOf(reply).find((c) => c.startsWith('__Host-sc_session='));
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned', 'Path=/', 'Max-Age=43200']) {
    assert.ok(session.split('; ').includes(flag), flag);
  }
  const forwarded = await send(port, '/x', { headers: { cookie: session.split(';')[0] } });
  assert.equal(forwarded.status, 200);
  assert.deepEqual(pool.acquired, ['alice']);
  const again = await signIn(port, token);
  assert.equal(again.status, 401);
  assert.equal(cookiesOf(again).length, 0);
});

test('only the gate\'s own page may sign in: any other origin, or none, is refused and the token stays unused', async (t) => {
  const { port } = await setup(t);
  const token = signToken('alice', SECRET, ORIGIN);
  for (const headers of [
    { origin: 'https://evil.test' }, { origin: SITES[0] }, { origin: 'null' }, { origin: undefined }, { origin: `${ORIGIN}.evil.test` },
    { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'none' },
  ]) {
    const reply = await signIn(port, token, headers);
    assert.equal(reply.status, 403, JSON.stringify(headers));
    assert.deepEqual(cookiesOf(reply), []);
  }
  assert.equal((await signIn(port, token, { 'sec-fetch-site': 'same-origin' })).status, 204);
});

test('a used token stays used until it expires', async (t) => {
  let skew = 0;
  const { port } = await setup(t, { now: () => Date.now() + skew });
  // Signed with the gate's clock 25 s behind: it expires 85 s from the gate's first look, past any fixed 60 s memory.
  const token = signToken('alice', SECRET, ORIGIN, Date.now() + 25_000);
  assert.equal((await signIn(port, token)).status, 204);
  skew = 75_000;
  assert.equal((await signIn(port, signToken('bob', SECRET, ORIGIN, Date.now() + skew))).status, 204);
  assert.equal((await signIn(port, token)).status, 401);
});

test('exchange refuses bad tokens and other methods without using up the token', async (t) => {
  const { port, pool } = await setup(t, { unreadBodyMs: 50 });
  const token = signToken('alice', SECRET, ORIGIN);
  for (const bad of ['', 'a.b', '%E0%A4%A', signToken('alice', SECRET, ORIGIN, Date.now() - 120_000), signSession('alice', SECRET, ORIGIN),
    `${token}${' '.repeat(5000)}`]) {
    assert.equal((await signIn(port, bad)).status, 401, bad);
  }
  // A body that never ends.
  const socket = connect(port, '127.0.0.1');
  socket.write(`POST /_gate/exchange HTTP/1.1\r\nHost: ${HOST}\r\nOrigin: ${ORIGIN}\r\nContent-Length: 1000\r\n\r\nabc`);
  const [answer] = await once(socket, 'data');
  assert.match(String(answer), /^HTTP\/1\.1 401 /);
  socket.destroy();
  for (const method of ['HEAD', 'PUT', 'DELETE']) assert.equal((await send(port, '/_gate/exchange', { method })).status, 405);
  assert.equal((await signIn(port, token)).status, 204);
  assert.equal((await send(port, '/_gate/other', { user: 'alice' })).status, 404);
  assert.equal(pool.acquired.length, 0);
});

test('exchange clears the browser unless the last user was this one', async (t) => {
  const { port } = await setup(t);
  const exchange = (cookie) => signIn(port, signToken('alice', SECRET, ORIGIN), cookie ? { cookie } : {});
  const fresh = await exchange();
  assert.equal(fresh.headers['clear-site-data'], '"cache", "storage"');
  const last = cookiesOf(fresh).find((c) => c.startsWith('__Host-sc_last='));
  assert.ok(last.startsWith(`__Host-sc_last=${userKey('alice')};`));
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned']) assert.ok(last.split('; ').includes(flag), flag);
  assert.equal((await exchange(`__Host-sc_last=${userKey('alice')}`)).headers['clear-site-data'], undefined);
  assert.equal((await exchange(`__Host-sc_last=${userKey('bob')}`)).headers['clear-site-data'], '"cache", "storage"');
});

test('forwarded requests carry only the gate\'s editor secret and no cookies', async (t) => {
  const { port, seen } = await setup(t);
  const reply = await send(port, '/api/x?a=1', write('alice', { 'x-sc-editor': 'forged', 'accept-encoding': 'gzip, br',
    cookie: '__Host-sc_last=abc; other=1', connection: 'x-gone', 'x-gone': '1' }));
  assert.equal(reply.body, 'got data');
  const [got] = seen;
  assert.equal(got.url, '/api/x?a=1');
  assert.equal(got.method, 'POST');
  assert.equal(got.headers['x-sc-editor'], 'editor-secret');
  assert.equal(got.headers.cookie, undefined);
  assert.equal(got.headers['accept-encoding'], undefined);
  assert.equal(got.headers['x-sc-user'], undefined);
  assert.equal(got.headers['x-gone'], undefined);
  assert.equal(got.headers.host, HOST);
  assert.equal(got.headers.origin, ORIGIN);
});

test('a request body without a length arrives framed, whatever the method', async (t) => {
  const { port, seen } = await setup(t);
  for (const method of ['POST', 'DELETE']) {
    const reply = await send(port, '/x', { ...write('alice', { 'transfer-encoding': 'chunked' }), method, body: 'GET /smuggled' });
    assert.equal(reply.body, 'got GET /smuggled', method);
  }
  assert.equal(seen.length, 2);
});

test('writes need the same origin and the tab\'s user', async (t) => {
  const { port, pool, seen } = await setup(t);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    for (const origin of [undefined, 'null', SITES[0], 'http://editor.test', 'https://evil.test']) {
      const headers = { 'x-sc-user': userKey('alice'), ...(origin ? { origin } : {}) };
      assert.equal((await send(port, '/x', { user: 'alice', method, headers })).status, 403, `${method} ${origin}`);
    }
    for (const stamp of [undefined, userKey('bob'), '']) {
      const headers = { origin: ORIGIN, ...(stamp === undefined ? {} : { 'x-sc-user': stamp }) };
      const reply = await send(port, '/x', { user: 'alice', method, headers });
      assert.equal(reply.status, 409, `${method} ${stamp}`);
      assert.equal(reply.headers['x-sc-gate'], 'reload');
    }
  }
  assert.equal(pool.acquired.length, 0);
  assert.equal(seen.length, 0);
  assert.equal((await send(port, '/x', { user: 'alice', method: 'HEAD' })).status, 200);
});

test('HTML gets the shim with the user key; the editor cannot weaken the gate', async (t) => {
  const { port, seen } = await setup(t, {
    editor: (req, res) => res.writeHead(req.url === '/missing' ? 404 : 200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': '40',
      'Cache-Control': 'max-age=999999',
      ETag: '"v1"',
      'Content-Security-Policy': 'sandbox',
      'Clear-Site-Data': '"cookies"',
      'X-Frame-Options': 'DENY',
      'Set-Cookie': ['__Host-sc_session=evil', '__Host-sc_last=evil', 'a=b'],
      'Access-Control-Allow-Origin': '*',
      'Service-Worker-Allowed': '/',
      'x-sc-gate': 'reload',
      'Cross-Origin-Opener-Policy': 'same-origin',
    }).end('<!doctype html><head><title>T</title>   '),
  });
  for (const path of ['/', '/missing']) {
    const reply = await send(port, path, { user: 'alice', headers: { 'if-none-match': '"v1"', range: 'bytes=0-3' } });
    assert.match(reply.body, /^<!doctype html><head><script>/);
    assert.ok(reply.body.includes(userKey('alice')));
    assert.ok(reply.body.includes(SITES[1]));
    assert.ok(reply.body.trimEnd().endsWith('</script><title>T</title>'));
    assert.equal(Number(reply.headers['content-length']), Buffer.byteLength(reply.body));
    assert.equal(reply.headers['content-security-policy'], `sandbox, ${CSP}`);
    assert.equal(reply.headers['cache-control'], 'private, no-store');
    assert.equal(reply.headers['cross-origin-opener-policy'], 'same-origin');
    for (const name of ['clear-site-data', 'x-frame-options', 'set-cookie', 'access-control-allow-origin',
      'service-worker-allowed', 'x-sc-gate', 'etag']) assert.equal(reply.headers[name], undefined, name);
  }
  assert.equal(seen[0].headers['if-none-match'], undefined);
  const head = await send(port, '/', { user: 'alice', method: 'HEAD' });
  assert.equal(head.headers['content-length'], undefined);
});

test('the script put in the page runs and stamps writes with the user', async (t) => {
  const { port } = await setup(t, {
    editor: (req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>no head tag</title>'),
  });
  const reply = await send(port, '/', { user: 'alice' });
  const [, script] = /^<!doctype html><script>([\s\S]*)<\/script><title>/.exec(reply.body);
  let sent;
  const window = {
    location: { href: `${ORIGIN}/`, origin: ORIGIN }, document: {}, URL, Headers, Date,
    addEventListener() {},
    fetch: async (_input, init) => { sent = init.headers; return new Response(''); },
    XMLHttpRequest: class { open() {} send() {} },
  };
  window.parent = window;
  new Function('window', script)(window);
  await window.fetch('/x', { method: 'POST' });
  assert.equal(sent.get('x-sc-user'), userKey('alice'));
});

test('compressed or oversized HTML is refused rather than served without the shim', async (t) => {
  const { port } = await setup(t, {
    editor: (req, res) => {
      if (req.url === '/big') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('x'.repeat(1.5 * 1024 * 1024));
      return res.writeHead(200, { 'Content-Type': 'TEXT/HTML', 'Content-Encoding': 'gzip' }).end(gzipSync('<head></head>'));
    },
  });
  for (const path of ['/', '/big']) {
    const reply = await send(port, path, { user: 'alice' });
    assert.equal(reply.status, 502, path);
    assert.equal(reply.headers['content-encoding'], undefined);
    assert.equal(reply.headers['content-security-policy'], CSP);
  }
});

test('media is private and never stored; other bytes pass unchanged', async (t) => {
  const { port } = await setup(t, {
    editor: (req, res) => res.writeHead(206, { 'Content-Type': 'video/mp4', 'Cache-Control': 'public, max-age=9', 'Content-Range': 'bytes 0-3/9' }).end('abcd'),
  });
  const media = await send(port, '/media/uploads/a.mp4', { user: 'alice', headers: { range: 'bytes=0-3' } });
  assert.equal(media.status, 206);
  assert.equal(media.body, 'abcd');
  assert.equal(media.headers['content-range'], 'bytes 0-3/9');
  assert.equal(media.headers['cache-control'], 'private, no-store');
  assert.equal(media.headers['content-security-policy'], CSP);
});

test('built files may be kept by this browser only, whatever the editor says', async (t) => {
  const { port } = await setup(t, {
    editor: (req, res) => res.writeHead(req.url.endsWith('gone') ? 404 : 200, { 'Cache-Control': 'public, max-age=31536000' }).end('x'),
  });
  for (const path of ['/assets/a.js', '/fonts/a.woff2', '/models/a.onnx']) {
    assert.equal((await send(port, path, { user: 'alice' })).headers['cache-control'], 'private, max-age=86400', path);
  }
  assert.equal((await send(port, '/assets/gone', { user: 'alice' })).headers['cache-control'], 'private, no-store');
});

test('a service worker is never served', async (t) => {
  const { port, seen } = await setup(t);
  const reply = await send(port, '/sw.js', { user: 'alice', headers: { 'service-worker': 'script' } });
  assert.equal(reply.status, 403);
  assert.equal(seen.length, 0);
});

test('logout from a site expires the session cookie', async (t) => {
  const { port, pool } = await setup(t);
  for (const origin of SITES) {
    const reply = await send(port, '/_gate/logout', { method: 'POST', headers: { origin } });
    assert.equal(reply.status, 204);
    const [cookie] = cookiesOf(reply);
    assert.ok(cookie.startsWith('__Host-sc_session=;'));
    for (const flag of ['Max-Age=0', 'HttpOnly', 'Secure', 'SameSite=None', 'Partitioned', 'Path=/']) {
      assert.ok(cookie.split('; ').includes(flag), flag);
    }
    assert.equal(reply.headers['access-control-allow-origin'], origin);
    assert.equal(reply.headers['access-control-allow-credentials'], 'true');
  }
  for (const headers of [{}, { origin: ORIGIN }, { origin: 'https://evil.test' }, { origin: 'null' }]) {
    const reply = await send(port, '/_gate/logout', { method: 'POST', headers });
    assert.equal(reply.status, 403);
    assert.equal(cookiesOf(reply).length, 0);
  }
  assert.equal((await send(port, '/_gate/logout', { headers: { origin: SITES[0] } })).status, 405);
  assert.equal(pool.acquired.length, 0);
});

test('a full pool gives 503 with the busy copy', async (t) => {
  const { port } = await setup(t, { acquire: () => { throw new BusyError(); } });
  const reply = await send(port, '/', { user: 'alice' });
  assert.equal(reply.status, 503);
  assert.equal(reply.body, BUSY);
  assert.equal(reply.headers['content-security-policy'], CSP);
});

test('errors say nothing about the inside and do not stop the gate', async (t) => {
  t.mock.method(console, 'error', () => {});
  const broken = await setup(t, { acquire: () => { throw new Error('/secret/path uid 20000'); } });
  const failed = await send(broken.port, '/', { user: 'alice' });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(failed.body, /secret|uid/);

  const closed = createServer();
  const deadPort = await listen(closed);
  closed.close();
  const dead = await setup(t, { upstreamPort: deadPort });
  const reply = await send(dead.port, '/x', write('alice'));
  assert.equal(reply.status, 502);
  assert.doesNotMatch(reply.body, /ECONNREFUSED|127\.0/);
  assert.deepEqual([dead.pool.held, dead.pool.released], [1, 1]);
  assert.equal((await send(dead.port, '/health')).status, 200);

  // Request targets a browser never sends.
  for (const target of ['*', 'http://editor.test/', '//evil.test/']) {
    const socket = connect(dead.port, '127.0.0.1');
    socket.end(`GET ${target} HTTP/1.1\r\nHost: ${HOST}\r\nConnection: close\r\n\r\n`);
    let text = '';
    socket.setEncoding('utf8').on('data', (chunk) => { text += chunk; });
    await once(socket, 'close');
    assert.match(text, /^HTTP\/1\.1 (400|401)/, target);
  }
});

test('the editor is held for as long as a request runs, then released once', async (t) => {
  let finish;
  const { port, pool } = await setup(t, {
    editor: (req, res) => {
      req.resume();
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('one\n');
      finish = () => res.end('two\n');
    },
  });
  const reply = send(port, '/events', { user: 'alice' });
  await until(() => finish);
  assert.deepEqual([pool.held, pool.released], [1, 0]);
  finish();
  assert.equal((await reply).body, 'one\ntwo\n');
  await until(() => pool.released === 1);
  await sleep(30);
  assert.deepEqual([pool.acquired.length, pool.held, pool.released], [1, 1, 1]);
});

test('a client that gives up releases the editor and ends the upstream request', async (t) => {
  const open = [];
  const { port, pool, seen } = await setup(t, {
    editor: (req, res, record) => {
      req.resume();
      res.on('close', () => { record.closed = true; });
      if (req.url === '/stream') res.writeHead(200).write('part');
      open.push(res);
    },
  });
  const cookie = `__Host-sc_session=${signSession('alice', SECRET, ORIGIN)}`;
  for (const [index, path] of ['/upload', '/stream'].entries()) {
    const req = request({ host: '127.0.0.1', port, path, method: 'POST', agent: false,
      headers: { host: HOST, cookie, origin: ORIGIN, 'x-sc-user': userKey('alice'), 'content-length': '1000' } });
    req.on('error', () => {});
    req.write('some');
    await until(() => open.length === index + 1);
    assert.equal(pool.released, index);
    req.destroy();
    await until(() => pool.released === index + 1 && seen[index].closed);
    assert.equal(seen[index].aborted, true);
  }
  await sleep(30);
  assert.deepEqual([pool.held, pool.released], [2, 2]);
});

test('a client that leaves while the editor starts never reaches it', async (t) => {
  let start;
  const { port, pool, seen } = await setup(t, { acquire: () => new Promise((resolve) => { start = resolve; }) });
  const req = request({ host: '127.0.0.1', port, path: '/', agent: false,
    headers: { host: HOST, cookie: `__Host-sc_session=${signSession('alice', SECRET, ORIGIN)}` } });
  req.on('error', () => {});
  req.end();
  await until(() => start);
  req.destroy();
  await sleep(30);
  start();
  await sleep(30);
  assert.deepEqual([pool.held, seen.length], [0, 0]);
});

test('an editor that dies mid-response or mid-upload releases once', async (t) => {
  const { port, pool } = await setup(t, {
    editor: (req, res) => {
      if (req.url === '/upload') return req.once('data', () => req.socket.destroy());
      req.resume();
      res.writeHead(200, { 'Content-Length': '100' });
      res.write('part', () => res.socket.destroy());
    },
  });
  await assert.rejects(send(port, '/x', { user: 'alice' }));
  await until(() => pool.released === 1);
  assert.equal((await send(port, '/upload', { ...write('alice'), body: 'z'.repeat(1_000_000) })).status, 502);
  await until(() => pool.released === 2);
  await sleep(30);
  assert.deepEqual([pool.held, pool.released], [2, 2]);
});

test('an editor that answers before the upload ends is passed on and released', async (t) => {
  const { port, pool } = await setup(t, { editor: (req, res) => { req.resume(); res.writeHead(413).end('too big'); } });
  const reply = await send(port, '/upload', { ...write('alice'), body: 'z'.repeat(1_000_000) });
  assert.equal(reply.status, 413);
  await until(() => pool.released === 1);
});

test('upgrades are refused', async (t) => {
  const { port, pool, seen } = await setup(t);
  const socket = connect(port, '127.0.0.1');
  socket.write(`GET /ws HTTP/1.1\r\nHost: ${HOST}\r\nOrigin: ${ORIGIN}\r\nCookie: __Host-sc_session=${signSession('alice', SECRET, ORIGIN)}\r\n`
    + 'Connection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  let text = '';
  socket.setEncoding('utf8').on('data', (chunk) => { text += chunk; });
  await once(socket, 'close');
  assert.match(text, /^HTTP\/1\.1 403/);
  assert.deepEqual([pool.acquired.length, seen.length], [0, 0]);
});

test('a slow upload is not cut off by the server\'s request timeout', async (t) => {
  const { gate } = await setup(t);
  assert.equal(gate.requestTimeout, 0);
});

test('an editor answering 101 is a failure, not passed on', async (t) => {
  const { port, pool } = await setup(t, {
    editor: (req) => req.socket.write('HTTP/1.1 101 Switching Protocols\r\n\r\n'),
  });
  const reply = await send(port, '/x', { user: 'alice' });
  assert.equal(reply.status, 502);
  await until(() => pool.released === 1);
});

test('reporting headers from an editor are dropped', async (t) => {
  const { port } = await setup(t, {
    editor: (req, res) => res.writeHead(200, { NEL: '{}', 'Report-To': '{}', 'Reporting-Endpoints': 'a="https://evil.test"' }).end(),
  });
  const reply = await send(port, '/x', { user: 'alice' });
  for (const name of ['nel', 'report-to', 'reporting-endpoints']) assert.equal(reply.headers[name], undefined, name);
});

test('more than one last user clears the browser', async (t) => {
  const { port } = await setup(t);
  const mine = `__Host-sc_last=${userKey('alice')}`;
  for (const cookie of [`${mine}; __Host-sc_last=${userKey('bob')}`, `__Host-sc_last=${userKey('bob')}; ${mine}`, `${mine}; ${mine}`]) {
    const reply = await signIn(port, signToken('alice', SECRET, ORIGIN), { cookie });
    assert.equal(reply.headers['clear-site-data'], '"cache", "storage"', cookie);
  }
});

test('sessions naming different users are refused', async (t) => {
  const { port, pool } = await setup(t);
  const of = (user) => `__Host-sc_session=${signSession(user, SECRET, ORIGIN)}`;
  for (const cookie of [`${of('alice')}; ${of('bob')}`, `${of('bob')}; ${of('alice')}`]) {
    const reply = await send(port, '/x', { headers: { cookie } });
    assert.equal(reply.status, 401);
    assert.equal(reply.headers['x-sc-gate'], 'reopen');
  }
  assert.equal(pool.acquired.length, 0);
  assert.equal((await send(port, '/x', { headers: { cookie: `${of('alice')}; ${of('alice')}; __Host-sc_session=junk` } })).status, 200);
});

test('a body still unsent after the answer is not waited for without limit', async (t) => {
  const { port, pool } = await setup(t, {
    unreadBodyMs: 100,
    editor: (req, res) => { req.resume(); res.writeHead(413).end('too big'); },
  });
  for (const [path, status] of [['/upload', 413], ['/health', 200]]) {
    const socket = connect(port, '127.0.0.1');
    socket.on('error', () => {});
    socket.write(`POST ${path} HTTP/1.1\r\nHost: ${HOST}\r\nOrigin: ${ORIGIN}\r\nx-sc-user: ${userKey('alice')}\r\n`
      + `Cookie: __Host-sc_session=${signSession('alice', SECRET, ORIGIN)}\r\nContent-Length: 1000\r\n\r\nsome`);
    let text = '';
    socket.setEncoding('utf8').on('data', (chunk) => { text += chunk; });
    const closed = await Promise.race([once(socket, 'close').then(() => true), sleep(2000, false, { ref: false })]);
    socket.destroy();
    assert.ok(closed, path);
    assert.match(text, new RegExp(`^HTTP/1\\.1 ${status}`), path);
  }
  assert.equal(pool.released, 1);
});

const FULL = /storage is full/;
const BUSY_EXPORT = 'Another export is running, try again in a few minutes';
const errorOf = (reply) => JSON.parse(reply.body).error;

test('an upload that would cross the quota is 413 before an editor is asked', async (t) => {
  const { port, pool, seen } = await setup(t, { quota: 10, used: () => 7 });
  const reply = await send(port, '/upload', write('alice'));
  assert.equal(reply.status, 413);
  assert.match(errorOf(reply), FULL);
  assert.equal(pool.acquired.length, 0);
  assert.equal(seen.length, 0);
});

test('an upload without a length is cut off where it crosses the quota', async (t) => {
  let received = 0;
  const { port, pool, seen } = await setup(t, { quota: 10, editor: (req, res) => {
    req.on('data', (chunk) => { received += chunk.length; });
    req.on('end', () => res.writeHead(200).end('saved'));
  } });
  const reply = await new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: '/upload', method: 'POST', agent: false, headers: { host: HOST,
      origin: ORIGIN, 'x-sc-user': userKey('alice'), cookie: `__Host-sc_session=${signSession('alice', SECRET, ORIGIN)}`,
      'transfer-encoding': 'chunked' } }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => { req.destroy(); resolve({ status: res.statusCode, body }); });
    });
    req.on('error', reject);
    req.write('123456');
    setTimeout(() => req.write('789012'), 30);
  });
  assert.equal(reply.status, 413);
  assert.match(errorOf(reply), FULL);
  await until(() => seen[0].aborted && pool.released === 1);
  assert.ok(received <= 10, `the editor got ${received} bytes`);
});

test('over quota a user can still read, delete and save a project', async (t) => {
  const { port } = await setup(t, { quota: 10, used: () => 50 });
  assert.equal((await send(port, '/media/uploads/a.mp4', { user: 'alice' })).status, 200);
  assert.equal((await send(port, '/upload/multipart?uploadId=1', { ...write('alice'), method: 'DELETE', body: undefined })).status, 200);
  assert.equal((await send(port, '/api/project-store/project-document/write', write('alice'))).status, 200);
  assert.equal((await send(port, '/api/project-store/entry', { ...write('alice'), method: 'PUT' })).status, 200);
  for (const path of ['/upload?x=1', '/api/import-url', '/generate/video', '/export', '/export/job', '/export/stage?name=a.mp4']) {
    assert.equal((await send(port, path, write('alice'))).status, 413, path);
  }
});

test('a new user is refused when the disk is nearly full; an existing one gets in', async (t) => {
  const { port, pool } = await setup(t, { free: 1024 ** 3 - 1, known: (sub) => sub === 'alice' });
  assert.equal((await send(port, '/', { user: 'bob' })).status, 503);
  assert.equal(pool.acquired.length, 0);
  assert.equal((await send(port, '/', { user: 'alice' })).status, 200);
});

/** An editor whose sync exports wait, and whose jobs report `jobs.status`. */
function exporter() {
  const jobs = { status: 'running', code: 200, waiting: [], polls: [] };
  jobs.editor = (req, res) => {
    req.resume();
    if (req.method === 'GET' && req.url.startsWith('/export/job/')) {
      jobs.polls.push({ url: req.url, headers: req.headers });
      res.writeHead(jobs.code, { 'Content-Type': 'application/json' }).end(JSON.stringify({ status: jobs.status }));
    } else if (req.url === '/export/job') {
      res.writeHead(jobs.code, { 'Content-Type': 'application/json' }).end(JSON.stringify({ renderId: 'r 1' }));
    } else jobs.waiting.push(res);
  };
  return jobs;
}

test('while one user\'s export runs, another\'s is 409', async (t) => {
  const jobs = exporter();
  const { port } = await setup(t, { editor: jobs.editor });
  const first = send(port, '/export', write('alice'));
  await until(() => jobs.waiting.length === 1);
  for (const [user, path] of [['bob', '/export'], ['bob', '/export/job'], ['bob', '/render-clip'], ['alice', '/export']]) {
    const reply = await send(port, path, write(user));
    assert.equal(reply.status, 409, `${user} ${path}`);
    assert.equal(errorOf(reply), BUSY_EXPORT);
    assert.equal(reply.headers['x-sc-gate'], undefined);
  }
  jobs.waiting.shift().end('video');
  assert.equal((await first).body, 'video');
  const second = send(port, '/export', write('bob'));
  await until(() => jobs.waiting.length === 1);
  jobs.waiting.shift().end('video');
  assert.equal((await second).status, 200);
});

test('a job keeps the slot until the editor reports it done', async (t) => {
  const jobs = exporter();
  const { port, pool } = await setup(t, { editor: jobs.editor, limitOptions: { pollMs: 10 } });
  const started = await send(port, '/export/job', write('alice'));
  assert.deepEqual(JSON.parse(started.body), { renderId: 'r 1' });
  await until(() => jobs.polls.length > 1);
  assert.equal(jobs.polls[0].url, '/export/job/r%201');
  assert.equal(jobs.polls[0].headers['x-sc-editor'], 'editor-secret');
  assert.equal(jobs.polls[0].headers.host, HOST);
  assert.equal((await send(port, '/export/job', write('bob'))).status, 409);
  assert.equal(pool.held - pool.released, 1, 'the editor is held for the job');
  jobs.status = 'succeeded';
  await until(() => pool.held === pool.released);
  assert.equal((await send(port, '/export/job', write('bob'))).status, 200);
});

test('a refused or failed job frees the slot', async (t) => {
  const jobs = exporter();
  jobs.code = 422;
  const { port } = await setup(t, { editor: jobs.editor });
  assert.equal((await send(port, '/export/job', write('alice'))).status, 422);
  jobs.code = 200;
  assert.equal((await send(port, '/export/job', write('bob'))).status, 200);
});

test('the slot frees when its editor exits', async (t) => {
  const jobs = exporter();
  const { port, pool } = await setup(t, { editor: jobs.editor });
  await send(port, '/export/job', write('alice'));
  assert.equal((await send(port, '/export/job', write('bob'))).status, 409);
  pool.exits.get(userKey('alice'))();
  await until(() => pool.held === pool.released);
  assert.equal((await send(port, '/export/job', write('bob'))).status, 200);
});

test('the slot frees when the client gives up, or the editor cannot start', async (t) => {
  const jobs = exporter();
  let broken = true;
  const { port } = await setup(t, { editor: jobs.editor, acquire: async () => { if (broken) throw new BusyError(); } });
  assert.equal((await send(port, '/export', write('alice'))).status, 503);
  broken = false;
  const req = request({ host: '127.0.0.1', port, path: '/export', method: 'POST', agent: false, headers: { host: HOST,
    origin: ORIGIN, 'x-sc-user': userKey('alice'), cookie: `__Host-sc_session=${signSession('alice', SECRET, ORIGIN)}` } });
  req.on('error', () => {});
  req.end('data');
  await until(() => jobs.waiting.length === 1);
  req.destroy();
  jobs.waiting.shift();
  await sleep(30);
  const next = send(port, '/export', write('bob'));
  await until(() => jobs.waiting.length === 1);
  jobs.waiting.shift().end('video');
  assert.equal((await next).status, 200);
});

test('external MCP is not offered', async (t) => {
  const { port, pool } = await setup(t);
  for (const path of ['/api/external-mcp', '/api/external-mcp/mcp', '/api/external-mcp/mcp?a=1', '/api/external-mcp/mcp/x']) {
    for (const options of [{ user: 'alice' }, write('alice', { authorization: 'Bearer token' })]) {
      assert.equal((await send(port, path, options)).status, 404, path);
    }
  }
  assert.equal(pool.acquired.length, 0);
});

test('an export being downloaded no longer holds the slot', async (t) => {
  const open = [];
  const { port } = await setup(t, { editor: (req, res) => {
    req.resume();
    res.writeHead(200, { 'Content-Type': 'video/mp4' });
    res.write('first bytes');
    open.push(res); // and never more
  } });
  const stalled = request({ host: '127.0.0.1', port, path: '/export', method: 'POST', agent: false, headers: { host: HOST,
    origin: ORIGIN, 'x-sc-user': userKey('alice'), cookie: `__Host-sc_session=${signSession('alice', SECRET, ORIGIN)}` } });
  stalled.on('error', () => {});
  stalled.end('data');
  const [response] = await once(stalled, 'response');
  t.after(() => stalled.destroy());
  assert.equal(response.statusCode, 200);
  const other = request({ host: '127.0.0.1', port, path: '/export', method: 'POST', agent: false, headers: { host: HOST,
    origin: ORIGIN, 'x-sc-user': userKey('bob'), cookie: `__Host-sc_session=${signSession('bob', SECRET, ORIGIN)}` } });
  other.on('error', () => {});
  other.end('data');
  const [next] = await once(other, 'response');
  t.after(() => other.destroy());
  assert.equal(next.statusCode, 200);
});

test('one still at a time per user reaches the editor', async (t) => {
  const waiting = [];
  const { port, seen, pool } = await setup(t, { editor: (req, res) => { req.resume(); waiting.push(res); } });
  const first = send(port, '/render-still', write('alice'));
  await until(() => waiting.length === 1);
  const gone = request({ host: '127.0.0.1', port, path: '/render-still', method: 'POST', agent: false, headers: { host: HOST,
    origin: ORIGIN, 'x-sc-user': userKey('alice'), cookie: `__Host-sc_session=${signSession('alice', SECRET, ORIGIN)}` } });
  gone.on('error', () => {});
  gone.end('data');
  await sleep(30);
  const third = send(port, '/render-still', write('alice'));
  const bob = send(port, '/render-still', write('bob'));
  await until(() => waiting.length === 2);
  await sleep(30);
  assert.equal(seen.length, 2, 'bob does not wait for alice');
  gone.destroy();
  await sleep(30);
  waiting[0].end('1');
  waiting[1].end('b');
  assert.equal((await first).body, '1');
  assert.equal((await bob).body, 'b');
  await until(() => waiting.length === 3);
  waiting[2].end('3');
  assert.equal((await third).body, '3');
  assert.equal(seen.length, 3, 'the one whose client left never reached the editor');
  await until(() => pool.held === pool.released);
});

test('a refusal shown as a page is readable in a dark frame', async (t) => {
  const { port } = await setup(t, { acquire: () => { throw new BusyError(); } });
  for (const [options, status, text] of [[{ user: 'alice' }, 503, BUSY], [{}, 401, 'Reopen SmartCut to keep editing']]) {
    const reply = await send(port, '/', { ...options, headers: { 'sec-fetch-dest': 'iframe' } });
    assert.equal(reply.status, status);
    assert.match(reply.headers['content-type'], /^text\/html/);
    assert.match(reply.body, /background:#111214;color:#fff/);
    assert.ok(reply.body.includes(`>${text}<`), reply.body);
    const asked = await send(port, '/x.js', { ...options, headers: { 'sec-fetch-dest': 'script' } });
    assert.equal(asked.body, text);
  }
});

test('nothing of the editor opens as a page of its own, and a token tried that way is not used up', async (t) => {
  const { port, pool } = await setup(t);
  const token = signToken('alice', SECRET, ORIGIN);
  for (const path of ['/_gate/exchange', '/', '/media/uploads/a.mp4', '/assets/a.svg', '/_gate/logout', '/_gate/x']) {
    const reply = await send(port, path, { user: 'alice', headers: { 'sec-fetch-dest': 'document' } });
    assert.equal(reply.status, 403, path);
    assert.match(reply.body, /opens only inside the SmartVideo site/);
    assert.equal(reply.headers['cross-origin-opener-policy'], COOP);
    assert.deepEqual(cookiesOf(reply), []);
  }
  assert.equal((await signIn(port, token, { 'sec-fetch-dest': 'document' })).status, 403);
  assert.equal(pool.acquired.length, 0);
  assert.equal((await send(port, '/_gate/exchange', { headers: { 'sec-fetch-dest': 'iframe' } })).status, 200);
  assert.equal((await signIn(port, token, { 'sec-fetch-dest': 'empty' })).status, 204);
});

test('every answer has the gate\'s opener policy, whatever the editor sends', async (t) => {
  const { port } = await setup(t, { editor: (req, res) => res.writeHead(200, {
    'Content-Type': req.url === '/' ? 'text/html' : 'image/svg+xml', 'Cross-Origin-Opener-Policy': 'unsafe-none',
    'Cross-Origin-Opener-Policy-Report-Only': 'unsafe-none; report-to="x"', 'Cross-Origin-Embedder-Policy': 'credentialless',
  }).end('<p>x') });
  for (const [path, options, status] of [['/', { user: 'alice' }, 200], ['/assets/a.svg', { user: 'alice' }, 200], ['/', {}, 401],
    ['/health', {}, 200], ['/', { headers: { host: 'evil.test' } }, 421], ['/_gate/exchange', {}, 200], ['/_gate/exchange', { method: 'POST' }, 403]]) {
    const reply = await send(port, path, options);
    assert.equal(reply.status, status, path);
    assert.equal(reply.headers['cross-origin-opener-policy'], COOP, path);
    assert.equal(reply.headers['cross-origin-opener-policy-report-only'], undefined);
    if (status === 200 && options.user) assert.equal(reply.headers['cross-origin-embedder-policy'], 'credentialless');
  }
});

test('a token or session for another editor with the same secret is refused', async (t) => {
  const { port, pool } = await setup(t);
  const other = 'https://other-editor.test';
  assert.equal((await signIn(port, signToken('alice', SECRET, other))).status, 401);
  assert.equal((await send(port, '/', { headers: { cookie: `__Host-sc_session=${signSession('alice', SECRET, other)}` } })).status, 401);
  assert.equal(pool.acquired.length, 0);
});

test('nothing is added while the disk is nearly full, but media can still be deleted', async (t) => {
  const { port, seen } = await setup(t, { free: 100 * 1024 ** 2 });
  const refused = await send(port, '/upload?name=a.mp4', write('alice'));
  assert.equal(refused.status, 503);
  assert.match(refused.body, /full, try again later/);
  assert.equal(seen.length, 0);
  assert.equal((await send(port, '/upload?name=a.mp4', { ...write('alice'), method: 'DELETE', body: undefined })).status, 200);
  assert.equal((await send(port, '/', { user: 'alice' })).status, 200);
});

test('a cookie another host on the parent domain could plant is ignored', async (t) => {
  const { port, pool } = await setup(t);
  // `__Host-` names cannot be set with a Domain, so only this exact host can write them.
  const planted = `sc_session=${signSession('mallory', SECRET, ORIGIN)}`;
  assert.equal((await send(port, '/x', { headers: { cookie: planted } })).status, 401);
  assert.equal((await send(port, '/x', { user: 'alice', headers: { cookie: planted } })).status, 200);
  assert.deepEqual(pool.acquired, ['alice']);
});
