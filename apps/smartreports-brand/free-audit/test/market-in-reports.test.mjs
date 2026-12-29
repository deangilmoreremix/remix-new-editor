// A market scan of the same town and industry reaches Report 2 and Report 4 as labelled, sourced sections; with no scan the reports say so, and nothing is invented.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { createMarketStore } from '../src/market/store.mjs';
import { buildReports } from '../src/reports/model.mjs';
import { createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const INPUT = { place: 'Austin, Texas', industry: 'craft=plumber', radiusKm: 5 };
const scanReport = (over = {}) => ({
  kind: 'market', startedAt: '2026-05-30T09:00:00.000Z', radiusKm: 5, place: { label: 'Austin, Texas, United States', short: 'Austin, Texas' }, industry: { tag: 'craft=plumber', plural: 'plumbers' },
  businesses: Array.from({ length: 6 }, (_, i) => ({ name: `Plumber ${i}`, website: i < 2 ? `https://p${i}.test/` : '', distanceM: 100 * i })),
  density: { count: 6, areaKm2: 78.5, perKm2: 0.08, gaps: [{}, {}, {}], truncated: false },
  demographics: { area: { name: 'Travis County', year: 2023, population: 1290188, households: 520000, medianAge: 34.9, medianIncome: 85043, perCapitaIncome: 51000, medianHomeValue: 480000 }, nation: { medianIncome: 77719, perCapitaIncome: 43289, medianHomeValue: 340000 } },
  saturation: { county: { establishments: 312, year: 2022 }, perTenK: 2.4, statePerTenK: 2.0, ratio: 1.2 },
  growth: { establishmentsChangePct: 4.5, wageChangePct: 3.1, year: 2024 }, economy: { unemployment: { county: { rate: 3.1, month: 'Oct 2025' }, nation: { rate: 4.1, month: 'Oct 2025' } } },
  opportunity: { score: 62, label: 'Moderate opportunity', factors: [{ label: 'Purchasing power above the US figure', points: 6, note: 'Income per person is higher than the US figure.' }], scored: true },
  skipped: [], notes: [], ...over,
});
const scan = (over) => ({ id: 'a'.repeat(32), place: 'Austin, Texas', industry: 'plumbers', radiusKm: 5, finishedAt: '2026-05-30T09:05:00.000Z', report: scanReport(over) });
const text = (m, id) => JSON.stringify(m.reports.find((r) => r.id === id).sections);

let site; let report;
before(async () => { const l = await listen(goodSite); site = l.server; report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, hint: { name: 'Acme Plumbing', industry: 'craft=plumber', place: 'Austin, Texas' } }); });
after(() => site.close());

