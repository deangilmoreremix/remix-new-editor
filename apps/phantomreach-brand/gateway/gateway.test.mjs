import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { COOKIE, cookieValue, createHandler } from './gateway.mjs';
import { SSO_AUDIENCE, signSession, signToken, verifySession, verifyToken } from './ssoToken.mjs';

const SECRET = 'x'.repeat(40);
const NOW = 1_800_000_000_000;
const t = Math.floor(NOW / 1000);
const claims = (over = {}) => ({ v: 1, aud: SSO_AUDIENCE, iss: 'remix', sub: 'user_1', iat: t, exp: t + 60, jti: `j${Math.random()}`, ...over });

test('token: a good token verifies; expired, wrong audience, tampered, too long-lived and wrong secret are refused', () => {
  assert.equal(verifyToken(signToken(claims(), SECRET), SECRET, NOW).sub, 'user_1');
  assert.equal(verifyToken(signToken(claims({ iat: t - 100, exp: t - 10 }), SECRET), SECRET, NOW), null, 'expired');
  assert.equal(verifyToken(signToken(claims({ aud: 'smartagentsdr' }), SECRET), SECRET, NOW), null, 'another product\'s token');
  assert.equal(verifyToken(signToken(claims({ exp: t + 3600 }), SECRET), SECRET, NOW), null, 'lives too long');
  assert.equal(verifyToken(signToken(claims({ iat: t + 600, exp: t + 650 }), SECRET), SECRET, NOW), null, 'from the future');
  assert.equal(verifyToken(signToken(claims({ jti: '' }), SECRET), SECRET, NOW), null, 'no id');
  const good = signToken(claims(), SECRET);
  const [body, sig] = good.split('.');
  assert.equal(verifyToken(`${Buffer.from(JSON.stringify({ ...claims(), sub: 'admin' })).toString('base64url')}.${sig}`, SECRET, NOW), null, 'tampered body');
  assert.equal(verifyToken(`${body}.${sig}`, 'y'.repeat(40), NOW), null, 'wrong secret');
  assert.equal(verifyToken(good, 'short', NOW), null, 'weak secret never verifies');
  assert.equal(verifyToken('garbage', SECRET, NOW), null);
  assert.equal(verifyToken(undefined, SECRET, NOW), null);
  assert.throws(() => signToken(claims(), 'short'));
});

test('session cookie: valid until it expires, and a token can never be used as one (or the other way round)', () => {
  const cookie = signSession({ sub: 'user_1', exp: t + 100 }, SECRET);
  assert.equal(verifySession(cookie, SECRET, NOW).sub, 'user_1');
  assert.equal(verifySession(cookie, SECRET, NOW + 200_000), null, 'expired');
  assert.equal(verifySession(signToken({ sub: 'user_1', exp: t + 100 }, SECRET), SECRET, NOW), null, 'a token is not a session');
  assert.equal(verifyToken(cookie, SECRET, NOW), null, 'a session is not a token');
  assert.equal(verifySession(cookie, '', NOW), null);
});

test('cookieValue finds the gateway cookie among others', () => {
  assert.equal(cookieValue('a=1; pr_session=abc; b=2'), 'abc');
  assert.equal(cookieValue('a=1'), null);
});

const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));
const request = (port, path, headers = {}) => new Promise((resolve, reject) => {
  http.get({ port, path, headers }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b })); }).on('error', reject);
});

async function withGateway(run, opts = {}) {
  const secret = 'secret' in opts ? opts.secret : SECRET; // an explicit undefined means "not configured"
  let seen;
  const upstream = http.createServer((req, res) => { seen = req.headers; res.writeHead(200, { 'x-frame-options': 'DENY' }); res.end('audit page'); });
  const upPort = await listen(upstream);
  const gw = http.createServer(createHandler({ secret, upstream: `http://127.0.0.1:${upPort}`, frameAncestors: "'self' https://smartvid.app", now: () => NOW }));
  const port = await listen(gw);
  try { await run({ port, seen: () => seen }); } finally { gw.close(); upstream.close(); }
}

test('gateway: nothing reaches the service without a session; health stays open', () => withGateway(async ({ port, seen }) => {
  assert.equal((await request(port, '/_gate/health')).status, 200);
  const api = await request(port, '/api/audit', { accept: 'application/json' });
  assert.equal(api.status, 401);
  assert.equal(JSON.parse(api.body).error, 'SIGN_IN_REQUIRED');
  const page = await request(port, '/audits', { accept: 'text/html' });
  assert.equal(page.status, 401);
  assert.match(page.body, /phantomreach:reauth/);
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'self' https:\/\/smartvid\.app/);
  assert.equal((await request(port, '/audits', { cookie: `${COOKIE}=forged.value` })).status, 401);
  assert.equal(seen(), undefined, 'a refused request never reaches the service');
}));

test('gateway: a token is exchanged once for a session that opens the service, with the session hidden from it', () => withGateway(async ({ port, seen }) => {
  const token = signToken(claims({ jti: 'once' }), SECRET);
  const ex = await request(port, `/_gate/exchange?token=${encodeURIComponent(token)}`);
  assert.equal(ex.status, 302);
  assert.equal(ex.headers.location, '/audits');
  const set = ex.headers['set-cookie'][0];
  assert.match(set, /HttpOnly/); assert.match(set, /Secure/); assert.match(set, /SameSite=Lax/);
  const cookie = set.split(';')[0];

  assert.equal((await request(port, `/_gate/exchange?token=${encodeURIComponent(token)}`)).status, 401, 'the same token twice');

  const ok = await request(port, '/audits', { cookie: `${cookie}; theme=dark`, 'x-forwarded-user': 'spoofed', authorization: 'Bearer x' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body, 'audit page');
  assert.equal(ok.headers['x-frame-options'], undefined);
  assert.equal(seen().cookie, 'theme=dark');
  assert.equal(seen()['x-forwarded-user'], 'user_1');
  assert.equal(seen().authorization, undefined);
}));

test('gateway: a bad, expired or missing token is refused and sets no cookie', () => withGateway(async ({ port }) => {
  for (const q of ['', '?token=garbage', `?token=${encodeURIComponent(signToken(claims({ iat: t - 100, exp: t - 10 }), SECRET))}`]) {
    const r = await request(port, `/_gate/exchange${q}`);
    assert.equal(r.status, 401);
    assert.equal(r.headers['set-cookie'], undefined);
  }
}));

test('gateway: without a configured secret every request is refused (fails closed)', () => withGateway(async ({ port }) => {
  assert.equal((await request(port, '/audits')).status, 503);
  assert.equal((await request(port, '/_gate/health')).status, 200);
}, { secret: undefined }));
