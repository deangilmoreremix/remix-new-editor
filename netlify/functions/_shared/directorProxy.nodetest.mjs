import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDirectorProxy, isHealthRead } from './directorProxy.mjs';
import { createPaidAccessCheck, claimsHavePaidFeature } from './paidAccess.mjs';
import { gateSignature, signablePath, signDirectorRequest } from './directorGate.mjs';

const GATE_SECRET = 'director-gate-test-secret-0123456789abcdef';
const gateSecret = () => GATE_SECRET;

const BEAM = 'https://abcd1234-10000.app.beam.cloud';
const resolverAt = (url) => { const r = { invalidated: 0, get: async () => url, invalidate: () => { r.invalidated += 1; } }; return r; };
// The behaviour tests below are about forwarding, so they stand in a buyer; the paid-access tests are at the end.
const buyer = async () => ({ ok: true, userId: 'user_buyer' });

describe('director proxy', () => {
  it('forwards the path and query to the registered address and drops cookies', async () => {
    const seen = [];
    const proxy = createDirectorProxy({ gateSecret,
      checkAccess: buyer,
      resolver: resolverAt(BEAM),
      fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }); },
    });
    const res = await proxy(new Request('https://smartvid.app/director-api/config/check?x=1', { headers: { cookie: 'session=secret', accept: 'application/json' } }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(seen[0].url, `${BEAM}/config/check?x=1`);
    assert.equal(seen[0].init.headers.get('cookie'), null);
    assert.equal(seen[0].init.headers.get('accept'), 'application/json');
  });

  it('passes a POST body through', async () => {
    let body;
    const proxy = createDirectorProxy({ gateSecret, checkAccess: buyer, resolver: resolverAt(BEAM), fetchImpl: async (_u, init) => { body = Buffer.from(init.body).toString(); return new Response('{}'); } });
    await proxy(new Request('https://smartvid.app/director-api/chat', { method: 'POST', body: '{"message":"hi"}', headers: { 'content-type': 'application/json' } }));
    assert.equal(body, '{"message":"hi"}');
  });

  it('answers 503 starting with Retry-After when the backend does not answer, and looks the address up again next time', async () => {
    const resolver = resolverAt(BEAM);
    const proxy = createDirectorProxy({ gateSecret, checkAccess: buyer, resolver, fetchImpl: async () => { throw new Error('timeout'); } });
    const res = await proxy(new Request('https://smartvid.app/director-api/config/check'));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('Retry-After'), '10');
    assert.equal((await res.json()).starting, true);
    assert.equal(resolver.invalidated, 1);
  });

  it('says so when no address is registered', async () => {
    const proxy = createDirectorProxy({ gateSecret, checkAccess: buyer, resolver: resolverAt(null), fetchImpl: async () => assert.fail('no fetch') });
    const res = await proxy(new Request('https://smartvid.app/director-api/config/check'));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).starting, false);
  });

  it('no longer hands out the backend address, not even to a buyer', async () => {
    const proxy = createDirectorProxy({ gateSecret, checkAccess: buyer, resolver: resolverAt(BEAM), fetchImpl: async () => assert.fail('no fetch') });
    const res = await proxy(new Request('https://smartvid.app/director-api/_endpoint'));
    assert.equal(res.status, 410);
    assert.equal(JSON.stringify(await res.json()).includes(BEAM), false);
  });
  it('never replays a POST that timed out: it may still be running on the backend', async () => {
    const resolver = resolverAt(BEAM);
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    const proxy = createDirectorProxy({ gateSecret, checkAccess: buyer, resolver, fetchImpl: async () => { throw timeout; } });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/clip', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 504);
    assert.equal((await res.json()).starting, false);
  });

  it('says starting for a POST whose connection was refused, since it never reached the backend', async () => {
    const resolver = resolverAt(BEAM);
    const refused = new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    const proxy = createDirectorProxy({ gateSecret, checkAccess: buyer, resolver, fetchImpl: async () => { throw refused; } });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/clip', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).starting, true);
    assert.equal(resolver.invalidated, 1);
  });

  it("turns Beam's 502 on a read into starting, but passes a POST's 502 through", async () => {
    const proxy = createDirectorProxy({ gateSecret, checkAccess: buyer, resolver: resolverAt(BEAM), fetchImpl: async () => new Response('bad gateway', { status: 502 }) });
    const get = await proxy(new Request('https://smartvid.app/director-api/health'));
    assert.equal(get.status, 503);
    assert.equal((await get.json()).starting, true);
    const post = await proxy(new Request('https://smartvid.app/director-api/render/agent/clip', { method: 'POST', body: '{}' }));
    assert.equal(post.status, 502);
  });
});

