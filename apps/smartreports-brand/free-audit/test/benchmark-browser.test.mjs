// Comparing competitors on speed and phone layout: the pure comparison, the benchmark stage with a stand-in probe, and (where there is a Chromium) the real probe through the
// worker, including what it refuses to reach.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { benchmark, compareSites, INDICATORS, mobileScore, PROBE_INDICATORS } from '../src/benchmark.mjs';
import { createBrowserClient } from '../src/browser/client.mjs';
import { findChromium } from '../src/browser/render.mjs';
import { createWorker } from '../src/browser/worker.mjs';
import { buildRecommendations } from '../src/recommend.mjs';
import { buildReports } from '../src/reports/model.mjs';
import { FetchError } from '../src/safeFetch.mjs';

const cat = (id, score) => ({ id, title: id, score, weight: 5, findings: [], data: {} });
const rep = (over = {}) => ({ categories: ['seo', 'conversion', 'offerings', 'content', 'brand', 'accessibility'].map((id) => cat(id, 70)), ...over });
const probeOf = (loadMs, kb, requests, mobile = { hasViewportMeta: true, overflowX: false, tapTargets: 10, smallTapTargets: 0 }) => ({ desktop: { loadMs, bytes: kb * 1024, requests }, mobile });
const byId = (c, id) => c.indicators.find((i) => i.id === id);

describe('the phone layout score', () => {
  it('rewards a viewport tag, no sideways scrolling and big enough tap targets, and is null when nothing was measured', () => {
    assert.equal(mobileScore({ hasViewportMeta: true, overflowX: false, tapTargets: 10, smallTapTargets: 0 }), 100);
    assert.equal(mobileScore({ hasViewportMeta: false, overflowX: false, tapTargets: 10, smallTapTargets: 0 }), 60);
    assert.equal(mobileScore({ hasViewportMeta: true, overflowX: true, tapTargets: 10, smallTapTargets: 10 }), 40);
    assert.equal(mobileScore({ hasViewportMeta: true, overflowX: false, tapTargets: 10, smallTapTargets: 5 }), 90);
    assert.equal(mobileScore({ hasViewportMeta: true, overflowX: false, tapTargets: 0 }), 100, 'no tap targets: scored on the two checks that could be made');
    assert.equal(mobileScore({ hasViewportMeta: false, overflowX: true, tapTargets: 0 }), 0);
    for (const bad of [null, undefined, {}, { hasViewportMeta: true }]) assert.equal(mobileScore(bad), null);
  });
});

describe('comparing speed and phone layout', () => {
  const audits = (...probes) => probes.map((p, i) => ({ name: `Rival ${i + 1}`, host: `r${i + 1}.test`, report: rep(), probe: p }));
  it('adds four measures only when something was probed, and keeps the original ten', () => {
    assert.equal(compareSites(rep(), audits(null)).indicators.length, INDICATORS.length);
    const c = compareSites(rep(), audits(probeOf(2000, 800, 40)), probeOf(1000, 400, 20));
    assert.deepEqual(c.indicators.map((i) => i.id).slice(INDICATORS.length), PROBE_INDICATORS.map((i) => i.id));
  });
  it('treats lower as better for load time, data and requests, higher as better for phone layout', () => {
    const c = compareSites(rep(), audits(probeOf(4000, 2000, 90, { hasViewportMeta: false, overflowX: true, tapTargets: 10, smallTapTargets: 6 })), probeOf(1000, 500, 20));
    for (const id of ['loadTime', 'weight', 'requests', 'phone']) assert.equal(byId(c, id).position, 'ahead', id);
    assert.equal(byId(c, 'loadTime').lower, true); assert.equal(byId(c, 'phone').lower, undefined);
    const d = compareSites(rep(), audits(probeOf(1000, 500, 20)), probeOf(4000, 2000, 90, { hasViewportMeta: false, overflowX: true, tapTargets: 10, smallTapTargets: 6 }));
    for (const id of ['loadTime', 'weight', 'requests', 'phone']) assert.equal(byId(d, id).position, 'behind', id);
    assert.deepEqual([c.ahead.includes('Page load time (desktop)'), d.behind.includes('Page load time (desktop)')], [true, true]);
  });
  it('shows readable values and calls close figures level, because one load is only a sample', () => {
    const c = compareSites(rep(), audits(probeOf(2100, 820, 42)), probeOf(2000, 800, 40));
    assert.equal(byId(c, 'loadTime').you.display, '2.0 s'); assert.equal(byId(c, 'loadTime').competitors[0].display, '2.1 s');
    assert.equal(byId(c, 'weight').you.display, '800 KB'); assert.equal(byId(c, 'requests').you.display, '40');
    for (const id of ['loadTime', 'weight', 'requests', 'phone']) assert.equal(byId(c, id).position, 'level', id);
    assert.equal(byId(compareSites(rep(), audits(probeOf(2000, 3 * 1024, 40)), probeOf(2000, 800, 40)), 'weight').competitors[0].display, '3.0 MB');
  });
  it('leaves a missing figure unmeasured on either side and never counts it as zero', () => {
    const c = compareSites(rep(), audits(probeOf(3000, 900, 50), null), null);
    const lt = byId(c, 'loadTime');
    assert.equal(lt.you.value, null); assert.equal(lt.you.display, 'not measured'); assert.equal(lt.position, null);
    assert.equal(lt.competitors[1].value, null); assert.equal(lt.competitors[1].display, 'not measured'); assert.equal(lt.measuredAgainst, 1);
    const c2 = compareSites(rep(), audits(null, { desktop: null, mobile: { hasViewportMeta: true, overflowX: false, tapTargets: 1, smallTapTargets: 0 } }), probeOf(1000, 500, 20));
    assert.equal(byId(c2, 'loadTime').measuredAgainst, 0); assert.equal(byId(c2, 'phone').measuredAgainst, 1); assert.equal(byId(c2, 'loadTime').position, null);
    assert.equal(byId(compareSites(rep(), audits(probeOf(1000, 0, 0)), probeOf(1000, 0, 0)), 'weight').you.value, null, 'zero bytes means the size was not read');
  });
});

