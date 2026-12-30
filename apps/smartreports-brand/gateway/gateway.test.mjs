import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { COOKIE, auditTarget, cookieValue, createHandler, injectTheme, loadTheme } from './gateway.mjs';
import { SSO_AUDIENCE, signKeyPush, signSession, signToken, verifyKeyPush, verifySession, verifyToken } from './ssoToken.mjs';
import { createKeyStore } from '../free-audit/src/narrate.mjs';

const SECRET = 'x'.repeat(40);
const NOW = 1_800_000_000_000;
const t = Math.floor(NOW / 1000);
const claims = (over = {}) => ({ v: 1, aud: SSO_AUDIENCE, iss: 'remix', sub: 'user_1', iat: t, exp: t + 60, jti: `j${Math.random()}`, ...over });

test('token: a good token verifies; expired, wrong audience, tampered, too long-lived and wrong secret are refused', () => {
  assert.equal(verifyToken(signToken(claims(), SECRET), SECRET, NOW).sub, 'user_1');
  assert.equal(verifyToken(signToken(claims({ iat: t - 100, exp: t - 10 }), SECRET), SECRET, NOW), null, 'expired');
  assert.equal(verifyToken(signToken(claims({ aud: 'smartagentsdr' }), SECRET), SECRET, NOW), null, 'another product\'s token');
  assert.equal(verifyToken(signToken(claims({ exp: t + 3600 }), SECRET), SECRET, NOW), null, 'lives too long');
  assert.equal(verifyToken(signToken(claims({ iat: t + 600, exp: t + 650 }), SECRET), SECRET, NOW), null, 'from the future');
  assert.equal(verifyToken(signToken(claims({ jti: '' }), SECRET), SECRET, NOW), null, 'no id');
  const good = signToken(claims(), SECRET);
  const [body, sig] = good.split('.');
  assert.equal(verifyToken(`${Buffer.from(JSON.stringify({ ...claims(), sub: 'admin' })).toString('base64url')}.${sig}`, SECRET, NOW), null, 'tampered body');
  assert.equal(verifyToken(`${body}.${sig}`, 'y'.repeat(40), NOW), null, 'wrong secret');
  assert.equal(verifyToken(good, 'short', NOW), null, 'weak secret never verifies');
  assert.equal(verifyToken('garbage', SECRET, NOW), null);
  assert.equal(verifyToken(undefined, SECRET, NOW), null);
  assert.throws(() => signToken(claims(), 'short'));
});

test('session cookie: valid until it expires, and a token can never be used as one (or the other way round)', () => {
  const cookie = signSession({ sub: 'user_1', exp: t + 100 }, SECRET);
  assert.equal(verifySession(cookie, SECRET, NOW).sub, 'user_1');
  assert.equal(verifySession(cookie, SECRET, NOW + 200_000), null, 'expired');
  assert.equal(verifySession(signToken({ sub: 'user_1', exp: t + 100 }, SECRET), SECRET, NOW), null, 'a token is not a session');
  assert.equal(verifyToken(cookie, SECRET, NOW), null, 'a session is not a token');
  assert.equal(verifySession(cookie, '', NOW), null);
});

test('cookieValue finds the gateway cookie among others', () => {
  assert.equal(cookieValue('a=1; pr_session=abc; b=2'), 'abc');
  assert.equal(cookieValue('a=1'), null);
});

const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));
const request = (port, path, headers = {}) => new Promise((resolve, reject) => {
  http.get({ port, path, headers }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b })); }).on('error', reject);
});

async function withGateway(run, opts = {}) {
  const secret = 'secret' in opts ? opts.secret : SECRET; // an explicit undefined means "not configured"
  let seen;
  const upstream = http.createServer((req, res) => { seen = req.headers; res.writeHead(200, { 'x-frame-options': 'DENY' }); res.end('audit page'); });
  const upPort = await listen(upstream);
  const gw = http.createServer(createHandler({ secret, upstreamEnabled: true, upstream: `http://127.0.0.1:${upPort}`, frameAncestors: "'self' https://smartvid.app", now: () => NOW }));
  const port = await listen(gw);
  try { await run({ port, seen: () => seen }); } finally { gw.close(); upstream.close(); }
}

