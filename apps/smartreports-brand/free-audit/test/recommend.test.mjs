import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { createKeyStore, createNarrator, unsupported, validateAi } from '../src/narrate.mjs';
import { buildRecommendations, priorityOf, SECTIONS } from '../src/recommend.mjs';
import { createJobStore } from '../src/routes.mjs';
import { factsFor } from '../src/summary.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const fd = (severity, text, fix, weight = 1, source = 'https://a.test/') => ({ severity, text, fix, weight, source, collectedAt: '2026-06-01T12:00:00.000Z' });
const cat = (id, title, findings, over = {}) => ({ id, title, score: over.score ?? 50, weight: over.weight ?? 10, findings, data: over.data || {} });
const bare = (categories, over = {}) => ({ host: 'a.test', url: 'https://a.test/', finalUrl: 'https://a.test/', startedAt: '2026-06-01T12:00:00.000Z', overall: 60, grade: 'D', categories, priorityFixes: [], ...over });
const items = (r) => Object.values(r.sections).flatMap((s) => s.items);

describe('priority from impact and effort', () => {
  it('does high-impact, low-effort work first and low-impact, high-effort work last', () => {
    assert.equal(priorityOf('high', 'low'), 'high'); assert.equal(priorityOf('high', 'medium'), 'high'); assert.equal(priorityOf('high', 'high'), 'medium');
    assert.equal(priorityOf('medium', 'low'), 'high'); assert.equal(priorityOf('medium', 'medium'), 'medium'); assert.equal(priorityOf('medium', 'high'), 'low');
    assert.equal(priorityOf('low', 'low'), 'medium'); assert.equal(priorityOf('low', 'medium'), 'low'); assert.equal(priorityOf('low', 'high'), 'low');
  });
});

describe('recommendations from an audit', () => {
  let s; let port; let report;
  before(async () => { ({ server: s, port } = await listen(goodSite)); report = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes }); });
  after(() => s.close());
  it('covers every section type and gives each recommendation evidence, impact, effort, priority and a service', () => {
    const r = report.recommendations;
    assert.equal(r.method, 'rules');
    assert.deepEqual(Object.keys(r.sections), SECTIONS.map(([k]) => k));
    const all = items(r);
    assert.ok(all.length >= 10, `only ${all.length}`);
    assert.equal(new Set(all.map((x) => x.id)).size, all.length, 'ids are unique');
    for (const x of all) {
      assert.ok(x.action && x.title && x.service && x.area);
      assert.ok(['high', 'medium', 'low'].includes(x.impact) && ['high', 'medium', 'low'].includes(x.effort) && x.priority === priorityOf(x.impact, x.effort));
      assert.ok(x.evidence.length >= 1 && x.evidence.every((e) => e.text && e.source && e.collectedAt), `${x.id} has incomplete evidence`);
    }
    assert.deepEqual([...r.ids].sort(), all.map((x) => x.id).sort());
    assert.ok(['website', 'seo', 'video', 'email'].every((k) => r.sections[k].items.length > 0), 'website, seo, video and email each have something to say about this site');
  });
  it('is deterministic: the same audit gives the same recommendations', () => {
    assert.deepEqual(buildRecommendations(report), report.recommendations);
  });
  it('shows strengths and weaknesses with the finding behind each, and ranks services', () => {
    const r = report.recommendations;
    assert.ok(r.strengths.length && r.weaknesses.length);
    for (const x of [...r.strengths, ...r.weaknesses]) assert.ok(x.evidence.length === 1 && x.evidence[0].source);
    assert.ok(r.strengths.every((x) => x.score >= 80) && r.weaknesses.every((x) => x.score < 70));
    const order = { high: 3, medium: 2, low: 1 };
    for (let i = 1; i < r.services.length; i++) assert.ok(order[r.services[i - 1].priority] >= order[r.services[i].priority]);
    assert.ok(r.services.every((x) => x.recommendationIds.every((id) => r.ids.includes(id))));
  });
  it('lays out a 90-day plan from real recommendations, each used once, with a way to measure it', () => {
    const r = report.recommendations;
    const all = [...r.plan90.days1to30, ...r.plan90.days31to60, ...r.plan90.days61to90];
    const linked = all.filter((t) => t.recommendationId);
    assert.ok(linked.length >= 5);
    assert.equal(new Set(linked.map((t) => t.recommendationId)).size, linked.length);
    for (const t of linked) assert.ok(r.ids.includes(t.recommendationId));
    for (const t of all) assert.ok(t.task && t.indicator && !/\d{2,}%/.test(t.indicator), 'a measure is named, never a made-up target');
    assert.ok(r.plan90.days1to30.some((t) => /Re-run the audit/.test(t.task)) && r.plan90.days61to90.some((t) => /compare it with the first one/.test(t.task)));
    assert.ok(r.plan90.days1to30.filter((t) => t.recommendationId).every((t) => t.priority === 'high' && t.effort !== 'high'));
  });
  it('carries no recommendation about something the audit found fine', () => {
    const text = items(report.recommendations).map((x) => x.evidence.map((e) => e.text).join(' ')).join('\n');
    assert.ok(!/passes every|is fine/.test(text));
    const passes = new Set(report.categories.flatMap((c) => c.findings.filter((f) => f.severity === 'pass').map((f) => f.text)));
    for (const x of items(report.recommendations).filter((y) => y.severity === 'fail' || y.severity === 'warn')) assert.ok(!passes.has(x.evidence[0].text));
  });
});

