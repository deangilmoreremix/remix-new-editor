// Task 06: the editable proposal, the return illustration and the sales content. The rules under test: the maths is plain arithmetic on typed numbers and nothing is ever
// filled in, a missing price or input is shown as missing (never zero), the proposal is cleaned and never trusted as markup, and the sales words say only what the audit shows.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { runAudit } from '../src/audit.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { buildReports } from '../src/reports/model.mjs';
import { renderReports } from '../src/reports/index.mjs';
import { reportsHtml } from '../src/reports/html.mjs';
import { suggestedServices } from '../src/proposal/catalog.mjs';
import { cleanPrice, cleanProposal, defaultProposal, packageTotals, resolveProposal } from '../src/proposal/proposal.mjs';
import { calcRoi, cleanRoi, money, roiRows } from '../src/proposal/roi.mjs';
import { salesContent, salesText } from '../src/proposal/sales.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
let site; let report;
before(async () => { const l = await listen(goodSite); site = l.server; report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing' } }); });
after(() => site.close());

const FULL = { visitors: 1000, currentRate: 2, targetRate: 3, closeRate: 25, saleValue: 500, margin: 40, investment: 800, period: 'month', currency: 'USD' };
const blocksOf = (rep) => rep.sections.flatMap((s) => s.blocks);
const sixth = (model) => model.reports.find((r) => r.id === 'proposal');
const textOf = (rep) => JSON.stringify(rep.sections);
const numbersIn = (s) => new Set((String(s).match(/\d+(?:\.\d+)?/g) || []).map((n) => String(Number(n))));

describe('the return illustration', () => {
  it('is plain arithmetic on the numbers typed, checked by hand', () => {
    const c = calcRoi(FULL); const r = c.results;
    assert.equal(c.status, 'ready');
    assert.equal(r.additionalLeads, 10);          // 1000 visitors x (3% - 2%)
    assert.equal(r.additionalSales, 2.5);         // 10 leads x 25%
    assert.equal(r.monthlyRevenue, 1250);         // 2.5 x 500
    assert.equal(r.annualRevenue, 15000);
    assert.equal(r.monthlyGross, 500);            // 1250 x 40%
    assert.equal(r.annualGross, 6000);
    assert.equal(r.annualInvestment, 9600);       // 800 x 12
    assert.equal(r.annualNet, -3600);
    assert.equal(r.roiPercent, -37.5);
    assert.equal(r.breakEvenSales, 4);            // 800 / (500 x 40%)
    assert.equal(r.breakEvenLeads, 16);           // 4 / 25%
    assert.equal(r.breakEvenRate, 3.6);           // 2% + 16 / 1000
    assert.equal(r.breakEvenMonths, null);
  });
  it('treats a one-off investment as paid once and counted against a year of benefit', () => {
    const c = calcRoi({ ...FULL, investment: 3000, period: 'once' }); const r = c.results;
    assert.equal(r.annualInvestment, 3000); assert.equal(r.annualNet, 3000); assert.equal(r.roiPercent, 100);
    assert.equal(r.breakEvenSales, 1.25);         // 3000 / 200 = 15 sales over twelve months
    assert.equal(r.breakEvenMonths, 6);           // 3000 / 500 a month
  });
  it('never fills a gap: an empty form is empty, a partly filled one lists what is missing, and neither shows a result', () => {
    const none = calcRoi({}); assert.equal(none.status, 'empty'); assert.equal(none.results, null); assert.equal(none.missing.length, 7);
    const part = calcRoi({ visitors: 1000, currentRate: 2, targetRate: 3 }); assert.equal(part.status, 'incomplete'); assert.equal(part.results, null);
    assert.deepEqual(part.missing, ['closeRate', 'saleValue', 'margin', 'investment']);
    assert.ok(Object.values(cleanRoi({})).filter((v) => typeof v === 'number').length === 0, 'no numeric default');
    assert.equal(roiRows(part).results.length, 0);
  });
  it('treats anything that is not a sensible number as missing, never as zero', () => {
    for (const bad of [-1, NaN, Infinity, 'abc', {}, [], null, undefined, '', 1e12]) assert.equal(cleanRoi({ visitors: bad }).visitors, null, String(bad));
    assert.equal(cleanRoi({ currentRate: 101 }).currentRate, null); assert.equal(cleanRoi({ margin: -0.1 }).margin, null);
    assert.equal(cleanRoi({ visitors: '1,200' }).visitors, 1200); assert.equal(cleanRoi({ margin: 0 }).margin, 0, 'a real zero is kept as zero');
    assert.equal(cleanRoi({ currency: 'XXX' }).currency, 'USD'); assert.equal(cleanRoi({ currency: 'GBP' }).currency, 'GBP'); assert.equal(cleanRoi({ period: 'forever' }).period, 'month');
  });
  it('warns instead of hiding a bad scenario', () => {
    assert.match(calcRoi({ ...FULL, targetRate: 1 }).warnings.join(' '), /lower than the current rate/);
    assert.match(calcRoi({ ...FULL, margin: 0 }).warnings.join(' '), /cannot be recovered/);
    const huge = calcRoi({ ...FULL, investment: 1e6 }); assert.match(huge.warnings.join(' '), /above one hundred percent/);
    assert.equal(calcRoi({ ...FULL, investment: 0 }).results.roiPercent, null, 'no investment means no return percentage, not infinity');
    assert.equal(calcRoi({ ...FULL, saleValue: 0 }).results.breakEvenSales, null);
  });
  it('labels every assumption and result in plain rows with money formatted', () => {
    const { assumptions, results } = roiRows(calcRoi(FULL));
    assert.equal(assumptions.length, 7); assert.ok(results.length >= 11);
    assert.deepEqual(assumptions.map((a) => a[0]).slice(0, 3), ['Monthly website visitors', 'Current lead conversion rate', 'Target lead conversion rate']);
    assert.ok(results.every((r) => !/NaN|undefined|Infinity/.test(r.join(' '))));
    assert.equal(money(1250, 'USD'), '$1,250'); assert.equal(money(12.5, 'EUR'), '€12.50'); assert.equal(money(NaN), '–');
  });
});

describe('the proposal', () => {
  it('starts from the audit’s own recommendations with every price empty and three nested packages', () => {
    const d = defaultProposal(report);
    assert.ok(d.services.length >= 2 && d.services.length <= 12);
    assert.deepEqual(d.services.map((s) => s.id), suggestedServices(report).map((s) => s.id));
    assert.ok(d.services.every((s) => s.price === null && s.name && s.description !== undefined && ['one-time', 'monthly'].includes(s.billing)), 'no price is ever suggested');
    assert.deepEqual(d.packages.map((p) => p.id), ['good', 'better', 'best']);
    const [g, b, best] = d.packages.map((p) => p.serviceIds);
    assert.ok(g.length <= 2 && b.length <= 4 && g.every((i) => b.includes(i)) && b.every((i) => best.includes(i)));
    assert.deepEqual(d.timeline.map((t) => t.when), ['Days 1 to 30', 'Days 31 to 60', 'Days 61 to 90']);
    assert.equal(calcRoi(d.roi).status, 'empty');
    for (const s of d.services) { const names = new Set(report.recommendations.services.map((x) => x.service)); assert.ok(names.has(s.name), `${s.name} comes from the audit`); }
  });
  it('cleans whatever the browser sends: lengths, control characters, enumerations, prices, duplicates and unknown fields', () => {
    const c = cleanProposal({
      clientName: ` ${'x'.repeat(300)}\u0000 `, evil: '<script>', notes: 'a\u0007b'.repeat(500),
      services: [
        { id: 'a', name: '  SEO  \n tune-up ', description: 'd'.repeat(900), deliverables: 'one\ntwo\n\nthree', billing: 'weekly', price: '$1,200.50', included: false, custom: true },
        { id: 'a', name: 'Duplicate id', price: -5 }, { id: '../etc', name: 'Odd id', price: 'abc' }, { name: '' }, null, 7,
      ],
      packages: [{ id: 'best', name: 'Everything', serviceIds: ['a', 'nope', 'a'], extras: ['x'] }, { id: 'hacker', name: 'no' }],
      timeline: [{ when: 'Week 1', what: 'Start' }, { when: '', what: '' }],
      roi: { visitors: '5000', currency: 'EUR' },
    });
    assert.equal(c.clientName.length, 100); assert.ok(!/\u0000/.test(c.clientName)); assert.equal('evil' in c, false);
    assert.equal(c.notes.length, 1000); assert.ok(!/\u0007/.test(c.notes));
    assert.equal(c.services.length, 3);
    assert.equal(c.services[0].name, 'SEO tune-up'); assert.equal(c.services[0].description.length, 400); assert.deepEqual(c.services[0].deliverables, ['one', 'two', 'three']);
    assert.equal(c.services[0].billing, 'one-time'); assert.equal(c.services[0].price, 1200.5); assert.equal(c.services[0].included, false); assert.equal(c.services[0].custom, true);
    assert.equal(new Set(c.services.map((s) => s.id)).size, 3, 'ids stay unique'); assert.ok(c.services.every((s) => /^[a-z0-9-]{1,40}$/.test(s.id)));
    assert.equal(c.services[1].price, null, 'a negative price is no price'); assert.equal(c.services[2].price, null, 'text is no price');
    assert.deepEqual(c.packages.map((p) => p.id), ['good', 'better', 'best']);
    assert.deepEqual(c.packages[2].serviceIds, ['a'], 'only services that exist, once'); assert.equal(c.packages[0].name, 'Good');
    assert.equal(c.timeline.length, 1); assert.equal(c.roi.visitors, 5000); assert.equal(c.roi.currency, 'EUR'); assert.equal(c.roi.margin, null);
  });
  it('caps what it keeps and survives nonsense', () => {
    const many = cleanProposal({ services: Array.from({ length: 80 }, (_, i) => ({ name: `S${i}`, deliverables: Array.from({ length: 40 }, (_, k) => `d${k}`) })), timeline: Array.from({ length: 40 }, (_, i) => ({ when: `w${i}`, what: 'x' })) });
    assert.equal(many.services.length, 20); assert.equal(many.services[0].deliverables.length, 8); assert.equal(many.timeline.length, 12);
    for (const junk of [null, undefined, 5, 'x', [], { services: 'no', packages: 'no', timeline: 'no', roi: 'no' }]) { const c = cleanProposal(junk); assert.equal(c.packages.length, 3); assert.deepEqual(c.services, []); }
    assert.equal(cleanPrice('1e3'), 1000); assert.equal(cleanPrice(0), 0); assert.equal(cleanPrice('0'), 0); assert.equal(cleanPrice(1e8), null); assert.equal(cleanPrice(''), null); assert.equal(cleanPrice(null), null);
  });
  it('adds up each package’s one-off and monthly prices and never counts a missing price as zero', () => {
    const p = cleanProposal({
      services: [{ id: 'a', name: 'A', price: 1000 }, { id: 'b', name: 'B', billing: 'monthly', price: 300 }, { id: 'c', name: 'C', billing: 'monthly' }, { id: 'd', name: 'D', price: 50, included: false }],
      packages: [{ id: 'good', serviceIds: ['a'] }, { id: 'better', serviceIds: ['a', 'b', 'd'] }, { id: 'best', serviceIds: ['a', 'b', 'c', 'd'] }],
    });
    const [g, b, best] = packageTotals(p);
    assert.deepEqual([g.oneTime, g.monthly, g.unpriced, g.count], [1000, 0, 0, 1]);
    assert.deepEqual([b.oneTime, b.monthly, b.unpriced, b.count], [1000, 300, 0, 2], 'a service switched off is not in the package');
    assert.deepEqual([best.oneTime, best.monthly, best.unpriced, best.count], [1000, 300, 1, 3]);
  });
  it('uses the saved proposal when there is one and the defaults when there is not', () => {
    assert.deepEqual(resolveProposal(report, null).services.map((s) => s.id), defaultProposal(report).services.map((s) => s.id));
    const saved = cleanProposal({ clientName: 'Acme', services: [{ id: 'x', name: 'Custom job', price: 99, custom: true }] });
    const r = resolveProposal(report, saved);
    assert.deepEqual(r.services.map((s) => s.name), ['Custom job']); assert.equal(r.timeline.length, 3, 'an empty timeline falls back to the plan');
  });
});

describe('Report 6 with the proposal', () => {
  const proposal = cleanProposal({
    clientName: 'Acme Plumbing Ltd', notes: 'Prices exclude tax. Valid for thirty days.',
    services: [
      { id: 'seo', name: 'Local SEO tune-up', description: 'Titles, descriptions and schema.', deliverables: ['Fix every page title', 'Add schema'], billing: 'one-time', price: 1500 },
      { id: 'social', name: 'Monthly social posts', description: 'Twelve posts a month.', billing: 'monthly', price: 400 },
      { id: 'video', name: '<img src=x onerror=alert(1)> Explainer video', description: 'One short video.', price: null, custom: true },
    ],
    packages: [{ id: 'good', name: 'Starter', summary: 'The basics.', serviceIds: ['seo'] }, { id: 'better', serviceIds: ['seo', 'social'] }, { id: 'best', name: 'Everything', serviceIds: ['seo', 'social', 'video'], extras: ['A quarterly review call'] }],
    timeline: [{ when: 'Week 1', what: 'Kick-off' }, { when: 'Week 2 to 4', what: 'Fixes' }],
    roi: FULL,
  });
  const model = () => buildReports(report, { proposal, agency: { name: 'Bright Reach' } });

  it('shows the packages with their real prices, and “[set by you]” where a price is missing', () => {
    const t = blocksOf(sixth(model())).find((b) => b.t === 'table' && b.head[0] === 'Package');
    assert.deepEqual(t.head, ['Package', 'What is included', 'One-time price', 'Monthly price']);
    assert.deepEqual(t.rows.map((r) => r[0]), ['Starter', 'Better', 'Everything']);
    assert.equal(t.rows[0][2], '$1,500'); assert.equal(t.rows[0][3], '–');
    assert.equal(t.rows[1][2], '$1,500'); assert.equal(t.rows[1][3], '$400 a month');
    assert.match(t.rows[2][2], /\$0|\[set by you\]|\$1,500/); assert.match(t.rows[2][2], /set by you/); assert.match(t.rows[2][1], /A quarterly review call/);
    assert.ok(!t.rows.some((r) => /NaN|undefined/.test(r.join(' '))));
  });
  it('replaces the audit’s suggestions with the person’s own services, deliverables, timeline, client and notes', () => {
    const rep = sixth(model()); const t = textOf(rep);
    for (const w of ['Local SEO tune-up', 'Monthly social posts', 'Fix every page title', 'Kick-off', 'Week 2 to 4', 'Prepared for Acme Plumbing Ltd', 'Prices exclude tax']) assert.ok(t.includes(w), w);
    assert.ok(!t.includes('Days 61 to 90'), 'the saved timeline replaces the default one');
    const monthly = rep.sections.find((s) => s.id === 'monthly'); assert.ok(monthly && JSON.stringify(monthly).includes('Monthly social posts'));
  });
  it('shows the return illustration as hypothetical with every assumption and result, and nothing when it is not filled in', () => {
    const rep = sixth(model()); const roi = rep.sections.find((s) => s.id === 'roi'); const t = JSON.stringify(roi);
    assert.ok(roi.blocks.some((b) => b.t === 'callout' && b.kind === 'hypothetical' && /not a forecast/.test(b.text)));
    for (const w of ['Monthly website visitors', 'Sales closing rate', 'Gross margin', 'Hypothetical extra revenue each year', '$15,000', '-37.5%', 'Conversion rate needed to break even', '3.6%']) assert.ok(t.includes(w), w);
    const part = buildReports(report, { proposal: cleanProposal({ ...proposal, roi: { visitors: 100 } }) });
    assert.match(textOf(sixth(part)), /Still needed: Current lead conversion rate/); assert.ok(!textOf(sixth(part)).includes('Hypothetical extra revenue'));
    const none = buildReports(report, { proposal: cleanProposal({ ...proposal, roi: {} }) });
    assert.match(textOf(sixth(none)), /No return scenario has been entered/);
  });
  it('uses the audit’s default proposal, with no prices, when none is saved (what the editor shows is what is downloaded)', () => {
    const base = sixth(buildReports(report, {})); const t = textOf(base);
    assert.match(t, /price not set|set by you/); assert.match(t, /No return scenario has been entered/); assert.ok(!t.includes('Acme Plumbing Ltd'));
    assert.match(t, /Good/); assert.match(t, /Better/); assert.match(t, /Best/);
  });
  it('treats names typed into the proposal as text in every format', async () => {
    const m = model();
    const html = reportsHtml(m, 'proposal', {});
    assert.ok(!html.includes('<img src=x') && html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.equal((html.match(/<script/g) || []).length, 1);
    const docx = await JSZip.loadAsync((await renderReports(m, 'proposal', 'docx')).buf); const doc = await docx.file('word/document.xml').async('string');
    assert.ok(doc.includes('Local SEO tune-up') && !doc.includes('<img src=x'));
    const pptx = await JSZip.loadAsync((await renderReports(m, 'proposal', 'pptx')).buf);
    let all = ''; for (const n of Object.keys(pptx.files).filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x))) all += await pptx.file(n).async('string');
    assert.ok(all.includes('Monthly social posts'));
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await renderReports(m, 'proposal', 'xlsx')).buf);
    let cells = ''; wb.worksheets[0].eachRow((r) => r.eachCell((c) => { cells += `${c.value}\n`; })); assert.ok(cells.includes('$1,500') && cells.includes('Starter'));
  });
});

