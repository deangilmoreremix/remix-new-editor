// Task 07, pod side: what a finished audit hands to the studios around it. The rules under test: the record is built on the pod from the saved audit and is
// small, text-only and capped; every fact carries where and when it was read; only https addresses travel; only prices the person typed travel (an unpriced
// package stays null); only the owner can fetch it; and the page may only post to origins the operator listed (never '*').
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import vm from 'node:vm';
import { runAudit } from '../src/audit.mjs';
import { ACTIONS, buildHandoff, hostOriginsFrom } from '../src/handoff.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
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

describe('who may receive a handoff', () => {
  it('takes only the https origins from frame-ancestors, once each, and never a wildcard or another scheme', () => {
    assert.deepEqual(hostOriginsFrom("'self' https://smartvid.app https://go.smartvid.app/ https://smartvid.app"), ['https://smartvid.app', 'https://go.smartvid.app']);
    assert.deepEqual(hostOriginsFrom("'self'"), []);
    assert.deepEqual(hostOriginsFrom("* http://a.test https://*.b.test data: https://c.test:8443 https://"), ['https://c.test:8443']);
    assert.deepEqual(hostOriginsFrom(undefined), []);
    assert.equal(hostOriginsFrom(Array.from({ length: 30 }, (_, i) => `https://h${i}.test`).join(' ')).length, 8);
    assert.deepEqual(ACTIONS, ['practice', 'thumbnail', 'video-page', 'personalize', 'outreach']);
  });
});

