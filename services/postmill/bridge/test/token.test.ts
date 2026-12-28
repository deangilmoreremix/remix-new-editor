import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MAX_BRIDGE_TOKEN_TTL_SEC, b64uDecode, b64uEncode, signBridgeToken, verifyBridgeToken, type VerifyExpectation } from '../src/token';
import { BATCH, POSTMILL, claims, edKeys, hmacKeys } from './helpers';

const NOW = 1_800_000_000_000;
const want = (over: Partial<VerifyExpectation> = {}): VerifyExpectation => ({ appId: 'smartvid', origin: POSTMILL, batchId: BATCH, scope: 'render', now: Math.floor(NOW / 1000), ...over });
const tamper = (token: string, mutate: (c: Record<string, unknown>) => void) => {
  const [h, b, s] = token.split('.');
  const c = JSON.parse(new TextDecoder().decode(b64uDecode(b)!));
  mutate(c);
  return `${h}.${b64uEncode(new TextEncoder().encode(JSON.stringify(c)))}.${s}`;
};

describe.each([['EdDSA (Ed25519)', edKeys], ['HS256', async () => hmacKeys()]] as const)('bridge token, %s', (_name, make) => {
  it('round-trips and returns the claims', async () => {
    const k = await make();
    const token = await signBridgeToken(k.sign, claims({}, NOW));
    const v = await verifyBridgeToken(token, k.verify, want());
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.claims).toMatchObject({ iss: 'smartvid', batchId: BATCH, origin: POSTMILL, scope: ['render'] });
  });

  it('rejects a tampered payload and a tampered signature', async () => {
    const k = await make();
    const token = await signBridgeToken(k.sign, claims({}, NOW));
    expect(await verifyBridgeToken(tamper(token, (c) => { c.scope = ['render', 'generate']; }), k.verify, want())).toMatchObject({ ok: false, detail: 'bad-signature' });
    const flipped = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    expect(await verifyBridgeToken(flipped, k.verify, want())).toMatchObject({ ok: false });
  });

  it('rejects a token from another key', async () => {
    const a = await make(); const b = await make();
    if (a.sign.alg === 'HS256') return; // two HMAC calls share the default secret on purpose
    const token = await signBridgeToken(b.sign, claims({}, NOW));
    expect(await verifyBridgeToken(token, a.verify, want())).toMatchObject({ ok: false, code: 'bad-token' });
  });

  it('rejects expired tokens, and tokens issued in the future', async () => {
    const k = await make();
    const token = await signBridgeToken(k.sign, claims({}, NOW));
    expect(await verifyBridgeToken(token, k.verify, want({ now: Math.floor(NOW / 1000) + 301 }))).toMatchObject({ ok: false, code: 'token-expired' });
    expect(await verifyBridgeToken(token, k.verify, want({ now: Math.floor(NOW / 1000) - 120 }))).toMatchObject({ ok: false, detail: 'issued-in-the-future' });
  });

  it('caps the lifetime whatever the issuer wrote', async () => {
    const k = await make();
    const iat = Math.floor(NOW / 1000);
    const token = await signBridgeToken(k.sign, claims({ exp: iat + MAX_BRIDGE_TOKEN_TTL_SEC + 1 }, NOW));
    expect(await verifyBridgeToken(token, k.verify, want())).toMatchObject({ ok: false, code: 'token-ttl-too-long' });
    const edge = await signBridgeToken(k.sign, claims({ exp: iat + MAX_BRIDGE_TOKEN_TTL_SEC }, NOW));
    expect((await verifyBridgeToken(edge, k.verify, want())).ok).toBe(true);
  });

  it('binds app, batch, origin and scope', async () => {
    const k = await make();
    const token = await signBridgeToken(k.sign, claims({}, NOW));
    expect(await verifyBridgeToken(token, k.verify, want({ appId: 'go' }))).toMatchObject({ ok: false, detail: 'wrong-app' });
    expect(await verifyBridgeToken(token, k.verify, want({ batchId: 'other_batch_1' }))).toMatchObject({ ok: false, code: 'token-batch-mismatch' });
    expect(await verifyBridgeToken(token, k.verify, want({ origin: 'https://evil.example' }))).toMatchObject({ ok: false, code: 'token-origin-mismatch' });
    expect(await verifyBridgeToken(token, k.verify, want({ scope: 'generate' }))).toMatchObject({ ok: false, code: 'token-scope' });
  });

  it('rejects malformed tokens and missing tokens', async () => {
    const k = await make();
    for (const bad of [undefined, null, 42, '', 'a.b', 'a.b.c.d', '...', 'x'.repeat(5000)]) {
      expect((await verifyBridgeToken(bad, k.verify, want())).ok).toBe(false);
    }
  });

  it('rejects a malformed spend claim and unknown scopes', async () => {
    const k = await make();
    const t1 = await signBridgeToken(k.sign, claims({ spend: { approved: false } as never }, NOW));
    expect(await verifyBridgeToken(t1, k.verify, want())).toMatchObject({ ok: false, detail: 'bad-spend' });
    const t2 = await signBridgeToken(k.sign, claims({ scope: ['render', 'admin' as never] }, NOW));
    expect(await verifyBridgeToken(t2, k.verify, want())).toMatchObject({ ok: false, detail: 'bad-scope' });
  });
});

describe('algorithm confusion', () => {
  it('never trusts the token header: an HS256 token fails against an EdDSA key and `none` is refused', async () => {
    const ed = await edKeys();
    const hs = hmacKeys();
    const forged = await signBridgeToken(hs.sign, claims({}, NOW));
    expect(await verifyBridgeToken(forged, ed.verify, want())).toMatchObject({ ok: false, detail: 'bad-alg' });
    const real = await signBridgeToken(ed.sign, claims({}, NOW));
    expect(await verifyBridgeToken(real, hs.verify, want())).toMatchObject({ ok: false, detail: 'bad-alg' });
    const [, body] = real.split('.');
    const none = `${b64uEncode(new TextEncoder().encode('{"alg":"none","typ":"JWT"}'))}.${body}.`;
    expect(await verifyBridgeToken(none, ed.verify, want())).toMatchObject({ ok: false });
  });
});

describe('broker-compatible PEM keys', () => {
  it('verifies a token signed with a PKCS8 PEM private key against the SPKI PEM public key (the broker hostApps shape)', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    const token = await signBridgeToken({ alg: 'EdDSA', privateKey: privPem }, claims({}, NOW));
    expect((await verifyBridgeToken(token, { alg: 'EdDSA', publicKey: pubPem }, want())).ok).toBe(true);
  });
});
