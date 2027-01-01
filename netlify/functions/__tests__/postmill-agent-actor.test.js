/* global Request */
// @vitest-environment node
/**
 * The Postmill agent actor token on the remix host: the entitlement function, the read routes that accept it, and the routes that must not.
 * Tokens are really signed (Ed25519, services/postmill/host-core createActorTokenMinter); Clerk is a fake. Nothing here touches a network.
 */
import { generateKeyPairSync } from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import { createActorTokenMinter } from '../../../services/postmill/host-core/src/actorToken.ts';
import { signBridgeToken } from '../../../services/postmill/bridge/src/token.ts';
import { BRIDGE_AUDIENCE } from '../../../services/postmill/bridge/src/protocol.ts';
import { createReplayGuard, verifyActorRequest, actorMayUseRoute, ACTOR_READ_ROUTES } from '../_shared/postmillActorAuth.js';
import { createHandler as entitlementHandler } from '../postmill-agent-entitlement.js';
import { createHandler as readHandler, withAuth } from '../agent-read-api.js';

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://example.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'service-role-key';
process.env.INTERNAL_FUNCTION_SECRET ||= 'internal-secret';

const ORIGIN = 'https://postmill.example.com';
const NOW = 1_800_000_000_000;
const keys = () => { const k = generateKeyPairSync('ed25519'); return { pub: k.publicKey.export({ type: 'spki', format: 'pem' }), priv: k.privateKey.export({ type: 'pkcs8', format: 'pem' }) }; };
const K = keys();
const OTHER = keys();
const ENV = { POSTMILL_AGENT_ACTOR_PUBLIC_KEY: K.pub, POSTMILL_AGENT_ACTOR_ORIGINS: ORIGIN };
let n = 0;
const mintAt = (userId, { priv = K.priv, now = NOW } = {}) =>
  createActorTokenMinter({ privateKeyPem: priv, appId: 'smartvid', origin: ORIGIN, confirmCustomer: async () => true, now: () => now, randomId: () => `jti${++n}${'x'.repeat(10)}` })({ orgId: 'org1', userId });
// Clerk fake: who is paid by legacy_access; 'user_down' makes the lookup fail; 'user_ghost' does not exist.
const paidFake = async ({ userId }) => ({ user_paid: { paid: true, checkFailed: false }, user_paid2: { paid: true, checkFailed: false }, user_free: { paid: false, checkFailed: false }, user_down: { paid: false, checkFailed: true }, user_ghost: { paid: false, checkFailed: true } })[userId] || { paid: false, checkFailed: true };
const mint = mintAt;
const deps = (over = {}) => ({ env: ENV, now: () => NOW, paid: paidFake, replay: createReplayGuard({ now: () => NOW }), ...over });
const ev = (token, extra = {}) => ({ httpMethod: 'GET', headers: token ? { authorization: `Bearer ${token}` } : {}, ...extra });