describe('the record', () => {
  let rec;
  before(() => { rec = buildHandoff({ ...report, finalUrl: 'https://acmeplumbing.example/' }, null, { reportId: 'a'.repeat(32), now: () => '2026-06-01T12:00:00.000Z' }); });
  it('describes the business and says where and when each fact was read', () => {
    assert.equal(rec.business.name, 'Acme Plumbing'); assert.equal(rec.business.website, 'https://acmeplumbing.example/'); assert.equal(rec.business.industry, 'Plumber'); assert.match(rec.business.place, /Austin/);
    assert.ok(rec.facts.length >= 2 && rec.facts.length <= 12);
    for (const f of rec.facts) { assert.equal(f.provenance, 'discovered'); assert.equal(f.from, 'website'); assert.ok(f.text.length <= 200); assert.ok(f.collectedAt, f.text); }
    assert.ok(rec.brand.colors.length >= 1 && rec.brand.colors.every((c) => /^#[0-9a-f]{3,6}$/.test(c)));
    assert.equal(rec.reportId, 'a'.repeat(32)); assert.equal(rec.createdAt, '2026-06-01T12:00:00.000Z');
  });
  it('carries at most five recommendations, strongest first, each with its evidence, and flags none as discovered', () => {
    assert.ok(rec.findings.length >= 1 && rec.findings.length <= 5);
    const order = { high: 3, medium: 2, low: 1 };
    for (let i = 1; i < rec.findings.length; i++) assert.ok(order[rec.findings[i - 1].priority] >= order[rec.findings[i].priority]);
    for (const f of rec.findings) { assert.ok(f.id && f.title && f.service); assert.equal(f.evidence.length, 1); assert.ok(f.evidence[0].collectedAt); }
    assert.ok(!JSON.stringify(rec).includes('"provenance":"assumed"'));
  });
  it('carries no picture, no file and no secret, only text and https addresses', () => {
    const s = JSON.stringify(rec);
    assert.ok(!/screenshot|\.jpg|data:|blob:|sk-|authorization|cookie/i.test(s));
    for (const url of s.match(/https?:\/\/[^"]+/g) || []) assert.ok(url.startsWith('https://'), url);
    assert.ok(s.length < 12_000, `${s.length} bytes`);
  });
  it('hands over nothing about a proposal that was not saved, and only typed prices for one that was', () => {
    assert.deepEqual(rec.proposal, { saved: false, packages: [] });
    const saved = { clientName: 'Acme', services: [{ id: 'seo', name: 'Local SEO tune-up', price: 1500 }, { id: 'soc', name: 'Social posts', billing: 'monthly' }], packages: [{ id: 'good', serviceIds: ['seo'] }, { id: 'better', serviceIds: ['seo', 'soc'] }, { id: 'best', serviceIds: ['soc'] }] };
    const withP = buildHandoff(report, saved);
    assert.equal(withP.proposal.saved, true); assert.equal(withP.proposal.packages.length, 3);
    const [good, better, best] = withP.proposal.packages;
    assert.deepEqual([good.oneTime, good.unpriced], [1500, 0]);
    assert.equal(better.unpriced, 1); assert.equal(better.monthly, null, 'a package with an unpriced monthly service has no monthly price, not zero');
    assert.deepEqual([best.monthly, best.unpriced], [null, 1]);
  });
  it('cleans names and drops non-https addresses', () => {
    const r = buildHandoff({ ...report, finalUrl: 'http://insecure.example/', profile: { ...report.profile, media: { ...report.profile.media, logo: { availability: 'found', value: 'javascript:alert(1)' }, brandColors: { availability: 'found', value: ['#abc', 'red', 'url(x)'] } }, identity: { ...report.profile.identity, name: { availability: 'found', value: 'Acme\u0000 <b>Co</b>\n\nPlumbing' } } } }, null);
    assert.equal(r.business.website, ''); assert.equal(r.brand.logoUrl, ''); assert.deepEqual(r.brand.colors, ['#abc']); assert.equal(r.business.name, 'Acme <b>Co</b> Plumbing', 'kept as text; the studio shows it as text only');
  });
  it('copes with a report that has no profile or recommendations', () => {
    const r = buildHandoff({ host: 'x.test', url: 'https://x.test/', categories: [] }, null);
    assert.equal(r.business.name, 'x.test'); assert.deepEqual([r.facts, r.findings, r.services], [[], [], []]);
  });
});

describe('the routes and the page', () => {
  let dir; let web; let port; let id; let routes;
  const start = async (ancestors) => {
    const store = createJobStore({ dir, run: async () => structuredClone(report), now: () => NOW });
    routes = createFreeAuditRoutes({ store, now: () => NOW, ...(ancestors ? { frameAncestors: ancestors } : {}) });
    web = http.createServer((req, res) => { const sub = req.headers['x-test-sub'] || 'me'; if (!routes.handle(req, res, { sub })) { res.writeHead(404); res.end(); } });
    port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    return store;
  };
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'pr-handoff-'));
    const store = await start("'self' https://smartvid.app https://go.smartvid.app");
    ({ id } = store.submit('me', 'http://127.0.0.1:9/'));
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
  });
  after(() => { web.close(); rmSync(dir, { recursive: true, force: true }); });
  const get = (path, sub = 'me') => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: `/_gate/free-audit${path}`, headers: { 'x-test-sub': sub } }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c).toString() })); }).on('error', reject);
  });
  it('gives the record to its owner only, and nothing for a made-up id', async () => {
    const mine = await get(`/api/jobs/${id}/handoff`); assert.equal(mine.status, 200); const j = JSON.parse(mine.body);
    assert.equal(j.business.name, 'Acme Plumbing'); assert.equal(j.reportId, id); assert.ok(mine.headers['cache-control'].includes('no-store'));
    assert.equal((await get(`/api/jobs/${id}/handoff`, 'someone-else')).status, 404);
    assert.equal((await get(`/api/jobs/${'0'.repeat(32)}/handoff`)).status, 404);
  });
  it('writes the allowed host origins into the page, and none when nobody may frame it', async () => {
    const page = await get('/');
    assert.match(page.body, /<meta name="sr-host-origins" content="https:\/\/smartvid\.app https:\/\/go\.smartvid\.app">/);
    assert.ok(page.headers['content-security-policy'].includes("script-src 'self'") && !page.headers['content-security-policy'].includes("'unsafe-inline'"));
    web.close(); await start();
    assert.match((await get('/')).body, /<meta name="sr-host-origins" content="">/);
  });
  it('serves handoff.js', async () => { const r = await get('/handoff.js'); assert.equal(r.status, 200); assert.match(r.headers['content-type'], /javascript/); });
});

describe('the business email in the record', () => {
  const withEmails = (emails) => ({ ...report, profile: { ...report.profile, contact: { ...(report.profile.contact || {}), emails: { availability: 'found', value: emails, source: 'https://acmeplumbing.example/', collectedAt: '2026-06-01T12:00:00.000Z' } } } });
  it('is the first well-formed address the website published, and empty otherwise', () => {
    assert.equal(buildHandoff(withEmails(['not an email', 'Office@AcmePlumbing.example', 'second@acme.example'])).business.email, 'Office@AcmePlumbing.example');
    assert.equal(buildHandoff(withEmails(['nope', '<script>@x'])).business.email, '');
    assert.equal(buildHandoff({ ...report, profile: { ...report.profile, contact: { emails: { availability: 'not_found', value: null } } } }).business.email, '');
    assert.equal(buildHandoff({ host: 'x.test', url: 'https://x.test/', categories: [] }, null).business.email, '');
  });
});

