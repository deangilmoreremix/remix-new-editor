// @vitest-environment node
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyLocalJwt } from '../../middleware/auth.js';

const SECRET = 'test-secret-not-real';
const NOW = 1_800_000_000;

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const sign = (payload, { secret = SECRET, alg = 'HS256' } = {}) => {
  const head = b64({ alg, typ: 'JWT' });
  const body = b64(payload);
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
};
const minted = { sub: 'user_abc', aud: 'authenticated', role: 'authenticated', exp: NOW + 3600 };

describe('verifyLocalJwt (tokens minted from the Clerk session)', () => {
  it('accepts a token signed with the shared secret and uses sub as the user id', () => {
    expect(verifyLocalJwt(sign(minted), SECRET, NOW)).toEqual({ ok: true, user: { id: 'user_abc', email: null } });
  });

  it('rejects a token signed with another secret', () => {
    expect(verifyLocalJwt(sign(minted, { secret: 'other' }), SECRET, NOW)).toMatchObject({ ok: false, status: 401 });
  });

  it('rejects an expired token', () => {
    expect(verifyLocalJwt(sign({ ...minted, exp: NOW - 1 }), SECRET, NOW)).toMatchObject({ ok: false });
  });

  it('rejects the wrong audience', () => {
    expect(verifyLocalJwt(sign({ ...minted, aud: 'anon' }), SECRET, NOW)).toMatchObject({ ok: false });
  });

  it('leaves non-HS256 tokens and an unset secret to the Supabase check', () => {
    expect(verifyLocalJwt(sign(minted, { alg: 'RS256' }), SECRET, NOW)).toBeNull();
    expect(verifyLocalJwt(sign(minted), '', NOW)).toBeNull();
    expect(verifyLocalJwt('not-a-jwt', SECRET, NOW)).toBeNull();
  });
});