describe('director proxy: only buyers can use it', () => {
  const visitor = async () => ({ ok: false, status: 401, body: { error: 'SIGN_IN_REQUIRED', upgrade: true } });
  const freeUser = async () => ({ ok: false, status: 403, body: { error: 'PAYMENT_REQUIRED', upgrade: true } });
  const noBackend = { get: async () => assert.fail('the backend must not be looked up or woken'), invalidate: () => {} };

  it('answers a visitor\'s or non-buyer\'s /health itself, without looking up or waking the backend', async () => {
    for (const checkAccess of [visitor, freeUser]) {
      const proxy = createDirectorProxy({ gateSecret, resolver: noBackend, checkAccess, fetchImpl: async () => assert.fail('no fetch') });
      for (const path of ['/director-api/health', '/director-api/health/']) {
        const res = await proxy(new Request(`https://smartvid.app${path}`));
        assert.equal(res.status, 200, path);
        assert.equal((await res.json()).backend, 'not contacted');
      }
    }
  });

  it('answers every CORS preflight itself', async () => {
    const proxy = createDirectorProxy({ gateSecret, resolver: noBackend, checkAccess: async () => assert.fail('no check'), fetchImpl: async () => assert.fail('no fetch') });
    for (const path of ['/director-api/health', '/director-api/render/agent/subtitle']) {
      assert.equal((await proxy(new Request(`https://smartvid.app${path}`, { method: 'OPTIONS' }))).status, 204);
    }
  });

  it('the config check is for buyers only now', async () => {
    const proxy = createDirectorProxy({ gateSecret, resolver: noBackend, checkAccess: visitor, fetchImpl: async () => assert.fail('no fetch') });
    assert.equal((await proxy(new Request('https://smartvid.app/director-api/config/check'))).status, 401);
  });

  it('forwards a buyer\'s /health (the warm-up before a run), signed', async () => {
    const seen = [];
    const proxy = createDirectorProxy({ gateSecret, resolver: resolverAt(BEAM), checkAccess: buyer, fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response('{"status":"ok"}'); } });
    assert.equal((await proxy(new Request('https://smartvid.app/director-api/health'))).status, 200);
    assert.equal(seen[0].url, `${BEAM}/health`);
    assert.equal(seen[0].init.headers.get('x-director-user'), 'user_buyer');
  });

  it('refuses a visitor an agent run with 401 upgrade:true, before the backend is looked up', async () => {
    const proxy = createDirectorProxy({ gateSecret, resolver: noBackend, checkAccess: visitor, fetchImpl: async () => assert.fail('no fetch') });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/subtitle', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 401);
    assert.equal((await res.json()).upgrade, true);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
  });

  it('refuses a signed-in non-buyer with 403 upgrade:true: uploads, chat, deletes, sessions, media and the socket address', async () => {
    const proxy = createDirectorProxy({ gateSecret, resolver: noBackend, checkAccess: freeUser, fetchImpl: async () => assert.fail('no fetch') });
    const cases = [
      ['POST', '/director-api/videodb/collection/default/video'],
      ['POST', '/director-api/videodb/collection/default/upload'],
      ['POST', '/director-api/chat'],
      ['POST', '/director-api/agent'],
      ['DELETE', '/director-api/session/123'],
      ['GET', '/director-api/session'],
      ['GET', '/director-api/videodb/collection'],
      ['GET', '/director-api/_endpoint'],
    ];
    for (const [method, path] of cases) {
      const res = await proxy(new Request(`https://smartvid.app${path}`, { method, body: method === 'POST' ? '{}' : undefined }));
      assert.equal(res.status, 403, `${method} ${path}`);
      assert.equal((await res.json()).upgrade, true);
    }
  });

  it('forwards a buyer\'s request without passing the Clerk token on to the backend', async () => {
    const seen = [];
    const proxy = createDirectorProxy({ gateSecret,
      resolver: resolverAt(BEAM),
      checkAccess: async (req) => (req.headers.get('authorization') === 'Bearer good' ? { ok: true, userId: 'u' } : { ok: false, status: 401, body: {} }),
      fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response('{}'); },
    });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/subtitle', { method: 'POST', body: '{}', headers: { authorization: 'Bearer good' } }));
    assert.equal(res.status, 200);
    assert.equal(seen[0].url, `${BEAM}/render/agent/subtitle`);
    assert.equal(seen[0].init.headers.get('authorization'), null);
  });

  it('only GET/HEAD /health counts as the liveness read', () => {
    assert.equal(isHealthRead('GET', '/health'), true);
    assert.equal(isHealthRead('HEAD', '/health/'), true);
    assert.equal(isHealthRead('GET', '/config/check'), false);
    assert.equal(isHealthRead('POST', '/health'), false);
    assert.equal(isHealthRead('GET', '/session'), false);
  });
});

