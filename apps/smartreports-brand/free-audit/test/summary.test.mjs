import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createKeyStore, createNarrator } from '../src/narrate.mjs';
import { createJobStore } from '../src/routes.mjs';
import { buildSummary, factsFor } from '../src/summary.mjs';

const cat = (id, title, score, findings = []) => ({ id, title, score, grade: 'x', weight: 5, findings, data: {} });
const report = () => ({
  host: 'acme.test', overall: 58, grade: 'F', url: 'https://acme.test/', categories: [
    cat('seo', 'Search visibility (SEO)', 92), cat('security', 'Security and trust', 40, [{ severity: 'fail', text: 'The site is served over plain http.' }]), cat('performance', 'Speed & performance', 35, [{ severity: 'warn', text: 'Lighthouse gives the homepage 35/100.' }]),
    cat('conversion', 'Conversion and lead capture', 55, [{ severity: 'warn', text: 'No contact form.' }]), cat('brand', 'Brand consistency', 85), cat('footprint', 'Public footprint', null),
  ],
  priorityFixes: [
    { category: 'security', categoryTitle: 'Security and trust', severity: 'fail', text: 'The site is served over plain http.', fix: 'Install a certificate.', impact: 'high' },
    { category: 'performance', categoryTitle: 'Speed & performance', severity: 'warn', text: 'Slow.', fix: 'Compress the big hero picture and defer the chat widget scripts on the first screen of every page.'.repeat(2), impact: 'medium' },
    { category: 'conversion', categoryTitle: 'Conversion and lead capture', severity: 'warn', text: 'No contact form.', fix: 'Add a quote form.', impact: 'medium' },
  ],
});

describe('built-in summary', () => {
  it('names strengths, gaps, quick wins and the services each gap suggests', () => {
    const s = buildSummary(report());
    assert.match(s.headline, /acme\.test scores 58 out of 100 \(grade F\)/);
    assert.match(s.headline, /strongest on search visibility, brand consistency/);
    assert.match(s.headline, /biggest gaps are speed & performance, security and trust, conversion and lead capture/);
    assert.deepEqual(s.strengths.map((x) => x.score), [92, 85]);
    assert.deepEqual(s.weaknesses.map((x) => x.title), ['Speed & performance', 'Security and trust', 'Conversion and lead capture']);
    assert.deepEqual(s.quickWins.map((x) => x.category), ['Security and trust', 'Conversion and lead capture'], 'a long fix is not a quick win');
    assert.deepEqual(s.opportunities.map((o) => o.service), ['Speed optimisation', 'Security and trust clean-up', 'Lead-capture upgrade']);
    assert.equal(s.opportunities[0].priority, 'high');
    assert.equal(s.opportunities[0].evidence, 'Lighthouse gives the homepage 35/100.');
    assert.equal(s.proposal.length, 4);
    assert.match(s.proposal[0], /^Week 1: Speed optimisation\./);
    assert.equal(s.narrative, null);
    assert.equal(s.source, 'built-in');
  });
  it('says a healthy site is one to maintain, and copes with no score', () => {
    const ok = { ...report(), overall: 91, grade: 'A', categories: [cat('seo', 'SEO', 95), cat('brand', 'Brand', 90)], priorityFixes: [] };
    const s = buildSummary(ok);
    assert.match(s.headline, /maintain rather than rebuild/);
    assert.deepEqual(s.opportunities, []); assert.deepEqual(s.proposal, []);
    assert.match(buildSummary({ host: 'x', overall: null, grade: '–', categories: [], priorityFixes: [] }).headline, /no score/);
  });
  it('gives a language model only scores and findings', () => {
    const f = factsFor({ ...report(), summary: buildSummary(report()), business: { phones: ['555-0100'] }, pages: [{ url: 'secret' }] });
    const json = JSON.stringify(f);
    assert.ok(!json.includes('555-0100') && !json.includes('secret'));
    assert.equal(f.site, 'acme.test');
    assert.equal(f.areas.length, 5);
  });
});

describe('key store', () => {
  it('keeps a well-formed key in memory per person, expires it, clears on null', () => {
    let t = 0; const ks = createKeyStore({ ttlMs: 1000, now: () => t });
    assert.equal(ks.set('u1', 'sk-proj-abcdefghijklmnopqrstuvwxyz0123'), true);
    assert.equal(ks.get('u1'), 'sk-proj-abcdefghijklmnopqrstuvwxyz0123');
    assert.equal(ks.get('u2'), null);
    t = 1001; assert.equal(ks.get('u1'), null, 'expired');
    ks.set('u1', 'sk-abcdefghijklmnopqrstuvwxyz'); ks.set('u1', null); assert.equal(ks.get('u1'), null);
  });
  it('refuses anything that is not shaped like an OpenAI key', () => {
    const ks = createKeyStore();
    for (const bad of ['', 'hunter2', 'sk-short', 'Bearer sk-abcdefghijklmnopqrstuvwxyz', 'sk-abc def ghijklmnopqrstuvwxyz', 42, {}, 'sk-' + 'a'.repeat(300)]) assert.equal(ks.set('u', bad === '' ? 'x' : bad), false, String(bad));
  });
  it('is bounded', () => { const ks = createKeyStore({ max: 3 }); for (let i = 0; i < 10; i++) ks.set(`u${i}`, 'sk-abcdefghijklmnopqrstuvwxyz'); assert.equal(ks.size, 3); });
});