test('gateway: nothing reaches the service without a session; health stays open', () => withGateway(async ({ port, seen }) => {
  assert.equal((await request(port, '/_gate/health')).status, 200);
  const api = await request(port, '/api/audit', { accept: 'application/json' });
  assert.equal(api.status, 401);
  assert.equal(JSON.parse(api.body).error, 'SIGN_IN_REQUIRED');
  const page = await request(port, '/audits', { accept: 'text/html' });
  assert.equal(page.status, 401);
  assert.match(page.body, /smartreports:reauth/);
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'self' https:\/\/smartvid\.app/);
  assert.equal((await request(port, '/audits', { cookie: `${COOKIE}=forged.value` })).status, 401);
  assert.equal(seen(), undefined, 'a refused request never reaches the service');
}));

test('gateway: a token is exchanged once for a session that opens the service, with the session hidden from it', () => withGateway(async ({ port, seen }) => {
  const token = signToken(claims({ jti: 'once' }), SECRET);
  const ex = await request(port, `/_gate/exchange?token=${encodeURIComponent(token)}`);
  assert.equal(ex.status, 302);
  assert.equal(ex.headers.location, '/audits');
  const set = ex.headers['set-cookie'][0];
  assert.match(set, /HttpOnly/); assert.match(set, /Secure/); assert.match(set, /SameSite=Lax/);
  const cookie = set.split(';')[0];

  assert.equal((await request(port, `/_gate/exchange?token=${encodeURIComponent(token)}`)).status, 401, 'the same token twice');

  const ok = await request(port, '/audits', { cookie: `${cookie}; theme=dark`, 'x-forwarded-user': 'spoofed', authorization: 'Bearer x' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body, 'audit page');
  assert.equal(ok.headers['x-frame-options'], undefined);
  assert.equal(seen().cookie, 'theme=dark');
  assert.equal(seen()['x-forwarded-user'], 'user_1');
  assert.equal(seen().authorization, undefined);
}));

test('gateway: a studio can land a person on the free audit with a business filled in, built from checked values only', () => withGateway(async ({ port }) => {
  const via = async (q) => { const r = await request(port, `/_gate/exchange?token=${encodeURIComponent(signToken(claims({ jti: `a${Math.random()}` }), SECRET))}${q}`); assert.equal(r.status, 302); return r.headers.location; };
  assert.equal(await via(''), '/audits');
  assert.equal(await via('&audit=https%3A%2F%2Facme.example%2F&name=Acme%20Plumbing&place=Austin'), '/_gate/free-audit?url=https%3A%2F%2Facme.example%2F&name=Acme+Plumbing&place=Austin');
  assert.equal(await via('&audit=javascript%3Aalert(1)'), '/audits');
  assert.equal(await via('&audit=//evil.example/x'), '/audits', 'never a way to send the browser elsewhere');
  assert.equal(await via('&audit=https%3A%2F%2Fa.example%2F&name=%0d%0aSet-Cookie%3A%20x%3D1'), '/_gate/free-audit?url=https%3A%2F%2Fa.example%2F&name=Set-Cookie%3A+x%3D1', 'control characters are replaced, so no header can be injected');
  assert.equal(auditTarget(new URLSearchParams({ audit: `https://a.example/${'x'.repeat(2100)}` })), '/audits');
}));

test('gateway: a bad, expired or missing token is refused and sets no cookie', () => withGateway(async ({ port }) => {
  for (const q of ['', '?token=garbage', `?token=${encodeURIComponent(signToken(claims({ iat: t - 100, exp: t - 10 }), SECRET))}`]) {
    const r = await request(port, `/_gate/exchange${q}`);
    assert.equal(r.status, 401);
    assert.equal(r.headers['set-cookie'], undefined);
  }
}));

test('gateway: without a configured secret every request is refused (fails closed)', () => withGateway(async ({ port }) => {
  assert.equal((await request(port, '/audits')).status, 503);
  assert.equal((await request(port, '/_gate/health')).status, 200);
}, { secret: undefined }));

const THEME = { css: ':root{--primary:68 100% 50%}', link: '<link rel="stylesheet" href="/_gate/theme.css?v=test">' };
const get = (port, path, headers) => new Promise((resolve, reject) => {
  http.get({ port, path, headers }, (res) => { const parts = []; res.on('data', (c) => parts.push(c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) })); }).on('error', reject);
});

