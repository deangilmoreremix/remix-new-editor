import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { claimsHavePaidFeature, createAccessCheck, createHandler, frontendApiFromKey, sessionToken } from './gateway.mjs';

const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));
const get = (port, path, headers = {}) => new Promise((resolve, reject) => {
  http.get({ port, path, headers }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b })); }).on('error', reject);
});

test('frontendApiFromKey reads the Clerk domain from a publishable key', () => {
  const key = `pk_live_${Buffer.from('clerk.example.com$').toString('base64')}`;
  assert.equal(frontendApiFromKey(key), 'clerk.example.com');
  assert.equal(frontendApiFromKey('nonsense'), null);
  assert.equal(frontendApiFromKey(''), null);
});

test('claimsHavePaidFeature reads fea and features', () => {
  assert.equal(claimsHavePaidFeature({ fea: 'u:smartvideo_full_access,o:other' }), true);
  assert.equal(claimsHavePaidFeature({ features: [{ slug: 'smartvideo_full_access' }] }), true);
  assert.equal(claimsHavePaidFeature({ fea: 'u:something_else' }), false);
  assert.equal(claimsHavePaidFeature({}), false);
});

test('sessionToken prefers a bearer token, then the __session cookie', () => {
  assert.equal(sessionToken({ authorization: 'Bearer abc' }), 'abc');
  assert.equal(sessionToken({ cookie: 'a=1; __session=tok; b=2' }), 'tok');
  assert.equal(sessionToken({}), null);
});

const check = (claims, extra = {}) => createAccessCheck({ verify: async (t) => { if (t === 'bad') throw new Error('x'); return claims; }, ...extra });

test('access check refuses without a token, with a bad token, and a token for another site', async () => {
  assert.equal((await check({ sub: 'u1' })(null)).status, 401);
  assert.equal((await check({ sub: 'u1' })('bad')).status, 401);
  assert.equal((await check({ sub: 'u1', azp: 'https://evil.example' }, { hostOrigins: ['https://smartvid.app'] })('t')).status, 401);
});

test('access check lets a buyer through by feature, and by legacy_access with a cache', async () => {
  assert.deepEqual(await check({ sub: 'u1', fea: 'u:smartvideo_full_access' })('t'), { ok: true, userId: 'u1' });
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, json: async () => ({ public_metadata: { legacy_access: true } }) }; };
  const c = check({ sub: 'u2' }, { secretKey: 'sk', fetchImpl });
  assert.equal((await c('t')).ok, true);
  assert.equal((await c('t')).ok, true);
  assert.equal(calls, 1);
});

test('access check refuses a non-buyer (403) and fails closed when Clerk cannot be asked (503)', async () => {
  const no = async () => ({ ok: true, json: async () => ({ public_metadata: {} }) });
  assert.equal((await check({ sub: 'u3' }, { secretKey: 'sk', fetchImpl: no })('t')).status, 403);
  assert.equal((await check({ sub: 'u4' }, { secretKey: '' })('t')).status, 503);
  const down = async () => { throw new Error('network'); };
  assert.equal((await check({ sub: 'u5' }, { secretKey: 'sk', fetchImpl: down })('t')).status, 503);
});

test('gateway forwards only when allowed, hides the session and sets frame-ancestors', async () => {
  let seen;
  const upstream = http.createServer((req, res) => { seen = req.headers; res.writeHead(200, { 'x-frame-options': 'DENY' }); res.end('audit page'); });
  const upPort = await listen(upstream);
  const gw = http.createServer(createHandler({
    check: async (t) => (t === 'good' ? { ok: true, userId: 'user_1' } : { ok: false, status: 401, error: 'SIGN_IN_REQUIRED' }),
    upstream: `http://127.0.0.1:${upPort}`, frameAncestors: "'self' https://smartvid.app",
  }));
  const gwPort = await listen(gw);
  try {
    assert.equal((await get(gwPort, '/_gate/health')).status, 200);
    const denied = await get(gwPort, '/api/audit', { accept: 'application/json' });
    assert.equal(denied.status, 401);
    assert.equal(JSON.parse(denied.body).error, 'SIGN_IN_REQUIRED');
    assert.equal(seen, undefined, 'a refused request never reaches the service');
    const html = await get(gwPort, '/audits', { accept: 'text/html' });
    assert.match(html.body, /Sign in to SmartVideo/);

    const ok = await get(gwPort, '/audits', { cookie: '__session=good; theme=dark', 'x-forwarded-user': 'spoofed' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body, 'audit page');
    assert.equal(ok.headers['x-frame-options'], undefined);
    assert.match(ok.headers['content-security-policy'], /frame-ancestors 'self' https:\/\/smartvid\.app/);
    assert.equal(seen.cookie, 'theme=dark');
    assert.equal(seen['x-forwarded-user'], 'user_1');
  } finally { gw.close(); upstream.close(); }
});
