import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { signSession, signToken, userKey, verifySession, verifyToken } from './token.mjs';

const S = 'smartcut-test-secret-0123456789abcdef';
const NOW = 1_800_000_000_000;
const T = NOW / 1000;

// A correctly signed token with whatever claims we like, to prove the checks beyond the signature.
const forge = (claims) => {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${createHmac('sha256', S).update(body).digest('base64url')}`;
};
const good = { v: 1, aud: 'smartcut', sub: 'u1', iat: T, exp: T + 60, jti: 'j1' };

describe('tokens and sessions', () => {
  it('userKey is 32 hex chars, stable and per user', () => {
    assert.match(userKey('u1'), /^[0-9a-f]{32}$/);
    assert.equal(userKey('u1'), userKey('u1'));
    assert.notEqual(userKey('u1'), userKey('u2'));
  });

  it('accepts a fresh token', () => {
    const c = verifyToken(signToken('u1', S, NOW), S, NOW);
    assert.deepEqual(Object.keys(c).sort(), ['exp', 'jti', 'sub']);
    assert.equal(c.sub, 'u1');
    assert.equal(c.exp, T + 60);
    assert.notEqual(c.jti, verifyToken(signToken('u1', S, NOW), S, NOW).jti);
    assert.equal(verifyToken(forge(good), S, NOW).jti, 'j1');
    assert.equal(verifyToken(signToken('u1', S), S).sub, 'u1');
  });

  it('refuses expired, wrong-audience, tampered and short-secret tokens', () => {
    const token = signToken('u1', S, NOW);
    assert.equal(verifyToken(token, S, NOW + 60_000), null);
    for (const bad of [{ aud: 'smartreports' }, { v: 2 }, { sub: '' }, { sub: 5 }, { jti: '' }, { exp: T + 3600 }, { iat: T + 300, exp: T + 360 }, { iat: undefined }]) {
      assert.equal(verifyToken(forge({ ...good, ...bad }), S, NOW), null, JSON.stringify(bad));
    }
    const [, sig] = token.split('.');
    const other = Buffer.from(JSON.stringify({ ...good, sub: 'u2' })).toString('base64url');
    for (const bad of [`${other}.${sig}`, `${token}x`, `${token}.x`, 'junk', '', null, undefined]) {
      assert.equal(verifyToken(bad, S, NOW), null, String(bad));
    }
    assert.equal(verifyToken(token, `${S}!`, NOW), null);
    for (const short of ['', undefined, 'x'.repeat(31)]) {
      assert.equal(verifyToken(token, short, NOW), null);
      assert.equal(verifySession(signSession('u1', S, NOW), short, NOW), null);
      assert.throws(() => signToken('u1', short, NOW), /SMARTCUT_SSO_SECRET/);
      assert.throws(() => signSession('u1', short, NOW), /SMARTCUT_SSO_SECRET/);
    }
    assert.throws(() => signToken('', S, NOW));
    assert.throws(() => signSession(undefined, S, NOW));
  });

  it('a session lasts 12 hours', () => {
    const session = signSession('u1', S, NOW);
    assert.deepEqual(verifySession(session, S, NOW), { sub: 'u1', exp: T + 43_200 });
    assert.ok(verifySession(session, S, NOW + 43_199_000));
    assert.equal(verifySession(session, S, NOW + 43_200_000), null);
    assert.equal(verifySession(`${session}x`, S, NOW), null);
    assert.equal(verifySession(undefined, S, NOW), null);
  });

  it('a session value is not accepted as a token and the reverse', () => {
    assert.equal(verifyToken(signSession('u1', S, NOW), S, NOW), null);
    assert.equal(verifySession(signToken('u1', S, NOW), S, NOW), null);
  });
});
