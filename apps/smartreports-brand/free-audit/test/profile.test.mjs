import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { cleanHint, runAudit } from '../src/audit.mjs';
import { osm, osmGaps } from '../src/public/osm.mjs';
import { extractExtras } from '../src/profile/extract.mjs';
import { buildProfile, profileCoverage } from '../src/profile/build.mjs';
import * as src from '../src/public/sources.mjs';
import { createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const richHome = (base) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Rich Bakery</title><meta name="description" content="Fresh bread baked every morning in Leeds.">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Do you bake gluten free bread?","acceptedAnswer":{"@type":"Answer","text":"<p>Yes, every <b>Saturday</b>.</p>"}}]}]}</script></head>
<body><header><img src="/logo.png" alt="Rich Bakery logo"><nav><a href="/shop">Shop</a></nav></header><main><h1>Fresh bread every morning</h1><h2>Our cakes</h2>
<img src="/img/loaf.jpg" alt="A seeded loaf" width="800" height="600"><img src="/img/tiny.jpg" alt="tiny" width="20" height="20"><img src="/img/icon-star.png" alt="star"><img src="data:image/png;base64,AAAA" alt="inline"><img src="/img/diagram.svg" alt="svg"><img src="/img/cake.jpg" alt="Birthday cake">
<details><summary>What time do you open?</summary>We open at 7am every day.</details><details><summary>Show more</summary>Not a question.</details>
<a href="/book-a-table">Book a table</a> <a href="https://calendly.com/rich/tasting">Tasting</a> <a href="/cart">Add to cart</a> <a href="javascript:alert(1)">Book now</a> <a href="/about">About</a></main></body></html>`;

let server; let port;
before(async () => { ({ server, port } = await listen((p) => new Promise((res) => { const s = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(richHome()); }); s.listen(p, '127.0.0.1', () => res(s)); }))); });
after(() => server && server.close());

describe('extra profile fields from the crawled pages', () => {
  const site = () => { const cheerio = null; return cheerio; };
  it('reads questions, booking and purchase links, photographs and headlines, and nothing unsafe', async () => {
    const report = await runAudit(`http://127.0.0.1:${port}/`, { allowPrivate: true });
    const p = report.profile;
    assert.deepEqual(p.marketing.faqs.value.map((f) => f.question), ['Do you bake gluten free bread?', 'What time do you open?']);
    assert.equal(p.marketing.faqs.value[0].answer, 'Yes, every Saturday.');
    assert.ok(p.marketing.bookingLinks.value.some((l) => /book-a-table/.test(l.url)) && p.marketing.bookingLinks.value.some((l) => /calendly\.com/.test(l.url)));
    assert.ok(p.marketing.bookingLinks.value.every((l) => /^https?:/.test(l.url)), 'a javascript: link is never kept');
    assert.ok(p.marketing.purchaseLinks.value.some((l) => /\/cart/.test(l.url)));
    assert.ok(p.marketing.purchaseLinks.value.some((l) => /\/shop\/?$/.test(new URL(l.url).pathname)), 'a link to /shop is found even when it is the last part of the address');
    assert.deepEqual(p.media.photos.value.map((x) => x.url.replace(/^.*\/img\//, '')), ['loaf.jpg', 'cake.jpg']);
    assert.deepEqual(p.marketing.headlines.value.map((h) => h.text), ['Fresh bread every morning', 'Our cakes']);
    assert.ok(p.marketing.faqs.value.every((f) => f.source.startsWith('http')));
  });
  it('returns empty lists for no pages at all', () => { assert.deepEqual(extractExtras(null).faqs, []); assert.deepEqual(extractExtras({ pages: [] }).photos, []); });
  void site;
});

