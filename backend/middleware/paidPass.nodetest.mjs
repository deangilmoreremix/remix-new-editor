// node --test backend/middleware/paidPass.nodetest.mjs
// The Director pass end to end: Netlify issues it only to a buyer; the videoagent backend lets only a valid one through.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { createRequirePaidUser, exceptOpenReads, verifyDirectorPass } from './auth.js';
import { createDirectorPassHandler, mintDirectorPass } from '../../netlify/functions/_shared/directorPass.mjs';

const SECRET = 'videoagent-pass-test-secret-0123456789abcdef';
const T = 1_700_000_000_000;

function fakeRes() {
  const res = { statusCode: 200, body: null, headers: {} };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}
function run(mw, req) {
  const res = fakeRes();
  let passed = false;
  mw({ headers: {}, method: 'POST', path: '/process', ...req }, res, () => { passed = true; });
  return { res, passed };
}

describe('Netlify /api/director-pass', () => {
  const post = (headers = {}) => new Request('https://smartvid.app/api/director-pass', { method: 'POST', headers });

  it('issues a pass to a buyer only, and never calls Beam', async () => {
    const handler = createDirectorPassHandler({ checkAccess: async () => ({ ok: true, userId: 'user_buyer' }), secret: () => SECRET, now: () => T });
    const res = await handler(post());
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const { token, expires_in: ttl } = await res.json();
    assert.equal(ttl, 300);
    assert.deepEqual(verifyDirectorPass(token, SECRET, T), { id: 'user_buyer', email: null });
  });

  it('a visitor or a non-buyer gets the upgrade answer and no pass', async () => {
    for (const [status, error] of [[401, 'SIGN_IN_REQUIRED'], [403, 'PAYMENT_REQUIRED']]) {
      const handler = createDirectorPassHandler({ checkAccess: async () => ({ ok: false, status, body: { error, upgrade: true } }), secret: () => SECRET });
      const res = await handler(post());
      assert.equal(res.status, status);
      const body = await res.json();
      assert.equal(body.upgrade, true);
      assert.equal(body.token, undefined);
    }
  });

  it('fails closed without a strong secret, and only takes POST', async () => {
    const handler = createDirectorPassHandler({ checkAccess: async () => ({ ok: true, userId: 'u' }), secret: () => 'short' });
    assert.equal((await handler(post())).status, 503);
    assert.equal((await handler(new Request('https://smartvid.app/api/director-pass'))).status, 405);
  });
});

describe('videoagent backend: requirePaidUser', () => {
  const mw = createRequirePaidUser({ secret: () => SECRET, now: () => T, env: () => 'production' });
  const bearer = (t) => ({ authorization: `Bearer ${t}` });

  it('lets a valid pass through and names the buyer', () => {
    const req = { headers: bearer(mintDirectorPass({ secret: SECRET, userId: 'user_buyer', now: T })) };
    const { passed } = run(mw, req);
    assert.equal(passed, true);
  });

  it('sets req.user to the pass subject', () => {
    const req = { headers: bearer(mintDirectorPass({ secret: SECRET, userId: 'user_buyer', now: T })), method: 'POST', path: '/process' };
    mw(req, fakeRes(), () => {});
    assert.equal(req.user.id, 'user_buyer');
  });

  it('refuses no token, a Supabase-style token, another key, an expired pass and a tampered one with 401 upgrade:true', () => {
    const good = mintDirectorPass({ secret: SECRET, userId: 'user_buyer', now: T });
    const [h, b, s] = good.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'user_other', aud: 'smartvideo-videoagent', ent: 'smartvideo_full_access', iat: T / 1000, exp: T / 1000 + 300 })).toString('base64url');
    const noneAlg = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${b}.`;
    const cases = [
      {},
      bearer('not.a.token'),
      bearer(mintDirectorPass({ secret: 'another-secret-of-sufficient-length-000000', userId: 'user_buyer', now: T })),
      bearer(mintDirectorPass({ secret: SECRET, userId: 'user_buyer', now: T - 301_000 })),
      bearer(`${h}.${forged}.${s}`),
      bearer(noneAlg),
    ];
    for (const headers of cases) {
      const { res, passed } = run(mw, { headers });
      assert.equal(passed, false, JSON.stringify(headers));
      assert.equal(res.statusCode, 401);
      assert.equal(res.body.upgrade, true);
    }
  });

  it('refuses a pass for another audience or without the entitlement, or one that lives too long', () => {
    const sign = (claims) => {
      const head = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url');
      const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
      return `${head}.${body}.${crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')}`;
    };
    const base = { sub: 'user_buyer', aud: 'smartvideo-videoagent', ent: 'smartvideo_full_access', iat: T / 1000, exp: T / 1000 + 300 };
    assert.ok(verifyDirectorPass(sign(base), SECRET, T));
    assert.equal(verifyDirectorPass(sign({ ...base, aud: 'authenticated' }), SECRET, T), null);
    assert.equal(verifyDirectorPass(sign({ ...base, ent: undefined }), SECRET, T), null);
    assert.equal(verifyDirectorPass(sign({ ...base, exp: T / 1000 + 86_400 }), SECRET, T), null);
    assert.equal(verifyDirectorPass(sign({ ...base, sub: 'a\nb' }), SECRET, T), null);
  });

  it('without the secret it refuses everything (503), unless NODE_ENV=development is set explicitly', () => {
    const closed = createRequirePaidUser({ secret: () => '', env: () => undefined });
    const { res, passed } = run(closed, {});
    assert.equal(passed, false);
    assert.equal(res.statusCode, 503);
    const dev = createRequirePaidUser({ secret: () => '', env: () => 'development' });
    assert.equal(run(dev, {}).passed, true);
  });

  it('exceptOpenReads keeps health and file reads open, and nothing else', () => {
    const gate = exceptOpenReads(['/health', /^\/file\/[^/]+$/], mw);
    assert.equal(run(gate, { method: 'GET', path: '/health' }).passed, true);
    assert.equal(run(gate, { method: 'GET', path: '/health/' }).passed, true);
    assert.equal(run(gate, { method: 'GET', path: '/file/process-tool_abc.mp4' }).passed, true);
    assert.equal(run(gate, { method: 'POST', path: '/health' }).passed, false);
    assert.equal(run(gate, { method: 'GET', path: '/job/x' }).passed, false);
    assert.equal(run(gate, { method: 'GET', path: '/file/a/b' }).passed, false);
    assert.equal(run(gate, { method: 'POST', path: '/process' }).passed, false);
  });
});
