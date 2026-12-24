// The six reports: one shared model, five formats. Checks the content rules (every verified statement has a source, nothing is invented, unavailable stays unavailable),
// that the files really open (re-read with their own libraries, and the web page printed to PDF in a real browser), that text from the audited site is never markup,
// and the download routes.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import sharp from 'sharp';
import { chromium } from 'playwright-core';
import { runAudit } from '../src/audit.mjs';
import { compareSites } from '../src/benchmark.mjs';
import { findChromium } from '../src/browser/render.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { chartSvg } from '../src/reports/charts.mjs';
import { HTML_CSP, reportsHtml, SCRIPT_HASH } from '../src/reports/html.mjs';
import { buildReports, cleanAgency, REPORT_IDS, REPORTS } from '../src/reports/model.mjs';
import { renderReports } from '../src/reports/index.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const jpeg = (w, h, c) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).jpeg().toBuffer();
const blocksOf = (rep) => rep.sections.flatMap((s) => s.blocks);
const textOf = (rep) => JSON.stringify(rep.sections);
const allRefs = (rep) => blocksOf(rep).flatMap((b) => (b.t === 'list' ? b.items.flatMap((i) => i.refs) : b.t === 'kv' ? b.rows.flatMap((r) => r.refs) : []));

let site; let report; let withCmp; let images;
before(async () => {
  const l = await listen(goodSite); site = l.server;
  report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing', industry: 'craft=plumber', place: 'Austin, Texas' } });
  const light = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, light: true });
  const weaker = structuredClone(light); weaker.categories.find((c) => c.id === 'seo').score = 40;
  const audits = [{ name: 'Alpha Plumbing', host: 'alpha.test', report: light }, { name: 'Bravo Plumbing', host: 'bravo.test', report: weaker }, { name: 'Carlos Plumbing', host: 'carlos.test', report: null }];
  const cmp = compareSites(report, audits);
  withCmp = structuredClone(report);
  withCmp.comparison = { collectedAt: report.startedAt, status: 'compared', reason: null, skipped: [], notes: [], indicators: cmp.indicators,
    competitors: [{ name: 'Alpha Plumbing', url: 'https://alpha.test/', host: 'alpha.test', distanceM: 800, status: 'audited', error: null, source: 'https://alpha.test/', collectedAt: report.startedAt, overall: 80 },
      { name: 'Bravo Plumbing', url: 'https://bravo.test/', host: 'bravo.test', distanceM: 2400, status: 'audited', error: null, source: 'https://bravo.test/', collectedAt: report.startedAt, overall: 55 },
      { name: 'Carlos Plumbing', url: 'https://carlos.test/', host: 'carlos.test', distanceM: 3100, status: 'failed', error: 'the site answered 503', source: 'https://carlos.test/', collectedAt: report.startedAt, overall: null }] };
  images = { 'desktop-fold.jpg': await jpeg(1366, 768, '#e8eef5'), 'mobile-fold.jpg': await jpeg(390, 844, '#f5eee8') };
});
after(() => site.close());

