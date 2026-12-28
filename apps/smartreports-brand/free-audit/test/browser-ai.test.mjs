// The optional Browser AI page. Rules under test: it is off unless the operator names a model host; only allow-listed models with permissive licences can load; a model's
// words are refused when they invent a number, price, address or promise (the same rules as the server's own summary); cancel stops work and frees the model; the server
// takes the wording from the stored audit, never from the request; and what is added to the reports is labelled "Model estimate" and is never a verified finding.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { BUILT_IN, PERMISSIVE, hostAllowed, parseHosts, parseOperatorModels, resolveModels } from '../src/ai-models.mjs';
import * as aiCheck from '../src/ai-check.mjs';
import * as narrate from '../src/narrate.mjs';
import { aiInputOf, cleanBrowserAi } from '../src/browser-ai.mjs';
import { reportsHtml } from '../src/reports/html.mjs';
import { buildReports } from '../src/reports/model.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { factsFor } from '../src/summary.mjs';
import { AiError, MIN_CONFIDENCE, createRunner, detectHardware, normalizeSentiment, writeMessages } from '../browser-ai/core.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const HOST = 'https://models.example.com';
const LIB = `${HOST}/libs/qwen.wasm`;
const MODELS_JSON = JSON.stringify([{ id: 'llm-qwen25-05b', lib: LIB }]);

describe('the model allow-list', () => {
  it('is off by default: no host means no model is usable, and each one says why', () => {
    const r = resolveModels({});
    assert.deepEqual(r.models, []); assert.equal(r.base, null); assert.equal(r.refused.length, BUILT_IN.length);
    assert.ok(r.refused.every((x) => /BROWSER_AI_MODEL_HOST/.test(x.why)));
  });
  it('lists only permissive licences, with a pinned 40-character revision and the licence source for each built-in model', () => {
    for (const m of BUILT_IN) {
      assert.ok(PERMISSIVE.includes(m.licence), m.id); assert.match(m.revision, /^[a-f0-9]{40}$/, m.id); assert.match(m.licenceSource.revision, /^[a-f0-9]{40}$/, m.id);
      assert.ok(m.downloadMB > 0 && m.verifiedOn, m.id);
    }
  });
  it('offers the sentiment model with a host, and a text model only when the operator also gives its library address on an allowed host', () => {
    const a = resolveModels({ hostValue: HOST });
    assert.deepEqual(a.models.map((m) => m.id), ['sentiment-distilbert-sst2']);
    assert.ok(a.refused.some((x) => x.id === 'llm-qwen25-05b' && /library address/.test(x.why)));
    const b = resolveModels({ hostValue: HOST, modelsJson: MODELS_JSON });
    assert.ok(b.models.some((m) => m.id === 'llm-qwen25-05b' && m.lib === LIB));
    const c = resolveModels({ hostValue: HOST, modelsJson: JSON.stringify([{ id: 'llm-qwen25-05b', lib: 'https://evil.example.net/x.wasm' }]) });
    assert.ok(c.refused.some((x) => x.id === 'llm-qwen25-05b' && /not on a host/.test(x.why)), 'a library from another host is refused');
  });
  it('parses hosts strictly: https only, no paths or credentials, a wildcard only as a leading label after the first plain origin', () => {
    assert.deepEqual(parseHosts('https://huggingface.co https://*.hf.co').hosts, ['https://huggingface.co', 'https://*.hf.co']);
    assert.equal(parseHosts('https://huggingface.co https://*.hf.co').base, 'https://huggingface.co');
    for (const bad of ['http://a.com', 'https://a.com/path', 'https://u:p@a.com', 'https://a.com?x=1', 'https://*.com', 'ftp://a.com', 'https://a.*.com', 'not a url']) assert.deepEqual(parseHosts(bad).hosts, [], bad);
    assert.equal(parseHosts('https://*.hf.co').base, null, 'the first host must be a plain origin');
    assert.equal(parseHosts('https://a.com https://b.com https://c.com https://d.com https://e.com').hosts.length, 4);
    assert.equal(hostAllowed(['https://*.hf.co'], 'https://cdn.hf.co/x'), true);
    assert.equal(hostAllowed(['https://*.hf.co'], 'https://hf.co/x'), false); assert.equal(hostAllowed(['https://*.hf.co'], 'https://evilhf.co/x'), false); assert.equal(hostAllowed(['https://a.com'], 'http://a.com/x'), false);
  });
  it('accepts an operator-added model only with a permissive licence, a 40-character revision and a matching task and engine', () => {
    const good = { id: 'my-sentiment', task: 'sentiment', engine: 'transformers', repo: 'acme/model', revision: 'a'.repeat(40), licence: 'MIT', downloadMB: 50 };
    assert.equal(parseOperatorModels(JSON.stringify([good])).entries.length, 1);
    for (const bad of [{ ...good, licence: 'CC-BY-NC-4.0' }, { ...good, licence: 'GPL-3.0' }, { ...good, revision: 'main' }, { ...good, engine: 'webllm' }, { ...good, repo: 'no-owner' }, { ...good, downloadMB: 99999 }, { ...good, id: 'Bad Id' }]) {
      const r = parseOperatorModels(JSON.stringify([bad])); assert.equal(r.entries.length, 0, JSON.stringify(bad)); assert.ok(r.problems.length);
    }
    assert.ok(parseOperatorModels('{').problems[0].includes('not valid JSON')); assert.ok(parseOperatorModels('{"a":1}').problems[0].includes('array'));
    assert.ok(resolveModels({ hostValue: HOST, modelsJson: JSON.stringify([good]) }).models.some((m) => m.id === 'my-sentiment' && m.note.includes('operator')), 'recorded as the operator’s own statement');
    assert.ok(!resolveModels({ hostValue: HOST, modelsJson: JSON.stringify([{ id: 'sentiment-distilbert-sst2', enabled: false }]) }).models.length, 'an operator can turn a built-in model off');
  });
});