describe('the benchmark stage with a probe', () => {
  const footprint = { competitors: [
    { name: 'Alpha', website: 'https://alpha.test/', distanceM: 100 }, { name: 'Bravo', website: 'https://bravo.test/', distanceM: 200 },
    { name: 'Carlos', website: 'https://carlos.test/', distanceM: 300 }, { name: 'Local', website: 'https://internal.test/', distanceM: 400 },
  ] };
  const base = { own: rep(), footprint, ownHost: 'own.test', normalize: (u) => new URL(u).href, limit: 4, ownUrl: 'https://own.test/' };
  const light = (u) => {
    if (u.includes('carlos')) return Promise.reject(Object.assign(new Error('503'), { code: 'HTTP_503' }));
    if (u.includes('internal')) return Promise.reject(new FetchError('BLOCKED_ADDRESS', 'private'));
    return Promise.resolve(rep());
  };
  it('probes the business first, then only competitors whose light audit worked, one at a time', async () => {
    const calls = []; let live = 0; let maxLive = 0;
    const probe = async (u) => { calls.push(u); live++; maxLive = Math.max(maxLive, live); await new Promise((r) => setTimeout(r, 5)); live--; return probeOf(u.includes('alpha') ? 1500 : u.includes('own') ? 2000 : 6000, 700, 30); };
    const out = await benchmark({ ...base, lightAudit: light, probe });
    assert.equal(calls[0], 'https://own.test/');
    assert.deepEqual(calls.slice(1).sort(), ['https://alpha.test/', 'https://bravo.test/']);
    assert.equal(maxLive, 1, 'one browser page at a time');
    assert.equal(out.status, 'compared'); assert.equal(out.probe.status, 'measured'); assert.ok(out.probe.collectedAt);
    assert.equal(byId(out, 'loadTime').position, 'mixed');
    const names = Object.fromEntries(out.competitors.map((c) => [c.name, c]));
    assert.equal(names.Alpha.probe.status, 'measured'); assert.equal(names.Alpha.probe.source, 'https://alpha.test/'); assert.ok(names.Alpha.probe.collectedAt);
    assert.equal(names.Carlos.probe, undefined, 'a site that did not answer is not probed'); assert.equal(names.Local.probe, undefined, 'a private address is refused before any browser is used');
    assert.match(out.notes[0], /one extra browser pass per site/); assert.match(out.notes[0], /not Lighthouse/);
  });
  it('says so, and compares nothing on speed, when there is no browser', async () => {
    const out = await benchmark({ ...base, lightAudit: light });
    assert.equal(out.probe.status, 'unavailable'); assert.match(out.probe.reason, /No browser/);
    assert.equal(out.indicators.length, INDICATORS.length); assert.match(out.notes[0], /speed and phone layout were not compared/);
    assert.ok(out.competitors.every((c) => c.probe === undefined));
  });
  it('leaves a slow or failing probe unmeasured with its reason and carries on with the others', async () => {
    const probe = async (u) => {
      if (u.includes('alpha')) return new Promise(() => {}); // never answers
      if (u.includes('bravo')) throw new Error('The browser was busy with another audit for too long.');
      return probeOf(2000, 700, 30);
    };
    const out = await benchmark({ ...base, lightAudit: light, probe, probeSiteMs: 40 });
    const c = Object.fromEntries(out.competitors.map((x) => [x.name, x]));
    assert.equal(c.Alpha.probe.status, 'not_measured'); assert.match(c.Alpha.probe.error, /took too long/);
    assert.equal(c.Bravo.probe.status, 'not_measured'); assert.match(c.Bravo.probe.error, /busy/);
    assert.equal(byId(out, 'loadTime').competitors.filter((x) => x.value !== null).length, 0);
    assert.equal(byId(out, 'loadTime').position, null);
    assert.ok(byId(out, 'loadTime').you.value === 2000, 'the business itself was measured');
  });
  it('reports a business page that could not be measured, and still shows the competitors', async () => {
    const probe = async (u) => { if (u.includes('own')) return { desktop: undefined, mobile: undefined, errors: { desktop: 'The site answered the browser with HTTP 403, so the page was not measured' } }; return probeOf(2000, 700, 30); };
    const out = await benchmark({ ...base, lightAudit: light, probe });
    assert.equal(out.probe.status, 'partial'); assert.match(out.probe.reason, /HTTP 403/);
    assert.equal(byId(out, 'loadTime').you.display, 'not measured'); assert.equal(byId(out, 'loadTime').position, null);
    assert.equal(byId(out, 'loadTime').competitors.filter((x) => x.value === 2000).length, 2);
  });
  it('stops probing at the deadline and when the audit is cancelled', async () => {
    let n = 0;
    const slow = async () => { n++; await new Promise((r) => setTimeout(r, 30)); return probeOf(1000, 500, 20); };
    const out = await benchmark({ ...base, lightAudit: light, probe: slow, probeDeadlineMs: 20 });
    assert.equal(n, 1, 'only the business was probed before the deadline');
    const a = Object.fromEntries(out.competitors.map((x) => [x.name, x])).Alpha;
    assert.equal(a.probe.status, 'not_measured'); assert.match(a.probe.error, /not enough time/);
    const ac = new AbortController(); ac.abort();
    let m = 0;
    const out2 = await benchmark({ ...base, lightAudit: light, probe: async () => { m++; return probeOf(1, 1, 1); }, signal: ac.signal });
    assert.equal(m, 0); assert.equal(out2.probe.status, 'failed');
  });
});