describe('market scan in the six reports', () => {
  it('adds a labelled, sourced competitor-density section to Report 2 and a market-opportunity section to Report 4', () => {
    const m = buildReports(report, { market: scan() });
    const r2 = text(m, 'competitors'); const r4 = text(m, 'opportunities');
    assert.match(r2, /Local market: competitor density and saturation/);
    assert.match(r2, /plumbers within 5 km of Austin, Texas/);
    assert.match(r2, /6 plumbers are listed on OpenStreetMap/);
    assert.match(r2, /4 of the 6 listed plumbers show no website/);
    assert.match(r2, /312 establishments in this industry in the county, 2\.4 per 10,000 residents against 2 for the state/);
    assert.match(r2, /OpenStreetMap \(Overpass API\)/);
    assert.match(r2, /County Business Patterns 2022/);
    assert.match(r4, /Local market opportunity/);
    assert.match(r4, /\$85,043/); assert.match(r4, /\$77,719/);
    assert.match(r4, /American Community Survey 2023 5-year estimates/);
    assert.match(r4, /private firms up 4\.5%/); assert.match(r4, /Local Area Unemployment Statistics/);
    assert.match(r4, /rule-based reading.*Moderate opportunity.*not a measurement/);
    const src = m.reports.find((r) => r.id === 'competitors').sources.map((s) => s.source).join('|');
    assert.match(src, /OpenStreetMap/); assert.match(src, /County Business Patterns/);
    // the scan's date is the collection time of its sources
    assert.ok(m.reports.find((r) => r.id === 'competitors').sources.some((s) => s.collectedAt === '2026-05-30T09:00:00.000Z'));
  });

  it('says plainly that no scan was matched, and adds no figures, when there is none', () => {
    for (const market of [undefined, null, {}, { report: 'nope' }]) {
      const m = buildReports(report, { market });
      assert.match(text(m, 'competitors'), /No market scan was matched to this audit/);
      assert.match(text(m, 'opportunities'), /No market scan was matched to this audit/);
      assert.doesNotMatch(text(m, 'competitors') + text(m, 'opportunities'), /per 10,000|American Community Survey/);
    }
  });

  it('states what the scan could not reach as unavailable, never as zero', () => {
    const m = buildReports(report, { market: scan({ density: null, saturation: null, demographics: null, growth: null, economy: {}, opportunity: null, skipped: ['US Census County Business Patterns: refused', 'BLS: timed out'] }) });
    const r2 = text(m, 'competitors'); const r4 = text(m, 'opportunities');
    assert.match(r2, /competitor density is unavailable/); assert.match(r2, /Industry saturation .* not available/);
    assert.match(r4, /Census demographics were not available/);
    assert.match(r4, /Not available in this scan: US Census County Business Patterns; BLS/);
    assert.doesNotMatch(r2 + r4, /\b0 per|\$0\b|private firms up|unemployment/);
  });

  it('flags a sample that was cut at its limit, and a scan with too few listed businesses to talk about websites', () => {
    const m = buildReports(report, { market: scan({ businesses: [{ name: 'Only one', website: '' }], density: { count: 120, perKm2: 1.5, truncated: true, gaps: [] } }) });
    assert.match(text(m, 'competitors'), /At least 120 plumbers/); assert.match(text(m, 'competitors'), /cut at its limit/);
    assert.doesNotMatch(text(m, 'competitors'), /show no website/);
  });
});

describe('matching a scan to an audit', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'mir-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));
  const store = () => createMarketStore({ dir, run: async (input) => scanReport({ place: { short: input.place } }) });
  async function done(s, sub, id) { for (let i = 0; i < 200; i++) { const j = s.get(sub, id); if (j && j.status === 'done') return j; await wait(10); } throw new Error('scan did not finish'); }

  it('finds the person’s own finished scan of the same town and industry, ignoring case and punctuation', async () => {
    const s = store();
    const { id } = s.submit('user_a', INPUT); await done(s, 'user_a', id);
    const hit = s.matchFor('user_a', { industry: 'craft=plumber', place: ' austin,  TEXAS ' });
    assert.equal(hit.id, id); assert.equal(hit.industry, 'plumbers'); assert.equal(hit.radiusKm, 5);
    assert.equal(s.matchFor('user_a', { industry: 'craft=plumber', place: 'Dallas, Texas' }), null, 'another town is not a match');
    assert.equal(s.matchFor('user_a', { industry: 'craft=electrician', place: 'Austin, Texas' }), null, 'another industry is not a match');
    assert.equal(s.matchFor('user_b', { industry: 'craft=plumber', place: 'Austin, Texas' }), null, 'never another person’s scan');
    assert.equal(s.matchFor('user_a', { industry: '', place: 'Austin, Texas' }), null, 'no industry typed, nothing to match on');
    assert.equal(s.matchFor('user_a', {}), null);
  });

  it('prefers the newest of several scans, and ignores one that has not finished', async () => {
    const s = createMarketStore({ dir: mkdtempSync(join(tmpdir(), 'mir2-')), run: async (input) => { if (input.radiusKm === 25) return new Promise(() => {}); return scanReport(); } });
    const a = s.submit('u', { ...INPUT, radiusKm: 2 }); await done(s, 'u', a.id); await wait(15);
    const b = s.submit('u', { ...INPUT, radiusKm: 10 }); await done(s, 'u', b.id);
    s.submit('u', { ...INPUT, radiusKm: 25 }); // still running
    assert.equal(s.matchFor('u', { industry: 'craft=plumber', place: 'Austin, Texas' }).id, b.id);
  });

  it('feeds the downloads: the audit’s report list and files carry the matched scan', async () => {
    const jobs = createJobStore({ dir: mkdtempSync(join(tmpdir(), 'mir3-')), run: async () => ({ ...report, input: { industry: 'craft=plumber', place: 'Austin, Texas' } }), now: () => NOW, market: (sub, hint) => (sub === 'u' && hint.place === 'Austin, Texas' ? scan() : null) });
    const { id } = jobs.submit('u', 'http://127.0.0.1:9/', { hint: { industry: 'craft=plumber', place: 'Austin, Texas' } });
    for (let i = 0; i < 200 && !(jobs.get('u', id) || {}).report; i++) await wait(10);
    const list = jobs.reportList('u', id);
    assert.ok(list, 'the finished audit lists its reports');
    const html = await jobs.reportFile('u', id, 'opportunities', 'html');
    assert.match(String(html.buf), /Local market opportunity/); assert.match(String(html.buf), /\$85,043/);
    const none = createJobStore({ dir: mkdtempSync(join(tmpdir(), 'mir4-')), run: async () => report, now: () => NOW, market: () => { throw new Error('boom'); } });
    const n = none.submit('u', 'http://127.0.0.1:9/');
    for (let i = 0; i < 200 && !(none.get('u', n.id) || {}).report; i++) await wait(10);
    assert.match(String((await none.reportFile('u', n.id, 'opportunities', 'html')).buf), /No market scan was matched/, 'a failing lookup means no scan, not a failed download');
  });
});