describe('the normalised business profile', () => {
  let s2; let p2; let report;
  before(async () => { const l = await listen(goodSite); s2 = l.server; p2 = l.port; report = await runAudit(`http://127.0.0.1:${p2}/`, { allowPrivate: true, hint: { name: 'Acme', industry: 'craft=plumber', place: 'Austin, Texas', radiusKm: 12 } }); });
  after(() => s2.close());
  it('gives every field a value or null, an availability, a source and a collection time', () => {
    const p = report.profile;
    const all = [p.identity.name, p.identity.description, p.identity.industry, p.locations, p.contact.phones, p.offerings.offers, p.media.brandColors, p.marketing.callsToAction, p.digital.socialProfiles, p.competitors];
    for (const f of all) { assert.ok(['found', 'not_found', 'unavailable'].includes(f.availability)); assert.equal(f.collectedAt, report.startedAt); assert.ok(f.availability !== 'found' || f.value !== null); assert.ok(f.availability !== 'found' || f.source); }
    assert.equal(p.identity.name.value, 'Acme Plumbing'); assert.equal(p.identity.name.availability, 'found');
    assert.equal(p.identity.industry.value, 'plumbers'); assert.equal(p.identity.industry.source, 'entered by you');
    assert.match(p.locations.value[0].address, /Austin/);
    assert.equal(p.marketing.testimonials.availability, 'found');
    assert.equal(buildProfile({ startedAt: 'x', categories: [], pages: [], palette: [] }, {}, {}).marketing.testimonials.availability, 'not_found', 'a check with nothing to report is not_found');
    assert.deepEqual(p.input, { name: 'Acme', industry: 'craft=plumber', place: 'Austin, Texas', radiusKm: 12 });
  });
  it('says unavailable, not empty, when the check that would find it did not run, and keeps absent things as not_found', () => {
    const p = report.profile; // public lookups are off for a private test site, so there is no footprint check
    assert.equal(p.competitors.availability, 'unavailable'); assert.equal(p.competitors.value, null);
    assert.equal(p.offerings.services.availability, 'not_found');
    assert.equal(profileCoverage(p).total > 10, true);
    const c = profileCoverage(p); assert.equal(c.found + c.notFound + c.unavailable, c.total);
  });
  it('invents nothing: a bare report gives an all-empty profile', () => {
    const bare = buildProfile({ startedAt: '2026-01-01T00:00:00Z', url: 'https://x.test/', host: 'x.test', categories: [], pages: [], palette: [] }, {}, {});
    assert.equal(bare.identity.name.value, null); assert.equal(bare.identity.name.availability, 'not_found'); assert.equal(bare.competitors.availability, 'unavailable');
    assert.deepEqual(bare.pagesRead, []);
  });
  it('cuts hostile or very long text and keeps it as text', () => {
    const p = buildProfile({ ...report, categories: report.categories.map((c) => (c.id === 'seo' ? { ...c, data: { ...c.data, description: `<script>x</script>${'a'.repeat(900)}` } } : c)) }, {}, {});
    assert.ok(p.identity.description.value.length <= 300);
  });
});

describe('what the person types beside the address', () => {
  it('keeps a name, a known industry, a place and a radius of 1 to 25 km, and drops the rest', () => {
    assert.deepEqual(cleanHint({ name: ' Acme\n Plumbing ', industry: 'craft=plumber', place: 'Austin', radiusKm: '50' }), { name: 'Acme Plumbing', industry: 'craft=plumber', place: 'Austin', radiusKm: 25 });
    assert.deepEqual(cleanHint({ industry: 'craft=plumber;drop table', radiusKm: 0, name: 5 }), { name: '', industry: '', place: '', radiusKm: null });
    assert.deepEqual(cleanHint(null), { name: '', industry: '', place: '', radiusKm: null });
  });
  it('steers the map lookup: the chosen industry, place and radius are used when the site has no address', async () => {
    const calls = [];
    const api = { json: async (url) => { calls.push(url); if (url.includes('/search?')) return [{ lat: '53.8', lon: '-1.55', display_name: 'Leeds, England', address: {} }]; if (url.includes('overpass')) return { elements: [{ type: 'node', lat: 53.81, lon: -1.55, tags: { name: 'Other Bakers' } }] }; return null; }, text: async () => null };
    const r = await runAudit(`http://127.0.0.1:${port}/`, { allowPrivate: true, publicApi: api, hint: { industry: 'shop=bakery', place: 'Leeds, England', radiusKm: 10 } });
    assert.ok(calls.some((u) => u.includes('/search?q=Leeds')), 'geocoded the place that was typed');
    assert.ok(calls.some((u) => /around%3A10000|around:10000/.test(decodeURIComponent(u))), 'used the 10 km radius');
    const f = r.categories.find((c) => c.id === 'footprint');
    assert.equal(f.data.kind, 'bakeries'); assert.equal(f.data.competitors[0].name, 'Other Bakers');
    assert.equal(r.profile.competitors.availability, 'found'); assert.equal(r.profile.competitors.radiusKm, 10);
    assert.equal(r.profile.competitors.source, 'OpenStreetMap (Overpass)');
  });
});

