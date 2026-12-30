// The signed API end to end with the real free-audit routes, a real audit of a local fixture site, and two different people.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandler } from './gateway.mjs';
import { signRequest } from './serverAuth.mjs';
import { signSession } from './ssoToken.mjs';
import { runAudit } from '../free-audit/src/audit.mjs';
import { createKeyStore } from '../free-audit/src/narrate.mjs';
import { createFreeAuditRoutes } from '../free-audit/src/routes.mjs';
import { goodSite, listen } from '../free-audit/test/fixture.mjs';

const sharp = createRequire(new URL('../free-audit/package.json', import.meta.url))('sharp');
const SECRET = 'q'.repeat(40);
const NOW = Date.now();
const A = 'user_alice'; const B = 'user_bob';
const KEY_A = 'sk-' + 'A'.repeat(40);
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const marketReport = (input) => ({ version: 1, kind: 'market', startedAt: new Date(NOW).toISOString(), place: { label: 'Austin', short: input.place, lat: 30.27, lon: -97.74 }, industry: { plural: 'plumbers', tag: input.industry }, radiusKm: input.radiusKm,
  businesses: [{ name: 'Acme', website: '', phone: '1', distanceM: 10, lat: 1, lon: 2 }], density: null, opportunity: { score: 61, label: 'Moderate opportunity', factors: [], scored: false }, recommendations: [], skipped: [], notes: [] });

let dir; let site; let sitePort; let web; let port; let keys; let upstream; let upstreamHits = 0; let upstreamPort;
const logs = [];
const origConsole = {};

before(async () => {
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) { origConsole[m] = console[m]; console[m] = (...a) => { logs.push(a.map(String).join(' ')); }; }
  dir = mkdtempSync(join(tmpdir(), 'sr-api-'));
  const l = await listen(goodSite); site = l.server; sitePort = l.port;
  upstream = http.createServer((req, res) => { upstreamHits++; res.end('upstream'); });
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r)); upstreamPort = upstream.address().port;
  keys = createKeyStore();
  const freeAudit = createFreeAuditRoutes({ dir, run: (url, o) => runAudit(url, { ...fakes, ...o, input: { name: 'Acme Plumbing' } }), marketRun: async (input) => marketReport(input), keys, frameAncestors: "'self'" });
  web = http.createServer(createHandler({ secret: SECRET, upstream: `http://127.0.0.1:${upstreamPort}`, upstreamEnabled: false, freeAudit, keys, secureCookies: false }));
  port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
});
after(() => {
  for (const m of Object.keys(origConsole)) console[m] = origConsole[m];
  web.close(); site.close(); upstream.close(); rmSync(dir, { recursive: true, force: true });
});

// One signed call. Returns { status, headers, body (Buffer), text }.
function call(user, method, path, { body, key, headers: extra = {}, sign = {}, site: siteName = 'smartvid' } = {}) {
  const isJson = body !== undefined && typeof body === 'object' && !Buffer.isBuffer(body);
  const payload = body === undefined ? Buffer.alloc(0) : Buffer.isBuffer(body) ? body : Buffer.from(isJson ? JSON.stringify(body) : String(body));
  const h = signRequest({ secret: SECRET, method, path, user, site: siteName, body: payload, openaiKey: key || '', ...sign });
  const ct = method === 'PUT' ? 'application/octet-stream' : 'application/json';
  return new Promise((resolve, reject) => {
    const rq = http.request({ host: '127.0.0.1', port, path, method, headers: { ...h, ...(method === 'GET' || method === 'DELETE' ? {} : { 'content-type': ct }), ...(payload.length ? { 'content-length': payload.length } : {}), ...extra } }, (res) => {
      const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => { const buf = Buffer.concat(c); resolve({ status: res.statusCode, headers: res.headers, body: buf, text: buf.toString('utf8') }); });
    });
    rq.on('error', reject); if (payload.length) rq.write(payload); rq.end();
  });
}
const json = (r) => JSON.parse(r.text);
const raw = (method, path, headers = {}) => new Promise((resolve, reject) => {
  const rq = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(c).toString('utf8') })); });
  rq.on('error', reject); rq.end();
});

const ids = {};
async function startAudit(user) {
  const r = await call(user, 'POST', '/_api/v1/jobs', { body: { url: `http://127.0.0.1:${sitePort}/`, name: 'Acme Plumbing' } });
  assert.equal(r.status, 202, r.text);
  const id = json(r).id;
  for (let i = 0; i < 600; i++) { const s = await call(user, 'GET', `/_api/v1/jobs/${id}`); if (json(s).status === 'done') return id; assert.notEqual(json(s).status, 'error', s.text); await wait(50); }
  throw new Error('audit never finished');
}

