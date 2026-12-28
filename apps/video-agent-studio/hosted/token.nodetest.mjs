import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { signSession, signToken, userKey, verifySession, verifyToken } from './token.mjs';

const S = 'smartcut-test-secret-0123456789abcdef';
const NOW = 1_800_000_000_000;
const T = NOW / 1000;
const AT = 'https://editor.test';

// A correctly signed token with whatever claims we like, to prove the checks beyond the signature.
const forge = (claims) => {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${createHmac('sha256', S).update(body).digest('base64url')}`;
};
const good = { v: 1, aud: AT, sub: 'u1', iat: T, exp: T + 60, jti: 'j1' };

describe('tokens and sessions', () => {
  it('userKey is 32 hex chars, stable and per user', () => {
    assert.match(userKey('u1'), /^[0-9a-f]{32}$/);
    assert.equal(userKey('u1'), userKey('u1'));
    assert.notEqual(userKey('u1'), userKey('u2'));
  });

  it('accepts a fresh token', () => {
    const c = verifyToken(signToken('u1', S, AT, NOW), S, AT, NOW);
    assert.deepEqual(Object.keys(c).sort(), ['exp', 'jti', 'sub']);
    assert.equal(c.sub, 'u1');
    assert.equal(c.exp, T + 60);
    assert.notEqual(c.jti, verifyToken(signToken('u1', S, AT, NOW), S, AT, NOW).jti);
    assert.equal(verifyToken(forge(good), S, AT, NOW).jti, 'j1');
    assert.equal(verifyToken(signToken('u1', S, AT), S, AT).sub, 'u1');
  });

  it('refuses expired, wrong-audience, tampered and short-secret tokens', () => {
    const token = signToken('u1', S, AT, NOW);
    assert.equal(verifyToken(token, S, AT, NOW + 60_000), null);
    for (const bad of [{ aud: 'smartreports' }, { v: 2 }, { sub: '' }, { sub: 5 }, { jti: '' }, { exp: T + 3600 }, { iat: T + 300, exp: T + 360 }, { iat: undefined }]) {
      assert.equal(verifyToken(forge({ ...good, ...bad }), S, AT, NOW), null, JSON.stringify(bad));
    }
    const [, sig] = token.split('.');
    const other = Buffer.from(JSON.stringify({ ...good, sub: 'u2' })).toString('base64url');
    for (const bad of [`${other}.${sig}`, `${token}x`, `${token}.x`, 'junk', '', null, undefined]) {
      assert.equal(verifyToken(bad, S, AT, NOW), null, String(bad));
    }
    assert.equal(verifyToken(token, `${S}!`, AT, NOW), null);
    for (const short of ['', undefined, 'x'.repeat(31)]) {
      assert.equal(verifyToken(token, short, AT, NOW), null);
      assert.equal(verifySession(signSession('u1', S, AT, NOW), short, AT, NOW), null);
      assert.throws(() => signToken('u1', short, AT, NOW), /SMARTCUT_SSO_SECRET/);
      assert.throws(() => signSession('u1', short, AT, NOW), /SMARTCUT_SSO_SECRET/);
    }
    assert.throws(() => signToken('', S, AT, NOW));
    assert.throws(() => signSession(undefined, S, AT, NOW));
  });

  it('a token or session for one editor is refused by another that has the same secret', () => {
    const other = 'https://other-editor.test';
    assert.equal(verifyToken(signToken('u1', S, other, NOW), S, AT, NOW), null);
    assert.equal(verifySession(signSession('u1', S, other, NOW), S, AT, NOW), null);
    assert.equal(verifyToken(forge({ ...good, aud: 'smartcut' }), S, AT, NOW), null);
    for (const none of [undefined, '']) {
      assert.throws(() => signToken('u1', S, none, NOW), /audience/);
      assert.throws(() => signSession('u1', S, none, NOW), /audience/);
      assert.equal(verifyToken(forge({ ...good, aud: none }), S, none, NOW), null);
    }
  });

  it('a session lasts 12 hours', () => {
    const session = signSession('u1', S, AT, NOW);
    assert.deepEqual(verifySession(session, S, AT, NOW), { sub: 'u1', exp: T + 43_200 });
    assert.ok(verifySession(session, S, AT, NOW + 43_199_000));
    assert.equal(verifySession(session, S, AT, NOW + 43_200_000), null);
    assert.equal(verifySession(`${session}x`, S, AT, NOW), null);
    assert.equal(verifySession(undefined, S, AT, NOW), null);
  });

  it('a session value is not accepted as a token and the reverse', () => {
    assert.equal(verifyToken(signSession('u1', S, AT, NOW), S, AT, NOW), null);
    assert.equal(verifySession(signToken('u1', S, AT, NOW), S, AT, NOW), null);
  });
});