async function withThemedGateway(upstreamHandler, run) {
  const seen = [];
  const upstream = http.createServer((req, res) => { seen.push(req.headers); upstreamHandler(req, res); });
  const upPort = await listen(upstream);
  const gw = http.createServer(createHandler({ secret: SECRET, upstreamEnabled: true, upstream: `http://127.0.0.1:${upPort}`, now: () => NOW, theme: THEME }));
  const port = await listen(gw);
  const cookie = `${COOKIE}=${signSession({ sub: 'user_1', exp: t + 100 }, SECRET)}`;
  try { await run({ port, cookie, seen }); } finally { gw.close(); upstream.close(); }
}

test('theme: injectTheme puts the link last in <head>, and leaves a document with no head alone', () => {
  assert.equal(injectTheme('<html><head><title>a</title></head><body></body></html>', 'LINK'), '<html><head><title>a</title>LINK</head><body></body></html>');
  assert.equal(injectTheme('<HTML><HEAD></HEAD>', 'LINK'), '<HTML><HEAD>LINK</HEAD>');
  assert.equal(injectTheme('no head here', 'LINK'), 'no head here');
});

test('theme: loadTheme versions the link by content and is null for a missing or empty file', () => {
  assert.equal(loadTheme('/definitely/not/here.css'), null);
  const a = loadTheme(new URL('./package.json', import.meta.url));
  assert.match(a.link, /href="\/_gate\/theme\.css\?v=[0-9a-f]{12}"/);
});

test('theme: HTML pages get the link and a correct length; the stylesheet needs a session; other responses pass through untouched', () => withThemedGateway((req, res) => {
  if (req.url.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); return; }
  if (req.url === '/gz') { res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }); res.end('</head>'); return; }
  const html = '<html><head></head><body>hi</body></html>';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': String(Buffer.byteLength(html)) }); res.end(html);
}, async ({ port, cookie, seen }) => {
  const page = await get(port, '/audits', { cookie, accept: 'text/html' });
  assert.equal(page.body.toString(), `<html><head>${THEME.link}</head><body>hi</body></html>`);
  assert.equal(page.headers['content-length'], String(page.body.length), 'length matches the rewritten body');
  assert.equal(seen.at(-1)['accept-encoding'], 'identity', 'asked upstream for an uncompressed page');

  const css = await get(port, '/_gate/theme.css', { cookie });
  assert.equal(css.status, 200); assert.equal(css.body.toString(), THEME.css); assert.match(css.headers['content-type'], /text\/css/);
  assert.equal((await get(port, '/_gate/theme.css', {})).status, 401, 'the stylesheet is behind the session too');

  const api = await get(port, '/api/x', { cookie, accept: 'application/json' });
  assert.equal(api.body.toString(), '{"ok":true}');
  assert.equal(seen.at(-1)['accept-encoding'], undefined, 'non-page requests are not changed');
  const gz = await get(port, '/gz', { cookie, accept: 'text/html' });
  assert.equal(gz.body.toString(), '</head>', 'an already compressed page is left alone');
}));

test('theme: with no theme file nothing is rewritten and the stylesheet path goes to the service', async () => {
  await withGateway(async ({ port }) => {
    const cookie = `${COOKIE}=${signSession({ sub: 'user_1', exp: t + 100 }, SECRET)}`;
    const r = await get(port, '/_gate/theme.css', { cookie });
    assert.equal(r.body.toString(), 'audit page', 'passed through to the service, not served by the gateway');
  });
});