test('health needs no signature; everything else needs one', async () => {
  const h = await raw('GET', '/_api/v1/health'); assert.equal(h.status, 200); assert.equal(h.text, 'ok');
  const m = await raw('GET', '/_api/v1/jobs'); assert.equal(m.status, 401); assert.equal(JSON.parse(m.text).error, 'SIGNATURE_INVALID'); assert.equal(m.headers['cache-control'], 'no-store');
  assert.equal(JSON.parse((await raw('GET', '/_api/v1/jobs', { cookie: `pr_session=${signSession({ sub: A, exp: Math.floor(NOW / 1000) + 99 }, SECRET)}` })).text).error, 'SIGNATURE_INVALID', 'a cookie session is not accepted on the API');
});

test('A runs a real audit of a local site through the signed API; no cookies are set', async () => {
  ids.a = await startAudit(A);
  const r = await call(A, 'GET', `/_api/v1/jobs/${ids.a}`);
  assert.equal(r.status, 200); assert.equal(json(r).status, 'done'); assert.ok(json(r).report.overall > 0);
  assert.equal(r.headers['set-cookie'], undefined);
  const list = json(await call(A, 'GET', '/_api/v1/jobs')); assert.ok(list.jobs.some((j) => j.id === ids.a));
});

test('B sees none of A\'s audit data: job, report pieces, every export, handoff, proposal, sales, brand kit', async () => {
  const id = ids.a;
  const reads = ['', '/profile', '/reports', '/handoff', '/proposal', '/recommendations/edit', '/package', '/package.zip', '/video-script', '/brand-kit.html', '/brand-kit.json', '/sales.txt', '/assets/desktop-fold.jpg', '/export.docx', '/export.pptx', '/export.xlsx',
    ...['audit', 'competitors', 'website', 'opportunities', 'plan', 'proposal', 'all'].flatMap((r) => ['html', 'docx', 'pptx', 'xlsx', 'pdf'].map((f) => `/reports/${r}.${f}`))];
  const okForA = [];
  for (const p of reads) {
    const b = await call(B, 'GET', `/_api/v1/jobs/${id}${p}`);
    assert.equal(b.status, 404, `B must get 404 for ${p}, got ${b.status}`);
    assert.ok(!b.text.includes('Acme Plumbing'), `B response for ${p} must not carry A's data`);
    const a = await call(A, 'GET', `/_api/v1/jobs/${id}${p}`);
    if (a.status === 200) okForA.push(p);
  }
  for (const p of ['', '/profile', '/reports', '/handoff', '/proposal', '/package', '/brand-kit.json', '/export.docx', '/export.xlsx', '/reports/audit.html', '/sales.txt']) assert.ok(okForA.includes(p), `A can read ${p}`);
  for (const p of ['/recommendations/edit']) assert.equal((await call(B, 'POST', `/_api/v1/jobs/${id}${p}`, { body: { edits: {} } })).status, 404);
  assert.equal((await call(B, 'POST', `/_api/v1/jobs/${id}/proposal`, { body: { proposal: {} } })).status, 404);
  assert.equal((await call(B, 'POST', `/_api/v1/jobs/${id}/cancel`, { body: {} })).status, 404);
  assert.equal((await call(B, 'POST', `/_api/v1/jobs/${id}/voiceover`, { body: {} })).status, 404);
  assert.deepEqual(json(await call(B, 'GET', '/_api/v1/jobs')).jobs, [], 'B\'s list excludes A\'s job');
  assert.equal((await call(B, 'DELETE', `/_api/v1/jobs/${id}`)).status, 404, 'B cannot delete A\'s job');
  assert.equal((await call(A, 'GET', `/_api/v1/jobs/${id}`)).status, 200, 'and it is still there');
  // B's own audit of the same site is B's alone.
  ids.b = await startAudit(B);
  assert.notEqual(ids.b, ids.a);
  assert.equal((await call(A, 'GET', `/_api/v1/jobs/${ids.b}`)).status, 404);
});

test('market scans are per person', async () => {
  const r = await call(A, 'POST', '/_api/v1/market', { body: { place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5 } });
  assert.equal(r.status, 202, r.text); const id = json(r).id;
  for (let i = 0; i < 100; i++) { if (json(await call(A, 'GET', `/_api/v1/market/${id}`)).status === 'done') break; await wait(30); }
  assert.equal((await call(A, 'GET', `/_api/v1/market/${id}/prospects.csv`)).status, 200);
  assert.ok(json(await call(A, 'GET', '/_api/v1/market')).jobs.some((j) => j.id === id));
  assert.equal((await call(B, 'GET', `/_api/v1/market/${id}`)).status, 404);
  assert.equal((await call(B, 'GET', `/_api/v1/market/${id}/prospects.csv`)).status, 404);
  assert.ok(!json(await call(B, 'GET', '/_api/v1/market')).jobs.some((j) => j.id === id));
  assert.equal((await call(B, 'DELETE', `/_api/v1/market/${id}`)).status, 404);
  assert.equal((await call(A, 'GET', `/_api/v1/market/${id}`)).status, 200);
});

