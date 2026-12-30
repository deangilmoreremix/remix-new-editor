import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { API_KEY_LABEL, EMPTY_SHA256, createNonceStore, deriveKey, mapApiPath, parseSites, signRequest, verifyRequest } from './serverAuth.mjs';
import { SSO_AUDIENCE, signToken } from './ssoToken.mjs';

const SECRET = 's'.repeat(40);
const NOW = 1_800_000_000_000;
const SITES = parseSites('');
const lower = (h) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
const base = { method: 'POST', path: '/_api/v1/jobs?limit=5', user: 'user_2abcDEF', site: 'smartvid', body: '{"url":"example.com"}' };

function check(over = {}, signOver = {}, { nonces = createNonceStore(), now = NOW } = {}) {
  const signed = { ...base, secret: SECRET, now: NOW, ...signOver };
  const headers = lower(signRequest(signed));
  const req = { secret: SECRET, method: base.method, path: base.path, body: Buffer.from(base.body), sites: SITES, nonces, now, ...over };
  return verifyRequest({ headers, ...req, ...(over.headers ? { headers: { ...headers, ...lower(over.headers) } } : {}) });
}

test('derives the documented key and signs the documented canonical string', () => {
  assert.deepEqual(deriveKey(SECRET), createHmac('sha256', SECRET).update(API_KEY_LABEL).digest());
  assert.equal(API_KEY_LABEL, 'smartreports-api-v1');
  const nonce = 'a'.repeat(32);
  const h = signRequest({ ...base, secret: SECRET, now: NOW, nonce });
  const canonical = ['v1', 'POST', base.path, String(NOW / 1000), nonce, base.user, createHash('sha256').update(base.body).digest('hex'), '-'].join('\n');
  assert.equal(h['X-SR-Sig'], createHmac('sha256', createHmac('sha256', SECRET).update('smartreports-api-v1').digest()).update(canonical).digest('hex'));
  assert.equal(signRequest({ ...base, body: '', secret: SECRET, now: NOW })['X-SR-Body-Sha256'], EMPTY_SHA256);
  assert.throws(() => deriveKey('short'));
});

test('a valid request passes and returns the person and site', () => {
  const r = check();
  assert.equal(r.ok, true); assert.equal(r.user, 'user_2abcDEF'); assert.equal(r.site, 'smartvid'); assert.equal(r.openaiKey, '');
  const key = 'sk-' + 'k'.repeat(40);
  const k = check({}, { openaiKey: key }, {});
  assert.equal(k.ok, true); assert.equal(k.openaiKey, key);
});

test('tampered method, path, body, user or key is refused', () => {
  assert.equal(check({ method: 'GET' }).error, 'SIGNATURE_INVALID');
  assert.equal(check({ path: '/_api/v1/jobs?limit=6' }).error, 'SIGNATURE_INVALID');
  assert.equal(check({ body: Buffer.from('{"url":"evil.com"}') }).error, 'SIGNATURE_INVALID');
  assert.equal(check({ headers: { 'X-SR-User': 'user_other' } }).error, 'SIGNATURE_INVALID');
  const key = 'sk-' + 'k'.repeat(40);
  assert.equal(check({ headers: { 'X-SR-Openai-Key': 'sk-' + 'z'.repeat(40) } }, { openaiKey: key }).error, 'SIGNATURE_INVALID');
  assert.equal(check({ headers: { 'X-SR-Openai-Key': 'sk-' + 'z'.repeat(40) } }).error, 'SIGNATURE_INVALID', 'a key the signature did not cover');
  // A key hash that was signed but a header removed
  const h = lower(signRequest({ ...base, secret: SECRET, now: NOW, openaiKey: key })); delete h['x-sr-openai-key'];
  assert.equal(verifyRequest({ secret: SECRET, method: base.method, path: base.path, headers: h, body: Buffer.from(base.body), sites: SITES, nonces: createNonceStore(), now: NOW }).error, 'SIGNATURE_INVALID');
});

test('stale and future requests are refused; the window is 60 seconds', () => {
  assert.equal(check({}, {}, { now: NOW + 61_000 }).error, 'STALE');
  assert.equal(check({}, {}, { now: NOW - 61_000 }).error, 'STALE');
  assert.equal(check({}, {}, { now: NOW + 59_000 }).ok, true);
});

test('a repeated nonce is refused, a forged request does not burn a real nonce, and a full store refuses', () => {
  const nonces = createNonceStore();
  const h = lower(signRequest({ ...base, secret: SECRET, now: NOW }));
  const args = { secret: SECRET, method: base.method, path: base.path, body: Buffer.from(base.body), sites: SITES, nonces, now: NOW };
  assert.equal(verifyRequest({ ...args, headers: { ...h, 'x-sr-sig': 'f'.repeat(64) } }).error, 'SIGNATURE_INVALID');
  assert.equal(verifyRequest({ ...args, headers: h }).ok, true);
  assert.equal(verifyRequest({ ...args, headers: h }).error, 'REPLAY');
  const tiny = createNonceStore({ max: 2 });
  assert.ok(tiny.take('a'.repeat(32), 1000)); assert.ok(tiny.take('b'.repeat(32), 1000));
  assert.equal(tiny.take('c'.repeat(32), 1000), false, 'full: refuse rather than forget');
  assert.equal(tiny.take('a'.repeat(32), 1000), false);
  assert.ok(tiny.take('c'.repeat(32), 1000 + 181), 'expired entries free their room');
});

