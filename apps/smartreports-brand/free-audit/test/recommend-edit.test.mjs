// Editable recommendations and per-person service names: cleaned, owner-only, never touching the evidence, carried into the reports and exports marked as edited.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { buildRecommendations } from '../src/recommend.mjs';
import { cleanEdits, cleanServicePrefs } from '../src/recommend-edit.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const all = (rec) => Object.values(rec.sections).flatMap((s) => s.items);

describe('cleaning what a person types', () => {
  it('keeps only known fields, valid priorities and real ids, and strips control characters', () => {
    const out = cleanEdits({ 'abc-1': { title: ' New\u0000 title ', action: 'Do\nthis', priority: 'high', hidden: true, evil: '<script>' }, 'bad id!': { title: 'x' }, 'ok2': { priority: 'urgent' }, 'ok3': 'string', 'ok4': {} });
    assert.deepEqual(out, { 'abc-1': { title: 'New title', action: 'Do this', priority: 'high', hidden: true } });
    assert.deepEqual(cleanEdits(null), {}); assert.deepEqual(cleanEdits([1, 2]), {}); assert.deepEqual(cleanEdits('x'), {});
  });
  it('caps lengths and counts', () => {
    const e = cleanEdits({ a: { title: 'x'.repeat(500), action: 'y'.repeat(2000) } });
    assert.equal(e.a.title.length, 120); assert.equal(e.a.action.length, 400);
    const many = {}; for (let i = 0; i < 300; i++) many[`id${i}`] = { hidden: true };
    assert.ok(Object.keys(cleanEdits(many)).length <= 80);
    const sv = {}; for (let i = 0; i < 100; i++) sv[`Service ${i}`] = { name: `Renamed ${i}` };
    assert.ok(Object.keys(cleanServicePrefs(sv)).length <= 40);
  });
  it('service names: drops a rename to the same name, empty entries and non-objects', () => {
    assert.deepEqual(cleanServicePrefs({ 'Local SEO tune-up': { name: 'Local SEO tune-up', pitch: ' Our pitch ' }, B: { name: '' }, C: 5, D: { name: 'Dee' } }), { 'Local SEO tune-up': { pitch: 'Our pitch' }, D: { name: 'Dee' } });
  });
});