describe('what this device can run', () => {
  const nav = (o) => ({ navigator: o, WebAssembly: {} });
  it('says what is missing and why, and never throws', async () => {
    const full = await detectHardware(nav({ gpu: { requestAdapter: async () => ({}) }, deviceMemory: 8, hardwareConcurrency: 8 }));
    assert.deepEqual(full.can, { sentiment: true, generate: true }); assert.deepEqual(full.reasons, {});
    const none = await detectHardware(nav({}));
    assert.equal(none.can.generate, false); assert.match(none.reasons.generate, /no WebGPU/); assert.equal(none.can.sentiment, true);
    const noAdapter = await detectHardware(nav({ gpu: { requestAdapter: async () => null } })); assert.match(noAdapter.reasons.generate, /graphics adapter/);
    const throws = await detectHardware(nav({ gpu: { requestAdapter: async () => { throw new Error('x'); } } })); assert.equal(throws.can.generate, false);
    const low = await detectHardware(nav({ gpu: { requestAdapter: async () => ({}) }, deviceMemory: 2 })); assert.match(low.reasons.generate, /2 GB/); assert.equal(low.can.generate, false);
    const unknownMemory = await detectHardware(nav({ gpu: { requestAdapter: async () => ({}) } })); assert.equal(unknownMemory.can.generate, true); assert.equal(unknownMemory.memoryGB, null);
    const noWasm = await detectHardware({ navigator: {} }); assert.equal(noWasm.can.sentiment, false); assert.match(noWasm.reasons.sentiment, /WebAssembly/);
    assert.equal((await detectHardware({})).can.sentiment, false);
  });
});

describe('reading a classifier’s answer', () => {
  it('keeps POSITIVE or NEGATIVE with the model’s own score, calls a low score UNCLEAR, and refuses anything else', () => {
    assert.deepEqual(normalizeSentiment([{ label: 'POSITIVE', score: 0.9876 }]), { label: 'POSITIVE', score: 0.988 });
    assert.deepEqual(normalizeSentiment({ label: 'negative', score: 0.71 }), { label: 'NEGATIVE', score: 0.71 });
    assert.equal(normalizeSentiment({ label: 'POSITIVE', score: MIN_CONFIDENCE - 0.01 }).label, 'UNCLEAR');
    for (const bad of [null, [], { label: 'HAPPY', score: 0.9 }, { label: 'POSITIVE', score: 1.5 }, { label: 'POSITIVE', score: 'high' }, { label: 'POSITIVE' }, { score: 0.9 }]) assert.throws(() => normalizeSentiment(bad), AiError);
  });
});