// ---- the free site audit mounted under /_gate/free-audit ----
test('free audit: its page and API need the session, are never forwarded to the service, and see who is signed in', async () => {
  const seen = [];
  const upstream = http.createServer((req, res) => { seen.push(req.url); res.writeHead(200, { 'content-type': 'text/plain' }); res.end('upstream'); });
  const upPort = await listen(upstream);
  const handled = [];
  const freeAudit = { handle(req, res, session) { if (!req.url.startsWith('/_gate/free-audit')) return false; handled.push(session.sub); res.writeHead(200, { 'content-type': 'text/plain' }); res.end('free audit'); return true; } };
  const gw = http.createServer(createHandler({ secret: SECRET, upstreamEnabled: true, upstream: `http://127.0.0.1:${upPort}`, now: () => NOW, theme: THEME, freeAudit }));
  const port = await listen(gw);
  try {
    for (const path of ['/_gate/free-audit', '/_gate/free-audit/api/jobs', '/_gate/free-audit/app.js']) {
      const r = await get(port, path, {});
      assert.equal(r.status, 401, `${path} without a session`);
      assert.ok(!handled.length, 'the audit code never ran for an unauthenticated request');
    }
    assert.equal((await get(port, '/_gate/free-audit/api/jobs', { cookie: `${COOKIE}=${signSession({ sub: 'user_1', exp: t - 5 }, SECRET)}` })).status, 401, 'an expired session');
    const cookie = `${COOKIE}=${signSession({ sub: 'user_7', exp: t + 100 }, SECRET)}`;
    const r = await get(port, '/_gate/free-audit/api/jobs', { cookie });
    assert.equal(r.body.toString(), 'free audit');
    assert.deepEqual(handled, ['user_7']);
    assert.ok(!seen.some((u) => u.startsWith('/_gate/free-audit')), 'never forwarded to the SmartReports service');
    assert.equal((await get(port, '/audits', { cookie })).body.toString(), 'upstream', 'everything else still goes to the service');
  } finally { gw.close(); upstream.close(); }
});