describe('edits laid over the rule-built recommendations', () => {
  let report; let site; let base;
  before(async () => {
    const l = await listen(goodSite); site = l.server;
    report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing', industry: 'craft=plumber', place: 'Austin, Texas' } });
    base = buildRecommendations(report);
  });
  after(() => site.close());

  it('without prefs, nothing changes', () => assert.deepEqual(buildRecommendations(report, null), base));
  it('an empty prefs object changes nothing either', () => assert.deepEqual(buildRecommendations(report, { edits: {}, services: {} }), base));
  it('a hidden recommendation drops out of the sections, the services, the plan, the counts and the id list', () => {
    const target = all(base)[0];
    const rec = buildRecommendations(report, { edits: { [target.id]: { hidden: true } }, services: {} });
    assert.ok(!all(rec).some((x) => x.id === target.id)); assert.ok(!rec.ids.includes(target.id));
    assert.ok(!rec.services.some((s) => s.recommendationIds.includes(target.id)));
    for (const k of ['days1to30', 'days31to60', 'days61to90']) assert.ok(!rec.plan90[k].some((t) => t.recommendationId === target.id));
    assert.equal(rec.executiveSummary.counts.recommendations, base.executiveSummary.counts.recommendations - 1);
    assert.ok(!rec.executiveSummary.topPriorities.includes(target.id));
  });
  it('a reworded and re-ranked one says so, keeps its original, and its evidence is exactly what it was', () => {
    const target = all(base).find((x) => x.priority !== 'low');
    const rec = buildRecommendations(report, { edits: { [target.id]: { action: 'Our own wording for this fix.', title: 'Our title', priority: 'low' } }, services: {} });
    const x = all(rec).find((y) => y.id === target.id);
    assert.equal(x.action, 'Our own wording for this fix.'); assert.equal(x.title, 'Our title'); assert.equal(x.priority, 'low'); assert.equal(x.edited, true);
    assert.deepEqual(x.original, { title: target.title, action: target.action, priority: target.priority });
    assert.deepEqual(x.evidence, target.evidence, 'the evidence cannot be edited');
    assert.ok(all(rec).filter((y) => y.id !== target.id).every((y) => !y.edited), 'only the edited one is marked');
    const plan = [...rec.plan90.days1to30, ...rec.plan90.days31to60, ...rec.plan90.days61to90].find((t) => t.recommendationId === target.id);
    if (plan) assert.equal(plan.task, 'Our own wording for this fix.', 'the plan uses the new wording');
  });
  it('an edit that says the same thing is not an edit', () => {
    const t = all(base)[0];
    const rec = buildRecommendations(report, { edits: { [t.id]: { action: t.action, priority: t.priority } }, services: {} });
    const x = all(rec).find((y) => y.id === t.id); assert.ok(!x.edited && !x.original);
  });
  it('a renamed service carries its new name and pitch through the services list, the items and the plan', () => {
    const svc = base.services[0].service;
    const rec = buildRecommendations(report, { edits: {}, services: { [svc]: { name: 'Our Signature Package', pitch: 'What we say we do.' } } });
    assert.equal(rec.services[0].service, 'Our Signature Package'); assert.equal(rec.services[0].pitch, 'What we say we do.');
    assert.ok(!rec.services.some((s) => s.service === svc));
    const moved = all(rec).filter((x) => x.serviceOriginal === svc); assert.ok(moved.length >= 1 && moved.every((x) => x.service === 'Our Signature Package'));
    assert.deepEqual(rec.services[0].recommendationIds, base.services[0].recommendationIds);
  });
  it('a pitch alone changes the pitch but not the name', () => {
    const svc = base.services[0].service;
    const rec = buildRecommendations(report, { edits: {}, services: { [svc]: { pitch: 'Only the pitch.' } } });
    assert.equal(rec.services[0].service, svc); assert.equal(rec.services[0].pitch, 'Only the pitch.');
  });
  it('re-ranking to high lifts a recommendation in its section', () => {
    const lows = all(base).filter((x) => x.priority === 'low'); if (!lows.length) return;
    const t = lows[0];
    const rec = buildRecommendations(report, { edits: { [t.id]: { priority: 'high' } }, services: {} });
    assert.equal(all(rec).find((x) => x.id === t.id).priority, 'high');
    const sec = rec.sections[t.section].items.map((x) => x.id);
    const before = base.sections[t.section].items.map((x) => x.id);
    assert.ok(sec.indexOf(t.id) <= before.indexOf(t.id));
  });
});