describe('how recommendations are built', () => {
  it('merges two findings that ask for the same fix, and keeps both as evidence', () => {
    const r = buildRecommendations(bare([cat('seo', 'Search', [fd('warn', 'Title missing on /a', 'Write a unique title.'), fd('warn', 'Title missing on /b', 'Write a unique title.')])]));
    assert.equal(items(r).length, 1); assert.equal(items(r)[0].evidence.length, 2);
  });
  it('files review and testimonial findings under reputation and video findings under video', () => {
    const r = buildRecommendations(bare([cat('conversion', 'Conversion', [fd('warn', 'No reviews or testimonials found on the homepage.', 'Add three reviews.')]), cat('content', 'Content', [fd('warn', 'No video anywhere on the pages checked.', 'Add a video.')])]));
    assert.equal(r.sections.reputation.items.length, 1); assert.equal(r.sections.video.items.length, 1); assert.equal(r.sections.website.items.length, 0);
  });
  it('treats a fix that is only a link as "sort out this finding"', () => {
    const r = buildRecommendations(bare([cat('accessibility', 'Accessibility', [fd('fail', 'Images need alternative text', 'See https://dequeuniversity.com/rules/axe/image-alt')])]));
    assert.match(items(r)[0].action, /^Sort out: Images need alternative text/);
  });
  it('turns video opportunities into recommendations with their own services, and skips what is not an opportunity', () => {
    const types = [{ id: 'service', label: 'Service explainer video', status: 'opportunity', evidence: '1 service is named.', recommendation: 'A short how-it-works video.' }, { id: 'product', label: 'Product demonstration video', status: 'not_applicable', evidence: 'No products.', recommendation: null }, { id: 'intro', label: 'Business introduction video', status: 'on_site', evidence: 'Found.', recommendation: null }];
    const r = buildRecommendations(bare([cat('opportunities', 'Marketing opportunities', [], { score: null, weight: 0, data: { videoTypes: types, newsletter: { url: 'x' } } })]));
    assert.deepEqual(items(r).map((x) => [x.id, x.service]), [['video-service', 'Service explainer video package']]);
    assert.equal(r.sections.email.items.length, 0, 'a newsletter exists, so no email recommendation');
    const none = buildRecommendations(bare([cat('opportunities', 'Marketing opportunities', [fd('info', 'No newsletter or email signup was found on the pages read. Suggestion: x')], { score: null, weight: 0, data: { videoTypes: [], newsletter: null } })]));
    assert.equal(items(none)[0].id, 'email-newsletter'); assert.equal(items(none)[0].service, 'Email marketing setup');
  });
  it('reports advantages and disadvantages only from a comparison that was made, and says so when there was none', () => {
    const cmp = { status: 'compared', collectedAt: '2026-06-01T12:00:00.000Z', competitors: [{ status: 'audited', url: 'https://rival.test/', name: 'Rival' }], indicators: [
      { id: 'seo', label: 'Search optimisation', position: 'behind', measuredAgainst: 1, you: { value: 60, display: '60/100' }, competitors: [{ name: 'Rival', value: 90, display: '90/100' }] },
      { id: 'brand', label: 'Branding', position: 'ahead', measuredAgainst: 1, you: { value: 70, display: '70/100' }, competitors: [{ name: 'Rival', value: 50, display: '50/100' }] },
      { id: 'video', label: 'Videos on the site', position: 'mixed', measuredAgainst: 2, you: { display: '1' }, competitors: [] }, { id: 'posts', label: 'Blog posts', position: null, measuredAgainst: 0, you: { display: 'not measured' }, competitors: [] }] };
    const r = buildRecommendations(bare([], { comparison: cmp }));
    assert.deepEqual(r.advantages.map((x) => x.measure), ['Branding']); assert.deepEqual(r.disadvantages.map((x) => x.measure), ['Search optimisation']);
    assert.match(r.disadvantages[0].text, /Behind all 1 competitor read on search optimisation: 60\/100 against Rival 90\/100/);
    const lvl = buildRecommendations(bare([], { comparison: { ...cmp, indicators: [{ id: 'seo', label: 'Lead capture', position: 'ahead', measuredAgainst: 2, you: { value: 77, display: '77/100' }, competitors: [{ name: 'A', value: 77, display: '77/100' }, { name: 'B', value: 38, display: '38/100' }] }] } }));
    assert.match(lvl.advantages[0].text, /^Ahead of 1 of the 2 competitors read on lead capture and level with the rest: 77\/100 against A 77\/100, B 38\/100\./);
    assert.equal(r.competitorNote, null);
    const none = buildRecommendations(bare([], { comparison: { status: 'none', reason: 'No nearby businesses were found.' } }));
    assert.deepEqual([none.advantages, none.disadvantages], [[], []]); assert.equal(none.competitorNote, 'No nearby businesses were found.');
    assert.match(buildRecommendations(bare([])).competitorNote, /No competitor comparison/);
  });
  it('invents nothing for an empty audit', () => {
    const r = buildRecommendations({});
    assert.equal(items(r).length, 0); assert.deepEqual([r.strengths, r.weaknesses, r.services, r.ids], [[], [], [], []]);
    assert.ok(r.plan90.days1to30.every((t) => !t.recommendationId));
  });
});

