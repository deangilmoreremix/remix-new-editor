import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDirectorProxy, isOpenRequest } from './directorProxy.mjs';
import { createPaidAccessCheck, claimsHavePaidFeature } from './paidAccess.mjs';

const BEAM = 'https://abcd1234-10000.app.beam.cloud';
const resolverAt = (url) => { const r = { invalidated: 0, get: async () => url, invalidate: () => { r.invalidated += 1; } }; return r; };
// The behaviour tests below are about forwarding, so they stand in a buyer; the paid-access tests are at the end.
const buyer = async () => ({ ok: true, userId: 'user_buyer' });

describe('director proxy', () => {
  it('forwards the path and query to the registered address and drops cookies', async () => {
    const seen = [];
    const proxy = createDirectorProxy({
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
    const proxy = createDirectorProxy({ checkAccess: buyer, resolver: resolverAt(BEAM), fetchImpl: async (_u, init) => { body = Buffer.from(init.body).toString(); return new Response('{}'); } });
    await proxy(new Request('https://smartvid.app/director-api/chat', { method: 'POST', body: '{"message":"hi"}', headers: { 'content-type': 'application/json' } }));
    assert.equal(body, '{"message":"hi"}');
  });

  it('answers 503 starting with Retry-After when the backend does not answer, and looks the address up again next time', async () => {
    const resolver = resolverAt(BEAM);
    const proxy = createDirectorProxy({ checkAccess: buyer, resolver, fetchImpl: async () => { throw new Error('timeout'); } });
    const res = await proxy(new Request('https://smartvid.app/director-api/config/check'));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('Retry-After'), '10');
    assert.equal((await res.json()).starting, true);
    assert.equal(resolver.invalidated, 1);
  });

  it('says so when no address is registered', async () => {
    const proxy = createDirectorProxy({ checkAccess: buyer, resolver: resolverAt(null), fetchImpl: async () => assert.fail('no fetch') });
    const res = await proxy(new Request('https://smartvid.app/director-api/config/check'));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).starting, false);
  });

  it('hands the browser the socket address', async () => {
    const proxy = createDirectorProxy({ checkAccess: buyer, resolver: resolverAt(BEAM), fetchImpl: async () => assert.fail('no fetch') });
    const res = await proxy(new Request('https://smartvid.app/director-api/_endpoint'));
    assert.deepEqual(await res.json(), { url: BEAM });
  });
  it('never replays a POST that timed out: it may still be running on the backend', async () => {
    const resolver = resolverAt(BEAM);
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    const proxy = createDirectorProxy({ checkAccess: buyer, resolver, fetchImpl: async () => { throw timeout; } });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/clip', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 504);
    assert.equal((await res.json()).starting, false);
  });

  it('says starting for a POST whose connection was refused, since it never reached the backend', async () => {
    const resolver = resolverAt(BEAM);
    const refused = new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    const proxy = createDirectorProxy({ checkAccess: buyer, resolver, fetchImpl: async () => { throw refused; } });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/clip', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).starting, true);
    assert.equal(resolver.invalidated, 1);
  });

  it("turns Beam's 502 on a read into starting, but passes a POST's 502 through", async () => {
    const proxy = createDirectorProxy({ checkAccess: buyer, resolver: resolverAt(BEAM), fetchImpl: async () => new Response('bad gateway', { status: 502 }) });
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

  it('lets anyone load the health and config reads the studio shows', async () => {
    let checked = 0;
    const proxy = createDirectorProxy({
      resolver: resolverAt(BEAM),
      checkAccess: async () => { checked += 1; return { ok: false, status: 401, body: {} }; },
      fetchImpl: async () => new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }),
    });
    for (const path of ['/director-api/health', '/director-api/config/check', '/director-api/config/check/']) {
      assert.equal((await proxy(new Request(`https://smartvid.app${path}`))).status, 200, path);
    }
    assert.equal(checked, 0);
  });

  it('refuses a visitor an agent run with 401 upgrade:true, before the backend is looked up', async () => {
    const proxy = createDirectorProxy({ resolver: noBackend, checkAccess: visitor, fetchImpl: async () => assert.fail('no fetch') });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/subtitle', { method: 'POST', body: '{}' }));
    assert.equal(res.status, 401);
    assert.equal((await res.json()).upgrade, true);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
  });

  it('refuses a signed-in non-buyer with 403 upgrade:true: uploads, chat, deletes, sessions, media and the socket address', async () => {
    const proxy = createDirectorProxy({ resolver: noBackend, checkAccess: freeUser, fetchImpl: async () => assert.fail('no fetch') });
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
    const proxy = createDirectorProxy({
      resolver: resolverAt(BEAM),
      checkAccess: async (req) => (req.headers.get('authorization') === 'Bearer good' ? { ok: true, userId: 'u' } : { ok: false, status: 401, body: {} }),
      fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response('{}'); },
    });
    const res = await proxy(new Request('https://smartvid.app/director-api/render/agent/subtitle', { method: 'POST', body: '{}', headers: { authorization: 'Bearer good' } }));
    assert.equal(res.status, 200);
    assert.equal(seen[0].url, `${BEAM}/render/agent/subtitle`);
    assert.equal(seen[0].init.headers.get('authorization'), null);
  });

  it('only health and config reads are open', () => {
    assert.equal(isOpenRequest('GET', '/health'), true);
    assert.equal(isOpenRequest('HEAD', '/config/check'), true);
    assert.equal(isOpenRequest('POST', '/health'), false);
    assert.equal(isOpenRequest('GET', '/_endpoint'), false);
    assert.equal(isOpenRequest('GET', '/session'), false);
    assert.equal(isOpenRequest('GET', '/videodb/collection/default/video/v1/generate_url'), false);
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
