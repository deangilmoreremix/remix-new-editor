import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { createHandler, bridgeOrigins, BRIDGE_APP_ID, BRIDGE_TOKEN_TTL_SEC } from '../postmill-bridge-token.js';
// Contract check: what this function mints must be accepted by the bridge's OWN verifier (host side of the Bulk Create bridge), and nothing else.
import { MAX_BRIDGE_TOKEN_TTL_SEC, verifyBridgeToken } from '../../../services/postmill/bridge/src/token.ts';
import { createHostVerifier } from '../../../services/postmill/bridge/src/verifier.ts';
import { buildEnvelope } from '../../../services/postmill/bridge/src/protocol.ts';
import { createInMemoryLedgerStore, createSpendLedger } from '../../../services/postmill/host-core/src/spendLedger.ts';
import { createInMemoryAgentStores } from '../../../services/postmill/host-core/src/agentSpend.ts';
import { createAgentReservationSweeper } from '../../../services/postmill/host-core/src/agentReservations.ts';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const other = generateKeyPairSync('ed25519');
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' });
const PUB = publicKey.export({ type: 'spki', format: 'pem' });
const POSTMILL = 'https://social.example';
const BATCH = 'batch_0123456789';
const NOW_MS = 1_800_000_000_000;
const NOW = NOW_MS / 1000;

const user = (over = {}) => ({ public_metadata: {}, ...over });
const clerk = (u) => async () => ({ ok: true, json: async () => u });
const ev = (auth, body, over = {}) => ({ httpMethod: 'POST', auth, body: body === undefined ? undefined : JSON.stringify(body), ...over });
const entitled = { userId: 'user_9', claims: { fea: 'u:smartvideo_full_access' } };
const req = (over = {}) => ({ appId: BRIDGE_APP_ID, origin: POSTMILL, batchId: BATCH, ...over });
const want = (over = {}) => ({ appId: BRIDGE_APP_ID, origin: POSTMILL, batchId: BATCH, scope: 'render', now: NOW + 5, ...over });
const verifyKey = { alg: 'EdDSA', publicKey: PUB };
const run = (h, e) => h(e).then((r) => ({ ...r, json: JSON.parse(r.body) }));