describe('checking what a model says', () => {
  const facts = { site: 'a.test', score: 62, areas: [{ area: 'Search', score: 55 }], recommendations: [{ id: 'seo-1a2b3c4d', action: 'Write a unique title for 12 pages.', evidence: 'Found at https://a.test/ on 2026-06-01' }] };
  const ids = ['seo-1a2b3c4d', 'website-99999999'];
  const good = 'This site scores 62 out of 100. Search is the weak spot at 55.';
  it('accepts a summary that uses only the audit’s numbers, and plain text', () => {
    assert.deepEqual(validateAi(JSON.stringify({ summary: good, why: { 'seo-1a2b3c4d': 'Twelve pages share a title, so search cannot tell them apart.' } }), facts, ids), { ok: true, text: good, why: { 'seo-1a2b3c4d': 'Twelve pages share a title, so search cannot tell them apart.' } });
    assert.deepEqual(validateAi('Two short paragraphs.\n\n\n\nSecond.', facts, ids), { ok: true, text: 'Two short paragraphs.\n\nSecond.' });
  });
  it('refuses numbers, prices, addresses and promises that the audit did not give', () => {
    const bad = (t) => validateAi(JSON.stringify({ summary: t }), facts, ids);
    assert.match(bad('Fixing this will lift sales by 37 percent for this site.').reason, /used the number 37/);
    assert.match(bad('A full fix would cost $2,400 for this site, so start now.').reason, /quoted a price/);
    assert.match(bad('Visit https://evil.test/offer to see how to fix this site.').reason, /address that is not in the audit/);
    assert.match(bad('Email sales@evil.test to fix the search problems found.').reason, /address that is not in the audit/);
    assert.match(bad('We guarantee results for this site if you follow the plan.').reason, /promised a result/);
    assert.match(bad('This will increase your revenue as soon as it is done.').reason, /promised a result/);
    assert.equal(validateAi(JSON.stringify({ summary: 'Pages at https://a.test/ need unique titles for search to work.' }), facts, ids).ok, true, 'an address the audit gave is fine');
  });
  it('refuses a "why" with a made-up number, drops unknown ids, and refuses output that is not in the expected form', () => {
    assert.match(validateAi(JSON.stringify({ summary: good, why: { 'seo-1a2b3c4d': 'It affects 480 visitors every day for this site.' } }), facts, ids).reason, /number 480/);
    assert.deepEqual(validateAi(JSON.stringify({ summary: good, why: { 'seo-1a2b3c4d': 'Titles help search tell pages apart.', 'made-up-id': 'This was invented by the model.' } }), facts, ids).why, { 'seo-1a2b3c4d': 'Titles help search tell pages apart.' });
    for (const raw of ['', '{"summary": ', '["a"]', '{"other": 1}', '{"summary": "short"}', '42', '{"summary": "' + good + '", "why": ["a"]}']) assert.equal(validateAi(raw, facts, ids).ok, false, raw);
    assert.equal(unsupported('This is 62 out of 100, with a 30 day plan and a 90-day plan.', JSON.stringify(facts)), null);
    assert.match(unsupported('Expect about 30 enquiries a month.', JSON.stringify(facts)), /number 30/, 'a small number about the business still needs the audit as its source');
  });
  it('is applied to the narrator: a good JSON answer gives text and reasons, a made-up claim is dropped with a note and no key in it', async () => {
    const KEY = 'sk-proj-abcdefghijklmnopqrstuvwxyz0123';
    const keys = createKeyStore(); keys.set('alice', KEY);
    const rep = await withReport();
    const real = rep.recommendations.ids[0];
    let body;
    const answer = (content) => async (u, o) => { body = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) }; };
    const n = await createNarrator({ keys, fetchImpl: answer(JSON.stringify({ summary: `This site scores ${rep.overall} out of 100 and has clear fixes to make first.`, why: { [real]: 'This is the quickest fix on the list for the site.', 'invented': 'Nothing.' } })) })(rep, 'alice');
    assert.match(n.text, /^This site scores/); assert.deepEqual(Object.keys(n.why), [real]); assert.equal(n.source, 'Written with your OpenAI key');
    assert.deepEqual(body.response_format, { type: 'json_object' });
    const sent = JSON.parse(body.messages[1].content);
    assert.ok(sent.recommendations.length > 0 && sent.recommendations.length <= 8 && sent.recommendations.every((x) => x.id && x.action && x.evidence !== undefined));
    assert.ok(body.messages[1].content.length < 9000, 'the facts stay small');
    const lie = await createNarrator({ keys, fetchImpl: answer(JSON.stringify({ summary: 'Doing this will double your revenue within 14 days, a 250 percent return.' })) })(rep, 'alice');
    assert.equal(lie.text, undefined); assert.match(lie.note, /left out because/); assert.ok(!JSON.stringify(lie).includes(KEY));
  });
  it('stops when the audit is cancelled', async () => {
    const keys = createKeyStore(); keys.set('alice', 'sk-proj-abcdefghijklmnopqrstuvwxyz0123');
    const ac = new AbortController();
    const fetchImpl = (u, o) => new Promise((_, rej) => { o.signal.addEventListener('abort', () => rej(new Error('aborted'))); setTimeout(() => ac.abort(), 5); });
    const t0 = Date.now();
    const n = await createNarrator({ keys, fetchImpl, timeoutMs: 20_000 })(await withReport(), 'alice', ac.signal);
    assert.ok(Date.now() - t0 < 3000); assert.match(n.note, /could not be created/);
  });
  it('gives the model the recommendations as facts, never the whole report', async () => {
    const f = factsFor(await withReport());
    assert.ok(f.recommendations.length > 0);
    assert.ok(!JSON.stringify(f).includes('collectedAt') && !JSON.stringify(f).includes('screenshots'));
  });
});

