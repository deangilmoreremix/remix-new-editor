import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { createClerkVerifier } from './clerkSession.js';

const ISS = 'https://clerk.example.test';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function sign(payload, { kid = 'k1', alg = 'RS256', key = privateKey } = {}) {
  const head = `${b64({ alg, kid, typ: 'JWT' })}.${b64(payload)}`;
  return `${head}.${crypto.sign('RSA-SHA256', Buffer.from(head), key).toString('base64url')}`;
}
const NOW = 1_800_000_000_000;
const ok = (extra = {}) => ({ iss: ISS, sub: 'user_1', exp: NOW / 1000 + 60, ...extra });
const make = (keys = [jwk]) => createClerkVerifier({
  env: { CLERK_ISSUER: ISS }, now: () => NOW,
  fetchImpl: async () => ({ ok: true, json: async () => ({ keys }) }),
});

describe('clerk session verification', () => {
  it('accepts a valid token and returns the Clerk user id', async () => {
    assert.deepEqual(await make().verify(sign(ok())), { id: 'user_1', email: null, workspaceId: 'personal' });
  });
  it('uses the active organisation as workspace', async () => {
    assert.equal((await make().verify(sign(ok({ org_id: 'org_9' })))).workspaceId, 'org_9');
  });
  it('rejects expired, wrong issuer, no subject, bad signature, other algorithms', async () => {
    const v = make();
    assert.equal(await v.verify(sign(ok({ exp: NOW / 1000 - 600 }))), null);
    assert.equal(await v.verify(sign(ok({ iss: 'https://evil.test' }))), null);
    assert.equal(await v.verify(sign(ok({ sub: undefined }))), null);
    const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    assert.equal(await v.verify(sign(ok(), { key: other })), null);
    assert.equal(await v.verify(sign(ok(), { alg: 'HS256' })), null);
    assert.equal(await v.verify('not.a.token'), null);
    assert.equal(await v.verify(''), null);
  });
  it('rejects an unknown key id after refetching once', async () => {
    let calls = 0;
    const v = createClerkVerifier({ env: { CLERK_ISSUER: ISS }, now: () => NOW, fetchImpl: async () => { calls += 1; return { ok: true, json: async () => ({ keys: [jwk] }) }; } });
    assert.equal(await v.verify(sign(ok(), { kid: 'other' })), null);
    assert.equal(calls, 2);
  });
  it('returns null when no Clerk instance is configured', async () => {
    const v = createClerkVerifier({ env: {}, now: () => NOW });
    assert.equal(await v.verify(sign(ok())), null);
  });
});