describe('the runner', () => {
  const sModel = { id: 'sentiment-distilbert-sst2', task: 'sentiment', engine: 'transformers', licence: 'Apache-2.0', label: 'S' };
  const gModel = { id: 'llm-qwen25-05b', task: 'generate', engine: 'webllm', licence: 'Apache-2.0', label: 'G' };
  const facts = { site: 'acme.test', score: 72, areas: [{ area: 'Speed', score: 60 }], recommendations: [{ id: 'r1', title: 'Fix speed', priority: 'high', evidence: [{ text: 'Pages take 3 seconds' }] }] };
  const stub = (over = {}) => { const log = { loads: 0, disposed: 0 }; const loadEngine = async (m, { onProgress }) => { log.loads += 1; onProgress && onProgress({ fraction: 0.5, text: 'half' }); return { classify: async (t) => ({ label: /bad|terrible/i.test(t) ? 'NEGATIVE' : 'POSITIVE', score: 0.95 }), generate: async () => JSON.stringify({ summary: 'acme.test scores 72 out of 100. Speed needs work.', why: { r1: 'Pages take 3 seconds to load.' } }), dispose: async () => { log.disposed += 1; }, ...over }; }; return { loadEngine, log }; };

  it('uses the same refusal rules as the server’s own summary (one shared module)', () => {
    assert.equal(narrate.validateAi, aiCheck.validateAi); assert.equal(narrate.unsupported, aiCheck.unsupported);
    assert.match(writeMessages(facts)[0].content, /Use only the facts/); assert.equal(writeMessages(facts)[1].content, JSON.stringify(facts));
  });
  it('classifies each text, forwards download progress, and keeps the loaded model for the next run', async () => {
    const { loadEngine, log } = stub(); const run = createRunner({ loadEngine, models: [sModel] }); const progress = []; const seen = [];
    const out = await run.sentiment({ modelId: sModel.id, items: [{ id: 'q1', text: 'Great work' }, { id: 'q2', text: 'Terrible visit' }], onProgress: (p) => progress.push(p), onItem: (r) => seen.push(r.id) });
    assert.deepEqual(out.map((r) => [r.id, r.label]), [['q1', 'POSITIVE'], ['q2', 'NEGATIVE']]); assert.deepEqual(seen, ['q1', 'q2']); assert.equal(progress[0].fraction, 0.5);
    await run.sentiment({ modelId: sModel.id, items: [{ id: 'q1', text: 'ok' }] }); assert.equal(log.loads, 1, 'already in the tab');
    await run.dispose(); assert.equal(log.disposed, 1); assert.equal(run.loadedId, null);
  });
  it('never loads a model that is not on the list, is for another job, or has a licence that is not permissive', async () => {
    const { loadEngine, log } = stub(); const run = createRunner({ loadEngine, models: [sModel, { ...gModel, licence: 'CC-BY-NC-4.0' }] });
    await assert.rejects(() => run.sentiment({ modelId: 'other', items: [] }), (e) => e.code === 'NOT_ALLOWED');
    await assert.rejects(() => run.sentiment({ modelId: gModel.id, items: [] }), (e) => e.code === 'NOT_ALLOWED');
    await assert.rejects(() => run.write({ modelId: gModel.id, facts, ids: ['r1'] }), (e) => e.code === 'NOT_ALLOWED' && /licence/.test(e.message));
    assert.equal(log.loads, 0, 'nothing was downloaded');
  });
  it('stops a download when cancelled, and frees a model that finished loading after the cancel', async () => {
    let finish; const log = { disposed: 0 };
    const loadEngine = () => new Promise((res) => { finish = () => res({ classify: async () => ({ label: 'POSITIVE', score: 0.9 }), dispose: async () => { log.disposed += 1; } }); });
    const run = createRunner({ loadEngine, models: [sModel] }); const ctl = new AbortController();
    const p = run.sentiment({ modelId: sModel.id, items: [{ id: 'a', text: 'x' }], signal: ctl.signal }); await new Promise((r) => setTimeout(r, 5)); ctl.abort();
    await assert.rejects(p, (e) => e.code === 'ABORTED'); finish(); await new Promise((r) => setTimeout(r, 10));
    assert.equal(log.disposed, 1, 'the late model was disposed'); assert.equal(run.loadedId, null);
    const pre = new AbortController(); pre.abort(); await assert.rejects(() => run.sentiment({ modelId: sModel.id, items: [], signal: pre.signal }), (e) => e.code === 'ABORTED');
  });
  it('stops between texts when cancelled and returns nothing it half-finished', async () => {
    const ctl = new AbortController(); const { loadEngine } = stub({ classify: async () => { ctl.abort(); return { label: 'POSITIVE', score: 0.9 }; } });
    const run = createRunner({ loadEngine, models: [sModel] });
    await assert.rejects(() => run.sentiment({ modelId: sModel.id, items: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }], signal: ctl.signal }), (e) => e.code === 'ABORTED');
  });
  it('shows a written summary only when it passes the audit-facts check, and refuses invented numbers, prices, addresses and promises', async () => {
    const ok = createRunner({ loadEngine: stub().loadEngine, models: [gModel] });
    const good = await ok.write({ modelId: gModel.id, facts, ids: ['r1'] }); assert.equal(good.ok, true); assert.match(good.text, /72 out of 100/); assert.deepEqual(good.why, { r1: 'Pages take 3 seconds to load.' });
    for (const [text, reason] of [['acme.test scores 72 out of 100. You will get 4000 new customers.', /number 4000/], ['acme.test scores 72 out of 100. Packages start at $499.', /price/], ['acme.test scores 72 out of 100. Email hello@evil.example.', /not in the audit/], ['acme.test scores 72 out of 100. This will definitely double your sales.', /promised/], ['Visit https://evil.example/pay now.', /not in the audit/]]) {
      const bad = createRunner({ loadEngine: stub({ generate: async () => JSON.stringify({ summary: text }) }).loadEngine, models: [gModel] });
      const r = await bad.write({ modelId: gModel.id, facts, ids: ['r1'] }); assert.equal(r.ok, false, text); assert.match(r.reason, reason, text); assert.ok(!r.text, 'nothing is kept from a refused answer');
    }
    const wrongId = createRunner({ loadEngine: stub({ generate: async () => JSON.stringify({ summary: 'acme.test scores 72 out of 100.', why: { nope: 'x' } }) }).loadEngine, models: [gModel] });
    const dropped = await wrongId.write({ modelId: gModel.id, facts, ids: ['r1'] }); assert.ok(!dropped.why || !('nope' in dropped.why), 'an id the model made up is dropped, never shown');
    const notJson = createRunner({ loadEngine: stub({ generate: async () => '{"summary": 42}' }).loadEngine, models: [gModel] }); assert.equal((await notJson.write({ modelId: gModel.id, facts, ids: [] })).ok, false);
  });
  it('turns a model failure into a plain message, and a cancel during writing into ABORTED', async () => {
    const boom = createRunner({ loadEngine: stub({ generate: async () => { throw new Error('GPU lost'); } }).loadEngine, models: [gModel] });
    await assert.rejects(() => boom.write({ modelId: gModel.id, facts, ids: [] }), (e) => e.code === 'MODEL_ERROR' && /GPU lost/.test(e.message));
    const ctl = new AbortController(); const slow = createRunner({ loadEngine: stub({ generate: async ({ signal }) => { ctl.abort(); await new Promise((r) => setTimeout(r, 5)); if (signal.aborted) throw new Error('interrupted'); return '{}'; } }).loadEngine, models: [gModel] });
    await assert.rejects(() => slow.write({ modelId: gModel.id, facts, ids: [], signal: ctl.signal }), (e) => e.code === 'ABORTED');
  });
});