describe('postmill-bridge-token', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.CLERK_SECRET_KEY = 'sk';
    process.env.POSTMILL_BRIDGE_PRIVATE_KEY = PRIV;
    process.env.POSTMILL_URL = POSTMILL;
    delete process.env.POSTMILL_BRIDGE_ORIGINS;
    delete process.env.CONTEXT;
  });
  afterEach(() => { process.env = { ...env }; });
  // The ledger is an in-memory fake with the database's compare-and-swap semantics (NOT Supabase). default caps are far above the test amounts.
  const stores = new WeakMap();
  const ledgerFor = (caps = { dailyUsd: 50, monthlyUsd: 100 }) => { const store = createInMemoryLedgerStore(); const l = createSpendLedger({ store, caps, now: () => NOW_MS }); stores.set(l, store); return l; };
  const ledger_store_of = (l) => stores.get(l);
  const handler = (fetchImpl = clerk(user()), getLedger = () => ledgerFor()) => createHandler({ fetchImpl, now: () => NOW_MS, getLedger });

  it('rejects anonymous and non-POST callers', async () => {
    expect((await handler()(ev({}, req()))).statusCode).toBe(401);
    expect((await handler()(ev(undefined, req()))).statusCode).toBe(401);
    expect((await handler()({ httpMethod: 'GET', auth: entitled })).statusCode).toBe(405);
  });

  it('fails closed (503) when the key, the Clerk secret or every Postmill origin is missing', async () => {
    delete process.env.POSTMILL_BRIDGE_PRIVATE_KEY;
    expect((await handler()(ev(entitled, req()))).statusCode).toBe(503);
    process.env.POSTMILL_BRIDGE_PRIVATE_KEY = PRIV;
    delete process.env.CLERK_SECRET_KEY;
    expect((await handler()(ev(entitled, req()))).statusCode).toBe(503);
    process.env.CLERK_SECRET_KEY = 'sk';
    delete process.env.POSTMILL_URL;
    expect((await handler()(ev(entitled, req()))).statusCode).toBe(503);
    process.env.POSTMILL_URL = 'http://social.example'; // not https: not an origin, so none left
    expect((await handler()(ev(entitled, req({ origin: 'http://social.example' })))).statusCode).toBe(503);
    process.env.POSTMILL_URL = POSTMILL;
    process.env.POSTMILL_BRIDGE_PRIVATE_KEY = 'not a key';
    const bad = await run(handler(), ev(entitled, req()));
    expect(bad.statusCode).toBe(503);
    expect(bad.body).not.toContain('not a key');
  });

  it('round trip: the bridge verifier accepts the minted token for this app, origin and batch, with scope render only', async () => {
    const r = await run(handler(), ev(entitled, req()));
    expect(r.statusCode).toBe(200);
    expect(r.headers['Cache-Control']).toBe('no-store');
    expect(Object.keys(r.json).sort()).toEqual(['expiresAt', 'token']);
    const v = await verifyBridgeToken(r.json.token, verifyKey, want());
    expect(v.ok).toBe(true);
    expect(v.claims).toMatchObject({ iss: 'smartvid', aud: 'smartvideo-render-bridge', batchId: BATCH, origin: POSTMILL, scope: ['render'], sub: 'user_9' });
    expect(v.claims.spend).toBeUndefined();
    expect(v.claims.exp - v.claims.iat).toBe(BRIDGE_TOKEN_TTL_SEC);
    expect(BRIDGE_TOKEN_TTL_SEC).toBeLessThanOrEqual(MAX_BRIDGE_TOKEN_TTL_SEC);
    expect(r.json.expiresAt).toBe(v.claims.exp * 1000);
    // generate is never granted by this token
    expect(await verifyBridgeToken(r.json.token, verifyKey, want({ scope: 'generate' }))).toMatchObject({ ok: false, code: 'token-scope' });
  });

  it('works end to end through the host verifier a start-batch message passes', async () => {
    const r = await run(handler(), ev(entitled, req()));
    const verifier = createHostVerifier({ apps: { smartvid: { origins: [POSTMILL], key: verifyKey } }, now: () => NOW_MS + 5000 });
    const msg = buildEnvelope('cancel', 'smartvid', BATCH, {}, { now: NOW_MS + 5000, token: r.json.token });
    expect(await verifier.verify({ origin: POSTMILL, data: msg })).toMatchObject({ ok: true });
  });

  it('expires: refused after the lifetime, and the lifetime is under the bridge cap', async () => {
    const r = await run(handler(), ev(entitled, req()));
    expect((await verifyBridgeToken(r.json.token, verifyKey, want({ now: NOW + BRIDGE_TOKEN_TTL_SEC - 1 }))).ok).toBe(true);
    expect(await verifyBridgeToken(r.json.token, verifyKey, want({ now: NOW + BRIDGE_TOKEN_TTL_SEC + 1 }))).toMatchObject({ ok: false, code: 'token-expired' });
  });

  it('wrong app: the other app id is refused here, and this app token is useless as the other app', async () => {
    const refused = await run(handler(), ev(entitled, req({ appId: 'go' })));
    expect(refused.statusCode).toBe(400);
    expect(refused.json.error).toBe('wrong_app');
    expect((await run(handler(), ev(entitled, req({ appId: undefined })))).statusCode).toBe(400);
    const r = await run(handler(), ev(entitled, req()));
    expect(await verifyBridgeToken(r.json.token, verifyKey, want({ appId: 'go' }))).toMatchObject({ ok: false, detail: 'wrong-app' });
    const verifier = createHostVerifier({ apps: { go: { origins: [POSTMILL], key: verifyKey } }, now: () => NOW_MS + 5000 });
    const msg = buildEnvelope('cancel', 'go', BATCH, {}, { now: NOW_MS + 5000, token: r.json.token });
    expect(await verifier.verify({ origin: POSTMILL, data: msg })).toMatchObject({ ok: false, code: 'bad-token' });
  });

  it('a verifier holding a different key rejects it', async () => {
    const r = await run(handler(), ev(entitled, req()));
    const otherKey = { alg: 'EdDSA', publicKey: other.publicKey.export({ type: 'spki', format: 'pem' }) };
    expect(await verifyBridgeToken(r.json.token, otherKey, want())).toMatchObject({ ok: false, detail: 'bad-signature' });
  });

  it('missing entitlement: no token (403), whatever the request says', async () => {
    const none = await run(handler(), ev({ userId: 'user_9', claims: {} }, req()));
    expect(none.statusCode).toBe(403);
    expect(none.json).toEqual({ error: 'not_entitled' });
    expect(none.body).not.toContain('token');
    expect((await run(handler(), ev({ userId: 'user_9', claims: { fea: 'u:something_else' } }, req()))).statusCode).toBe(403);
    // a user id in the body or the claims of someone else changes nothing: only the verified session counts
    expect((await run(handler(), ev({ userId: 'user_9', claims: {} }, { ...req(), userId: 'user_1', claims: { fea: 'u:smartvideo_full_access' } }))).statusCode).toBe(403);
  });

  it('legacy_access in Clerk public metadata is entitled; a failed Clerk lookup is 502 with no details', async () => {
    const legacy = await run(handler(clerk(user({ public_metadata: { legacy_access: true } }))), ev({ userId: 'u', claims: {} }, req()));
    expect(legacy.statusCode).toBe(200);
    const down = await run(handler(async () => ({ ok: false, status: 500 })), ev({ userId: 'u', claims: {} }, req()));
    expect(down.statusCode).toBe(502);
    expect(down.body).not.toContain('sk');
  });

  it('a feature in the session token needs no Clerk lookup', async () => {
    let calls = 0;
    const r = await run(handler(async () => { calls += 1; return { ok: true, json: async () => user() }; }), ev(entitled, req()));
    expect(r.statusCode).toBe(200);
    expect(calls).toBe(0);
  });

  it('only configured Postmill origins get a token (exact match)', async () => {
    for (const origin of ['https://evil.example', 'https://social.example.evil.com', 'https://social.example/', 'http://social.example', 'null', '*', undefined, 7]) {
      const r = await run(handler(), ev(entitled, req({ origin })));
      expect(r.statusCode, String(origin)).toBe(403);
      expect(r.json).toEqual({ error: 'origin_not_allowed' });
    }
    process.env.POSTMILL_BRIDGE_ORIGINS = 'https://a.example, https://b.example';
    expect((await run(handler(), ev(entitled, req({ origin: 'https://b.example' })))).statusCode).toBe(200);
    expect((await run(handler(), ev(entitled, req({ origin: POSTMILL })))).statusCode).toBe(403);
    // and the token is bound to the origin it was minted for
    const r = await run(handler(), ev(entitled, req({ origin: 'https://b.example' })));
    expect(await verifyBridgeToken(r.json.token, verifyKey, want({ origin: 'https://a.example' }))).toMatchObject({ ok: false, code: 'token-origin-mismatch' });
  });

  it('batch id must be well formed and the token is bound to it', async () => {
    for (const batchId of [undefined, '', 'short', 'has space in it', 'x'.repeat(65), 12345678, '../../etc/passwd']) {
      expect((await run(handler(), ev(entitled, req({ batchId })))).statusCode, String(batchId)).toBe(400);
    }
    const r = await run(handler(), ev(entitled, req()));
    expect(await verifyBridgeToken(r.json.token, verifyKey, want({ batchId: 'batch_other_one' }))).toMatchObject({ ok: false, code: 'token-batch-mismatch' });
  });

  it('never issues generate or spend, even when the request asks for them', async () => {
    const r = await run(handler(), ev(entitled, { ...req(), scope: ['render', 'generate'], scopes: ['generate'], spend: { approved: true, maxJobs: 5, maxSpendUsd: 50 }, sub: 'user_1', exp: 9_999_999_999, ttl: 99999 }));
    expect(r.statusCode).toBe(200);
    const v = await verifyBridgeToken(r.json.token, verifyKey, want());
    expect(v.claims.scope).toEqual(['render']);
    expect(v.claims.spend).toBeUndefined();
    expect(v.claims.sub).toBe('user_9');
    expect(v.claims.exp - v.claims.iat).toBe(BRIDGE_TOKEN_TTL_SEC);
  });

  describe('paid generation (off unless the operator enables it with both ceilings)', () => {
    const on = (jobs = '20', usd = '10') => { process.env.POSTMILL_BRIDGE_PAID_GENERATION = '1'; process.env.POSTMILL_BRIDGE_MAX_JOBS = jobs; process.env.POSTMILL_BRIDGE_MAX_SPEND_USD = usd; };
    const ask = (spend, h = handler()) => run(h, ev(entitled, { ...req(), spend }));

    it('signs generate scope and a spend claim equal to the request, bound to this token', async () => {
      on();
      const r = await ask({ maxJobs: 8, maxSpendUsd: 2.5 });
      expect(r.statusCode).toBe(200);
      const v = await verifyBridgeToken(r.json.token, verifyKey, want({ scope: 'generate' }));
      expect(v.ok).toBe(true);
      expect(v.claims.scope).toEqual(['render', 'generate']);
      expect(v.claims.spend).toEqual({ approved: true, maxJobs: 8, maxSpendUsd: 2.5, authorizationId: v.claims.jti });
      expect(r.json.spend).toEqual(v.claims.spend);
      expect(v.claims.sub).toBe('user_9');
    });

    it('clamps to the ceilings: a request can never raise them', async () => {
      on('20', '10');
      const r = await ask({ maxJobs: 1000, maxSpendUsd: 9999 });
      expect(r.json.spend).toMatchObject({ maxJobs: 20, maxSpendUsd: 10 });
    });

    it('is render-only when the flag is off, a ceiling is missing or invalid, or the request is not a valid limit', async () => {
      const renderOnly = async (spend) => {
        const r = await ask(spend);
        expect(r.statusCode).toBe(200);
        expect(r.json.spend).toBeUndefined();
        const v = await verifyBridgeToken(r.json.token, verifyKey, want());
        expect(v.claims.scope).toEqual(['render']);
        expect(v.claims.spend).toBeUndefined();
      };
      await renderOnly({ maxJobs: 5, maxSpendUsd: 5 }); // flag off
      on('20', '10');
      for (const bad of [undefined, null, 'x', 5, [], {}, { maxJobs: 0, maxSpendUsd: 5 }, { maxJobs: 1.5, maxSpendUsd: 5 }, { maxJobs: 5, maxSpendUsd: 0 }, { maxJobs: 5, maxSpendUsd: -1 }, { maxJobs: '5', maxSpendUsd: 5 }, { maxJobs: 5, maxSpendUsd: 0.001 }]) await renderOnly(bad);
      process.env.POSTMILL_BRIDGE_PAID_GENERATION = 'true'; // only "1" turns it on
      await renderOnly({ maxJobs: 5, maxSpendUsd: 5 });
      on('0', '10');
      await renderOnly({ maxJobs: 5, maxSpendUsd: 5 });
      on('20', 'abc');
      await renderOnly({ maxJobs: 5, maxSpendUsd: 5 });
      delete process.env.POSTMILL_BRIDGE_MAX_SPEND_USD;
      process.env.POSTMILL_BRIDGE_PAID_GENERATION = '1';
      await renderOnly({ maxJobs: 5, maxSpendUsd: 5 });
    });

    describe('per-account running total (the spend ledger)', () => {
      it('reserves each grant against the customer\'s daily cap; the grant that would pass it gets a render-only token, with the reason', async () => {
        on('20', '10');
        const ledger = ledgerFor({ dailyUsd: 4, monthlyUsd: 6 });
        const h = handler(clerk(user()), () => ledger);
        expect((await ask({ maxJobs: 2, maxSpendUsd: 3 }, h)).json.spend).toMatchObject({ maxSpendUsd: 3 });
        const second = await ask({ maxJobs: 2, maxSpendUsd: 3 }, h);
        expect(second.statusCode).toBe(200);
        expect(second.json.spend).toBeUndefined();
        expect(second.json.spendRefused).toBe('daily_cap');
        const v = await verifyBridgeToken(second.json.token, verifyKey, want());
        expect(v.claims.scope).toEqual(['render']);
        expect((await ledger.usage('user_9')).day.reservedUsd).toBe(3);
      });
      it('without a configured ledger, or when it errors, a paid grant is never signed (render still works)', async () => {
        on();
        const none = await ask({ maxJobs: 2, maxSpendUsd: 1 }, handler(clerk(user()), () => null));
        expect(none.json).toMatchObject({ spendRefused: 'ledger_not_configured' });
        expect(none.json.spend).toBeUndefined();
        const boom = await ask({ maxJobs: 2, maxSpendUsd: 1 }, handler(clerk(user()), () => { throw new Error('no db settings'); }));
        expect(boom.json.spendRefused).toBe('ledger_not_configured');
        const failing = { reserve: async () => { throw new Error('db down'); } };
        const down = await ask({ maxJobs: 2, maxSpendUsd: 1 }, handler(clerk(user()), () => failing));
        expect(down.json.spendRefused).toBe('ledger_unavailable');
        expect(down.json.spend).toBeUndefined();
        expect(down.statusCode).toBe(200);
      });
      it('releases this customer\'s expired, unused AI-agent reservations first (release on read), best effort: a failing sweep never blocks the token', async () => {
        on('20', '10');
        const ledger = ledgerFor({ dailyUsd: 4, monthlyUsd: 6 });
        const stores = createInMemoryAgentStores();
        // an agent approval from 2 hours ago that nobody turned into a job; its authorization (1 hour) has expired
        const created = new Date(NOW_MS - 2 * 3_600_000);
        const stale = createSpendLedger({ store: ledger_store_of(ledger), caps: { dailyUsd: 4, monthlyUsd: 6 }, now: () => created.getTime() });
        expect((await stale.reserve({ userId: 'user_9', ref: 'spend:' + 'a'.repeat(64), amountUsd: 3, source: 'agent' })).ok).toBe(true);
        const sweeper = createAgentReservationSweeper({ ledger, requests: stores.requests, jobs: stores.jobs, maxAuthorizationTtlMs: 3_600_000, now: () => NOW_MS });
        const withSweeper = (getSweeper) => createHandler({ fetchImpl: clerk(user()), now: () => NOW_MS, getLedger: () => ledger, getSweeper });
        // a sweep that throws is ignored: the grant is judged by the caps alone (3 reserved + 3 asked > 4)
        const broken = await ask({ maxJobs: 2, maxSpendUsd: 3 }, withSweeper(() => { throw new Error('sweep down'); }));
        expect(broken.statusCode).toBe(200);
        expect(broken.json.spendRefused).toBe('daily_cap');
        const ok = await ask({ maxJobs: 2, maxSpendUsd: 3 }, withSweeper(() => sweeper));
        expect(ok.json.spend).toMatchObject({ maxSpendUsd: 3 });
        expect((await ledger.usage('user_9')).day.reservedUsd).toBe(3);
        // a bridge or bulk-dialog reservation is not the sweep's to give back
        await ledger.reserve({ userId: 'user_9', ref: 'bridge:old', amountUsd: 0.5, source: 'bridge' });
        expect((await sweeper.sweep('user_9', { force: true })).released).toBe(0);
      });
      describe('settling (the unused part of a batch reservation goes back)', () => {
        const settle = (h, release, auth = entitled) => run(h, ev(auth, { release }));
        const grant = async (h) => (await ask({ maxJobs: 6, maxSpendUsd: 2 }, h)).json.spend.authorizationId;
        it('the cap is no longer used up by unused reservations, and an over-spend request is still refused', async () => {
          on('20', '10');
          const ledger = ledgerFor({ dailyUsd: 5, monthlyUsd: 50 });
          const h = handler(clerk(user()), () => ledger);
          const ids = [await grant(h), await grant(h)];
          expect((await ask({ maxJobs: 6, maxSpendUsd: 2 }, h)).json.spendRefused).toBe('daily_cap'); // what the old behaviour did
          for (const id of ids) expect((await settle(h, { authorizationId: id, spentUsd: 0.1 })).json).toMatchObject({ ok: true, releasedUsd: 1.9 });
          expect((await ledger.usage('user_9')).day.reservedUsd).toBe(0.2);
          expect((await ask({ maxJobs: 6, maxSpendUsd: 2 }, h)).json.spend).toMatchObject({ maxSpendUsd: 2 });
          expect((await ask({ maxJobs: 6, maxSpendUsd: 10 }, h)).json.spendRefused).toBe('daily_cap');
        });
        it('is idempotent and cannot give back more than was reserved', async () => {
          on('20', '10');
          const ledger = ledgerFor();
          const h = handler(clerk(user()), () => ledger);
          const id = await grant(h);
          expect((await settle(h, { authorizationId: id, spentUsd: 0.5 })).json).toMatchObject({ releasedUsd: 1.5, alreadySettled: false });
          expect((await settle(h, { authorizationId: id, spentUsd: 0.5 })).json).toMatchObject({ releasedUsd: 0, alreadySettled: true });
          expect((await settle(h, { authorizationId: id, spentUsd: 0 })).json).toMatchObject({ releasedUsd: 0, alreadySettled: true });
          expect((await ledger.usage('user_9')).day.reservedUsd).toBe(0.5);
          const id2 = await grant(h);
          expect((await settle(h, { authorizationId: id2, spentUsd: 500 })).json).toMatchObject({ releasedUsd: 0 });
          expect((await ledger.usage('user_9')).day.reservedUsd).toBe(2.5);
        });
        it('another customer cannot settle it (404, nothing changes), and a request without access is refused', async () => {
          on('20', '10');
          const ledger = ledgerFor();
          const h = handler(clerk(user()), () => ledger);
          const id = await grant(h);
          const mallory = await settle(h, { authorizationId: id, spentUsd: 0 }, { userId: 'user_other', claims: { fea: 'u:smartvideo_full_access' } });
          expect(mallory.statusCode).toBe(404);
          expect((await settle(h, { authorizationId: id, spentUsd: 0 }, { userId: null })).statusCode).toBe(401);
          expect((await settle(h, { authorizationId: id, spentUsd: 0 }, { userId: 'user_9', claims: {} })).statusCode).toBe(403);
          expect((await ledger.usage('user_9')).day.reservedUsd).toBe(2);
        });
        it('a ledger that cannot be read answers 503 with nothing given back; a malformed body is a 400', async () => {
          on('20', '10');
          const ledger = ledgerFor();
          const id = await grant(handler(clerk(user()), () => ledger));
          const down = handler(clerk(user()), () => ({ settle: async () => { throw new Error('db down'); } }));
          expect((await settle(down, { authorizationId: id, spentUsd: 0 })).statusCode).toBe(503);
          expect((await settle(handler(clerk(user()), () => ledger), { authorizationId: id, spentUsd: -1 })).statusCode).toBe(400);
          expect((await settle(handler(clerk(user()), () => ledger), { authorizationId: id, spentUsd: 0, ref: 'spend:x' })).statusCode).toBe(400);
          expect((await ledger.usage('user_9')).day.reservedUsd).toBe(2);
        });
      });
      it('a render-only request touches no ledger at all', async () => {
        on();
        const spy = { reserve: async () => { throw new Error('must not be called'); } };
        const r = await run(handler(clerk(user()), () => spy), ev(entitled, req()));
        expect(r.statusCode).toBe(200);
        expect(r.json.spendRefused).toBeUndefined();
      });
    });

    it('a scope or approved flag in the body is never believed', async () => {
      on();
      const r = await run(handler(), ev(entitled, { ...req(), scope: ['generate'], spend: { approved: true, maxJobs: 3, maxSpendUsd: 1, authorizationId: 'forged' } }));
      const v = await verifyBridgeToken(r.json.token, verifyKey, want({ scope: 'generate' }));
      expect(v.claims.spend.authorizationId).toBe(v.claims.jti);
      expect(v.claims.spend.authorizationId).not.toBe('forged');
    });
  });

  it('refuses a missing, oversized or malformed body', async () => {
    expect((await run(handler(), ev(entitled, undefined))).statusCode).toBe(400);
    expect((await run(handler(), { httpMethod: 'POST', auth: entitled, body: '{not json' })).statusCode).toBe(400);
    expect((await run(handler(), { httpMethod: 'POST', auth: entitled, body: '[1]' })).statusCode).toBe(400);
    expect((await run(handler(), ev(entitled, { ...req(), pad: 'x'.repeat(4000) }))).statusCode).toBe(400);
  });

  it('every token has a fresh id', async () => {
    const a = await run(handler(), ev(entitled, req()));
    const b = await run(handler(), ev(entitled, req()));
    const jti = async (t) => (await verifyBridgeToken(t, verifyKey, want())).claims.jti;
    expect(await jti(a.json.token)).not.toBe(await jti(b.json.token));
  });

  it('bridgeOrigins: explicit list wins, falls back to POSTMILL_URL, drops invalid and (in production) http entries', () => {
    expect(bridgeOrigins({ POSTMILL_URL: 'https://a.example/x' })).toEqual(['https://a.example']);
    expect(bridgeOrigins({ POSTMILL_BRIDGE_ORIGINS: 'https://a.example,https://b.example/,*,null,ftp://x', POSTMILL_URL: 'https://z.example' })).toEqual(['https://a.example']);
    expect(bridgeOrigins({ POSTMILL_BRIDGE_ORIGINS: 'http://localhost:4200' })).toEqual(['http://localhost:4200']);
    expect(bridgeOrigins({ POSTMILL_BRIDGE_ORIGINS: 'http://localhost:4200', CONTEXT: 'production' })).toEqual([]);
    expect(bridgeOrigins({})).toEqual([]);
  });
});
