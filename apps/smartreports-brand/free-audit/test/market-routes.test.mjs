import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFreeAuditRoutes } from '../src/routes.mjs';
import { createMarketStore, StoreError } from '../src/market/store.mjs';
import { ScanError } from '../src/market/scan.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const INPUT = { place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5 };
const fakeReport = (input) => ({
  version: 1, kind: 'market', startedAt: '2026-12-17T12:00:00.000Z', place: { label: 'Austin', short: input.place, lat: 30.27, lon: -97.74 }, industry: { plural: 'plumbers', tag: input.industry }, radiusKm: input.radiusKm,
  businesses: [{ name: '=BAD()', website: '', phone: '1', distanceM: 10, lat: 1, lon: 2 }], density: null, opportunity: { score: 61, label: 'Moderate opportunity', factors: [], scored: false }, recommendations: [], skipped: [], notes: [],
});
const okRun = async (input, o) => { o.onProgress('Working', 0.5); await wait(10); return fakeReport(input); };
async function settled(store, sub, id) { for (let i = 0; i < 200; i++) { const j = store.get(sub, id); if (j && (j.status === 'done' || j.status === 'error')) return j; await wait(10); } throw new Error('never settled'); }

describe('market store', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'ms-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('runs a scan, keeps it on disk and shows it only to its owner', async () => {
    const store = createMarketStore({ dir, run: okRun });
    const { id } = store.submit('user_a', INPUT);
    assert.match(id, /^[a-f0-9]{32}$/);
    const j = await settled(store, 'user_a', id);
    assert.equal(j.status, 'done');
    assert.equal(store.publicView(j).report.opportunity.score, 61);
    assert.equal(store.list('user_a')[0].score, 61);
    assert.equal(store.get('user_b', id), null); assert.equal(store.list('user_b').length, 0); assert.equal(store.remove('user_b', id), false);
    const second = createMarketStore({ dir, run: okRun });
    assert.equal(second.get('user_a', id).status, 'done', 'survives a restart');
    assert.ok(!readFileSync(join(dir, `${id}.json`), 'utf8').includes('user_a'), 'the raw user id is not written to disk');
  });

  it('runs the real scan (not a stand-in) through the store, which normalises the input a second time', async () => {
    const pub = {
      json: async (u) => (/nominatim/.test(u) ? [{ lat: '51.5', lon: '-0.12', display_name: 'London, United Kingdom', address: { country_code: 'gb' } }]
        : /overpass/.test(u) ? { elements: [{ type: 'node', lat: 51.5, lon: -0.12, tags: { name: 'A Plumbing' } }] } : null),
      text: async () => null,
    };
    const store = createMarketStore({ dir, scanOptions: { pub, keys: {} } });
    const { id } = store.submit('user_real', { place: 'London', industry: 'craft=plumber', radiusKm: 5 });
    const j = await settled(store, 'user_real', id);
    assert.equal(j.status, 'done', j.error);
    assert.equal(store.publicView(j).report.businesses.length, 1);
  });

  it('rejects bad input before anything is queued', () => {
    const store = createMarketStore({ dir, run: okRun });
    for (const bad of [{ place: '' }, { industry: 'x' }, { radiusKm: 99 }]) assert.throws(() => store.submit('u', { ...INPUT, ...bad }), (e) => e instanceof StoreError && e.status === 400 && e.code === 'BAD_INPUT');
  });

  it('limits scans per hour and scans running at once', () => {
    const store = createMarketStore({ dir, run: () => new Promise(() => {}), perUserPerHour: 3, perUserActive: 1 });
    store.submit('u', INPUT);
    assert.throws(() => store.submit('u', INPUT), (e) => e.status === 429 && e.code === 'TOO_MANY_ACTIVE');
    const hourly = createMarketStore({ dir, run: okRun, perUserPerHour: 1 });
    hourly.submit('v', INPUT);
    assert.throws(() => hourly.submit('v', INPUT), (e) => e.status === 429);
  });

  it('shows a message for a scan error but never an internal one', async () => {
    const a = createMarketStore({ dir, run: async () => { throw new ScanError('PLACE_NOT_FOUND', 'That place could not be found on the map.'); } });
    assert.equal((await settled(a, 'u', a.submit('u', INPUT).id)).error, 'That place could not be found on the map.');
    const b = createMarketStore({ dir, run: async () => { throw new Error('ENOTFOUND /srv/secret/path'); } });
    const j = await settled(b, 'u', b.submit('u', INPUT).id);
    assert.ok(!/secret/.test(j.error) && j.error.length > 10);
  });

  it('gives up on a scan that never finishes', async () => {
    const store = createMarketStore({ dir, run: () => new Promise(() => {}), jobTimeoutMs: 30 });
    const j = await settled(store, 'u', store.submit('u', INPUT).id);
    assert.equal(j.status, 'error'); assert.match(j.error, /too long/);
  });

  it('keeps only the newest scans on disk', async () => {
    const small = mkdtempSync(join(tmpdir(), 'ms-keep-'));
    try {
      const store = createMarketStore({ dir: small, run: okRun, keep: 2, perUserPerHour: 50, perUserActive: 50 });
      for (let i = 0; i < 4; i++) { const { id } = store.submit(`k${i}`, INPUT); await settled(store, `k${i}`, id); await wait(15); }
      assert.ok(readdirSync(small).filter((n) => n.endsWith('.json')).length <= 2);
    } finally { rmSync(small, { recursive: true, force: true }); }
  });
});