describe('director proxy: signs for the backend gate', () => {
  const T = 1_700_000_000_000;

  it('signs the method, decoded path, time and verified user; never forwards a client\'s own gate headers', async () => {
    const seen = [];
    const proxy = createDirectorProxy({
      gateSecret, now: () => T, resolver: resolverAt(BEAM), checkAccess: async () => ({ ok: true, userId: 'user_alice' }),
      fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response('{}'); },
    });
    await proxy(new Request('https://smartvid.app/director-api/session/caf%C3%A9%201?x=1', {
      method: 'DELETE', headers: { 'x-director-user': 'user_bob', 'x-director-sig': 'forged', 'x-director-ts': '1' },
    }));
    const h = seen[0].init.headers;
    assert.equal(seen[0].url, `${BEAM}/session/caf%C3%A9%201?x=1`);
    assert.equal(h.get('x-director-user'), 'user_alice');
    assert.equal(h.get('x-director-ts'), '1700000000');
    assert.equal(h.get('x-director-sig'), gateSignature(GATE_SECRET, 'DELETE', '/session/caf\u00e9 1', '1700000000', 'user_alice'));
  });

  it('includes a path prefix of the registered address in what it signs', async () => {
    const seen = [];
    const proxy = createDirectorProxy({ gateSecret, now: () => T, resolver: resolverAt(`${BEAM}/svc`), checkAccess: buyer, fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response('{}'); } });
    await proxy(new Request('https://smartvid.app/director-api/session'));
    assert.equal(seen[0].init.headers.get('x-director-sig'), gateSignature(GATE_SECRET, 'GET', '/svc/session', '1700000000', 'user_buyer'));
  });

  it('fails closed, without waking the backend, when the gate secret is missing or short', async () => {
    for (const secret of ['', 'short']) {
      const proxy = createDirectorProxy({ gateSecret: () => secret, resolver: resolverAt(BEAM), checkAccess: buyer, fetchImpl: async () => assert.fail('no fetch') });
      const res = await proxy(new Request('https://smartvid.app/director-api/session'));
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error, 'DIRECTOR_GATE_NOT_CONFIGURED');
    }
  });

  it('refuses a path with a control character or a broken escape', async () => {
    const proxy = createDirectorProxy({ gateSecret, resolver: resolverAt(BEAM), checkAccess: buyer, fetchImpl: async () => assert.fail('no fetch') });
    for (const p of ['/director-api/session/a%0Ab', '/director-api/session/%E0%A4%A']) {
      assert.equal((await proxy(new Request(`https://smartvid.app${p}`))).status, 400, p);
    }
    assert.equal(signablePath('/a%2Fb'), '/a/b');
  });

  it('matches the backend\'s test vectors (apps/director/backend/tests/test_gate.py)', () => {
    const secret = 'director-gate-test-vector-0123456789abcdef';
    assert.equal(gateSignature(secret, 'POST', '/api/render/agent/subtitle', '1700000000', 'user_2TestVector'),
      '76da932c981594a5e3afcda1e6758c0f7f87b8274f25c591733b410b31ddd6f1');
    assert.equal(gateSignature(secret, 'GET', '/session/caf\u00e9 1', '1700000000', 'user_2TestVector'),
      '07058be183bc6220ade9f54a350177fcff13f1e06aa4a1e2f1373d9d15da7d63');
    const h = signDirectorRequest({ secret, method: 'post', path: '/api/render/agent/subtitle', userId: 'user_2TestVector', now: T });
    assert.equal(h['X-Director-Sig'], '76da932c981594a5e3afcda1e6758c0f7f87b8274f25c591733b410b31ddd6f1');
    assert.throws(() => signDirectorRequest({ secret, method: 'GET', path: '/', userId: 'user\nbob' }));
  });
});