describe('the store and the routes', () => {
  let dir; let store; let web; let port; let id; let report; let site; let jobTarget;
  const call = (method, path, { sub = 'me', body } = {}) => new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port, path: `/_gate/free-audit${path}`, method, headers: { 'x-test-sub': sub, 'x-requested-with': 'smartreports', ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}) } }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString('utf8') })); });
    req.on('error', reject); if (data) req.write(data); req.end();
  });
  before(async () => {
    const l = await listen(goodSite); site = l.server;
    report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing', industry: 'craft=plumber', place: 'Austin, Texas' } });
    dir = mkdtempSync(join(tmpdir(), 'pr-redit-'));
    store = createJobStore({ dir, run: async () => structuredClone(report), now: () => NOW });
    const routes = createFreeAuditRoutes({ store, now: () => NOW });
    web = http.createServer((req, res) => { const sub = req.headers['x-test-sub'] || 'me'; if (!routes.handle(req, res, { sub })) { res.writeHead(404); res.end(); } });
    port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    ({ id } = store.submit('me', 'http://127.0.0.1:9/'));
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
    jobTarget = all(buildRecommendations(report))[0];
  });
  after(() => { web.close(); site.close(); rmSync(dir, { recursive: true, force: true }); });

  it('with no edits and no names, the effective report is the stored report itself', () => {
    const j = store.get('me', id); assert.equal(store.effective('me', j), j.report);
  });
  it('lists every recommendation and service for the owner only', async () => {
    const r = await call('GET', `/api/jobs/${id}/recommendations/edit`); assert.equal(r.status, 200);
    const v = JSON.parse(r.body);
    assert.ok(v.items.length >= 3); assert.ok(v.items.every((x) => x.id && x.title && x.action && x.edit && typeof x.evidence === 'number'));
    assert.ok(v.services.length >= 1 && v.services.every((s) => s.original));
    assert.equal((await call('GET', `/api/jobs/${id}/recommendations/edit`, { sub: 'other' })).status, 404);
    assert.equal((await call('POST', `/api/jobs/${id}/recommendations/edit`, { sub: 'other', body: { edits: { [jobTarget.id]: { hidden: true } } } })).status, 404);
    assert.equal((await call('GET', `/api/jobs/${'0'.repeat(32)}/recommendations/edit`)).status, 404);
  });
  it('refuses a write without the header or with bad JSON, and ignores ids the audit does not have', async () => {
    const noHeader = await new Promise((resolve, reject) => { const d = Buffer.from('{}'); const req = http.request({ host: '127.0.0.1', port, path: `/_gate/free-audit/api/jobs/${id}/recommendations/edit`, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': d.length } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }); req.on('error', reject); req.end(d); });
    assert.ok(noHeader >= 400 && noHeader < 500);
    assert.equal((await call('POST', `/api/jobs/${id}/recommendations/edit`, { body: 'not json' })).status, 400);
    assert.equal((await call('POST', `/api/jobs/${id}/recommendations/edit`, { body: '[1,2]' })).status, 400);
    const r = await call('POST', `/api/jobs/${id}/recommendations/edit`, { body: { edits: { 'made-up-id': { hidden: true } } } });
    assert.equal(r.status, 200); assert.equal(store.get('me', id).recEdits && Object.keys(store.get('me', id).recEdits).length, 0);
  });
  it('saves edits and names; the effective report, the reports, the proposal and the sales text all use them and mark them', async () => {
    const list = JSON.parse((await call('GET', `/api/jobs/${id}/recommendations/edit`)).body);
    const target = list.items[0]; const hide = list.items[1]; const svc = list.services.find((s) => s.inThisAudit);
    const post = await call('POST', `/api/jobs/${id}/recommendations/edit`, { body: { edits: { [target.id]: { action: 'Rewrite the homepage headline so it names the town.', priority: 'low' }, [hide.id]: { hidden: true } }, services: { [svc.original]: { name: 'Acme Growth Retainer', pitch: 'Monthly help from our team.' } } } });
    assert.equal(post.status, 200);
    const v = JSON.parse(post.body);
    assert.equal(v.items.find((x) => x.id === target.id).edit.priority, 'low'); assert.equal(v.items.find((x) => x.id === hide.id).edit.hidden, true);
    assert.equal(v.services.find((s) => s.original === svc.original).name, 'Acme Growth Retainer');

    const j = store.get('me', id); const eff = store.effective('me', j);
    assert.notEqual(eff, j.report); assert.ok(!all(eff.recommendations).some((x) => x.id === hide.id));
    assert.equal(all(eff.recommendations).find((x) => x.id === target.id).action, 'Rewrite the homepage headline so it names the town.');
    assert.ok(eff.recommendations.services.some((s) => s.service === 'Acme Growth Retainer'));
    assert.deepEqual(eff.categories, j.report.categories, 'what was observed is untouched');
    assert.equal(j.report.recommendations.sections[target.section].items.find((x) => x.id === target.id).action, target.action, 'the stored audit keeps the original');
    assert.ok(eff.recommendations.prefs.edited.includes(target.id) && eff.recommendations.prefs.hidden.includes(hide.id));

    // the main screen, the reports, the proposal and the sales text
    const shown = JSON.parse((await call('GET', `/api/jobs/${id}`)).body).report;
    assert.ok(all(shown.recommendations).find((x) => x.id === target.id).edited);
    const html = (await call('GET', `/api/jobs/${id}/reports/all.html`)).body;
    assert.ok(html.includes('Rewrite the homepage headline so it names the town.')); assert.ok(html.includes('Edited by you')); assert.ok(html.includes('original wording'));
    const prop = JSON.parse((await call('GET', `/api/jobs/${id}/proposal`)).body);
    assert.ok(prop.proposal.services.some((s) => s.name === 'Acme Growth Retainer'), 'the proposal offers the service under the name you chose');
    const sales = (await call('GET', `/api/jobs/${id}/sales-content.txt`)); if (sales.status === 200) assert.ok(sales.body.length > 100);
  });
  it('a reworded title is shown, not just stored: the card heading and the reports name the new title and keep the old one', async () => {
    const list = JSON.parse((await call('GET', `/api/jobs/${id}/recommendations/edit`)).body);
    const keep = Object.fromEntries(list.items.filter((x) => x.edit.title || x.edit.action || x.edit.priority || x.edit.hidden).map((x) => [x.id, Object.fromEntries(Object.entries(x.edit).filter(([, v]) => v))]));
    const target = list.items.find((x) => !keep[x.id] && x.title);
    const post = await call('POST', `/api/jobs/${id}/recommendations/edit`, { body: { edits: { ...keep, [target.id]: { title: 'Our own headline for this finding' } } } });
    assert.equal(post.status, 200);
    const shown = JSON.parse((await call('GET', `/api/jobs/${id}`)).body).report;
    const x = all(shown.recommendations).find((y) => y.id === target.id);
    assert.equal(x.title, 'Our own headline for this finding'); assert.equal(x.original.title, target.title); assert.equal(x.edited, true);
    const html = (await call('GET', `/api/jobs/${id}/reports/all.html`)).body;
    assert.ok(html.includes('new title: “Our own headline for this finding”'), 'the report says what the title is now');
    assert.ok(html.includes('original title') || html.includes(target.title.slice(0, 30)), 'and keeps the old one');
    const ui = (await import('node:fs')).readFileSync(new URL('../../studio/audit.js', import.meta.url), 'utf8');
    assert.ok(/x\.edited && x\.original && x\.original\.title \? h\('p', \{ class: 'rec-h' \}, x\.title\)/.test(ui), 'the card shows the edited title above the action');
  });
  it('service names belong to the person, not to one audit, and never leak to someone else', async () => {
    const mine = store.servicePrefsGet('me'); assert.ok(Object.values(mine).some((p) => p.name === 'Acme Growth Retainer'));
    assert.deepEqual(store.servicePrefsGet('other'), {});
    const second = store.submit('me', 'http://127.0.0.1:9/').id;
    for (let i = 0; i < 300 && store.get('me', second).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
    const eff = store.effective('me', store.get('me', second));
    assert.ok(eff.recommendations.services.some((s) => s.service === 'Acme Growth Retainer'), 'a later audit of mine uses my names');
    assert.equal(store.effective('other', store.get('me', second)).recommendations.services.some((s) => s.service === 'Acme Growth Retainer'), false);
  });
  it('resetting brings back the rules’ own wording everywhere', async () => {
    assert.equal((await call('POST', `/api/jobs/${id}/recommendations/edit`, { body: { edits: {}, services: {} } })).status, 200);
    const j = store.get('me', id); assert.equal(store.effective('me', j), j.report);
    const html = (await call('GET', `/api/jobs/${id}/reports/all.html`)).body; assert.ok(!html.includes('Edited by you'));
  });
  it('survives a restart: edits and names are read back from disk', async () => {
    const list = JSON.parse((await call('GET', `/api/jobs/${id}/recommendations/edit`)).body);
    await call('POST', `/api/jobs/${id}/recommendations/edit`, { body: { edits: { [list.items[0].id]: { hidden: true } }, services: { [list.services[0].original]: { name: 'Kept After Restart' } } } });
    const again = createJobStore({ dir, run: async () => structuredClone(report), now: () => NOW });
    assert.ok(again.get('me', id).recEdits[list.items[0].id].hidden);
    assert.equal(again.servicePrefsGet('me')[list.services[0].original].name, 'Kept After Restart');
  });
});