test('wrong site, bad user characters and malformed headers are refused', () => {
  assert.equal(check({}, { site: 'evil' }).error, 'SITE_NOT_ALLOWED');
  assert.equal(check({ sites: parseSites('go') }).error, 'SITE_NOT_ALLOWED');
  assert.equal(check({}, { site: 'go' }).ok, true);
  for (const user of ['a b', 'a/b', 'a\nb', '', 'x'.repeat(129), 'é', 'a;b']) {
    const r = check({}, { user });
    assert.ok(!r.ok && ['BAD_REQUEST', 'SIGNATURE_INVALID'].includes(r.error), JSON.stringify(user));
  }
  assert.equal(check({}, { user: 'x'.repeat(128) }).ok, true);
  assert.equal(check({ headers: { 'X-SR-Nonce': 'zz' } }).error, 'BAD_REQUEST');
  assert.equal(check({ headers: { 'X-SR-Ts': '12ab' } }).error, 'BAD_REQUEST');
  const none = verifyRequest({ secret: SECRET, method: 'GET', path: '/_api/v1/jobs', headers: {}, body: Buffer.alloc(0), sites: SITES, nonces: createNonceStore(), now: NOW });
  assert.equal(none.error, 'SIGNATURE_INVALID'); assert.equal(none.status, 401);
});

test('a signature made with the wrong key derivation, the raw secret, another secret or an old iframe token is refused', () => {
  const canonical = (nonce, ts) => ['v1', 'POST', base.path, ts, nonce, base.user, createHash('sha256').update(base.body).digest('hex'), '-'].join('\n');
  const nonce = 'c'.repeat(32); const ts = String(NOW / 1000);
  const forge = (key) => createHmac('sha256', key).update(canonical(nonce, ts)).digest('hex');
  const mk = (sig) => ({ 'x-sr-site': 'smartvid', 'x-sr-user': base.user, 'x-sr-ts': ts, 'x-sr-nonce': nonce, 'x-sr-body-sha256': createHash('sha256').update(base.body).digest('hex'), 'x-sr-key-sha256': '-', 'x-sr-sig': sig });
  const go = (sig) => verifyRequest({ secret: SECRET, method: base.method, path: base.path, headers: mk(sig), body: Buffer.from(base.body), sites: SITES, nonces: createNonceStore(), now: NOW });
  assert.equal(go(forge(SECRET)).error, 'SIGNATURE_INVALID', 'the raw secret is not the key');
  assert.equal(go(forge(createHmac('sha256', SECRET).update('smartreports-api-v2').digest())).error, 'SIGNATURE_INVALID');
  assert.equal(go(forge(createHmac('sha256', 'o'.repeat(40)).update(API_KEY_LABEL).digest())).error, 'SIGNATURE_INVALID');
  assert.equal(go(forge(deriveKey(SECRET))).ok, true, 'control: the right key passes');
  // The 60-second token of the old iframe flow, however it is presented, is not a signature.
  const t = Math.floor(NOW / 1000);
  const token = signToken({ v: 1, aud: SSO_AUDIENCE, iss: 'remix', sub: base.user, iat: t, exp: t + 60, jti: 'j1' }, SECRET);
  assert.equal(go(token).error, 'BAD_REQUEST');
  assert.ok(!go(token.split('.')[1].padEnd(64, '0').slice(0, 64)).ok);
  assert.ok(!go(createHmac('sha256', SECRET).update(token).digest('hex')).ok);
});

test('an unconfigured pod answers NOT_CONFIGURED', () => {
  const r = verifyRequest({ secret: 'short', method: 'GET', path: '/x', headers: {}, body: Buffer.alloc(0), sites: SITES, nonces: createNonceStore(), now: NOW });
  assert.deepEqual([r.status, r.error], [503, 'NOT_CONFIGURED']);
});

test('the path map exposes only the API and ai-config', () => {
  assert.equal(mapApiPath('/_api/v1/jobs'), '/_gate/free-audit/api/jobs');
  assert.equal(mapApiPath('/_api/v1/jobs/' + 'a'.repeat(32) + '/export.docx'), '/_gate/free-audit/api/jobs/' + 'a'.repeat(32) + '/export.docx');
  assert.equal(mapApiPath('/_api/v1/ai-config'), '/_gate/free-audit/ai-config');
  for (const p of ['/_api/v1/', '/_api/v1', '/_api/v1//jobs', '/_api/v1/../_gate/health', '/_api/v1/jobs/../../x', '/_api/v1/jobs/%2e%2e/x', '/_api/v1/%2f_gate', '/_api/v1/jobs%2Fx', '/_api/v1/jobs/', '/_api/v1/./jobs', '/_api/v1/a\\b', '/_gate/free-audit/api/jobs', '/api/audit', '/_api/v2/jobs']) assert.equal(mapApiPath(p), null, p);
});