describe('paid-access check', () => {
  const req = (token) => new Request('https://smartvid.app/director-api/chat', { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {} });
  const clerkUser = (legacy, status = 200) => async () => new Response(JSON.stringify({ public_metadata: { legacy_access: legacy } }), { status });

  it('reads the Billing feature from the fea claim', () => {
    assert.equal(claimsHavePaidFeature({ fea: 'u:smartvideo_full_access' }), true);
    assert.equal(claimsHavePaidFeature({ fea: 'o:team,u:smartvideo_full_access' }), true);
    assert.equal(claimsHavePaidFeature({ fea: 'u:something_else' }), false);
    assert.equal(claimsHavePaidFeature({ features: [{ slug: 'smartvideo_full_access' }] }), true);
    assert.equal(claimsHavePaidFeature({}), false);
  });

  it('no token or a bad token: 401 sign in, upgrade:true', async () => {
    const check = createPaidAccessCheck({ verify: async () => null, fetchImpl: async () => assert.fail('no lookup') });
    for (const r of [req(null), req('bad')]) {
      const out = await check(r);
      assert.equal(out.ok, false);
      assert.equal(out.status, 401);
      assert.equal(out.body.upgrade, true);
    }
  });

  it('a buyer through Clerk Billing passes without a Clerk lookup', async () => {
    const check = createPaidAccessCheck({ verify: async () => ({ userId: 'u1', claims: { fea: 'u:smartvideo_full_access' } }), fetchImpl: async () => assert.fail('no lookup') });
    assert.deepEqual(await check(req('t')), { ok: true, userId: 'u1' });
  });

  it('a legacy buyer passes; the lookup is cached for a minute', async () => {
    let lookups = 0;
    const check = createPaidAccessCheck({
      verify: async () => ({ userId: 'u2', claims: {} }),
      secretKey: () => 'sk_test_x',
      fetchImpl: async (url, init) => { lookups += 1; assert.match(url, /\/users\/u2$/); assert.equal(init.headers.Authorization, 'Bearer sk_test_x'); return clerkUser(true)(); },
    });
    assert.equal((await check(req('t'))).ok, true);
    assert.equal((await check(req('t'))).ok, true);
    assert.equal(lookups, 1);
  });

  it('keeps the legacy cache small: expired entries go, and it never grows past its cap', async () => {
    let t = 0;
    let user = 0;
    const check = createPaidAccessCheck({
      verify: async () => ({ userId: `u${++user}`, claims: {} }),
      secretKey: () => 'sk', fetchImpl: clerkUser(false), now: () => t, cacheMax: 3,
    });
    for (let i = 0; i < 5; i++) await check(req('t'));
    assert.equal(check.cacheSize(), 3);
    t += 61_000; // every entry has expired
    await check(req('t'));
    assert.equal(check.cacheSize(), 1);
  });

  it('signed in without a purchase: 403 PAYMENT_REQUIRED, upgrade:true', async () => {
    const check = createPaidAccessCheck({ verify: async () => ({ userId: 'u3', claims: {} }), secretKey: () => 'sk', fetchImpl: clerkUser(false) });
    const out = await check(req('t'));
    assert.equal(out.status, 403);
    assert.equal(out.body.error, 'PAYMENT_REQUIRED');
    assert.equal(out.body.upgrade, true);
  });

  it('fails closed with 503 when the purchase cannot be checked', async () => {
    const lookupDown = createPaidAccessCheck({ verify: async () => ({ userId: 'u4', claims: {} }), secretKey: () => 'sk', fetchImpl: clerkUser(true, 500) });
    const noSecret = createPaidAccessCheck({ verify: async () => ({ userId: 'u4', claims: {} }), secretKey: () => '', fetchImpl: async () => assert.fail('no lookup') });
    for (const check of [lookupDown, noSecret]) {
      const out = await check(req('t'));
      assert.equal(out.ok, false);
      assert.equal(out.status, 503);
      assert.equal(out.body.upgrade, false);
    }
  });
});
