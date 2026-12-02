// node --test backend/middleware/auth.nodetest.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyMintedToken } from './auth.js';

const SECRET = 'test-secret-with-enough-length-0123456789';
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const sign = (header, claims, secret = SECRET) => {
  const body = `${b64(header)}.${b64(claims)}`;
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
};
const NOW = 1_800_000_000_000;
const good = { sub: 'user_2abc', role: 'authenticated', aud: 'authenticated', workspace_id: 'personal', iat: NOW / 1000, exp: NOW / 1000 + 3600 };
const H = { alg: 'HS256', typ: 'JWT' };
const verify = (t, extra = {}) => verifyMintedToken(t, { secret: SECRET, now: NOW, ...extra });

describe('verifyMintedToken (Clerk-minted Supabase token)', () => {
  it('accepts a valid token and returns the Clerk user id as the user id', () => {
    assert.deepEqual(verify(sign(H, good)), { id: 'user_2abc', email: null, idp: 'clerk' });
  });
  it('rejects a wrong signature', () => assert.equal(verify(sign(H, good, 'another-secret-value-0123456789')), null));
  it('rejects an expired token', () => assert.equal(verify(sign(H, { ...good, iat: NOW / 1000 - 3601, exp: NOW / 1000 - 1 })), null));
  it('rejects a token with no expiry', () => { const { exp, ...noExp } = good; assert.equal(verify(sign(H, noExp)), null); });
  it('rejects the wrong audience or role', () => {
    assert.equal(verify(sign(H, { ...good, aud: 'anon' })), null);
    assert.equal(verify(sign(H, { ...good, role: 'service_role' })), null);
  });
  it('rejects a missing or empty subject', () => {
    const { sub, ...noSub } = good;
    assert.equal(verify(sign(H, noSub)), null);
    assert.equal(verify(sign(H, { ...good, sub: '' })), null);
  });
  it('rejects alg none and other algorithms', () => {
    assert.equal(verify(`${b64({ alg: 'none', typ: 'JWT' })}.${b64(good)}.`), null);
    assert.equal(verify(sign({ alg: 'HS512', typ: 'JWT' }, good)), null);
  });
  it('sends native Supabase sessions (no workspace_id) to the remote check', () => {
    const { workspace_id, ...native } = good;
    assert.equal(verify(sign(H, native)), null);
  });
  it('rejects a token that claims a far longer life than the minter issues', () => {
    assert.equal(verify(sign(H, { ...good, exp: good.iat + 86400 * 365 })), null);
    const { iat, ...noIat } = good;
    assert.equal(verify(sign(H, noIat)), null);
  });
  it('is off when no secret is configured', () => assert.equal(verify(sign(H, good), { secret: '' }), null));
  it('does not throw on garbage', () => {
    for (const t of ['', 'a.b', 'a.b.c', '...', 'x'.repeat(50), null, undefined, 42]) assert.equal(verify(t), null);
  });
});