describe('the sales content', () => {
  const proposal = cleanProposal({ services: [{ id: 'seo', name: 'Local SEO tune-up', description: 'Fix titles.', price: 1500 }, { id: 'v', name: 'Service explainer video package', description: 'A short video.' }], packages: [{ id: 'good', serviceIds: ['seo'] }] });
  it('has every part the specification lists, made from this audit', () => {
    const c = salesContent(report, { proposal, agency: { name: 'Bright Reach', contact: 'hello@example.com' } });
    assert.ok(c.discoveryQuestions.length >= 8 && c.discoveryQuestions.every((q) => q.q.endsWith('?') && q.why));
    assert.deepEqual(Object.keys(c.pitch), ['opening', 'problem', 'solution', 'close']);
    assert.ok(c.presentationScript.length >= 7 && c.presentationScript.every((s) => s.step && s.say));
    assert.ok(c.objections.length >= 6 && c.objections.every((o) => o.objection && o.response));
    for (const e of [c.outreachEmail, c.followUpEmail]) { assert.ok(e.subject && e.body.includes('Bright Reach') && e.body.includes('hello@example.com')); }
    assert.ok(c.videoScript.length >= 5 && c.videoScript.every((s) => s.scene && s.say && s.show));
    assert.equal(c.business, 'Acme Plumbing');
    const t = JSON.stringify(c);
    assert.ok(t.includes('Local SEO tune-up') && t.includes('Service explainer video package'), 'uses the services in the proposal');
    assert.ok(t.includes(String(Math.round(report.overall))), 'quotes the audit’s own score');
    assert.ok(t.includes(report.priorityFixes[0].text.slice(0, 40)), 'quotes the top finding');
  });
  it('invents nothing: every number is one the audit or proposal holds, and no result is promised', () => {
    const c = salesContent(report, { proposal }); const t = JSON.stringify(c);
    const known = new Set([...numbersIn(JSON.stringify(report)), ...numbersIn(JSON.stringify(proposal))]);
    for (const n of numbersIn(t)) assert.ok(known.has(n), `the number ${n} is not in the audit or proposal`);
    assert.ok(!/guarantee|definitely will|will (double|triple|increase|boost)|\b\d+\s?%|\bROI\b|\bfree\b|\btestimonial from\b/i.test(t.replace(/I cannot promise[^"]*/g, '').replace(/nobody honestly can/g, '')), 'no promises or statistics');
    assert.ok(!/(?:^|\W)(\d+)\s+(?:customers|clients|businesses|reviews)\b/i.test(t));
  });
  it('uses a placeholder rather than a made-up name, and only mentions competitors when a comparison was made', () => {
    const c = salesContent(report, {}); assert.match(c.outreachEmail.body, /\[Your name\]/); assert.match(c.outreachEmail.body, /\[Their first name\]/);
    assert.ok(!/nearby businesses/i.test(JSON.stringify(c)), 'no comparison, so none is claimed');
    const withCmp = structuredClone(report); withCmp.comparison = { status: 'compared', collectedAt: report.startedAt, indicators: [{ id: 'seo', label: 'Search optimisation', position: 'behind' }, { id: 'video', label: 'Video', position: 'ahead' }], competitors: [], skipped: [], notes: [] };
    const t = JSON.stringify(salesContent(withCmp, {}));
    assert.ok(/search optimisation/.test(t) && /ahead on video/.test(t));
    const unmeasured = structuredClone(report); unmeasured.comparison = { status: 'none', indicators: [] }; assert.ok(!/nearby businesses/i.test(JSON.stringify(salesContent(unmeasured, {}))));
  });
  it('leaves a sentence out when the fact is not there, and says a provisional score is provisional', () => {
    const bare = structuredClone(report); bare.priorityFixes = []; bare.summary = { ...bare.summary, strengths: [] }; bare.overall = null; delete bare.comparison; bare.recommendations = { ...bare.recommendations, services: [] };
    const c = salesContent(bare, {}); const t = JSON.stringify(c);
    assert.ok(!/out of 100/.test(t) && !/undefined|NaN|null/.test(t));
    assert.match(c.pitch.problem, /did not find problems/); assert.ok(!c.presentationScript.some((s) => s.step === 'What is working'));
    const prov = structuredClone(report); prov.partial = true; assert.match(JSON.stringify(salesContent(prov, {})), /provisional/);
    assert.equal(salesContent(null), null); assert.equal(salesContent({}), null);
  });
  it('writes one plain text file with every part', () => {
    const txt = salesText(salesContent(report, { proposal }));
    for (const h of ['DISCOVERY CALL QUESTIONS', 'PERSONALIZED SALES PITCH', 'AUDIT PRESENTATION SCRIPT', 'OBJECTION HANDLING', 'OUTREACH EMAIL', 'FOLLOW-UP EMAIL', 'PERSONALIZED VIDEO SCRIPT']) assert.ok(txt.includes(h), h);
    assert.ok(!/undefined|NaN|\[object/.test(txt)); assert.equal(salesText(null), '');
  });
});

describe('the proposal routes', () => {
  let dir; let store; let web; let port; let id; let routes;
  const start = async (d) => {
    store = createJobStore({ dir: d, run: async () => structuredClone(report), now: () => NOW });
    routes = createFreeAuditRoutes({ store, now: () => NOW });
    web = http.createServer((req, res) => { const sub = req.headers['x-test-sub'] || 'me'; if (!routes.handle(req, res, { sub })) { res.writeHead(404); res.end(); } });
    port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
  };
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'pr-proposal-')); await start(dir);
    ({ id } = store.submit('me', 'http://127.0.0.1:9/'));
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
  });
  after(() => { web.close(); rmSync(dir, { recursive: true, force: true }); });
  const call = (method, path, { sub = 'me', body, headers = {} } = {}) => new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const rq = http.request({ host: '127.0.0.1', port, path: `/_gate/free-audit${path}`, method, headers: { 'x-test-sub': sub, ...(method === 'POST' ? { 'x-requested-with': 'smartreports', 'content-type': 'application/json' } : {}), ...headers, ...(data ? { 'content-length': data.length } : {}) } }, (res) => {
      const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) }));
    });
    rq.on('error', reject); if (data) rq.write(data); rq.end();
  });
  const json = (r) => JSON.parse(r.body.toString());

  it('shows the audit’s suggestions before anything is saved, with no prices and no result', async () => {
    const r = await call('GET', `/api/jobs/${id}/proposal`); assert.equal(r.status, 200); const j = json(r);
    assert.equal(j.saved, false); assert.ok(j.proposal.services.length >= 2 && j.proposal.services.every((s) => s.price === null));
    assert.equal(j.roi.status, 'empty'); assert.equal(j.roi.results, null); assert.equal(j.roiFields.length, 7); assert.ok(j.currencies.includes('USD'));
    assert.equal(j.totals.length, 3); assert.ok(j.sales.discoveryQuestions.length >= 8);
  });
  it('saves a cleaned proposal for its owner, returns the sums, and shows it in Report 6 and the sales content', async () => {
    const proposal = { clientName: 'Acme', services: [{ id: 'seo', name: 'Local SEO tune-up', price: '1,500', deliverables: 'a\nb' }, { id: 'soc', name: 'Social posts', billing: 'monthly', price: 400 }], packages: [{ id: 'good', serviceIds: ['seo'] }, { id: 'best', serviceIds: ['seo', 'soc'] }], roi: FULL };
    const r = await call('POST', `/api/jobs/${id}/proposal`, { body: { proposal, agency: { name: 'Bright Reach', contact: 'hi@example.com' } } });
    assert.equal(r.status, 200); const j = json(r);
    assert.equal(j.saved, true); assert.equal(j.proposal.services[0].price, 1500); assert.deepEqual(j.proposal.services[0].deliverables, ['a', 'b']);
    assert.equal(j.totals[2].oneTime, 1500); assert.equal(j.totals[2].monthly, 400); assert.equal(j.roi.status, 'ready'); assert.equal(j.roi.results.roiPercent, -37.5); assert.ok(j.roi.rows.results.length >= 11);
    assert.match(j.sales.outreachEmail.body, /Bright Reach/);
    const g = json(await call('GET', `/api/jobs/${id}/proposal`)); assert.equal(g.saved, true); assert.equal(g.proposal.clientName, 'Acme');
    const html = (await call('GET', `/api/jobs/${id}/reports/proposal.html?view=1`)).body.toString();
    assert.ok(html.includes('Local SEO tune-up') && html.includes('Prepared for Acme') && html.includes('$1,500'));
    const docx = await JSZip.loadAsync((await call('GET', `/api/jobs/${id}/reports/all.docx`)).body); assert.ok((await docx.file('word/document.xml').async('string')).includes('Social posts'));
  });
  it('keeps the saved proposal across a restart', async () => {
    const before = json(await call('GET', `/api/jobs/${id}/proposal`)).proposal;
    web.close(); await start(dir);
    const after = json(await call('GET', `/api/jobs/${id}/proposal`)); assert.equal(after.saved, true); assert.deepEqual(after.proposal, before);
  });
  it('serves the sales content as a text download', async () => {
    const r = await call('GET', `/api/jobs/${id}/sales.txt?agency=${encodeURIComponent('Bright Reach')}`);
    assert.equal(r.status, 200); assert.match(r.headers['content-type'], /^text\/plain/); assert.match(r.headers['content-disposition'], /^attachment; filename="smartreports-.*-sales-content\.txt"$/);
    assert.equal(r.headers['cache-control'], 'no-store'); assert.equal(r.headers['x-content-type-options'], 'nosniff');
    const t = r.body.toString(); assert.ok(t.includes('DISCOVERY CALL QUESTIONS') && t.includes('Bright Reach'));
  });
  it('refuses another person, a made-up id, a missing request header, bad JSON and an oversize body', async () => {
    assert.equal((await call('GET', `/api/jobs/${id}/proposal`, { sub: 'someone-else' })).status, 404);
    assert.equal((await call('POST', `/api/jobs/${id}/proposal`, { sub: 'someone-else', body: { proposal: {} } })).status, 404);
    assert.equal((await call('GET', `/api/jobs/${'0'.repeat(32)}/proposal`)).status, 404);
    assert.equal((await call('GET', `/api/jobs/${id}/sales.txt`, { sub: 'someone-else' })).status, 404);
    assert.equal((await call('POST', `/api/jobs/${id}/proposal`, { body: { proposal: {} }, headers: { 'x-requested-with': 'other' } })).status, 403);
    assert.equal((await call('POST', `/api/jobs/${id}/proposal`, { body: '{not json' })).status, 400);
    assert.equal((await call('POST', `/api/jobs/${id}/proposal`, { body: '[1,2]' })).status, 400, 'an array body is refused, so it cannot wipe the saved proposal');
    assert.equal((await call('POST', `/api/jobs/${id}/proposal`, { body: { proposal: [1] } })).status, 400, 'a proposal that is not an object is refused too');
    const big = await call('POST', `/api/jobs/${id}/proposal`, { body: { proposal: { notes: 'x'.repeat(80_000) } } }); assert.equal(big.status, 413);
    const other = json(await call('GET', `/api/jobs/${id}/proposal`)); assert.ok(other.proposal);
  });
});
