/* global Buffer, console */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyAppToken, createGateAuth } from './jwt-auth.mjs';

const SECRET = 'jwt-secret';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (claims, { secret = SECRET, alg = 'HS256' } = {}) => {
  const body = `${b64({ alg, typ: 'JWT' })}.${b64(claims)}`;
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
};
const NOW = 1_800_000_000_000;
const good = { sub: 'user_abc', aud: 'authenticated', role: 'authenticated', exp: NOW / 1000 + 3600, email: 'a@x.com' };

describe('verifyAppToken', () => {
  it('accepts a correctly signed, unexpired token and returns the Clerk user id', () => {
    assert.deepEqual(verifyAppToken(sign(good), SECRET, NOW), { id: 'user_abc', email: 'a@x.com', paid: false });
    assert.deepEqual(verifyAppToken(sign({ ...good, email: undefined }), SECRET, NOW), { id: 'user_abc', email: null, paid: false });
  });
  it('rejects a segment with characters outside base64url, even when the rest would verify', () => {
    const [h, p, sig] = sign(good).split('.');
    // Buffer.from(…, 'base64url') would skip the stray characters and decode the same JSON.
    assert.equal(verifyAppToken(`${h}.${p}!!.${sig}`, SECRET, NOW), null);
    assert.equal(verifyAppToken(`${h}=.${p}.${sig}`, SECRET, NOW), null);
    assert.equal(verifyAppToken(`${h}.${p}.${sig}*`, SECRET, NOW), null);
    assert.equal(verifyAppToken(`${h} .${p}.${sig}`, SECRET, NOW), null);
  });
  it('logs only the error class when it rejects a malformed token, never token material', () => {
    const seen = [];
    const original = console.debug;
    console.debug = (...args) => seen.push(args.join(' '));
    try {
      const [h, p, sig] = sign(good).split('.');
      assert.equal(verifyAppToken(`${h}%%.${p}.${sig}`, SECRET, NOW), null);
    } finally {
      console.debug = original;
    }
    assert.equal(seen.length, 1);
    assert.equal(seen[0], '[vidbee-gate] token rejected: TypeError');
  });
  it('keeps the sv_paid claim for other services: paid only when the minted token says sv_paid: true', () => {
    assert.equal(verifyAppToken(sign({ ...good, sv_paid: true }), SECRET, NOW).paid, true);
    assert.equal(verifyAppToken(sign({ ...good, sv_paid: 'true' }), SECRET, NOW).paid, false);
  });
  it('rejects anonymous guest tokens and tokens without the authenticated audience', () => {
    assert.equal(verifyAppToken(sign({ ...good, sub: 'guest_abcdefghijklmnopqrstuv', guest: true }), SECRET, NOW), null);
    assert.equal(verifyAppToken(sign({ ...good, sub: 'guest_abcdefghijklmnopqrstuv' }), SECRET, NOW), null);
    assert.equal(verifyAppToken(sign({ ...good, guest: true }), SECRET, NOW), null);
    assert.equal(verifyAppToken(sign({ ...good, aud: 'anon' }), SECRET, NOW), null);
    assert.equal(verifyAppToken(sign({ ...good, aud: undefined }), SECRET, NOW), null);
  });
  it('rejects a wrong secret, tampering, expiry, a wrong role, no sub and other algorithms', () => {
    assert.equal(verifyAppToken(sign(good, { secret: 'other' }), SECRET, NOW), null);
    const t = sign(good);
    assert.equal(verifyAppToken(`${t.slice(0, -2)}AA`, SECRET, NOW), null);
    assert.equal(verifyAppToken(sign({ ...good, sub: 'someone-else' }).split('.').slice(0, 2).join('.') + '.' + t.split('.')[2], SECRET, NOW), null);
    assert.equal(verifyAppToken(sign({ ...good, exp: NOW / 1000 - 1 }), SECRET, NOW), null);
    assert.equal(verifyAppToken(sign({ ...good, role: 'anon' }), SECRET, NOW), null);
    assert.equal(verifyAppToken(sign({ ...good, sub: '' }), SECRET, NOW), null);
    assert.equal(verifyAppToken(sign(good, { alg: 'none' }), SECRET, NOW), null);
    assert.equal(verifyAppToken(`${b64({ alg: 'none' })}.${b64(good)}.`, SECRET, NOW), null);
    assert.equal(verifyAppToken('', SECRET, NOW), null);
    assert.equal(verifyAppToken('a.b', SECRET, NOW), null);
    assert.equal(verifyAppToken(sign(good), '', NOW), null);
  });
});

describe('createGateAuth', () => {
  const run = (mw, authorization) => new Promise((resolve) => {
    const req = { headers: authorization ? { authorization } : {} };
    mw(req, {}, () => resolve({ via: 'next', user: req.user }));
    // the fallback below resolves when it is the one that runs
  });
  const fallback = (req, _res, next) => { req.user = { id: 'from-fallback' }; next(); };
  it('uses the app token when the secret is set and the token is valid', async () => {
    const live = sign({ ...good, exp: Date.now() / 1000 + 3600 });
    const r = await run(createGateAuth(fallback, SECRET), `Bearer ${live}`);
    assert.equal(r.user.id, 'user_abc');
  });
  it('defers to the fallback for other tokens and when no secret is set', async () => {
    assert.equal((await run(createGateAuth(fallback, SECRET), 'Bearer nope')).user.id, 'from-fallback');
    assert.equal((await run(createGateAuth(fallback, ''), `Bearer ${sign({ ...good, exp: Date.now() / 1000 + 3600 })}`)).user.id, 'from-fallback');
    assert.equal((await run(createGateAuth(fallback, SECRET))).user.id, 'from-fallback');
  });
});