// ---- a person's own OpenAI key, pushed by their site's server ----
const post = (port, path, body) => new Promise((resolve, reject) => {
  const req = http.request({ port, path, method: 'POST', headers: { 'content-length': Buffer.byteLength(body) } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
  req.on('error', reject); req.end(body);
});
const KEY = 'sk-proj-abcdefghijklmnopqrstuvwxyz0123';
const push = (over = {}, secret = SECRET) => signKeyPush({ sub: 'user_9', key: KEY, iat: t, exp: t + 60, jti: `k${Math.random()}`, ...over }, secret);

test('key push: only a signed, fresh, single-use push from the site stores a key, and it is kept per person in memory', async () => {
  const keys = createKeyStore({ now: () => NOW });
  const gw = http.createServer(createHandler({ secret: SECRET, upstream: 'http://127.0.0.1:1', now: () => NOW, keys }));
  const port = await listen(gw);
  try {
    const good = push();
    assert.equal(await post(port, '/_gate/key', good), 204);
    assert.equal(keys.get('user_9'), KEY);
    assert.equal(await post(port, '/_gate/key', good), 401, 'a push cannot be replayed');
    assert.equal(await post(port, '/_gate/key', push({}, 'y'.repeat(40))), 401, 'wrong secret');
    assert.equal(await post(port, '/_gate/key', push({ exp: t - 5, iat: t - 65 })), 401, 'expired');
    assert.equal(await post(port, '/_gate/key', signToken(claims({ key: KEY }), SECRET)), 401, 'a sign-in token is not a key push');
    assert.equal(verifyToken(push(), SECRET, NOW), null, 'and a key push is not a sign-in token');
    assert.equal(await post(port, '/_gate/key', push({ sub: 'user_10', key: 'hunter2' })), 400, 'not shaped like an OpenAI key');
    assert.equal(keys.get('user_10'), null);
    assert.equal(await post(port, '/_gate/key', push({ sub: 'user_11', key: KEY })), 204);
    assert.equal(keys.get('user_9'), KEY, 'one person’s push never touches another’s key');
    assert.equal(await post(port, '/_gate/key', push({ key: null })), 204);
    assert.equal(keys.get('user_9'), null, 'null clears it');
    await post(port, '/_gate/key', 'x'.repeat(10_000)).catch(() => 0); // an oversized body is dropped (the connection may be closed on us)
    assert.equal(keys.get('user_9'), null);
    assert.equal((await get(port, '/_gate/key', {})).status, 404, 'GET is not the endpoint');
  } finally { gw.close(); }
});

test('key push: without a key store the endpoint does not exist, and without a secret nothing is accepted', async () => {
  const none = http.createServer(createHandler({ secret: SECRET, upstream: 'http://127.0.0.1:1', now: () => NOW }));
  const p1 = await listen(none);
  assert.equal(await post(p1, '/_gate/key', push()), 404);
  none.close();
  const open = http.createServer(createHandler({ secret: 'short', upstream: 'http://127.0.0.1:1', now: () => NOW, keys: createKeyStore() }));
  const p2 = await listen(open);
  assert.equal(await post(p2, '/_gate/key', push()), 503);
  open.close();
  assert.equal(verifyKeyPush(push(), 'short', NOW), null);
});

// ---- per-person OpenAI key handed to the patched SmartReports server (patches/per-person-openai.mjs) ----
async function withKeyGateway(run) {
  const seen = [];
  const upstream = http.createServer((req, res) => { seen.push({ method: req.method, url: req.url, headers: req.headers }); res.writeHead(200); res.end('ok'); });
  const upPort = await listen(upstream);
  const keys = createKeyStore({ now: () => NOW });
  keys.set('user_1', 'sk-person-one-key-aaaaaaaaaaaa');
  keys.set('user_2', 'sk-person-two-key-bbbbbbbbbbbb');
  const gw = http.createServer(createHandler({ secret: SECRET, upstreamEnabled: true, upstream: `http://127.0.0.1:${upPort}`, now: () => NOW, keys }));
  const port = await listen(gw);
  const cookieFor = (sub) => `${COOKIE}=${signSession({ sub, exp: t + 100 }, SECRET)}`;
  const send = (sub, method, path, headers = {}) => new Promise((resolve, reject) => {
    const r = http.request({ port, path, method, headers: { cookie: cookieFor(sub), ...headers } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    r.on('error', reject); r.end(method === 'POST' ? '{}' : undefined);
  });
  try { await run({ send, seen, keys }); } finally { gw.close(); upstream.close(); }
}

test('key hand-over: POST /api/audit carries only the signed-in person\'s own key', () => withKeyGateway(async ({ send, seen }) => {
  await send('user_1', 'POST', '/api/audit');
  await send('user_2', 'POST', '/api/audit');
  assert.equal(seen[0].headers['x-pr-openai-key'], 'sk-person-one-key-aaaaaaaaaaaa');
  assert.equal(seen[1].headers['x-pr-openai-key'], 'sk-person-two-key-bbbbbbbbbbbb');
}));

test('key hand-over: nobody can send their own x-pr-* header, and nothing else carries the key', () => withKeyGateway(async ({ send, seen }) => {
  await send('user_3', 'POST', '/api/audit', { 'x-pr-openai-key': 'sk-attacker-supplied-key-1234567', 'X-PR-Other': '1' }); // signed in, no saved key
  await send('user_1', 'GET', '/api/audit', { 'x-pr-openai-key': 'sk-attacker-supplied-key-1234567' });
  await send('user_1', 'POST', '/api/reports', { 'x-pr-openai-key': 'sk-attacker-supplied-key-1234567' });
  await send('user_1', 'POST', '/api/audit/extra');
  for (const s of seen) {
    assert.equal(s.headers['x-pr-openai-key'], undefined, `${s.method} ${s.url} must not carry a key`);
    assert.equal(s.headers['x-pr-other'], undefined);
  }
  assert.equal(seen.length, 4);
}));

test('key hand-over: with no key saved, the audit still goes through, without one', () => withKeyGateway(async ({ send, seen, keys }) => {
  keys.delete('user_1');
  assert.equal(await send('user_1', 'POST', '/api/audit'), 200);
  assert.equal(seen[0].headers['x-pr-openai-key'], undefined);
}));

// ---- hardening: malformed targets, body limits, public-only audit addresses ----
async function withProxy(run, opts = {}) {
  const seen = [];
  const upstream = http.createServer((req, res) => { const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => { seen.push({ method: req.method, url: req.url, body: Buffer.concat(parts).toString('utf8') }); res.writeHead(200); res.end('ok'); }); });
  const upPort = await listen(upstream);
  const lookup = async (host) => (host === 'public.example' ? [{ address: '93.184.216.34', family: 4 }] : host === 'rebind.example' ? [{ address: '10.0.0.5', family: 4 }] : Promise.reject(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' })));
  const gw = http.createServer(createHandler({ secret: SECRET, upstreamEnabled: true, upstream: `http://127.0.0.1:${upPort}`, now: () => NOW, lookup, ...opts }));
  const port = await listen(gw);
  const cookie = `${COOKIE}=${signSession({ sub: 'user_1', exp: t + 100 }, SECRET)}`;
  const send = (method, path, body, headers = {}) => new Promise((resolve, reject) => {
    const r = http.request({ port, path, method, headers: { cookie, ...headers } }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, body: b })); });
    r.on('error', (e) => resolve({ status: 0, error: e.code }));
    r.end(body);
  });
  try { await run({ send, seen, port }); } finally { gw.closeAllConnections?.(); gw.close(); upstream.close(); }
}

test('hardening: a malformed request target is a 400 and the gateway keeps serving', () => withProxy(async ({ send, port }) => {
  for (const path of ['//[', '//[::1', '/%']) {
    const r = await send('GET', path);
    assert.ok(r.status === 400 || r.status === 200 || r.status === 401, `${path} -> ${r.status}`); // never a crash; anything but a dropped socket
    assert.notEqual(r.status, 0, `${path} must get an answer`);
  }
  assert.equal((await request(port, '/_gate/health')).status, 200); // still alive afterwards
  const unauth = await new Promise((resolve) => { http.get({ port, path: '//[' }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', () => resolve(0)); });
  assert.equal(unauth, 400); // even with no session at all
}));

test('hardening: starting an audit refuses private, loopback, metadata and rebinding addresses before anything reaches the service', () => withProxy(async ({ send, seen }) => {
  const audit = (b) => send('POST', '/api/audit', JSON.stringify(b), { 'content-type': 'application/json' });
  for (const url of ['http://127.0.0.1:3001/', 'http://localhost/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'http://10.1.2.3/', 'http://rebind.example/', 'ftp://public.example/', 'http://user:pw@public.example/', 'http://public.example:3001/', 'http://missing.example/']) {
    const r = await audit({ businessName: 'X', url });
    assert.equal(r.status, 400, url);
    assert.ok(JSON.parse(r.body).details.fieldErrors.url, url);
  }
  const maps = await audit({ businessName: 'X', googleMapsUrl: 'http://127.0.0.1/' });
  assert.equal(maps.status, 400);
  assert.ok(JSON.parse(maps.body).details.fieldErrors.googleMapsUrl);
  assert.equal(seen.length, 0, 'nothing was forwarded');
}));

test('hardening: a public address, an empty one, or none at all goes through unchanged', () => withProxy(async ({ send, seen }) => {
  const body = JSON.stringify({ businessName: 'Harbor Dental', city: 'Portland', url: 'https://public.example/about', googleMapsUrl: '' });
  assert.equal((await send('POST', '/api/audit', body, { 'content-type': 'application/json' })).status, 200);
  assert.equal(seen[0].body, body);
  assert.equal((await send('POST', '/api/audit', '{"businessName":"X"}')).status, 200);
  assert.equal((await send('POST', '/api/audit', 'not json')).status, 200); // upstream rejects what it cannot read
  assert.equal(seen.length, 3);
}));

test('hardening: bodies over the limits are refused (audit start 64 KB, everything else 10 MB)', () => withProxy(async ({ send, seen }) => {
  const big = await send('POST', '/api/audit', JSON.stringify({ businessName: 'x'.repeat(70 * 1024) }));
  assert.equal(big.status, 413);
  const huge = await send('POST', '/api/settings', Buffer.alloc(11 * 1024 * 1024, 97));
  assert.equal(huge.status, 413);
  const ok = await send('POST', '/api/settings', Buffer.alloc(1024 * 1024, 97));
  assert.equal(ok.status, 200);
  assert.equal(seen.filter((s) => s.url === '/api/audit').length, 0);
}));

// The real process, started the way the image starts it. FREE_AUDIT=0 turns the optional free site audit off, and that must not
// take each person's OpenAI key with it: the main audits' AI reads the same key store.
test('startup: with FREE_AUDIT=0 the personal key store still works, so the main audits keep their AI', async () => {
  const { spawn } = await import('node:child_process');
  const secret = 's'.repeat(40);
  const probe = http.createServer();
  await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  // A stand-in SmartReports server that records the personal-key header of each audit request it receives.
  const seen = [];
  const upstream = http.createServer((req, res) => { seen.push({ method: req.method, path: req.url, key: req.headers['x-pr-openai-key'] || null, user: req.headers['x-forwarded-user'] || null }); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); });
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
  const child = spawn(process.execPath, [new URL('./gateway.mjs', import.meta.url).pathname], {
    env: { PATH: process.env.PATH, PORT: String(port), SMARTREPORTS_SSO_SECRET: secret, FREE_AUDIT: '0', INSECURE_COOKIES: '1', SMARTREPORTS_UPSTREAM: '1', UPSTREAM_URL: `http://127.0.0.1:${upstream.address().port}` }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('gateway did not start')), 10_000);
      child.stdout.on('data', (d) => { if (String(d).includes('smartreports gateway on')) { clearTimeout(t); resolve(); } });
      child.on('exit', (c) => { clearTimeout(t); reject(new Error(`gateway exited ${c}`)); });
    });
    const post = (body) => fetch(`http://127.0.0.1:${port}/_gate/key`, { method: 'POST', body });
    assert.equal((await post('not a signed push')).status, 401, 'the endpoint must exist (404 means no key store)');
    const sec = Math.floor(Date.now() / 1000); // claims are in seconds
    const good = signKeyPush({ sub: 'user_9', key: 'sk-' + 'a'.repeat(40), iat: sec, exp: sec + 60, jti: 'startup-test' }, secret);
    assert.equal((await post(good)).status, 204);

    // And the key actually reaches the main audits: only the person who saved it, only on POST /api/audit, and never a client-supplied one.
    const personal = 'sk-' + 'a'.repeat(40);
    const audit = (sub, extra = {}) => fetch(`http://127.0.0.1:${port}/api/audit`, {
      method: 'POST', headers: { cookie: `${COOKIE}=${signSession({ sub, exp: sec + 100 }, secret)}`, 'content-type': 'application/json', ...extra }, body: '{}',
    });
    assert.equal((await audit('user_9')).status, 200);
    assert.equal((await audit('user_10', { 'x-pr-openai-key': 'sk-' + 'z'.repeat(40) })).status, 200); // signed in, no saved key, tries to supply one
    assert.deepEqual(seen.map((x) => [x.user, x.key]), [['user_9', personal], ['user_10', null]]);
  } finally { child.kill(); upstream.closeAllConnections?.(); upstream.close(); }
});