describe('where the new measures show up', () => {
  const comparison = () => {
    const c = compareSites(rep(), [{ name: 'Rival', host: 'r.test', report: rep(), probe: probeOf(5000, 3000, 120, { hasViewportMeta: false, overflowX: true, tapTargets: 5, smallTapTargets: 5 }) }], probeOf(1500, 600, 25));
    return { collectedAt: '2026-06-01T12:00:00.000Z', status: 'compared', reason: null, skipped: [], notes: ['n'], probe: { status: 'measured', collectedAt: '2026-06-01T12:00:00.000Z' },
      competitors: [{ name: 'Rival', url: 'https://r.test/', host: 'r.test', status: 'audited', source: 'https://r.test/', collectedAt: '2026-06-01T12:00:00.000Z', overall: 70 }], ...c };
  };
  it('puts ahead-on-speed in the recommendations with the right wording for a lower-is-better measure', () => {
    const r = buildRecommendations({ host: 'a.test', categories: [], comparison: comparison(), startedAt: '2026-06-01T12:00:00.000Z' });
    const t = r.advantages.find((x) => x.measure === 'Page load time (desktop)');
    assert.match(t.text, /^Ahead of all 1 competitor read on page load time \(desktop\): 1\.5 s against Rival 5\.0 s\./);
    assert.ok(r.advantages.some((x) => x.measure === 'Phone layout (viewport, sideways scroll, tap targets)'));
    const behind = comparison(); behind.indicators.forEach((i) => { if (i.lower) { [i.you, i.competitors[0]] = [i.competitors[0], i.you]; i.position = 'behind'; } });
    assert.match(buildRecommendations({ host: 'a.test', categories: [], comparison: behind }).disadvantages.find((x) => x.measure === 'Data downloaded by the first page').text, /^Behind all 1 competitor/);
  });
  it('gives the competitor report its own speed and phone section, and says why when there is none', () => {
    const base2 = { host: 'a.test', url: 'https://a.test/', finalUrl: 'https://a.test/', startedAt: '2026-06-01T12:00:00.000Z', overall: 70, grade: 'C', categories: rep().categories, priorityFixes: [], recommendations: buildRecommendations({ categories: [] }) };
    const text = (rpt) => JSON.stringify(buildReports({ ...base2, comparison: rpt }, {}).reports.find((x) => x.id === 'competitors'));
    const withProbe = text(comparison());
    assert.match(withProbe, /Website speed and phone layout comparison/); assert.match(withProbe, /not a Lighthouse score/); assert.match(withProbe, /plus one browser pass each/);
    const none = comparison(); none.indicators = none.indicators.filter((i) => !i.lower && i.id !== 'phone'); none.probe = { status: 'unavailable', reason: 'No browser is set up for this audit, so speed and phone layout were not compared.' };
    const t2 = text(none);
    assert.ok(!/Website speed and phone layout comparison/.test(t2)); assert.match(t2, /Speed and phone layout were not compared: No browser is set up/);
  });
});