test('agency logo and service-name preferences of A are invisible to B (and stored under A\'s hashed id)', async () => {
  const logo = await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 200, g: 30, b: 60, alpha: 1 } } }).png().toBuffer();
  const put = await call(A, 'PUT', '/_api/v1/agency/logo', { body: logo }); assert.equal(put.status, 200, put.text);
  assert.equal(json(await call(A, 'GET', '/_api/v1/agency/logo?info=1')).has, true);
  assert.equal((await call(A, 'GET', '/_api/v1/agency/logo')).status, 200);
  assert.equal(json(await call(B, 'GET', '/_api/v1/agency/logo?info=1')).has, false);
  assert.equal((await call(B, 'GET', '/_api/v1/agency/logo')).status, 404);
  assert.equal(json(await call(B, 'DELETE', '/_api/v1/agency/logo')).removed, false);
  assert.equal(json(await call(A, 'GET', '/_api/v1/agency/logo?info=1')).has, true, 'B\'s delete did nothing to A');
  const save = await call(A, 'POST', `/_api/v1/jobs/${ids.a}/recommendations/edit`, { body: { edits: {}, services: { 'seo-basics': 'My Local Boost' } } });
  assert.equal(save.status, 200, save.text);
  const seen = await call(B, 'GET', `/_api/v1/jobs/${ids.b}/recommendations/edit`);
  assert.equal(seen.status, 200); assert.ok(!seen.text.includes('My Local Boost'), 'A\'s service names do not reach B');
  const files = readdirSync(dir).join(' '); assert.ok(!files.includes(A) && !files.includes(B), 'no raw user id in a file name');
});

test('A\'s OpenAI key lives in memory for A only and is never echoed or logged', async () => {
  const r = await call(A, 'GET', '/_api/v1/ai-config', { key: KEY_A });
  assert.equal(r.status, 200);
  assert.equal(keys.get(A), KEY_A); assert.equal(keys.get(B), null);
  const bres = await call(B, 'GET', '/_api/v1/jobs'); assert.equal(keys.get(B), null);
  for (const res of [r, bres, await call(A, 'GET', '/_api/v1/jobs'), await call(A, 'GET', `/_api/v1/jobs/${ids.a}`)]) { assert.ok(!res.text.includes(KEY_A)); assert.ok(!JSON.stringify(res.headers).includes(KEY_A)); }
  // a key that is not signed, a malformed key and a replay never reach the store
  const k2 = 'sk-' + 'Z'.repeat(40);
  const unsigned = await call(B, 'GET', '/_api/v1/jobs', { extra: {}, headers: { 'X-SR-Openai-Key': k2 } });
  assert.equal(unsigned.status, 401); assert.equal(keys.get(B), null);
  const bad = await call(B, 'GET', '/_api/v1/jobs', { key: 'not a key' }); assert.equal(bad.status, 400); assert.equal(keys.get(B), null);
  const joined = logs.join('\n'); assert.ok(!joined.includes(KEY_A) && !joined.includes(k2), 'no log line carries a key');
  for (const f of readdirSync(dir)) { if (f.endsWith('.json')) assert.ok(!readFileSync(join(dir, f), 'utf8').includes(KEY_A), 'no key on disk'); }
});

test('downloads pass through unchanged', async () => {
  const r = await call(A, 'GET', `/_api/v1/jobs/${ids.a}/export.docx`);
  assert.equal(r.status, 200); assert.match(r.headers['content-type'], /wordprocessingml/); assert.match(r.headers['content-disposition'] || '', /attachment/); assert.equal(Number(r.headers['content-length']), r.body.length); assert.match(r.headers['cache-control'], /no-store/);
  assert.equal(r.body.subarray(0, 2).toString(), 'PK');
});