describe('market http routes', () => {
  let server; let base; let dir;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'mh-'));
    const routes = createFreeAuditRoutes({ dir, run: async () => ({}), marketRun: okRun, frameAncestors: "'self'" });
    server = http.createServer((req, res) => {
      const s = { sub: String(req.headers['x-test-user'] || 'user_http') };
      if (!routes.handle(req, res, s)) { res.writeHead(404); res.end('not ours'); }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}/_gate/free-audit`;
  });
  after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });
  const post = (body, headers = {}) => fetch(`${base}/api/market`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'smartreports', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

  it('serves the page with a strict policy and its script', async () => {
    const r = await fetch(`${base}/market`);
    assert.equal(r.status, 200);
    const csp = r.headers.get('content-security-policy');
    assert.ok(!/unsafe-inline/.test(csp.split(';').find((d) => d.includes('script-src'))));
    assert.match(await r.text(), /standalone\.js/);
    assert.equal((await fetch(`${base}/studio/market.js`)).status, 200);
  });
  it('lists the kinds of business', async () => {
    const j = await (await fetch(`${base}/api/market/industries`)).json();
    assert.ok(j.industries.length > 20 && j.industries.every((x) => /^[a-z_]+=[a-z_]+$/.test(x.tag) && x.plural));
  });
  it('refuses a scan without the page-only header or JSON, and rejects bad bodies', async () => {
    assert.equal((await fetch(`${base}/api/market`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(INPUT) })).status, 403);
    assert.equal((await post('place=Austin', { 'content-type': 'application/x-www-form-urlencoded' })).status, 403);
    assert.equal((await post('not json')).status, 400);
    const bad = await post({ ...INPUT, industry: 'craft=plumber; out' });
    assert.equal(bad.status, 400); assert.equal((await bad.json()).error, 'BAD_INPUT');
    assert.equal((await post('x'.repeat(10_000))).status, 413);
  });
  it('runs a scan end to end, serves a safe CSV, isolates users and deletes', async () => {
    const r = await post(INPUT);
    assert.equal(r.status, 202);
    const { id } = await r.json();
    let view;
    for (let i = 0; i < 100; i++) { view = await (await fetch(`${base}/api/market/${id}`)).json(); if (view.status === 'done') break; await wait(10); }
    assert.equal(view.status, 'done'); assert.equal(view.report.opportunity.score, 61);
    const csv = await fetch(`${base}/api/market/${id}/prospects.csv`);
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type'), /^text\/csv/); assert.match(csv.headers.get('content-disposition'), /attachment/);
    const text = await csv.text();
    assert.ok(text.includes(`'=BAD()`), 'a formula in a business name is defused');
    for (const path of [`/api/market/${id}`, `/api/market/${id}/prospects.csv`]) assert.equal((await fetch(`${base}${path}`, { headers: { 'x-test-user': 'someone_else' } })).status, 404, path);
    assert.ok((await (await fetch(`${base}/api/market`)).json()).jobs.some((j) => j.id === id));
    assert.equal((await fetch(`${base}/api/market/${id}`, { method: 'DELETE', headers: { 'x-requested-with': 'smartreports' } })).status, 200);
    assert.equal((await fetch(`${base}/api/market/${id}`)).status, 404);
    assert.equal((await fetch(`${base}/api/market/${id}`, { method: 'DELETE' })).status, 403);
  });
  it('treats odd ids as not found', async () => {
    for (const bad of ['..%2F..%2Fetc%2Fpasswd', 'A'.repeat(32), 'g'.repeat(32), 'a'.repeat(31)]) {
      assert.equal((await fetch(`${base}/api/market/${bad}`)).status, 404, bad);
      assert.equal((await fetch(`${base}/api/market/${bad}/prospects.csv`)).status, 404, bad);
    }
  });
});