describe('map server settings', () => {
  it('defaults to the public servers, accepts http(s) addresses only, and gives the chosen servers their own pause', () => {
    assert.equal(osm({}).nominatim, 'https://nominatim.openstreetmap.org');
    const o = osm({ NOMINATIM_URL: 'https://nom.example.org/', OVERPASS_URL: 'https://ovp.example.org/api/interpreter', OSM_GAP_MS: '0' });
    assert.equal(o.nominatim, 'https://nom.example.org'); assert.equal(o.gapMs, 0);
    assert.equal(osm({ NOMINATIM_URL: 'file:///etc/passwd' }).nominatim, 'https://nominatim.openstreetmap.org');
    assert.equal(osm({ OSM_GAP_MS: 'abc' }).gapMs, 1100);
    assert.deepEqual(osmGaps({ NOMINATIM_URL: 'https://nom.example.org', OSM_GAP_MS: '250' })['nom.example.org'], 250);
  });
  it('sends the lookups to the configured servers', async () => {
    const saved = { n: process.env.NOMINATIM_URL, o: process.env.OVERPASS_URL };
    process.env.NOMINATIM_URL = 'https://nom.example.org'; process.env.OVERPASS_URL = 'https://ovp.example.org/api/interpreter';
    try {
      const urls = []; const api = { json: async (u) => { urls.push(u); return []; } };
      await src.geocode(api, '1 Main St'); await src.nearby(api, { lat: 1, lon: 1 }, 'shop=bakery');
      assert.ok(urls[0].startsWith('https://nom.example.org/search?q=')); assert.ok(urls[1].startsWith('https://ovp.example.org/api/interpreter?data='));
    } finally { for (const [k, v] of [['NOMINATIM_URL', saved.n], ['OVERPASS_URL', saved.o]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
  });
});

describe('retry, cancel and the stored answer', () => {
  it('tries a homepage that failed once more, but not a blocked address', async () => {
    let hits = 0;
    const s = await listen((p) => new Promise((res) => { const x = http.createServer((q, r) => { hits++; if (hits === 1) { r.writeHead(503); return r.end('busy'); } r.writeHead(200, { 'content-type': 'text/html' }); r.end('<html><head><title>Back</title></head><body><h1>Hello again</h1></body></html>'); }); x.listen(p, '127.0.0.1', () => res(x)); }));
    try {
      const r = await runAudit(`http://127.0.0.1:${s.port}/`, { allowPrivate: true, retryWaitMs: 5 });
      assert.equal(r.host, '127.0.0.1'); assert.ok(hits >= 2);
    } finally { s.server.close(); }
    let blockedHits = 0;
    await assert.rejects(() => runAudit('http://169.254.169.254/', { retryWaitMs: 5, onProgress: (st) => { if (/trying once more/.test(st)) blockedHits++; } }), (e) => e.code === 'BLOCKED_ADDRESS');
    assert.equal(blockedHits, 0, 'a blocked address is not retried');
  });
  it('stops at the next step when the signal is aborted', async () => {
    const ac = new AbortController();
    await assert.rejects(() => runAudit(`http://127.0.0.1:${port}/`, { allowPrivate: true, signal: ac.signal, onProgress: () => ac.abort() }), (e) => e.code === 'CANCELLED');
  });
  describe('on the job store', () => {
    let dir;
    before(() => { dir = mkdtempSync(join(tmpdir(), 'pr-cancel-')); });
    after(() => rmSync(dir, { recursive: true, force: true }));
    const wait = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 10)); };
    it('cancels a running audit at once, frees the slot, and only for its owner', async () => {
      const store = createJobStore({ dir, maxRunning: 1, run: (url, o) => new Promise((resolve, reject) => { o.signal.addEventListener('abort', () => reject(new Error('aborted'))); }) });
      const a = store.submit('user_a', 'http://127.0.0.1:1/'); const b = store.submit('user_a', 'http://127.0.0.1:2/');
      await wait(() => store.get('user_a', a.id).status === 'running');
      assert.equal(store.get('user_a', b.id).status, 'queued');
      assert.equal(store.cancel('user_b', a.id), false);
      assert.equal(store.cancel('user_a', b.id), true); assert.equal(store.get('user_a', b.id).status, 'cancelled');
      assert.equal(store.cancel('user_a', a.id), true);
      await wait(() => store.get('user_a', a.id).stage === 'Cancelled');
      assert.equal(store.get('user_a', a.id).status, 'cancelled'); assert.equal(store.get('user_a', a.id).error, undefined);
      assert.equal(store.cancel('user_a', a.id), false, 'already over');
      assert.equal(store.remove('user_a', a.id), true);
    });
    it('hands back the finished audit for the same address and details for a day, unless a fresh one is asked for', async () => {
      let runs = 0; let t = Date.parse('2026-06-01T12:00:00Z');
      const store = createJobStore({ dir, cacheMs: 86_400_000, now: () => t, run: async () => { runs++; return { host: 'x.test', overall: 80, grade: 'B', categories: [], summary: {}, screenshots: [] }; } });
      const done = async (id) => { await wait(() => store.get('user_c', id).status === 'done'); };
      const one = store.submit('user_c', 'https://x.test/', { hint: { place: 'Leeds' } }); await done(one.id);
      const again = store.submit('user_c', 'https://x.test/', { hint: { place: 'Leeds' } });
      assert.deepEqual([again.id, again.cached], [one.id, true]); assert.equal(runs, 1);
      const other = store.submit('user_c', 'https://x.test/', { hint: { place: 'York' } }); assert.notEqual(other.id, one.id); await done(other.id);
      const fresh = store.submit('user_c', 'https://x.test/', { hint: { place: 'Leeds' }, fresh: true }); assert.notEqual(fresh.id, one.id); await done(fresh.id);
      assert.equal(store.submit('user_d', 'https://x.test/', { hint: { place: 'Leeds' } }).cached, undefined, 'never another person’s audit');
      t += 2 * 86_400_000;
      assert.equal(store.submit('user_c', 'https://x.test/', { hint: { place: 'Leeds' } }).cached, undefined, 'a day later it is audited again');
    });
  });
});