describe('postmill-agent-entitlement', () => {
  it('200 entitled for a valid token of a paid customer', async () => {
    const res = await entitlementHandler(deps())(ev(await mint('user_paid')));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ ok: true, entitled: true });
  });
  it('403 for an unpaid customer', async () => {
    const res = await entitlementHandler(deps())(ev(await mint('user_free')));
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(res.body).error).toBe('not_entitled');
  });
  it('denies (502, never entitled) when the lookup failed or the user is unknown', async () => {
    for (const u of ['user_down', 'user_ghost']) {
      const res = await entitlementHandler(deps())(ev(await mint(u)));
      expect(res.statusCode).toBe(502);
      expect(res.body).not.toContain('entitled":true');
    }
  });
  it('denies when the paid provider throws', async () => {
    const res = await entitlementHandler(deps({ paid: async () => { throw new Error('boom'); } }))(ev(await mint('user_paid')));
    expect(res.statusCode).toBe(502);
  });
  it('401 without a token, with garbage, and with a token signed by another key', async () => {
    const h = entitlementHandler(deps());
    expect((await h(ev(null))).statusCode).toBe(401);
    expect((await h(ev('not.a.jwt'))).statusCode).toBe(401);
    expect((await h(ev(await mint('user_paid', { priv: OTHER.priv })))).statusCode).toBe(401);
  });
  it('401 for an expired token', async () => {
    const res = await entitlementHandler(deps())(ev(await mint('user_paid', { now: NOW - 3_600_000 })));
    expect(res.statusCode).toBe(401);
  });
  it('401 for the wrong scope (render, or render+agent) even with the right key', async () => {
    const sign = (scope) => signBridgeToken({ alg: 'EdDSA', privateKey: K.priv }, { iss: 'smartvid', aud: BRIDGE_AUDIENCE, iat: NOW / 1000, exp: NOW / 1000 + 60, jti: `scope${scope.join('')}12345`, batchId: 'agent-actor-token', origin: ORIGIN, scope, sub: 'user_paid' });
    for (const scope of [['render'], ['render', 'agent']]) {
      const res = await entitlementHandler(deps())(ev(await sign(scope)));
      expect(res.statusCode).toBe(401);
    }
  });
  it('401 for a token minted for the other app (go) and for a wrong origin', async () => {
    const goTok = await createActorTokenMinter({ privateKeyPem: K.priv, appId: 'go', origin: ORIGIN, confirmCustomer: async () => true, now: () => NOW })({ orgId: 'o', userId: 'user_paid' });
    expect((await entitlementHandler(deps())(ev(goTok))).statusCode).toBe(401);
    expect((await entitlementHandler(deps({ env: { ...ENV, POSTMILL_AGENT_ACTOR_ORIGINS: 'https://evil.example.com' } }))(ev(await mint('user_paid')))).statusCode).toBe(401);
  });
  it('503 when not configured; 405 for other methods', async () => {
    expect((await entitlementHandler(deps({ env: {} }))(ev(await mint('user_paid')))).statusCode).toBe(503);
    expect((await entitlementHandler(deps())({ ...ev(await mint('user_paid')), httpMethod: 'POST' })).statusCode).toBe(405);
  });
  it('replay guard: the same token twice is refused the second time; a fresh token passes', async () => {
    const d = deps();
    const h = entitlementHandler(d);
    const t = await mint('user_paid');
    expect((await h(ev(t))).statusCode).toBe(200);
    const second = await h(ev(t));
    expect(second.statusCode).toBe(401);
    expect(JSON.parse(second.body).error).toBe('replayed_token');
    expect((await h(ev(await mint('user_paid')))).statusCode).toBe(200);
  });
  it('a browser Clerk-style token is not an actor token (401)', async () => {
    const res = await entitlementHandler(deps())(ev('eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyX3BhaWQifQ.sig'));
    expect(res.statusCode).toBe(401);
  });
});

describe('replay guard', () => {
  it('forgets a jti after its expiry and refuses new ones at capacity', () => {
    let t = NOW;
    const g = createReplayGuard({ max: 2, now: () => t });
    expect(g.claim('a-aaaaaaaa', NOW / 1000 + 60)).toBe(true);
    expect(g.claim('b-bbbbbbbb', NOW / 1000 + 60)).toBe(true);
    expect(g.claim('c-cccccccc', NOW / 1000 + 60)).toBe(false);
    t = NOW + 61_000;
    expect(g.claim('c-cccccccc', t / 1000 + 60)).toBe(true);
    expect(g.claim('', 1)).toBe(false);
  });
});