test('replay, stale, wrong site, tampered body and oversize are refused with stable codes', async () => {
  const path = '/_api/v1/jobs'; const nonce = 'd'.repeat(32);
  assert.equal((await call(A, 'GET', path, { sign: { nonce } })).status, 200);
  const rep = await call(A, 'GET', path, { sign: { nonce } }); assert.equal(rep.status, 401); assert.equal(json(rep).error, 'REPLAY');
  const stale = await call(A, 'GET', path, { sign: { now: Date.now() - 120_000 } }); assert.equal(json(stale).error, 'STALE');
  const wrong = await call(A, 'GET', path, { site: 'other' }); assert.equal(wrong.status, 403); assert.equal(json(wrong).error, 'SITE_NOT_ALLOWED');
  assert.equal((await call(A, 'GET', path, { site: 'go' })).status, 200);
  const tampered = await call(A, 'POST', path, { body: { url: 'a.com' }, headers: { 'x-sr-body-sha256': 'e'.repeat(64) } }); assert.equal(json(tampered).error, 'SIGNATURE_INVALID');
  const big = await call(A, 'POST', path, { body: Buffer.alloc(2 * 1024 * 1024, 65) }).catch((e) => ({ status: 'closed', text: String(e) }));
  assert.ok(big.status === 413 || big.status === 'closed', String(big.status));
  if (big.status === 413) assert.equal(json(big).error, 'TOO_LARGE');
  for (const r of [rep, stale, wrong, tampered]) assert.equal(r.headers['cache-control'], 'no-store');
});

test('path allowlist: pages, static files, traversal, //, encoded slashes, /_gate and upstream paths are all refused', async () => {
  const bad = ['/_api/v1/', '/_api/v1//jobs', '/_api/v1/../_gate/free-audit/', '/_api/v1/jobs/../../_gate/free-audit/', '/_api/v1/%2e%2e/_gate/free-audit/', '/_api/v1/jobs%2F..%2F..%2F', '/_api/v1/_gate/free-audit/', '/_api/v1/handoff.js', '/_api/v1/index.html', '/_api/v1/market.html', '/_api/v1/%2Fapi/jobs'];
  for (const p of bad) { const r = await call(A, 'GET', p); assert.ok([400, 401, 404].includes(r.status), `${p} -> ${r.status}`); assert.ok(!/<html|<!doctype/i.test(r.text), p); }
  for (const p of ['/_api/v1/', '/_api/v1/handoff.js', '/_api/v1/_gate/free-audit/', '/_api/v1/jobs/../../x']) assert.equal((await call(A, 'GET', p)).status, 404, p);
  // Outside the API prefix, even a signed request does nothing: the HTML pages and static files stay behind the cookie session only.
  for (const p of ['/_gate/free-audit/', '/_gate/free-audit/handoff.js', '/_gate/free-audit/api/jobs', '/api/audit', '/audits', '/_gate/theme.css']) assert.equal((await call(A, 'GET', p)).status, 401, p);
  assert.equal((await call(A, 'GET', '/_api/v2/jobs')).status, 404);
  assert.equal((await call(A, 'TRACE', '/_api/v1/jobs')).status, 400);
});

test('legacy cookie session still reaches the free-audit pages, but nothing is proxied to the retired upstream', async () => {
  const cookie = `pr_session=${signSession({ sub: A, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}`;
  const page = await raw('GET', '/_gate/free-audit/', { cookie, accept: 'text/html' }); assert.equal(page.status, 200); assert.match(page.text, /<html|<!doctype/i);
  for (const p of ['/audits', '/api/audit', '/api/health', '/settings', '/r/abc', '/_next/static/x.js']) { const r = await raw('GET', p, { cookie }); assert.equal(r.status, 404, p); assert.equal(JSON.parse(r.text).error, 'NOT_FOUND'); }
  assert.equal(upstreamHits, 0, 'nothing connected to the upstream port');
});

test('every signed request states the current key: a request without one clears that person\'s key only, and a cleared key is not used', async () => {
  const kA = 'sk-' + 'M'.repeat(40); const kB = 'sk-' + 'N'.repeat(40);
  await call(A, 'GET', '/_api/v1/ai-config', { key: kA }); await call(B, 'GET', '/_api/v1/ai-config', { key: kB });
  assert.equal(keys.get(A), kA); assert.equal(keys.get(B), kB);
  await call(A, 'GET', '/_api/v1/ai-config');
  assert.equal(keys.get(A), null, 'A\'s key is cleared by a request with none');
  assert.equal(keys.get(B), kB, 'B\'s key is untouched');
  // What narrate/speak read is keys.get(sub): after the clear there is nothing to send to OpenAI.
  let used = null;
  const { createNarrator } = await import('../free-audit/src/narrate.mjs');
  const narrate = createNarrator({ keys, fetchImpl: async (u, o) => { used = o.headers.authorization; throw new Error('stop'); } });
  await narrate({ overall: 50, categories: [], priorityFixes: [], counts: {}, host: 'x.test' }, A).catch(() => null);
  assert.equal(used, null, 'no OpenAI call is made for A after the clear');
  await call(B, 'GET', '/_api/v1/ai-config');
  assert.equal(keys.get(B), null);
});