describe('the script in the page', () => {
  const src = readFileSync(new URL('../src/ui/handoff.js', import.meta.url), 'utf8');
  const make = ({ origins = 'https://smartvid.app', framed = true } = {}) => {
    const posted = []; const listeners = {};
    const parent = { postMessage: (m, o) => posted.push([m, o]) };
    const win = { addEventListener: (t, f) => { listeners[t] = f; }, dispatchEvent: () => true, CustomEvent: class {}, parent, document: { querySelector: () => ({ content: origins }) } };
    if (!framed) win.parent = win;
    win.parent === win || (win.parent = parent);
    vm.runInNewContext(src, { window: win, ...win }, { filename: 'handoff.js' });
    return { win, posted, parent, message: (e) => listeners.message(e) };
  };
  it('says hello to each listed origin (never "*"), and sends nothing until the host names its actions', () => {
    const t = make({ origins: 'https://smartvid.app https://go.smartvid.app' });
    assert.equal(JSON.stringify(t.posted.map(([m, o]) => [m.type, o])), JSON.stringify([['smartreports:hello', 'https://smartvid.app'], ['smartreports:hello', 'https://go.smartvid.app']]));
    assert.equal(t.win.SRHandoff.send('practice', { a: 1 }), false);
    assert.ok(t.posted.every(([, o]) => o !== '*'));
  });
  it('accepts the host\'s actions only from the parent window at a listed origin, and keeps only the known ones', () => {
    const t = make();
    t.message({ source: {}, origin: 'https://smartvid.app', data: { type: 'smartreports:host', v: 1, actions: ['practice'] } });
    t.message({ source: t.parent, origin: 'https://evil.example', data: { type: 'smartreports:host', v: 1, actions: ['practice'] } });
    t.message({ source: t.parent, origin: 'https://smartvid.app', data: { type: 'smartreports:host', v: 2, actions: ['practice'] } });
    assert.deepEqual([...t.win.SRHandoff.supported()], []);
    t.message({ source: t.parent, origin: 'https://smartvid.app', data: { type: 'smartreports:host', v: 1, actions: ['practice', 'format-disk', 'thumbnail'] } });
    assert.deepEqual([...t.win.SRHandoff.supported()], ['practice', 'thumbnail']);
  });
  it('posts a handoff only to the host that announced it, and only for an action it announced', () => {
    const t = make();
    t.message({ source: t.parent, origin: 'https://smartvid.app', data: { type: 'smartreports:host', v: 1, actions: ['practice'] } });
    t.posted.length = 0;
    assert.equal(t.win.SRHandoff.send('thumbnail', { x: 1 }), false);
    assert.equal(t.win.SRHandoff.send('practice', { x: 1 }), true);
    assert.equal(JSON.stringify(t.posted), JSON.stringify([[{ type: 'smartreports:handoff', v: 1, action: 'practice', payload: { x: 1 } }, 'https://smartvid.app']]));
  });
  it('knows the personalize and outreach actions, offers each only when the host names it, and never sends one the host did not name', () => {
    const t = make();
    t.message({ source: t.parent, origin: 'https://smartvid.app', data: { type: 'smartreports:host', v: 1, actions: ['personalize', 'send-email', 'outreach'] } });
    assert.deepEqual([...t.win.SRHandoff.supported()], ['personalize', 'outreach']);
    t.posted.length = 0;
    assert.equal(t.win.SRHandoff.send('personalize', { a: 1 }), true); assert.equal(t.win.SRHandoff.send('outreach', { a: 1 }), true);
    assert.equal(t.win.SRHandoff.send('practice', { a: 1 }), false); assert.equal(t.win.SRHandoff.send('send-email', { a: 1 }), false);
    assert.deepEqual(t.posted.map(([m, o]) => [m.action, o]), [['personalize', 'https://smartvid.app'], ['outreach', 'https://smartvid.app']]);
  });
  it('the card labels the new actions as drafts that send nothing, and its buttons are filled', () => {
    const app = readFileSync(new URL('../../studio/audit.js', import.meta.url), 'utf8');
    const card = app.slice(app.indexOf('function nextStepsCard'), app.indexOf('function proposalCard'));
    assert.match(card, /Opens Personalization with this business filled in\. You add the picture or video\./);
    assert.match(card, /Adds this business to your Video Outreach draft as a prospect\. Nothing is sent\./);
    assert.ok(!/btn ghost/.test(card), 'every button in the card is a filled primary button');
  });
  it('does nothing when the page is not framed', () => {
    const t = make({ framed: false });
    assert.equal(t.posted.length, 0); assert.equal(t.win.SRHandoff.inFrame(), false); assert.equal(t.win.SRHandoff.send('practice', {}), false);
  });
});
