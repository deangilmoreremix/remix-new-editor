// Regression tests for the review findings fixed on the SmartReports package: probe clocks, logo fallback, report text, Excel alignment, proposals, ROI precision.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import { runAudit } from '../src/audit.mjs';
import { benchmark } from '../src/benchmark.mjs';
import { buildHandoff } from '../src/handoff.mjs';
import { buildPackage } from '../src/package/content.mjs';
import { buildProfile } from '../src/profile/build.mjs';
import { calcRoi } from '../src/proposal/roi.mjs';
import { resolveProposal } from '../src/proposal/proposal.mjs';
import { salesContent } from '../src/proposal/sales.mjs';
import { buildRecommendations } from '../src/recommend.mjs';
import { buildReports } from '../src/reports/model.mjs';
import { reportsXlsx } from '../src/reports/xlsx.mjs';
import { createJobStore } from '../src/routes.mjs';
import { unsupported } from '../src/narrate.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const textOf = (m) => JSON.stringify(m.reports.map((r) => r.sections));
let site; let report;
before(async () => { const l = await listen(goodSite); site = l.server; report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing', industry: 'craft=plumber', place: 'Austin, Texas' } }); });
after(() => site.close());

describe('the competitor probe clock', () => {
  const cat = (id) => ({ id, title: id, score: 70, weight: 5, findings: [], data: {} });
  const rep = () => ({ categories: ['seo', 'conversion', 'offerings', 'content', 'brand', 'accessibility'].map(cat) });
  const footprint = { competitors: [{ name: 'Alpha', website: 'https://alpha.test/', distanceM: 100 }] };
  const base = { own: rep(), footprint, ownHost: 'own.test', normalize: (u) => new URL(u).href, limit: 2, ownUrl: 'https://own.test/', lightAudit: async () => rep() };
  const ok = { desktop: { loadMs: 1500, bytes: 1e6, requests: 20 }, mobile: { hasViewportMeta: true, overflowX: false, tapTargets: 5, smallTapTargets: 0 } };
  it('does not count the time a probe waits its turn behind a render', async () => {
    const probe = async (u, { onStart }) => { await new Promise((r) => setTimeout(r, 120)); onStart(); await new Promise((r) => setTimeout(r, 10)); return ok; };
    probe.queues = true;
    const out = await benchmark({ ...base, probe, probeSiteMs: 60, probeDeadlineMs: 5000 });
    assert.equal(out.probe.status, 'measured', 'a probe that waited 120 ms for its turn and then ran for 10 ms is within a 60 ms limit');
    assert.ok(out.competitors[0].probe && out.competitors[0].probe.status === 'measured');
  });
  it('still times out a probe that runs too long once it has started, and a double that never reports a start is timed from the call', async () => {
    const slow = async (u, { onStart }) => { onStart(); return new Promise(() => {}); };
    slow.queues = true;
    const a = await benchmark({ ...base, probe: slow, probeSiteMs: 40, probeDeadlineMs: 5000 });
    assert.match(a.competitors[0].probe.error, /took too long/);
    const b = await benchmark({ ...base, probe: async () => new Promise(() => {}), probeSiteMs: 40, probeDeadlineMs: 5000 });
    assert.match(b.competitors[0].probe.error, /took too long/);
  });
  it('limits a probe to what is left of the stage budget', async () => {
    const t0 = Date.now();
    const slow = async (u, { onStart }) => { onStart(); return new Promise(() => {}); };
    slow.queues = true;
    await benchmark({ ...base, probe: slow, probeSiteMs: 5000, probeDeadlineMs: 120 });
    assert.ok(Date.now() - t0 < 2000, 'the stage ended near its 120 ms budget instead of waiting 5 s per site');
  });
  it('treats a competitor count of zero as switched off and tolerates a missing home url', async () => {
    // With the public lookups ON (a stand-in public API that finds one competitor with a website), zero must still mean no comparison, and the audit must not call the competitor's site.
    let competitorAudits = 0;
    const publicApi = { geocode: async () => ({ lat: 1, lon: 1, display: 'Test town' }), overpass: async () => [{ name: 'Rival', website: 'https://rival.test/', distanceM: 100 }], nearby: async () => [{ name: 'Rival', website: 'https://rival.test/', distanceM: 100 }] };
    const r = await runAudit(`http://127.0.0.1:${site.address().port}/`, { ...fakes, allowPrivate: ['127.0.0.1'], publicApi, competitors: 0, competitorAudit: async () => { competitorAudits++; return { categories: [] }; } });
    assert.ok(!r.comparison, 'no comparison was started');
    assert.equal(competitorAudits, 0, 'no competitor site was read');
  });
});

describe('the agency logo store', () => {
  it('serves a logo kept in memory when the disk could not be written (the oversize 413 is covered in agency-logo.test.mjs)', async () => {
    // The folder exists when the store is built and disappears afterwards, so the write fails after construction (a real disk fault), not at start-up.
    const dir = mkdtempSync(join(tmpdir(), `sr-nodir-${process.pid}-`));
    const store = createJobStore({ dir, run: async () => ({}), now: () => NOW });
    rmSync(dir, { recursive: true, force: true });
    const png = await sharp({ create: { width: 120, height: 40, channels: 3, background: '#2563eb' } }).png().toBuffer();
    await store.logoSave('me', png);
    const l = store.logoGet('me');
    assert.ok(l && l.buf.length > 0 && l.width === 120, 'the logo saved only in memory is served');
    assert.equal(store.logoGet('someone-else'), null);
    assert.equal(store.logoRemove('me'), true); assert.equal(store.logoGet('me'), null);
  });
});

describe('report text', () => {
  const model = (r, opts = {}) => buildReports(r, { agency: { name: 'A' }, images: {}, ...opts });
  it('writes a published rating and a registered entity as words, never as an object', () => {
    const r = structuredClone(report);
    r.categories.find((c) => c.id === 'reputation').data.rating = { value: 4.6, count: 120, best: 5 };
    r.profile.identity.registered = { value: { gleif: 'Acme Plumbing LLC', wikidata: 'Acme Co' }, availability: 'found', source: 'https://example.test/', collectedAt: r.startedAt };
    const t = textOf(model(r));
    assert.ok(!t.includes('[object Object]'));
    assert.match(t, /4\.6 out of 5, from 120 reviews/); assert.match(t, /GLEIF: Acme Plumbing LLC/); assert.match(t, /Wikidata: Acme Co/);
  });
  it('keeps a proposal with every service removed empty instead of reinstating the audit’s defaults', () => {
    const prop = resolveProposal(report, null); prop.services.forEach((s) => { s.included = false; });
    const m = model(report, { proposal: prop });
    const sol = m.reports.find((x) => x.id === 'proposal').sections.find((s) => s.id === 'solutions');
    assert.match(JSON.stringify(sol), /No services are selected in this proposal yet/);
    assert.ok(!sol.blocks.some((b) => b.t === 'table'));
  });
  it('says the nearby lookup did not run, rather than that no competitors exist, when there was no lookup', () => {
    const r = structuredClone(report); r.categories = r.categories.filter((c) => c.id !== 'footprint'); r.comparison = null;
    assert.match(textOf(model(r)), /nearby-business lookup did not run or could not be completed/);
    const ran = structuredClone(report); ran.categories.push({ id: 'footprint', title: 'Public footprint', score: null, weight: 4, findings: [], data: { competitors: [] } }); ran.comparison = null;
    assert.match(textOf(model(ran)), /No nearby competitors were found/);
  });
  it('does not report a failed opportunities check as a verified absence', () => {
    const r = structuredClone(report); r.categories.find((c) => c.id === 'opportunities').data = { error: true };
    const ready = JSON.stringify(model(r).reports.find((x) => x.id === 'audit').sections.find((x) => x.id === 'readiness'));
    assert.match(ready, /marketing-opportunities check could not run/); assert.ok(!/No newsletter or email signup was found on the pages read/.test(ready));
  });
  it('marks the plan’s standing process steps as routine rather than as findings', () => {
    const t = textOf(model(report));
    assert.match(t, /Routine step \(not a finding\)/); assert.match(t, /standing process steps/);
    assert.ok(buildRecommendations(report).plan90.days1to30.some((x) => x.routine === true && !x.recommendationId));
  });
});

describe('the Excel comparison sheet', () => {
  it('keeps each competitor in its own column when one has no value for a measure', async () => {
    const r = structuredClone(report);
    const mk = (name, v) => ({ name, host: `${name}.test`, value: v, display: v === null ? 'not measured' : `${v}/100` });
    r.comparison = { collectedAt: r.startedAt, status: 'compared', reason: null, skipped: [], notes: [], competitors: [
      { name: 'Alpha', url: 'https://alpha.test/', host: 'alpha.test', distanceM: 100, status: 'audited', source: 'https://alpha.test/', collectedAt: r.startedAt, overall: 80 },
      { name: 'Bravo', url: 'https://bravo.test/', host: 'bravo.test', distanceM: 200, status: 'audited', source: 'https://bravo.test/', collectedAt: r.startedAt, overall: 55 }],
    indicators: [
      { id: 'seo', label: 'Search optimisation', unit: 'score', you: { value: 60, display: '60/100' }, competitors: [mk('Alpha', 90), mk('Bravo', null)], position: 'behind', measuredAgainst: 1 },
      { id: 'brand', label: 'Branding', unit: 'score', you: { value: 70, display: '70/100' }, competitors: [mk('Alpha', 50), mk('Bravo', 40)], position: 'ahead', measuredAgainst: 2 }], ahead: [], behind: [] };
    const m = buildReports(r, { agency: { name: 'A' }, images: {} });
    const buf = await reportsXlsx(m, 'competitors');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    let header = null; const rows = {};
    wb.eachSheet((ws) => ws.eachRow((row) => { const v = row.values.slice(1); if (v[0] === 'Measure' && v[1] === 'You') header = v; if (['Search optimisation', 'Branding'].includes(v[0]) && typeof v[1] === 'number') rows[v[0]] = v; }));
    assert.deepEqual(header, ['Measure', 'You', 'Alpha', 'Bravo']);
    assert.deepEqual(rows['Search optimisation'], ['Search optimisation', 60, 90, 'not measured']);
    assert.deepEqual(rows.Branding, ['Branding', 70, 50, 40]);
  });
  it('keeps two competitors that share a display name in separate Excel columns, labelled by address', async () => {
    const r = structuredClone(report);
    const mk = (host, v) => ({ name: 'Bright Dental', host, value: v, display: `${v}/100` });
    r.comparison = { collectedAt: r.startedAt, status: 'compared', reason: null, skipped: [], notes: [], competitors: [
      { name: 'Bright Dental', url: 'https://a.example/', host: 'a.example', distanceM: 100, status: 'audited', source: 'https://a.example/', collectedAt: r.startedAt, overall: 70 },
      { name: 'Bright Dental', url: 'https://b.example/', host: 'b.example', distanceM: 200, status: 'audited', source: 'https://b.example/', collectedAt: r.startedAt, overall: 40 }],
    indicators: [{ id: 'seo', label: 'Search optimisation', unit: 'score', you: { value: 60, display: '60/100' }, competitors: [mk('a.example', 70), mk('b.example', 40)], position: 'mixed', measuredAgainst: 2 }], ahead: [], behind: [] };
    const m = buildReports(r, { agency: { name: 'A' }, images: {} });
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await reportsXlsx(m, 'competitors'));
    let header = null; let row = null;
    wb.eachSheet((ws) => ws.eachRow((x) => { const v = x.values.slice(1); if (v[0] === 'Measure' && v[1] === 'You') header = v; if (v[0] === 'Search optimisation' && typeof v[1] === 'number') row = v; }));
    assert.deepEqual(header, ['Measure', 'You', 'Bright Dental (a.example)', 'Bright Dental (b.example)']);
    assert.deepEqual(row, ['Search optimisation', 60, 70, 40]);
  });
});

describe('profile, handoff, sales and proposal details', () => {
  it('keeps opening hours found in page text as found, not as missing', () => {
    const r = structuredClone(report); r.categories.find((c) => c.id === 'local').data.hours = 'on page';
    const p = buildProfile(r, {}, {});
    assert.equal(p.contact.hours.availability, 'found'); assert.match(p.contact.hours.value, /text of a page/);
  });
  it('does not offer an industry the person chose as something the website says about itself', () => {
    const h = buildHandoff(report, null, { now: () => '2026-06-01T00:00:00Z', reportId: 'x' });
    assert.ok(!h.facts.some((f) => /Describes itself as/.test(f.text)) || report.profile.identity.industry.source !== 'entered by you');
    const r = structuredClone(report); r.profile.identity.industry = { value: 'Plumbers', source: 'entered by you', collectedAt: r.startedAt, availability: 'found', basis: 'chosen by you' };
    assert.ok(!buildHandoff(r, null, { now: () => '2026-06-01T00:00:00Z', reportId: 'x' }).facts.some((f) => /Describes itself as/.test(f.text)));
  });
  it('does not turn a missing counts object into "0 problems" in the sales pitch', () => {
    const r = structuredClone(report); delete r.counts;
    const t = JSON.stringify(buildPackage(r, null).sales);
    assert.ok(!/found (no|0|zero) problems?/i.test(t)); assert.match(t, /audit findings to share/);
  });
  it('keeps services the person excluded out of the sales content', () => {
    const prop = resolveProposal(report, null); prop.services.forEach((s) => { s.included = false; });
    const c = salesContent(report, { proposal: prop });
    assert.ok(c);
    const rec = (report.recommendations || {}).services || [];
    assert.ok(rec.length > 0, 'the audit has recommended services to exclude, so the check below really runs');
    const all = JSON.stringify(c);
    for (const x of rec) { assert.ok(!all.includes(x.service), `${x.service} was excluded and is not named`); if (x.pitch) assert.ok(!all.includes(x.pitch), `${x.service}'s pitch is absent`); }
  });
  it('keeps full precision until the end of the return calculation', () => {
    const c = calcRoi({ visitors: 50, currentRate: 2, targetRate: 2.3, closeRate: 10, saleValue: 1000, margin: 50, investment: 10, period: 'month' });
    assert.equal(c.status, 'ready');
    // 50 visitors x 0.3% = 0.15 leads; x 10% = 0.015 sales; x 1000 = 15.00 revenue; x 50% = 7.50 gross. Rounding leads and sales first would give 0.02 sales and 20.00 revenue.
    assert.equal(c.results.monthlyRevenue, 15); assert.equal(c.results.monthlyGross, 7.5);
  });
});

describe('model text checks', () => {
  it('checks every price against the audit, not just the presence of one', () => {
    const facts = JSON.stringify({ score: 62, price: '$400' });
    assert.equal(unsupported('The recommended work costs $400 for this site.', facts), null);
    assert.equal(unsupported('The recommended work costs $62.', facts), 'it quoted a price');
    assert.equal(unsupported('That is 62 dollars of value.', facts), 'it quoted a price');
  });
});