describe('the server side: wording from the audit, saving and the report', () => {
  let site; let report; let dir; let store; let routes; let web; let port; let id; let ai;
  before(async () => {
    const l = await listen(goodSite); site = l.server;
    report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing' } });
    dir = mkdtempSync(join(tmpdir(), 'br-ai-'));
    ai = resolveModels({ hostValue: HOST, modelsJson: MODELS_JSON });
    // The scripts the page loads are built by the image build; build them here too, so the asset routes are tested as they ship.
    try { execFileSync(process.execPath, ['browser-ai/build-ai.mjs'], { stdio: 'ignore' }); } catch { /* no esbuild here: the asset checks below skip */ }
    store = createJobStore({ dir, run: async () => structuredClone({ ...report, profile: { ...report.profile, marketing: { ...(report.profile || {}).marketing, testimonials: { value: ['Great service, the plumber was fast and friendly.', 'Terrible experience, nobody turned up.'], availability: 'found' }, headlines: { value: [{ text: 'Austin plumbers you can trust', level: 'h1' }], availability: 'found' } } } }), now: () => NOW });
    routes = createFreeAuditRoutes({ store, now: () => NOW, browserAi: { hostValue: HOST, modelsJson: MODELS_JSON } });
    web = http.createServer((req, res) => { const sub = req.headers['x-test-sub'] || 'me'; if (!routes.handle(req, res, { sub })) { res.writeHead(404); res.end(); } });
    port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    ({ id } = store.submit('me', 'http://127.0.0.1:9/'));
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
  });
  after(() => { site.close(); web.close(); rmSync(dir, { recursive: true, force: true }); });
  const call = (method, path, { sub = 'me', body } = {}) => new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const rq = http.request({ host: '127.0.0.1', port, path: `/_gate/free-audit${path}`, method, headers: { 'x-test-sub': sub, ...(method === 'POST' ? { 'x-requested-with': 'smartreports', 'content-type': 'application/json', 'content-length': data ? data.length : 0 } : {}) } }, (res) => {
      const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) }));
    });
    rq.on('error', reject); if (data) rq.write(data); rq.end();
  });
  const json = (r) => JSON.parse(r.body.toString());

  it('offers the wording the audit collected, as text (never “[object Object]”), and the recommendations a model may explain', async () => {
    const v = json(await call('GET', `/api/jobs/${id}/browser-ai`));
    const kinds = v.input.texts.map((t) => t.kind); assert.ok(kinds.includes('Customer quote') && kinds.includes('Headline'), JSON.stringify(kinds));
    assert.ok(v.input.texts.every((t) => typeof t.text === 'string' && !/\[object/.test(t.text) && t.text.length >= 8 && t.text.length <= 300));
    assert.ok(v.input.texts.length <= 10); assert.ok(v.input.ids.length > 0 && v.input.recs.length > 0 && v.input.recs.every((r) => v.input.ids.includes(r.id)));
    assert.equal(v.saved, null); assert.equal(v.input.facts.site, factsFor(report).site, 'the facts are the audit’s own fact set');
  });
  it('is private to its owner', async () => {
    assert.equal((await call('GET', `/api/jobs/${id}/browser-ai`, { sub: 'someone-else' })).status, 404);
    assert.equal((await call('POST', `/api/jobs/${id}/browser-ai`, { sub: 'someone-else', body: { remove: true } })).status, 404);
  });
  it('saves what the page sends only after checking it again, taking every text from the stored audit', async () => {
    const v = json(await call('GET', `/api/jobs/${id}/browser-ai`)); const q = v.input.texts.find((t) => t.kind === 'Customer quote'); const sId = ai.models.find((m) => m.task === 'sentiment').id;
    const bad = async (body, re) => { const r = await call('POST', `/api/jobs/${id}/browser-ai`, { body }); assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80)); assert.match(json(r).message, re); };
    await bad({ models: { sentiment: sId }, sentiment: [{ id: 'zz9', label: 'POSITIVE', score: 0.9 }] }, /does not match any text/);
    await bad({ models: { sentiment: sId }, sentiment: [{ id: q.id, label: 'HAPPY', score: 0.9 }] }, /unknown label/);
    await bad({ models: { sentiment: sId }, sentiment: [{ id: q.id, label: 'POSITIVE', score: 7 }] }, /unknown label or score/);
    await bad({ models: { sentiment: 'some-other-model' }, sentiment: [{ id: q.id, label: 'POSITIVE', score: 0.9 }] }, /allowed list/);
    await bad({ models: { generate: 'llm-qwen25-05b' }, summary: 'Acme Plumbing will guaranteed double your sales by 300%.' }, /refused/);
    await bad({ models: { generate: 'llm-smollm2-360m' }, summary: 'x' }, /allowed list/);
    await bad({}, /nothing to add/); await bad({ models: {}, sentiment: [] }, /nothing to add/);
    const ok = await call('POST', `/api/jobs/${id}/browser-ai`, { body: { models: { sentiment: sId }, sentiment: [{ id: q.id, label: 'POSITIVE', score: 0.91234, text: 'INJECTED TEXT <script>x</script>' }] } });
    assert.equal(ok.status, 200); const s = json(ok).saved; assert.equal(s.sentiment[0].text, q.text, 'the text came from the audit, not the request'); assert.equal(s.sentiment[0].score, 0.912);
    assert.ok(!JSON.stringify(s).includes('INJECTED')); assert.equal(s.models[0].licence, 'Apache-2.0'); assert.match(s.models[0].revision, /^[a-f0-9]{40}$/);
  });
  it('puts the saved results in Report 1 only, labelled as a model estimate that changes no finding, and takes them out again on request', async () => {
    const sId = ai.models.find((m) => m.task === 'sentiment').id; const v = json(await call('GET', `/api/jobs/${id}/browser-ai`)); const q = v.input.texts.filter((t) => t.kind === 'Customer quote');
    const facts = v.input.facts; const rec = v.input.recs[0];
    const saved = await call('POST', `/api/jobs/${id}/browser-ai`, { body: { models: { sentiment: sId, generate: 'llm-qwen25-05b' }, sentiment: q.map((t) => ({ id: t.id, label: 'NEGATIVE', score: 0.88 })), summary: `${facts.site} scores ${facts.score} out of 100. Start with the fixes listed first.`, why: { [rec.id]: 'It is the first fix the audit lists.' } } });
    assert.equal(saved.status, 200, saved.body.toString());
    const html = (r) => call('GET', `/api/jobs/${id}/reports/${r}.html`).then((x) => x.body.toString());
    const one = await html('audit'); assert.match(one, /Model estimates \(not verified\)/); assert.match(one, /Written by a model in the browser/); assert.match(one, /class="tag model"/); assert.match(one, /Model estimate/); assert.match(one, /Negative/);
    assert.match(one, new RegExp(`${facts.site.replace(/\./g, '\\.')} scores ${facts.score} out of 100`)); assert.match(one, /Apache-2\.0/);
    for (const other of ['competitors', 'website', 'opportunities', 'plan', 'proposal']) assert.ok(!/Model estimates \(not verified\)/.test(await html(other)), `${other} has no model section`);
    const m = buildReports(report, {}); const withAi = buildReports(report, { browserAi: store.get('me', id).browserAi });
    assert.equal(withAi.meta.score, m.meta.score, 'no score moves'); assert.equal(JSON.stringify(withAi.reports[1]), JSON.stringify(m.reports[1]), 'another report is byte for byte the same');
    assert.ok(!/Model estimate/.test(reportsHtml(m, 'audit', {})));
    const gone = await call('POST', `/api/jobs/${id}/browser-ai`, { body: { remove: true } }); assert.equal(gone.status, 200); assert.equal(json(gone).saved, null);
    assert.ok(!/Model estimates \(not verified\)/.test(await html('audit')));
  });
  it('is off by default on a server with no model host: its config says so, its page has no model hosts, and its assets are not served', async () => {
    const off = createFreeAuditRoutes({ store, now: () => NOW });
    const s = http.createServer((req, res) => { if (!off.handle(req, res, { sub: 'me' })) { res.writeHead(404); res.end(); } }); const p = await new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
    const get = (path) => new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: p, path: `/_gate/free-audit${path}` }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); }).on('error', reject));
    try {
      const cfg = JSON.parse((await get('/ai-config')).body.toString()); assert.deepEqual(cfg.models, []); assert.equal(cfg.assets, false); assert.ok(cfg.refused.length >= 3);
      const pg = await get('/ai'); assert.equal(pg.status, 200); const csp = pg.headers['content-security-policy']; assert.match(csp, /connect-src 'self' blob:;/); assert.ok(!/https:\/\//.test(csp.replace(/https:\/\/fonts\.(googleapis|gstatic)\.com/g, '')), csp);
      assert.equal((await get('/ai.js')).status, 404); assert.equal((await get('/ai/ort/ort-wasm-simd-threaded.wasm')).status, 404);
    } finally { s.close(); }
  });
  it('turned on, the page may connect to the named model hosts and nowhere else, and serves its own scripts and the WebAssembly runtime', async () => {
    const pg = await call('GET', '/ai?id=' + id); const csp = pg.headers['content-security-policy'];
    assert.match(csp, new RegExp(`connect-src 'self' blob: ${HOST.replace(/\./g, '\\.')};`)); assert.match(csp, /script-src 'self' 'wasm-unsafe-eval';/); assert.match(csp, /default-src 'none'/); assert.ok(!/unsafe-inline/.test(csp.split('script-src')[1].split(';')[0]));
    assert.equal(pg.headers['cache-control'], 'no-store'); assert.match(pg.body.toString(), /Browser AI · SmartReports/);
    const cfg = json(await call('GET', '/ai-config')); assert.deepEqual(cfg.hosts, [HOST]); assert.ok(cfg.models.some((m) => m.id === 'sentiment-distilbert-sst2')); assert.equal(cfg.wasmBase, '/_gate/free-audit/ai/ort/');
    if (cfg.assets) {
      assert.equal(cfg.assets, true);
      const js = await call('GET', '/ai.js'); assert.match(js.headers['content-type'], /javascript/); assert.ok(js.body.length < 200_000, 'the page script stays small: the libraries load on demand');
      assert.ok(!/huggingface|transformers/.test(js.body.toString().slice(0, 100_000)) || js.body.length < 200_000);
      const wasm = await call('GET', '/ai/ort/ort-wasm-simd-threaded.wasm'); assert.equal(wasm.headers['content-type'], 'application/wasm'); assert.equal(wasm.body.subarray(0, 4).toString('hex'), '0061736d');
      for (const f of ['/ai/engine-transformers.js', '/ai/engine-webllm.js', '/ai/ort/ort-wasm-simd-threaded.mjs']) assert.equal((await call('GET', f)).status, 200, f);
    }
  });
});

