import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { verifyLocalJwt } from './auth.js';

const SECRET = 'test-secret-not-real';
const NOW = 1_800_000_000;
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const sign = (payload, { secret = SECRET, alg = 'HS256' } = {}) => {
  const head = b64({ alg, typ: 'JWT' });
  const body = b64(payload);
  return `${head}.${body}.${crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')}`;
};
const minted = { sub: 'user_abc', aud: 'authenticated', role: 'authenticated', exp: NOW + 3600 };

describe('verifyLocalJwt (tokens minted from the Clerk session)', () => {
  it('accepts a token signed with the shared secret and uses sub as the user id', () => {
    assert.deepEqual(verifyLocalJwt(sign(minted), SECRET, NOW), { ok: true, user: { id: 'user_abc', email: null, paid: false } });
  });
  it('marks buyers paid only when the minted token says sv_paid: true', () => {
    assert.equal(verifyLocalJwt(sign({ ...minted, sv_paid: true }), SECRET, NOW).user.paid, true);
    assert.equal(verifyLocalJwt(sign({ ...minted, sv_paid: 'true' }), SECRET, NOW).user.paid, false);
  });
  it('rejects another secret, an expired token and the wrong audience', () => {
    assert.equal(verifyLocalJwt(sign(minted, { secret: 'other' }), SECRET, NOW).ok, false);
    assert.equal(verifyLocalJwt(sign({ ...minted, exp: NOW - 1 }), SECRET, NOW).ok, false);
    assert.equal(verifyLocalJwt(sign({ ...minted, aud: 'anon' }), SECRET, NOW).ok, false);
  });
  it('rejects anonymous guest tokens, which share the secret but are not signed-in users', () => {
    const guest = { ...minted, sub: 'guest_abcdefghijklmnopqrstuv', guest: true };
    assert.equal(verifyLocalJwt(sign(guest), SECRET, NOW).ok, false);
    assert.equal(verifyLocalJwt(sign({ ...guest, guest: undefined }), SECRET, NOW).ok, false);
  });
  it('leaves non-HS256 tokens and an unset secret to the Supabase check', () => {
    assert.equal(verifyLocalJwt(sign(minted, { alg: 'RS256' }), SECRET, NOW), null);
    assert.equal(verifyLocalJwt(sign(minted), '', NOW), null);
    assert.equal(verifyLocalJwt('not-a-jwt', SECRET, NOW), null);
    const str = Buffer.from(JSON.stringify('x')).toString('base64url');
    assert.equal(verifyLocalJwt(`${str}.${str}.sig`, SECRET, NOW), null); // segments that are JSON but not objects
  });
});