describe('the six reports', () => {
  it('builds exactly the six, in order, each with sections and numbered sources', () => {
    const m = buildReports(report, {});
    assert.deepEqual(m.reports.map((r) => r.id), REPORT_IDS);
    assert.deepEqual(m.reports.map((r) => r.title), ['Comprehensive Business Audit', 'Competitor Intelligence Report', 'Website and Conversion Audit', 'Marketing Opportunity Report', '90-Day Marketing Action Plan', 'Personalized Sales Proposal']);
    assert.equal(REPORTS.length, 6);
    for (const r of m.reports) {
      assert.ok(r.sections.length >= 5, `${r.id} has ${r.sections.length} sections`);
      assert.deepEqual(r.sources.map((s) => s.n), r.sources.map((_, i) => i + 1), 'sources are numbered 1..n');
      for (const n of allRefs(r)) assert.ok(n >= 1 && n <= r.sources.length, `${r.id}: reference [${n}] has no source`);
    }
    assert.equal(m.meta.business, 'Acme Plumbing'); assert.equal(m.meta.score, Math.round(report.overall));
  });
  it('covers every part the specification lists for each report', () => {
    const titles = (id) => buildReports(report, {}).reports.find((r) => r.id === id).sections.map((s) => s.title.toLowerCase()).join(' | ');
    for (const w of ['executive summary', 'business profile', 'products, services', 'business branding', 'digital presence', 'website overview', 'reputation', 'technology', 'strengths and weaknesses', 'readiness', 'improvement', 'evidence']) assert.match(titles('audit'), new RegExp(w), `audit: ${w}`);
    for (const w of ['competitor profiles', 'strengths and weaknesses', 'differentiate']) assert.match(titles('competitors'), new RegExp(w), `competitors: ${w}`);
    for (const w of ['performance', 'mobile', 'seo', 'accessibility', 'broken links', 'structured data', 'navigation', 'calls to action', 'screenshots', 'conversion improvement', 'prioritised']) assert.match(titles('website'), new RegExp(w), `website: ${w}`);
    for (const w of ['brand', 'video', 'social', 'content', 'email', 'reputation', 'product and service promotion', 'lead generation', 'campaigns', 'services an agency']) assert.match(titles('opportunities'), new RegExp(w), `opportunities: ${w}`);
    for (const w of ['days 1 to 30', 'days 31 to 60', 'days 61 to 90', 'progress measurement', 'ongoing services']) assert.match(titles('plan'), new RegExp(w), `plan: ${w}`);
    for (const w of ['executive summary', 'what we found', 'recommended solutions', 'proposed deliverables', 'service package', 'illustrative', 'implementation timeline', 'next steps']) assert.match(titles('proposal'), new RegExp(w), `proposal: ${w}`);
  });
  it('gives every verified statement a source, and says "not found" or "could not be checked" instead of leaving a gap', () => {
    const m = buildReports(report, {});
    for (const r of m.reports) {
      for (const b of blocksOf(r)) {
        if (b.t === 'p' && b.kind === 'verified') assert.ok(b.refs && b.refs.length, `${r.id}: unsourced verified paragraph: ${b.text.slice(0, 60)}`);
        if (b.t === 'list') for (const i of b.items) if (i.kind === 'verified') assert.ok(i.refs.length >= 1 && i.refs.every(Boolean), `${r.id}: unsourced verified item: ${i.text.slice(0, 60)}`);
        if (b.t === 'kv') for (const row of b.rows) { assert.ok(['found', 'not_found', 'unavailable'].includes(row.state)); if (row.state === 'found') assert.ok(row.refs.length >= 1, `${r.id}: found but unsourced: ${row.k}`); }
      }
    }
    const audit = textOf(m.reports[0]);
    assert.match(audit, /Not found on the site/); assert.match(audit, /Could not be checked/);
  });
  it('labels every statement as verified, recommendation or hypothetical, and never calls a recommendation verified', () => {
    const m = buildReports(report, {});
    for (const r of m.reports) for (const b of blocksOf(r)) {
      if (b.t === 'p' && b.kind) assert.ok(['verified', 'recommendation', 'hypothetical', 'note'].includes(b.kind));
      if (b.t === 'list') for (const i of b.items) { if (/impact (high|medium|low), effort/.test(i.text)) assert.equal(i.kind, 'recommendation'); }
    }
    const plan = m.reports.find((r) => r.id === 'plan');
    assert.ok(blocksOf(plan).filter((b) => b.t === 'table').length >= 3);
  });
  it('shows the competitor report honestly when there was no comparison, and with real numbers when there was', () => {
    const none = buildReports(report, {}).reports.find((r) => r.id === 'competitors');
    assert.match(textOf(none), /No competitor comparison is available/); assert.ok(!blocksOf(none).some((b) => b.t === 'chart'));
    assert.ok(!/\b0\/100\b/.test(textOf(none)), 'nothing is scored zero to fill the gap');
    const yes = buildReports(withCmp, {}).reports.find((r) => r.id === 'competitors');
    const t = textOf(yes);
    assert.match(t, /Alpha Plumbing/); assert.match(t, /Bravo Plumbing/); assert.match(t, /Not compared: the site answered 503/); assert.match(t, /not measured/);
    assert.ok(blocksOf(yes).some((b) => b.t === 'chart' && b.kind === 'compare'));
    assert.match(t, /Published prices are not collected for competitors/);
    const prof = blocksOf(yes).find((b) => b.t === 'table' && b.head[0] === 'Business');
    assert.deepEqual(prof.rows.map((r) => r[0]), ['Alpha Plumbing', 'Bravo Plumbing', 'Carlos Plumbing']);
    assert.equal(prof.rows[0][1], '800 m'); assert.equal(prof.rows[1][1], '2.4 km');
  });
  it('turns the 90-day plan into the same tasks the recommendations hold, each with a way to measure it and no invented target', () => {
    const plan = buildReports(report, {}).reports.find((r) => r.id === 'plan');
    const tables = blocksOf(plan).filter((b) => b.t === 'table' && b.head[0] === 'Task');
    const rows = tables.flatMap((t) => t.rows);
    const p = report.recommendations.plan90;
    assert.equal(rows.length, p.days1to30.length + p.days31to60.length + p.days61to90.length);
    assert.ok(rows.every((r) => r[4] && r[4] !== '–'), 'every task names a measure');
    assert.ok(!/\d+\s?%/.test(JSON.stringify(rows.map((r) => r[4]))), 'no made-up percentage targets');
  });
  it('uses the business’s own colour unless the agency picks one, and cleans what the agency typed', () => {
    const a = cleanAgency({ name: '  Bright\u0000 Reach\n', contact: 'x'.repeat(500), accent: 'red', tagline: null });
    assert.equal(a.name, 'Bright Reach'); assert.equal(a.contact.length, 160); assert.equal(a.accent, null); assert.equal(a.tagline, '');
    assert.equal(cleanAgency({ accent: '#FF5500' }).accent, '#ff5500'); assert.equal(cleanAgency('nonsense').name, '');
    const m = buildReports(report, { agency: { name: 'Bright Reach', accent: '#ff5500' } });
    assert.equal(m.meta.accent, '#0057b8', 'the business colour comes from the site’s own styles'); assert.equal(m.meta.agency.accent, '#ff5500');
    assert.match(reportsHtml(m, 'all', {}), /--accent:#ff5500/); assert.match(reportsHtml(buildReports(report, {}), 'all', {}), /--accent:#0057b8/);
  });
  it('returns null for something that is not a finished audit', () => { assert.equal(buildReports(null), null); assert.equal(buildReports({}), null); assert.equal(buildReports({ categories: 'x' }), null); });
});

describe('the web page', () => {
  it('is one self-contained, script-free page: strict policy, one hashed script, pictures embedded, nothing fetched', () => {
    const html = reportsHtml(buildReports(withCmp, { agency: { name: 'Bright Reach' }, images }), 'all', images);
    assert.match(html, /^<!doctype html>/);
    assert.equal((html.match(/<script/g) || []).length, 1);
    assert.ok(html.includes(`script-src &#39;${SCRIPT_HASH}&#39;`), 'the page’s own policy allows only the hashed script');
    assert.ok(!html.includes('unsafe-eval') && !/script-src[^;]*unsafe-inline/.test(html));
    assert.ok(HTML_CSP.includes(SCRIPT_HASH) && HTML_CSP.includes("frame-ancestors 'none'") && HTML_CSP.includes("default-src 'none'"));
    assert.ok(!/(src|href)="https?:/i.test(html), 'no outside resources');
    assert.ok(!/ on[a-z]+=/i.test(html), 'no inline handlers');
    assert.equal((html.match(/<img /g) || []).length, 2); assert.match(html, /src="data:image\/jpeg;base64,/);
    assert.equal((html.match(/<article class="report"/g) || []).length, 6);
    assert.equal((reportsHtml(buildReports(report, {}), 'plan', {}).match(/<article class="report"/g) || []).length, 1);
    assert.equal(reportsHtml(buildReports(report, {}), 'nope', {}), null);
  });
  it('treats text from the audited site and from the agency as text, never markup', () => {
    const evil = structuredClone(report);
    const bad = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    evil.profile.identity.name.value = bad; evil.profile.identity.description.value = bad; evil.priorityFixes[0].text = bad; evil.categories[0].findings[0].text = bad;
    evil.recommendations.sections.website.items[0].action = bad;
    const html = reportsHtml(buildReports(evil, { agency: { name: bad, contact: bad, tagline: bad } }), 'all', {});
    assert.ok(!html.includes('<img src=x') && !html.includes('<script>alert'), 'escaped');
    assert.equal((html.match(/<script/g) || []).length, 1);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  });
  it('draws charts with escaped text and clamped numbers', () => {
    const svg = chartSvg({ kind: 'bars', data: { items: [{ label: '<b>x</b>"', value: 500 }, { label: 'none', value: null }, { label: 'neg', value: -9 }] } });
    assert.ok(!svg.includes('<b>') && svg.includes('not measured') && !/NaN|undefined/.test(svg));
    assert.match(chartSvg({ kind: 'gauge', data: { value: null } }), /not scored/);
    assert.match(chartSvg({ kind: 'gauge', data: { value: 75, grade: 'C' } }), /grade C/);
    assert.ok(!/NaN|undefined/.test(chartSvg({ kind: 'compare', data: { rows: [{ label: 'a', you: 50, others: [{ name: 'b', value: null }, { name: 'c', value: 70 }] }] } })));
  });
});

describe('the files open', () => {
  let model;
  before(() => { model = buildReports(withCmp, { images, agency: { name: 'Bright Reach Agency', contact: 'hello@example.com', tagline: 'Websites that work' } }); });
  it('Word: a valid package with the cover, every report title, a footer and the pictures', async () => {
    const f = await renderReports(model, 'all', 'docx', images);
    assert.equal(f.buf.subarray(0, 2).toString(), 'PK'); assert.match(f.name, /^smartreports-127\.0\.0\.1-package\.docx$/);
    const zip = await JSZip.loadAsync(f.buf);
    const doc = await zip.file('word/document.xml').async('string');
    for (const r of REPORTS) assert.ok(doc.includes(r.title.replace(/&/g, '&amp;')), r.title);
    for (const w of ['Acme Plumbing', 'Bright Reach Agency', 'Alpha Plumbing', 'PREPARED BY']) assert.ok(doc.includes(w), w);
    assert.ok(Object.keys(zip.files).filter((n) => n.startsWith('word/media/')).length >= 6, 'charts and screenshots are pictures');
    assert.ok(Object.keys(zip.files).some((n) => n.startsWith('word/footer')));
    assert.ok(!/undefined|NaN|\[object/.test(doc.replace(/<[^>]+>/g, ' ')));
  });
  it('PowerPoint: a valid deck with a slide per section, nothing past the slide, and the agency on the cover', async () => {
    const f = await renderReports(model, 'all', 'pptx', images);
    const zip = await JSZip.loadAsync(f.buf);
    const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
    const sections = model.reports.reduce((n, r) => n + r.sections.length, 0);
    assert.ok(slides.length >= sections + 6 + 2, `${slides.length} slides for ${sections} sections`);
    const first = await zip.file('ppt/slides/slide1.xml').async('string');
    assert.ok(first.includes('Bright Reach Agency') && first.includes('Acme Plumbing'));
    for (const n of slides) { const x = await zip.file(n).async('string'); assert.ok(!/undefined|NaN|\[object/.test(x.replace(/<[^>]+>/g, ' ')), n); }
  });
  it('Excel: a cover and one sheet per report, with the tables as cells and sources at the end', async () => {
    const f = await renderReports(model, 'all', 'xlsx', images);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(f.buf);
    assert.deepEqual(wb.worksheets.map((w) => w.name), ['Cover', '1. Business audit', '2. Competitors', '3. Website and conversion', '4. Marketing opportunities', '5. 90-day plan', '6. Sales proposal']);
    const cells = (ws) => { const out = []; ws.eachRow((r) => r.eachCell((c) => out.push(String(c.value)))); return out.join('\n'); };
    assert.match(cells(wb.getWorksheet('Cover')), /Bright Reach Agency/); assert.match(cells(wb.getWorksheet('2. Competitors')), /Alpha Plumbing/);
    assert.match(cells(wb.getWorksheet('1. Business audit')), /Sources/);
    for (const ws of wb.worksheets) assert.ok(!/undefined|NaN|\[object/.test(cells(ws)), ws.name);
    assert.ok(wb.getWorksheet('5. 90-day plan').rowCount > 15);
    const one = new ExcelJS.Workbook(); await one.xlsx.load((await renderReports(model, 'plan', 'xlsx')).buf); assert.deepEqual(one.worksheets.map((w) => w.name), ['5. 90-day plan']);
  });
  it('writes text starting with = + - @ as plain text, not a formula', async () => {
    const odd = structuredClone(report); odd.profile.identity.description.value = '=HYPERLINK("http://evil.test","x")';
    const f = await renderReports(buildReports(odd, {}), 'audit', 'xlsx');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(f.buf);
    let found = null; wb.worksheets[0].eachRow((r) => r.eachCell((c) => { if (String(c.value).includes('HYPERLINK')) found = c; }));
    assert.ok(found && typeof found.value === 'string' && found.type === ExcelJS.ValueType.String);
  });
  it('each single report renders in every format, and an unknown report or format renders nothing', async () => {
    for (const id of REPORT_IDS) for (const fmt of ['html', 'docx', 'pptx', 'xlsx']) { const f = await renderReports(model, id, fmt, images); assert.ok(f && f.buf.length > 1000, `${id}.${fmt}`); assert.ok(f.name.endsWith(`-${id}.${fmt}`)); }
    assert.equal(await renderReports(model, 'nope', 'docx'), null); assert.equal(await renderReports(model, 'audit', 'exe'), null); assert.equal(await renderReports(null, 'audit', 'docx'), null);
  });
});

const exe = findChromium();
describe('the web page in a real browser', { skip: exe ? false : 'no Chromium on this machine', timeout: 120_000 }, () => {
  let browser;
  before(async () => { if (exe) browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] }); });
  after(async () => { if (browser) await browser.close(); });
  it('shows six reports, fits a phone screen, uses its one print script, and prints to a multi-page PDF', async () => {
    const html = reportsHtml(buildReports(withCmp, { agency: { name: 'Bright Reach Agency' }, images }), 'all', images);
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
    await page.setContent(html, { waitUntil: 'load' });
    assert.equal(await page.$$eval('article.report', (a) => a.length), 6);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, 'no sideways scroll on a phone');
    assert.equal(await page.$$eval('img', (i) => i.every((x) => x.complete && x.naturalWidth > 0)), true);
    assert.equal(await page.$$eval('figure.chart svg', (s) => s.length >= 3), true);
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.click('#print'); assert.equal(await page.evaluate(() => window.__printed), 1, 'the print button calls print');
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length >= 12, 'a long, multi-page document');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
});

describe('the report routes', () => {
  let dir; let store; let web; let port; let id; let other; let routes;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'pr-reports-'));
    store = createJobStore({ dir, run: async (u, o) => { o.saveAsset('desktop-fold.jpg', images['desktop-fold.jpg'], 'image/jpeg'); return structuredClone(withCmp); }, now: () => NOW });
    routes = createFreeAuditRoutes({ store, now: () => NOW });
    web = http.createServer((req, res) => { const sub = req.headers['x-test-sub'] || 'me'; if (!routes.handle(req, res, { sub })) { res.writeHead(404); res.end(); } });
    port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    ({ id } = store.submit('me', 'http://127.0.0.1:9/')); other = id;
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
  });
  after(() => { web.close(); rmSync(dir, { recursive: true, force: true }); });
  const get = (path, sub = 'me') => new Promise((resolve, reject) => { http.get({ host: '127.0.0.1', port, path: `/_gate/free-audit${path}`, headers: { 'x-test-sub': sub } }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); }).on('error', reject); });

  it('lists the six reports for the owner only', async () => {
    const r = await get(`/api/jobs/${id}/reports`);
    assert.equal(r.status, 200); const j = JSON.parse(r.body);
    assert.deepEqual(j.reports.map((x) => x.id), REPORT_IDS); assert.deepEqual(j.formats, ['html', 'docx', 'pptx', 'xlsx']); assert.equal(j.business, 'Acme Plumbing');
    assert.equal((await get(`/api/jobs/${id}/reports`, 'someone-else')).status, 404);
    assert.equal((await get(`/api/jobs/${'0'.repeat(32)}/reports`)).status, 404);
  });
  it('serves each report in each format with the right type, name and headers, and the agency’s branding', async () => {
    for (const [fmt, type, magic] of [['docx', 'wordprocessingml', 'PK'], ['pptx', 'presentationml', 'PK'], ['xlsx', 'spreadsheetml', 'PK'], ['html', 'text/html', '<!doctype']]) {
      const r = await get(`/api/jobs/${id}/reports/all.${fmt}?agency=${encodeURIComponent('Bright & Co')}&contact=${encodeURIComponent('hi@example.com')}&accent=%23ff5500`);
      assert.equal(r.status, 200, fmt); assert.match(r.headers['content-type'], new RegExp(type)); assert.equal(r.body.subarray(0, magic.length).toString(), magic);
      assert.match(r.headers['content-disposition'], new RegExp(`^attachment; filename="smartreports-127\\.0\\.0\\.1-package\\.${fmt}"$`)); assert.equal(r.headers['cache-control'], 'no-store'); assert.equal(r.headers['x-content-type-options'], 'nosniff');
      if (fmt === 'html') { const h = r.body.toString(); assert.match(h, /Bright &amp; Co/); assert.match(h, /--accent:#ff5500/); assert.equal(r.headers['content-security-policy'], HTML_CSP); assert.equal((h.match(/<img /g) || []).length, 1, 'the saved screenshot is included'); }
    }
    const v = await get(`/api/jobs/${id}/reports/plan.html?view=1`);
    assert.match(v.headers['content-disposition'], /^inline;/); assert.equal((v.body.toString().match(/<article class="report"/g) || []).length, 1);
  });
  it('refuses another person, an unknown report, an unknown format and a made-up id', async () => {
    assert.equal((await get(`/api/jobs/${id}/reports/audit.docx`, 'someone-else')).status, 404);
    assert.equal((await get(`/api/jobs/${id}/reports/secret.docx`)).status, 404);
    assert.equal((await get(`/api/jobs/${id}/reports/audit.exe`)).status, 404);
    assert.equal((await get(`/api/jobs/${other.slice(0, 31)}x/reports/audit.docx`)).status, 404);
    assert.equal((await get(`/api/jobs/${id}/reports/audit.docx?accent=javascript:1&agency=%00x`)).status, 200, 'bad branding is cleaned, not fatal');
  });
});