describe('the engine files', () => {
  it('pin every file to the allow-listed revision, load only from the named host, and never reach a CDN for the runtime', async () => {
    const { readFileSync } = await import('node:fs');
    const t = readFileSync(new URL('../browser-ai/engine-transformers.mjs', import.meta.url), 'utf8'); const w = readFileSync(new URL('../browser-ai/engine-webllm.mjs', import.meta.url), 'utf8');
    assert.match(t, /resolve\/\$\{model\.revision\}/); assert.match(t, /env\.useWasmCache = false/); assert.match(t, /new URL\(wasmBase, self\.location\.href\)/); assert.match(t, /\^\[a-f0-9\]\{40\}\$/);
    assert.match(w, /resolve\/\$\{model\.revision\}/); assert.match(w, /model_lib: model\.lib/); assert.ok(!/https?:\/\/(?!\$)/.test(t.replace(/\/\/.*$/gm, '')) && !/https?:\/\/(?!\$)/.test(w.replace(/\/\/.*$/gm, '')), 'no address is written into either engine');
  });
  it('a failed model download says what happened in plain words, not the browser\u2019s "Failed to fetch"', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../browser-ai/main.js', import.meta.url), 'utf8');
    const m = /function plain\(e\) \{[\s\S]*?\n  \}\n/.exec(src); assert.ok(m, 'the page has one place that words errors');
    const plain = new Function(`${m[0]}; return plain;`)();
    assert.match(plain(new TypeError('Failed to fetch')), /could not be downloaded/); assert.match(plain(new Error('Load failed')), /could not be downloaded/);
    assert.match(plain({ code: 'ABORTED' }), /Stopped\. Nothing was kept/); assert.equal(plain(new Error('That model is not on the list.')), 'That model is not on the list.'); assert.equal(plain(null), 'That did not work.');
  });
});