describe('agent-read-api accepts the actor token on its GET routes', () => {
  const rows = { content_library: [{ id: 'a1', uploaded_by: 'user_paid', type: 'image', source: 'upload', filename: 'a.png', url: 'https://cdn.example.com/a.png', created_at: '2026-12-01T00:00:00Z' }, { id: 'b1', uploaded_by: 'user_paid2', type: 'image', source: 'upload', filename: 'b.png', url: 'https://cdn.example.com/b.png', created_at: '2026-12-02T00:00:00Z' }] };
  const seen = [];
  const fetchImpl = async (url) => { const [path, q = ''] = String(url).split('/rest/v1/')[1].split('?'); seen.push(path + '?' + q); const own = new URLSearchParams(q).get('uploaded_by'); return { ok: true, status: 200, text: async () => JSON.stringify((rows[path] || []).filter((r) => `eq.${r.uploaded_by}` === own)) }; };
  const wrapped = (d = deps()) => withAuth(readHandler({ fetchImpl, env: { SUPABASE_URL: 'https://db.example.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }, paid: async () => { throw new Error('Clerk path must not run for an agent'); } }), { verifyToken: async () => null, verifyActor: (h) => verifyActorRequest(h, d) });
  const lib = (token) => ({ httpMethod: 'GET', path: '/.netlify/functions/agent-read-api/library', queryStringParameters: {}, headers: { authorization: `Bearer ${token}` } });

  it('lists only the token subject\'s rows (tenant isolation), even when the query names someone else', async () => {
    const res = await wrapped()({ ...lib(await mint('user_paid')), queryStringParameters: { userId: 'user_paid2', uploaded_by: 'user_paid2' } });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).assets.map((a) => a.id)).toEqual(['a1']);
    expect(seen.at(-1)).toContain('uploaded_by=eq.user_paid');
  });
  it('an unpaid customer is 403 and nothing is read', async () => {
    seen.length = 0;
    const res = await wrapped()(lib(await mint('user_free')));
    expect(res.statusCode).toBe(403);
    expect(seen).toEqual([]);
  });
  it('wrong key, expired and replayed tokens are 401', async () => {
    const w = wrapped();
    expect((await w(lib(await mint('user_paid', { priv: OTHER.priv })))).statusCode).toBe(401);
    expect((await w(lib(await mint('user_paid', { now: NOW - 3_600_000 })))).statusCode).toBe(401);
    const t = await mint('user_paid');
    expect((await w(lib(t))).statusCode).toBe(200);
    expect((await w(lib(t))).statusCode).toBe(401);
  });
  it('the outreach campaigns route does not re-run the Clerk paid check for an agent (the token step already did)', async () => {
    const res = await wrapped()({ ...lib(await mint('user_paid')), path: '/.netlify/functions/agent-read-api/campaigns' });
    expect(res.statusCode).not.toBe(403);
  });
  it('a write method with an actor token never reaches the handler (405 from the function, 403 from the allow-list)', async () => {
    const res = await wrapped()({ ...lib(await mint('user_paid')), httpMethod: 'POST' });
    expect([403, 405]).toContain(res.statusCode);
  });
});

describe('where an actor token may be used', () => {
  it('allows exactly the read routes, by method and path', () => {
    for (const r of ACTOR_READ_ROUTES) { const [m, p] = r.split(' '); expect(actorMayUseRoute(m, p)).toBe(true); expect(actorMayUseRoute(m, `${p}/`)).toBe(true); }
    expect(ACTOR_READ_ROUTES.filter((r) => r.startsWith('POST'))).toEqual(['POST /api/personalization/find-businesses']);
  });
  it.each([
    ['POST', '/api/personalization/business-profiles'],
    ['DELETE', '/api/personalization/business-profiles'],
    ['POST', '/api/personalization/bulk-campaigns'],
    ['DELETE', '/api/personalization/bulk-campaigns'],
    ['GET', '/api/personalization/find-businesses'],
    ['POST', '/api/postmill/agent-entitlement'],
    ['POST', '/api/postmill/bridge-token'],
    ['POST', '/api/postmill/approvals'],
    ['GET', '/api/postmill/approvals'],
    ['POST', '/api/personalization/leads'],
    ['POST', '/api/personalization/discover-assets'],
    ['POST', '/api/api/v1/anything'],
  ])('%s %s is not allowed', (m, p) => { expect(actorMayUseRoute(m, p)).toBe(false); });
});

describe('personalization-api accepts the actor token only on its read routes', () => {
  const mint = (u, o = {}) => mintAt(u, { now: Date.now(), ...o });
  const setup = async () => {
    vi.resetModules();
    process.env.POSTMILL_AGENT_ACTOR_PUBLIC_KEY = K.pub;
    process.env.POSTMILL_AGENT_ACTOR_ORIGINS = ORIGIN;
    vi.doMock('../_shared/paidAccess.js', () => ({ checkPaidAccess: async ({ userId }) => paidFake({ userId }), hasPaidAccess: async () => false, claimsHaveFeature: () => false }));
    // The actor path's paid provider adds a Clerk Billing lookup (billingPaidAccess.js, tested in postmill-billing-access.test.js); here it answers like the fake so nothing reaches a network.
    vi.doMock('../_shared/billingPaidAccess.js', () => ({ checkServerPaidAccess: async ({ userId }) => paidFake({ userId }), billingAccess: async () => ({ paid: false, checkFailed: false }) }));
    vi.doMock('../_shared/clerkAuth.js', () => ({ verifyClerkToken: vi.fn(async () => null) }));
    return (await import('../personalization-api.mts')).default;
  };
  const call = (h, method, path, token, init = {}) => h(new Request(`http://localhost${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...init }), { waitUntil() {} });

  it('the actor token is refused (401, signed out) on write routes of the same function', async () => {
    const h = await setup();
    for (const [m, p] of [['POST', '/api/personalization/business-profiles'], ['DELETE', '/api/personalization/business-profiles'], ['POST', '/api/personalization/bulk-campaigns'], ['DELETE', '/api/personalization/bulk-campaigns'], ['POST', '/api/personalization/leads']]) {
      const res = await call(h, m, p, await mint('user_paid'), m === 'POST' ? { body: '{}' } : {});
      expect(res.status, `${m} ${p}`).toBe(401);
    }
  });
  it('GET business-profiles and bulk-campaigns pass auth for a paid customer and 403 for an unpaid one', async () => {
    const h = await setup();
    for (const p of ['/api/personalization/business-profiles', '/api/personalization/bulk-campaigns']) {
      const paidRes = await call(h, 'GET', p, await mint('user_paid'));
      expect(paidRes.status, p).not.toBe(401);
      expect(paidRes.status, p).not.toBe(403);
      expect((await call(h, 'GET', p, await mint('user_free'))).status, p).toBe(403);
      const bad = await call(h, 'GET', p, await mint('user_paid', { priv: OTHER.priv }));
      expect(bad.status, p).toBe(401);
    }
  });
  it('POST find-businesses passes auth with the actor token (then fails validation, 400, not 401/403)', async () => {
    const h = await setup();
    const res = await call(h, 'POST', '/api/personalization/find-businesses', await mint('user_paid'), { body: JSON.stringify({ niche: 'zzz-not-a-niche', location: 'Austin, TX' }) });
    expect(res.status).toBe(400);
    const unpaid = await call(h, 'POST', '/api/personalization/find-businesses', await mint('user_free'), { body: '{}' });
    expect(unpaid.status).toBe(403);
  });
  it('without the public key configured the actor token gets 503 on an allowed route', async () => {
    const h = await setup();
    delete process.env.POSTMILL_AGENT_ACTOR_PUBLIC_KEY;
    const res = await call(h, 'GET', '/api/personalization/business-profiles', await mint('user_paid'));
    expect(res.status).toBe(503);
  });
});

describe('stock search routes (Openverse, Pexels, Pixabay) are public, so they are NOT on the actor allow-list', () => {
  const STOCK = [
    ['openverse', 'picker/images/search'], ['openverse', 'picker/audio/search'],
    ['pexels', 'photos/search'], ['pexels', 'videos/search'],
    ['pixabay', 'images/search'], ['pixabay', 'videos/search'],
  ];
  it('the allow-list is exactly the 7 known entries: no stock route, no new write', () => {
    expect([...ACTOR_READ_ROUTES].sort()).toEqual([
      'GET /api/assets/library', 'GET /api/landing-pages', 'GET /api/outreach/campaigns', 'GET /api/personalization/bulk-campaigns',
      'GET /api/personalization/business-profiles', 'GET /api/postmill/agent-entitlement', 'POST /api/personalization/find-businesses',
    ]);
    expect(ACTOR_READ_ROUTES.filter((r) => /openverse|pexels|pixabay/.test(r))).toEqual([]);
  });
  it.each(STOCK.flatMap(([n, p]) => [['GET', `/api/${n}/${p}`], ['POST', `/api/${n}/${p}`]]))('%s %s is refused for an actor token (the route needs none)', (m, p) => {
    expect(actorMayUseRoute(m, p)).toBe(false);
  });
  it('the agent tools paths are served by the function routes, and the function ignores the actor bearer (server key only)', async () => {
    const fetchSpy = vi.fn(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ results: [], photos: [], videos: [], hits: [], page_count: 0, result_count: 0 }) }));
    const realFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy;
    process.env.PEXELS_API_KEY = 'server-pexels-key'; process.env.PIXABAY_API_KEY = 'server-pixabay-key';
    try {
      const token = await mintAt('user_paid', { now: Date.now() });
      for (const [name, sub] of STOCK) {
        const mod = await import(`../${name}.js`);
        const res = await mod.handler({ httpMethod: 'GET', path: `/api/${name}/${sub}`, queryStringParameters: { query: 'rain', q: 'rain' }, headers: { authorization: `Bearer ${token}` } });
        expect(res.statusCode, `${name}/${sub}`).toBe(200);
        const upstream = fetchSpy.mock.calls.at(-1);
        expect(JSON.stringify(upstream)).not.toContain(token);
      }
      expect(fetchSpy).toHaveBeenCalledTimes(STOCK.length);
      const bad = await (await import('../pexels.js')).handler({ httpMethod: 'POST', path: '/api/pexels/photos/search', queryStringParameters: { query: 'x' }, headers: {} });
      expect(bad.statusCode).toBe(405);
    } finally { globalThis.fetch = realFetch; }
  });
});