let cached;
async function withReport() {
  if (cached) return cached;
  const { server, port } = await listen(goodSite);
  try { cached = await runAudit(`http://127.0.0.1:${port}/`, { ...fakes }); } finally { server.close(); }
  return cached;
}

describe('written reasons in the job store', () => {
  it('keeps the model’s reasons beside the recommendations, and a refusal as a note', async () => {
    const rep = await withReport();
    const real = rep.recommendations.ids[0];
    const run = async () => structuredClone(rep);
    const wait = async (store, sub, id) => { for (let i = 0; i < 300 && store.get(sub, id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 10)); return store.get(sub, id); };
    const a = createJobStore({ run, narrate: async () => ({ text: 'Words for Alice.', why: { [real]: 'Because it is quick.' }, source: 'Written with your OpenAI key' }) });
    const ja = await wait(a, 'alice', a.submit('alice', 'example.com').id);
    assert.equal(ja.report.summary.narrative.text, 'Words for Alice.');
    assert.deepEqual(ja.report.recommendations.ai, { source: 'Written with your OpenAI key', why: { [real]: 'Because it is quick.' } });
    const b = createJobStore({ run, narrate: async () => ({ note: 'The written summary was left out because it promised a result.' }) });
    const jb = await wait(b, 'bob', b.submit('bob', 'example.com').id);
    assert.equal(jb.report.recommendations.ai, null); assert.match(jb.report.summary.narrativeNote, /left out because/);
  });
});