describe('leftover review items', () => {
  const cmp = (probeB) => ({
    status: 'compared', collectedAt: '2026-06-01T12:00:00.000Z', ahead: [], behind: [], skipped: [],
    probe: { status: 'partial' },
    competitors: [
      { name: 'Alpha', url: 'https://alpha.test/', host: 'alpha.test', distanceM: 100, status: 'audited', probe: { status: 'measured', collectedAt: '2026-06-01T12:00:00.000Z' } },
      { name: 'Bravo', url: 'https://bravo.test/', host: 'bravo.test', distanceM: 200, status: 'audited', probe: probeB },
    ],
    indicators: [{ id: 'loadTime', label: 'Load time', you: { display: '1.2 s', value: 1200 }, competitors: [{ name: 'Alpha', display: '2.0 s', value: 2000 }, { name: 'Bravo', display: '–', value: null }], position: 'ahead' }],
  });
  it('names which competitor was not measured in the browser, instead of implying a pass for every site', () => {
    const m = buildReports({ ...report, comparison: cmp({ status: 'not_measured', error: 'The page could not be measured in the browser.' }) }, {});
    const t = text(m, 'competitors');
    assert.match(t, /Not measured in the browser: Bravo \(The page could not be measured in the browser\.\)/);
    assert.match(t, /left out of these rows, not counted as zero/);
    const all = buildReports({ ...report, comparison: cmp({ status: 'measured', collectedAt: '2026-06-01T12:00:00.000Z' }) }, {});
    assert.doesNotMatch(text(all, 'competitors'), /Not measured in the browser/);
  });
  it('keeps the “saved, but you changed something” notice through a redraw of the proposal editor', async () => {
    const { readFileSync } = await import('node:fs');
    const app = readFileSync(new URL('../../studio/audit.js', import.meta.url), 'utf8');
    assert.match(app, /var late = false;/); assert.match(app, /late = true; status\.textContent = LATE;/); assert.match(app, /dirty = false; late = false;/);
    assert.match(app, /if \(dirty\) status\.textContent = late \? LATE :/);
    assert.match(app, /not measured for ' \+ no\.map/, 'the card on the page says it too');
  });
});