const chromium = findChromium();
const opts = { skip: chromium ? false : 'no Chromium on this machine', timeout: 120_000 };
describe('the real probe in Chromium', () => {
  const servers = [];
  // Each site gets its own loopback address (a competitor is one per host); the worker is told exactly which are fixtures.
  const site = (handler, host = '127.0.0.1') => new Promise((resolve) => { const s = http.createServer(handler); servers.push(s); s.listen(0, host, () => resolve(`http://${host}:${s.address().port}/`)); });
  let fast; let slow; let heavy; let broken; let refused; let worker; let client;
  const html = (res, body, status = 200) => { res.writeHead(status, { 'content-type': 'text/html' }); res.end(body); };
  before(async () => {
    if (!chromium) return;
    const good = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>t</title><h1>Hello</h1><p style="font-size:16px">Some text.</p><p><a href="/x" style="display:inline-block;width:80px;height:44px">Book</a></p>';
    fast = await site((q, r) => html(r, good));
    slow = await site((q, r) => setTimeout(() => html(r, good), 1500), '127.0.0.2');
    heavy = await site((q, r) => {
      if (q.url === '/big.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(`/*${'x'.repeat(400_000)}*/`); }
      if (q.url.startsWith('/i')) { r.writeHead(200, { 'content-type': 'text/css' }); return r.end('body{}'); }
      html(r, `${good}<script src="/big.js"></script>${Array.from({ length: 12 }, (_, i) => `<link rel="stylesheet" href="/i${i}.css">`).join('')}`);
    });
    broken = await site((q, r) => html(r, '<!doctype html><title>t</title><h1>No viewport</h1><div style="width:1400px;height:20px;background:#ccc">wide</div><a href="/x" style="display:block;width:10px;height:10px">x</a>'), '127.0.0.3');
    refused = await site((q, r) => html(r, 'Service unavailable', 503), '127.0.0.4');
    worker = createWorker({ executablePath: chromium, allowPrivate: ['127.0.0.1', '127.0.0.2', '127.0.0.3', '127.0.0.4'] });
    client = createBrowserClient({ url: `http://127.0.0.1:${await worker.listen(0)}` });
  });
  after(async () => { if (worker) await worker.close(); for (const s of servers) s.close(); });
  const url = (u) => u;

  it('measures load time, data and requests at desktop size and layout at phone size, with nothing but numbers coming back', opts, async () => {
    const out = await client.probe(url(fast));
    assert.deepEqual(out.errors, {}); assert.deepEqual(out.blocked, []);
    assert.equal(out.desktop.status, 200); assert.ok(out.desktop.loadMs > 0 && out.desktop.loadMs < 10_000);
    assert.ok(out.desktop.bytes > 0 && out.desktop.requests >= 1);
    assert.equal(out.mobile.hasViewportMeta, true); assert.equal(out.mobile.overflowX, false); assert.ok(out.mobile.tapTargets >= 1);
    assert.equal(mobileScore(out.mobile), 100);
    assert.ok(!JSON.stringify(out).includes('Some text'), 'no page text or pictures are returned');
  });
  it('sees a slower site as slower and a heavier site as heavier', opts, async () => {
    const [a, b] = [await client.probe(url(fast)), await client.probe(url(slow))];
    assert.ok(b.desktop.loadMs > a.desktop.loadMs + 1000, `${a.desktop.loadMs} vs ${b.desktop.loadMs}`);
    const h = await client.probe(url(heavy));
    assert.ok(h.desktop.bytes > a.desktop.bytes + 350_000, `${a.desktop.bytes} vs ${h.desktop.bytes}`);
    assert.ok(h.desktop.requests >= a.desktop.requests + 12);
  });
  it('sees a page with no viewport tag, sideways scrolling and tiny tap targets', opts, async () => {
    const out = await client.probe(url(broken));
    assert.equal(out.mobile.hasViewportMeta, false); assert.equal(out.mobile.overflowX, true); assert.ok(out.mobile.smallTapTargets >= 1);
    assert.ok(mobileScore(out.mobile) <= 20);
  });
  it('does not measure a refusal page as if it were the site', opts, async () => {
    const out = await client.probe(url(refused));
    assert.equal(out.desktop, undefined); assert.equal(out.mobile, undefined);
    assert.match(out.errors.desktop, /HTTP 503/); assert.match(out.errors.mobile, /HTTP 503/);
  });
  it('never reaches a private address (the product runs with no allow list), and no internal content comes back', opts, async () => {
    const hits = [];
    const secret = await site((q, r) => { hits.push('secret'); r.end('INTERNAL-SECRET'); });
    const evil = await site((q, r) => { hits.push('page'); html(r, `<!doctype html><title>x</title><script>fetch('${secret}')</script>`); });
    const strict = createWorker({ executablePath: chromium, allowPrivate: [] });
    const c = createBrowserClient({ url: `http://127.0.0.1:${await strict.listen(0)}` });
    try {
      const out = await c.probe(url(evil));
      assert.deepEqual(hits, [], 'neither server was reached');
      assert.ok(out.blocked.includes('127.0.0.1'));
      assert.equal(out.desktop, undefined); assert.match(out.errors.desktop, /HTTP 403/);
      assert.ok(!JSON.stringify(out).includes('INTERNAL-SECRET'));
    } finally { await strict.close(); }
  });
  it('refuses bad requests and shares one queue with renders', opts, async () => {
    const base = `http://127.0.0.1:${worker.server.address().port}`;
    const post = (path, body) => fetch(base + path, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.status);
    assert.equal(await post('/v1/probe', { url: 'file:///etc/passwd' }), 400); assert.equal(await post('/v1/probe', {}), 400); assert.equal(await post('/v1/nope', { url: url(fast) }), 404);
    const [p1, p2, p3] = await Promise.all([client.probe(url(slow)), client.probe(url(fast)), client(url(fast))]);
    assert.ok(p1.desktop && p2.desktop && p3.desktop);
  });
  it('is measured through benchmark() end to end', opts, async () => {
    const lightAudit = async () => rep();
    const out = await benchmark({ own: rep(), footprint: { competitors: [{ name: 'Slow', website: url(slow), distanceM: 1 }, { name: 'Broken', website: url(broken), distanceM: 2 }, { name: 'Down', website: url(refused), distanceM: 3 }] },
      ownHost: 'own.test', ownUrl: url(fast), normalize: (u) => new URL(u).href, lightAudit, probe: client.probe, limit: 3 });
    assert.equal(out.probe.status, 'measured');
    assert.equal(byId(out, 'loadTime').position, 'ahead'); assert.equal(byId(out, 'phone').competitors.find((c) => c.name === 'Broken').value, 0);
    assert.equal(byId(out, 'phone').competitors.find((c) => c.name === 'Down').value, null);
    assert.equal(out.competitors.find((c) => c.name === 'Down').probe.status, 'not_measured'); assert.match(out.competitors.find((c) => c.name === 'Down').probe.error, /HTTP 503/);
  });
});
