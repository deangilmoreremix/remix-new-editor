import { describe, expect, it } from 'vitest';
import { NonceCache } from '../src/protocol';
import { createHostVerifier } from '../src/verifier';
import { BATCH, POSTMILL, POSTMILL_GO, Clock, claims, edKeys, envelope, rows, signToken, startPayload } from './helpers';

async function setup() {
  const keys = await edKeys();
  const clock = new Clock();
  const verifier = createHostVerifier({
    now: clock.now,
    apps: { smartvid: { origins: [POSTMILL], key: keys.verify }, go: { origins: [POSTMILL_GO], key: keys.verify } },
  });
  const token = (over = {}) => signToken(keys, claims(over, clock.t));
  return { keys, clock, verifier, token };
}
const hello = (now: number, o = {}) => envelope('hello', { client: 'postmill-bulk-create', protocol: 1 }, { now, ...o });

describe('host verifier', () => {
  it('accepts hello from an allowed origin without a token', async () => {
    const { verifier, clock } = await setup();
    const r = await verifier.verify({ origin: POSTMILL, data: hello(clock.t) });
    expect(r).toMatchObject({ ok: true, claims: null, origin: POSTMILL });
  });

  it('rejects hello that carries a token, and any message from an unknown origin', async () => {
    const { verifier, clock, token } = await setup();
    expect(await verifier.verify({ origin: POSTMILL, data: hello(clock.t, { token: await token() }) })).toMatchObject({ ok: false, code: 'bad-envelope' });
    for (const origin of ['https://evil.example', 'null', '', 'http://postmill.smartvid.app', 'https://postmill.smartvid.app.evil.example', 'https://smartvid.app']) {
      expect(await verifier.verify({ origin, data: hello(clock.t) })).toEqual({ ok: false, code: 'bad-origin' });
    }
  });

  it('rejects an origin that is allowed for another app', async () => {
    const { verifier, clock } = await setup();
    expect(await verifier.verify({ origin: POSTMILL_GO, data: hello(clock.t, { appId: 'smartvid' }) })).toMatchObject({ ok: false, code: 'bad-origin' });
    expect((await verifier.verify({ origin: POSTMILL_GO, data: hello(clock.t, { appId: 'go' }) })).ok).toBe(true);
  });

  it('refuses to be configured with a wildcard, an empty list or a non-https origin', async () => {
    const { keys } = await setup();
    for (const origins of [['*'], ['https://*.smartvid.app'], [], ['http://smartvid.app'], ['null']]) {
      expect(() => createHostVerifier({ apps: { smartvid: { origins, key: keys.verify } } })).toThrow();
    }
  });

  it('requires a valid token for start-batch, cancel and retry-row', async () => {
    const { verifier, clock, token } = await setup();
    const start = (t?: string) => envelope('start-batch', startPayload(), { now: clock.t, token: t });
    expect(await verifier.verify({ origin: POSTMILL, data: start() })).toMatchObject({ ok: false, code: 'missing-token' });
    expect(await verifier.verify({ origin: POSTMILL, data: start('a.b.c') })).toMatchObject({ ok: false, code: 'bad-token' });
    expect((await verifier.verify({ origin: POSTMILL, data: start(await token()) })).ok).toBe(true);
    expect(await verifier.verify({ origin: POSTMILL, data: envelope('cancel', {}, { now: clock.t }) })).toMatchObject({ ok: false, code: 'missing-token' });
    expect(await verifier.verify({ origin: POSTMILL, data: envelope('retry-row', { rowIndex: 0 }, { now: clock.t }) })).toMatchObject({ ok: false, code: 'missing-token' });
  });

  it('rejects an expired token and a token for another batch / origin / app / scope', async () => {
    const { verifier, clock, token } = await setup();
    const msg = async (over = {}, o = {}) => envelope('cancel', {}, { now: clock.t, token: await token(over), ...o });
    expect(await verifier.verify({ origin: POSTMILL, data: await msg({ batchId: 'another_batch1' }) })).toMatchObject({ ok: false, code: 'token-batch-mismatch' });
    expect(await verifier.verify({ origin: POSTMILL, data: await msg({ origin: POSTMILL_GO }) })).toMatchObject({ ok: false, code: 'token-origin-mismatch' });
    expect(await verifier.verify({ origin: POSTMILL, data: await msg({ iss: 'go' }) })).toMatchObject({ ok: false, code: 'bad-token' });
    expect(await verifier.verify({ origin: POSTMILL, data: await msg({ scope: ['generate'] }) })).toMatchObject({ ok: false, code: 'token-scope' });
    const old = await msg();
    clock.advance(301_000);
    expect(await verifier.verify({ origin: POSTMILL, data: { ...old, expiresAt: clock.t + 1000, nonce: 'fresh_nonce_0123456789' } })).toMatchObject({ ok: false, code: 'token-expired' });
  });

  it('rejects an expired message and a message with an unbounded expiry', async () => {
    const { verifier, clock } = await setup();
    const m = hello(clock.t);
    clock.advance(31_000);
    expect(await verifier.verify({ origin: POSTMILL, data: m })).toMatchObject({ ok: false, code: 'expired' });
    expect(await verifier.verify({ origin: POSTMILL, data: hello(clock.t, { expiresAt: clock.t + 3_600_000 }) })).toMatchObject({ ok: false, code: 'expiry-too-far' });
  });

  it('rejects a replayed message, even a byte-identical one, but not a fresh nonce', async () => {
    const { verifier, clock, token } = await setup();
    const data = envelope('cancel', {}, { now: clock.t, token: await token() });
    expect((await verifier.verify({ origin: POSTMILL, data })).ok).toBe(true);
    expect(await verifier.verify({ origin: POSTMILL, data })).toMatchObject({ ok: false, code: 'replay' });
    expect(await verifier.verify({ origin: POSTMILL, data: structuredClone(data) })).toMatchObject({ ok: false, code: 'replay' });
    expect((await verifier.verify({ origin: POSTMILL, data: envelope('cancel', {}, { now: clock.t, token: await token() }) })).ok).toBe(true);
  });

  it('lets only one of two concurrent copies through', async () => {
    const { verifier, clock, token } = await setup();
    const data = envelope('cancel', {}, { now: clock.t, token: await token() });
    const results = await Promise.all([verifier.verify({ origin: POSTMILL, data }), verifier.verify({ origin: POSTMILL, data }), verifier.verify({ origin: POSTMILL, data })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.code === 'replay')).toHaveLength(2);
  });

  it('does not burn a nonce on a message that failed authentication', async () => {
    const { verifier, clock, token } = await setup();
    const nonce = 'shared_nonce_0123456789';
    expect(await verifier.verify({ origin: POSTMILL, data: envelope('cancel', {}, { now: clock.t, nonce }) })).toMatchObject({ ok: false, code: 'missing-token' });
    expect((await verifier.verify({ origin: POSTMILL, data: envelope('cancel', {}, { now: clock.t, nonce, token: await token() }) })).ok).toBe(true);
  });

  it('keeps nonce spaces separate per app and origin', async () => {
    const { verifier, clock } = await setup();
    const nonce = 'same_nonce_0123456789';
    expect((await verifier.verify({ origin: POSTMILL, data: hello(clock.t, { nonce }) })).ok).toBe(true);
    expect((await verifier.verify({ origin: POSTMILL_GO, data: hello(clock.t, { nonce, appId: 'go' }) })).ok).toBe(true);
  });

  it('fails closed when the replay cache is full of live entries', async () => {
    const keys = await edKeys();
    const clock = new Clock();
    const verifier = createHostVerifier({ now: clock.now, nonceCache: new NonceCache(2), apps: { smartvid: { origins: [POSTMILL], key: keys.verify } } });
    expect((await verifier.verify({ origin: POSTMILL, data: hello(clock.t) })).ok).toBe(true);
    expect((await verifier.verify({ origin: POSTMILL, data: hello(clock.t) })).ok).toBe(true);
    expect(await verifier.verify({ origin: POSTMILL, data: hello(clock.t) })).toMatchObject({ ok: false, code: 'nonce-cache-full' });
    clock.advance(31_000);
    expect((await verifier.verify({ origin: POSTMILL, data: hello(clock.t) })).ok).toBe(true);
  });

  describe('secrets, functions and URLs in payloads', () => {
    it.each([
      ['an API key value', { logoUrl: 'sk-abcdefghijklmnopqrstuvwxyz123456' }],
      ['a key in a URL', { logoUrl: 'https://cdn.example.com/a.png?api_key=abc' }],
      ['an http URL', { logoUrl: 'http://cdn.example.com/a.png' }],
      ['a javascript URL', { website: 'javascript:alert(1)' }],
      ['a data URL', { logoUrl: 'data:image/png;base64,AAAA' }],
      ['a blob URL', { logoUrl: 'blob:https://postmill.smartvid.app/1' }],
      ['a bearer header', { headline: 'Bearer abcdef123456' }],
    ])('rejects %s inside a row', async (_n, cells) => {
      const { verifier, clock, token } = await setup();
      const data = envelope('start-batch', startPayload({ rows: rows(1, cells) }), { now: clock.t, token: await token() });
      expect(await verifier.verify({ origin: POSTMILL, data })).toMatchObject({ ok: false, code: 'forbidden-content' });
    });

    it('rejects a function or an accessor smuggled into the payload', async () => {
      const { verifier, clock, token } = await setup();
      const base = envelope('start-batch', startPayload(), { now: clock.t, token: await token() });
      expect(await verifier.verify({ origin: POSTMILL, data: { ...base, payload: { ...base.payload, onDone: () => 1 } } })).toMatchObject({ code: 'forbidden-content' });
      const { verifier: v2, clock: c2, token: t2 } = await setup();
      const base2 = envelope('start-batch', startPayload(), { now: c2.t, token: await t2() });
      const evil = { ...base2, payload: { ...base2.payload, get masterId() { return 'master-1'; } } };
      expect(await v2.verify({ origin: POSTMILL, data: evil })).toMatchObject({ code: 'forbidden-content' });
    });

    it('rejects an API key field next to the real payload', async () => {
      const { verifier, clock, token } = await setup();
      const base = envelope('start-batch', startPayload(), { now: clock.t, token: await token() });
      expect(await verifier.verify({ origin: POSTMILL, data: { ...base, payload: { ...base.payload, apiKey: 'x' } } })).toMatchObject({ code: 'forbidden-content' });
      expect(BATCH).toBeTruthy();
    });
  });
});