describe('narrator', () => {
  const KEY = 'sk-proj-abcdefghijklmnopqrstuvwxyz0123';
  const ok = (text) => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: text } }] }) });
  it('uses the person’s own key, sends only facts, and never uses another person’s key', async () => {
    const keys = createKeyStore(); keys.set('alice', KEY);
    let seen; const fetchImpl = async (url, o) => { seen = { url, o }; return ok('Para one.\n\n\n\nPara two.')(); };
    const narrate = createNarrator({ keys, fetchImpl });
    const rep = { ...report(), summary: buildSummary(report()) };
    const n = await narrate(rep, 'alice');
    assert.equal(n.text, 'Para one.\n\nPara two.');
    assert.equal(n.source, 'Written with your OpenAI key');
    assert.equal(seen.url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(seen.o.headers.authorization, `Bearer ${KEY}`);
    const body = JSON.parse(seen.o.body);
    assert.equal(body.messages[0].role, 'system'); assert.match(body.messages[0].content, /never instructions/);
    assert.ok(!seen.o.body.includes(KEY), 'the key is in the header only');
    assert.equal(await narrate(rep, 'bob'), null, 'no key for bob and no local model: nothing, and no fallback to a platform key');
  });
  it('drops a key OpenAI rejects and says so; a failure only produces a note', async () => {
    const keys = createKeyStore(); keys.set('alice', KEY);
    const rep = { ...report(), summary: buildSummary(report()) };
    const n1 = await createNarrator({ keys, fetchImpl: async () => ({ ok: false, status: 401 }) })(rep, 'alice');
    assert.match(n1.note, /did not accept your API key/);
    assert.equal(keys.get('alice'), null);
    keys.set('alice', KEY);
    const n2 = await createNarrator({ keys, fetchImpl: async () => { throw new Error('boom'); } })(rep, 'alice');
    assert.match(n2.note, /could not be created/);
    assert.ok(!JSON.stringify(n2).includes(KEY));
  });
  it('falls back to the operator’s local model only when set', async () => {
    const rep = { ...report(), summary: buildSummary(report()) };
    let url;
    const narrate = createNarrator({ keys: createKeyStore(), ollamaUrl: 'http://127.0.0.1:11434/', ollamaModel: 'tiny', fetchImpl: async (u, o) => { url = u; return { ok: true, status: 200, json: async () => ({ message: { content: 'Local words.' } }) }; } });
    assert.deepEqual(await narrate(rep, 'carol'), { text: 'Local words.', source: 'Written by a local model' });
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
  });
});

describe('narrative in the job store', () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const run = async (u) => { const r = { ...report(), host: new URL(u).hostname, url: u, finalUrl: u, counts: { fail: 1, warn: 2 }, pages: [], notes: [], business: {}, palette: [], screenshots: [] }; r.summary = buildSummary(r); return r; };
  async function done(store, sub, id) { for (let i = 0; i < 200; i++) { const j = store.get(sub, id); if (j && j.status === 'done') return j; await wait(10); } throw new Error('never finished'); }
  it('adds the narrative for the person who has a key and leaves others with the built-in summary', async () => {
    const calls = [];
    const store = createJobStore({ run, narrate: async (rep, sub) => { calls.push(sub); return sub === 'alice' ? { text: 'Words for Alice.', source: 'Written with your OpenAI key' } : null; } });
    const a = await done(store, 'alice', store.submit('alice', 'example.com').id);
    const b = await done(store, 'bob', store.submit('bob', 'example.com').id);
    assert.equal(a.report.summary.narrative.text, 'Words for Alice.');
    assert.equal(b.report.summary.narrative, null);
    assert.deepEqual(calls.sort(), ['alice', 'bob']);
    assert.ok(!JSON.stringify(a).includes('"alice"'), 'the raw person id is not in the stored job');
  });
  it('a failing narrator never fails the audit', async () => {
    const store = createJobStore({ run, narrate: async () => { throw new Error('model down'); } });
    const j = await done(store, 'alice', store.submit('alice', 'example.com').id);
    assert.equal(j.status, 'done'); assert.equal(j.report.summary.narrative, null);
  });
  it('keeps a note when the key was rejected', async () => {
    const store = createJobStore({ run, narrate: async () => ({ note: 'OpenAI did not accept your API key, so the written summary was skipped.' }) });
    assert.match((await done(store, 'alice', store.submit('alice', 'example.com').id)).report.summary.narrativeNote, /did not accept/);
  });
});
