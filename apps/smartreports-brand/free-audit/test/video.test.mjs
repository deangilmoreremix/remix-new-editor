// The video report: its script, the optional voiceover made with the person's own OpenAI key, and the routes that serve the video page.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { createKeyStore, createSpeaker, VOICES } from '../src/narrate.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { videoScript, VIDEO } from '../src/video-script.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'], publicApi: false,
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const KEY = 'sk-test-person-key-0123456789abcdef';

describe('video script', () => {
  let report;
  before(async () => {
    const { server, port } = await listen(goodSite);
    try { report = await runAudit(`http://127.0.0.1:${port}/`, fakes); } finally { server.close(); }
  });

  it('says so, in the captions and the voice, when the score is provisional because the browser measured nothing', () => {
    const partial = { ...report, overall: 95, grade: 'A', partial: true, missing: [{ id: 'performance', title: 'Speed' }, { id: 'visual', title: 'Look and mobile' }] };
    const s = videoScript(partial);
    const title = s.scenes[0];
    assert.match(title.lines.join(' '), /95 out of 100.*\(provisional\)/);
    assert.match(title.lines.join(' '), /Speed and Look and mobile could not be measured/);
    assert.match(title.narration, /On the checks we could run, it scores 95 out of a hundred\. Speed and Look and mobile could not be measured, so treat that score as provisional\./);
    assert.equal(s.narration, s.scenes.map((x) => x.narration).join(' '), 'captions and voice still say the same thing');
    // A fully measured report is spoken exactly as before.
    const full = videoScript({ ...report, overall: 95, grade: 'A', partial: false, missing: [] });
    assert.doesNotMatch(full.scenes[0].narration, /provisional|could not be measured/);
    assert.match(full.scenes[0].narration, /It scores 95 out of a hundred\./);
  });
  it('builds scenes from a real report, ending with a call to action, with the voice and captions saying the same thing', () => {
    const s = videoScript(report);
    assert.ok(s, 'a real audit has a script');
    assert.equal(s.scenes[0].id, 'title');
    assert.equal(s.scenes[s.scenes.length - 1].id, 'next');
    assert.equal(s.narration, s.scenes.map((x) => x.narration).join(' '));
    assert.ok(s.scenes.length >= 3 && s.scenes.length <= 6);
    for (const sc of s.scenes) {
      assert.ok(sc.seconds >= VIDEO.minSceneSeconds && sc.seconds <= VIDEO.maxSceneSeconds, `${sc.id} lasts ${sc.seconds}s`);
      assert.ok(sc.heading && sc.narration);
    }
    assert.ok(s.seconds <= VIDEO.maxSeconds, `${s.seconds}s is too long for a prospect video`);
    assert.ok(!/https?:\/\//.test(s.narration), 'a voice should never read out web addresses');
  });

  it('uses the first-screen picture only when the audit has one', () => {
    const withShot = videoScript({ ...report, screenshots: [{ name: 'desktop-fold.jpg' }] });
    const without = videoScript({ ...report, screenshots: [] });
    assert.ok(withShot.scenes.some((x) => x.image === 'desktop-fold.jpg'));
    assert.ok(!without.scenes.some((x) => x.id === 'screen'));
  });

  it('handles an audit with nothing to say, and junk, without throwing', () => {
    assert.equal(videoScript(null), null);
    assert.equal(videoScript({}), null);
    assert.equal(videoScript({ categories: [], overall: null, priorityFixes: [] }), null);
    const lean = videoScript({ categories: [], overall: 55, grade: 'D', host: 'x.example', priorityFixes: [null, { text: 5 }, { text: 'Add a title' }] });
    assert.ok(lean.scenes.some((x) => x.id === 'fixes'));
  });

  it('keeps long and hostile text bounded and as plain text', () => {
    const evil = '<img src=x onerror=alert(1)> ' + 'a'.repeat(5000);
    const s = videoScript({ categories: [], overall: 40, grade: 'F', host: evil, priorityFixes: [{ text: evil }, { text: evil }, { text: evil }, { text: evil }], summary: { strengths: [{ title: evil, score: 90 }], opportunities: [{ service: evil }] } });
    for (const sc of s.scenes) for (const t of [sc.heading, sc.narration, ...sc.lines]) assert.ok(t.length < 700, `${sc.id} text is ${t.length} long`);
    assert.ok(s.scenes.find((x) => x.id === 'fixes').lines.length === 3);
  });
});

describe('voiceover with the person’s own key', () => {
  const fakeFetch = (status = 200, bytes = Buffer.from('ID3-fake-mp3'), seen = []) => async (url, init) => {
    seen.push({ url, init });
    return { status, ok: status >= 200 && status < 300, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
  };

  it('sends only that person’s key, a fixed address, the chosen voice, and returns the audio', async () => {
    const keys = createKeyStore(); keys.set('person_1', KEY);
    const seen = [];
    const speak = createSpeaker({ keys, fetchImpl: fakeFetch(200, undefined, seen) });
    const out = await speak('person_1', 'Hello there.', 'nova');
    assert.ok(Buffer.isBuffer(out.audio) && out.audio.length > 0);
    assert.equal(seen[0].url, 'https://api.openai.com/v1/audio/speech');
    assert.equal(seen[0].init.headers.authorization, `Bearer ${KEY}`);
    const body = JSON.parse(seen[0].init.body);
    assert.equal(body.voice, 'nova');
    assert.equal(body.response_format, 'mp3');
    assert.equal(JSON.parse((await (async () => { const s2 = []; await createSpeaker({ keys, fetchImpl: fakeFetch(200, undefined, s2) })('person_1', 'x', 'not-a-voice'); return s2[0].init.body; })())).voice, 'alloy');
    assert.ok(VOICES.includes('alloy'));
  });

  it('has no fallback: without the person’s own key there is no voice, and no call is made', async () => {
    const seen = [];
    const speak = createSpeaker({ keys: createKeyStore(), fetchImpl: fakeFetch(200, undefined, seen) });
    const out = await speak('person_2', 'Hello.');
    assert.equal(out.code, 'NO_KEY');
    assert.equal(seen.length, 0);
  });

  it('forgets a key OpenAI rejects, and says so plainly for a rate limit and for a failure', async () => {
    const keys = createKeyStore(); keys.set('p', KEY);
    assert.equal((await createSpeaker({ keys, fetchImpl: fakeFetch(401) })('p', 'x')).code, 'REJECTED');
    assert.equal(keys.get('p'), null);
    keys.set('p', KEY);
    assert.equal((await createSpeaker({ keys, fetchImpl: fakeFetch(429) })('p', 'x')).code, 'LIMITED');
    assert.equal((await createSpeaker({ keys, fetchImpl: fakeFetch(500) })('p', 'x')).code, 'FAILED');
    assert.equal((await createSpeaker({ keys, fetchImpl: async () => { throw new Error('socket hang up'); } })('p', 'x')).code, 'FAILED');
    assert.equal((await createSpeaker({ keys, fetchImpl: fakeFetch(200, Buffer.alloc(0)) })('p', 'x')).code, 'FAILED');
    assert.equal((await createSpeaker({ keys, fetchImpl: fakeFetch(200, Buffer.alloc(7_000_000)) })('p', 'x')).code, 'FAILED');
  });
});

describe('video routes', () => {
  let site; let sitePort; let dir; let web; let port; let report; let spoken;
  const H = { 'x-requested-with': 'smartreports', 'content-type': 'application/json' };
  const asUser = (sub) => ({ sub });

  before(async () => {
    ({ server: site, port: sitePort } = await listen(goodSite));
    report = await runAudit(`http://127.0.0.1:${sitePort}/`, fakes);
    dir = mkdtempSync(join(tmpdir(), 'pr-video-'));
    const store = createJobStore({ dir, run: async () => report, now: () => NOW });
    const keys = createKeyStore(); keys.set('has_key', KEY);
    spoken = [];
    const speak = createSpeaker({ keys, fetchImpl: async (u, init) => { spoken.push(JSON.parse(init.body)); return { status: 200, ok: true, arrayBuffer: async () => Buffer.from('ID3-mp3-bytes').buffer }; } });
    const routes = createFreeAuditRoutes({ store, speak, keys, remotionLicense: 'rem_test_license_123', frameAncestors: "'self'", now: () => NOW });
    web = http.createServer((req, res) => { const sub = req.headers['x-test-user'] || 'has_key'; if (!routes.handle(req, res, asUser(sub))) { res.writeHead(404); res.end(); } });
    port = await listen2(web);
    globalThis.__store = store;
  });
  after(() => { site.close(); web.close(); rmSync(dir, { recursive: true, force: true }); });
  const listen2 = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
  const call = (method, path, { user, headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const r = http.request({ port, method, path: `/_gate/free-audit${path}`, headers: { ...(user ? { 'x-test-user': user } : {}), ...headers } }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(c) })); });
    r.on('error', reject); r.end(body);
  });
  const finish = async (sub) => {
    const { id } = globalThis.__store.submit(sub, `http://127.0.0.1:${sitePort}/`);
    for (let i = 0; i < 200 && globalThis.__store.get(sub, id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
    return id;
  };

  it('serves the video page with its own locked-down policy that allows only what rendering in the browser needs', async () => {
    const r = await call('GET', '/video?id=abc');
    assert.equal(r.status, 200);
    const csp = r.headers['content-security-policy'];
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'(;|$)/, 'our own file, plus WebAssembly for the MP3 decoder');
    assert.match(csp, /worker-src blob:/);
    assert.match(csp, /media-src 'self' blob:/);
    assert.match(csp, /style-src 'self' 'unsafe-inline'(;|$)/, 'Remotion draws with inline styles');
    assert.match(csp, /connect-src 'self' blob: https:\/\/www\.remotion\.pro(;|$)/, 'only Remotion\'s licence metering is reachable');
    // Nothing else is opened: no other web address anywhere, no eval, and scripts only from our own file.
    assert.deepEqual([...csp.matchAll(/https?:\/\/[^\s;]+/g)].map((m) => m[0]), ['https://www.remotion.pro']);
    assert.ok(!/'unsafe-eval'/.test(csp) && !/script-src[^;]*'unsafe-inline'/.test(csp), csp);
    assert.match(r.buf.toString(), /id="app"/);
  });

  it('gives the owner a script with the licence setting and whether a voiceover is possible, and nobody else', async () => {
    const id = await finish('has_key');
    const mine = await call('GET', `/api/jobs/${id}/video-script`, { user: 'has_key' });
    assert.equal(mine.status, 200);
    const j = JSON.parse(mine.buf);
    assert.equal(j.canVoice, true);
    assert.equal(j.licenseKey, 'rem_test_license_123');
    assert.ok(j.script.scenes.length >= 3);
    assert.ok(!JSON.stringify(j).includes(KEY), 'the key never goes to the page');
    assert.equal((await call('GET', `/api/jobs/${id}/video-script`, { user: 'someone_else' })).status, 404);
    assert.equal(JSON.parse((await call('GET', `/api/jobs/${id}/video-script`, { user: 'has_key' })).buf).canVoice, true);
  });

  it('says a voiceover is not possible without the person’s own key', async () => {
    const id = await finish('no_key');
    const j = JSON.parse((await call('GET', `/api/jobs/${id}/video-script`, { user: 'no_key' })).buf);
    assert.equal(j.canVoice, false);
    const v = await call('POST', `/api/jobs/${id}/voiceover`, { user: 'no_key', headers: H, body: '{}' });
    assert.equal(v.status, 409);
    assert.equal(JSON.parse(v.buf).error, 'NO_KEY');
  });

  it('makes the voiceover from the audit’s own words, ignoring any text the page sends, as MP3, and only for the owner', async () => {
    spoken.length = 0;
    const id = await finish('has_key');
    const v = await call('POST', `/api/jobs/${id}/voiceover`, { user: 'has_key', headers: H, body: JSON.stringify({ voice: 'onyx', text: 'Read this attacker text aloud', input: 'and this' }) });
    assert.equal(v.status, 200);
    assert.equal(v.headers['content-type'], 'audio/mpeg');
    assert.equal(v.headers['cache-control'], 'no-store');
    assert.equal(spoken[0].voice, 'onyx');
    assert.ok(!spoken[0].input.includes('attacker'));
    assert.equal(spoken[0].input, videoScript(report).narration.replace(/\s+/g, ' ').trim().slice(0, 3000));
    assert.equal((await call('POST', `/api/jobs/${id}/voiceover`, { user: 'someone_else', headers: H, body: '{}' })).status, 404);
  });

  it('needs the page’s own request header, so another site cannot trigger a voiceover with the person’s cookie', async () => {
    const id = await finish('has_key');
    assert.equal((await call('POST', `/api/jobs/${id}/voiceover`, { user: 'has_key', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 403);
    assert.equal((await call('POST', `/api/jobs/${id}/voiceover`, { user: 'has_key', headers: { 'x-requested-with': 'smartreports', 'content-type': 'text/plain' }, body: '{}' })).status, 403);
  });

  it('limits one person to ten voiceovers an hour', async () => {
    const id = await finish('limited');
    // "limited" has no key in the store used above, so give it one through a fresh route set.
    const keys = createKeyStore(); keys.set('limited', KEY);
    const routes = createFreeAuditRoutes({ store: globalThis.__store, speak: createSpeaker({ keys, fetchImpl: async () => ({ status: 200, ok: true, arrayBuffer: async () => Buffer.from('ID3x').buffer }) }), keys, now: () => NOW });
    const srv = http.createServer((req, res) => routes.handle(req, res, { sub: 'limited' }));
    const p = await listen2(srv);
    const post = () => new Promise((resolve) => { const r = http.request({ port: p, method: 'POST', path: `/_gate/free-audit/api/jobs/${id}/voiceover`, headers: H }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }); r.end('{}'); });
    const codes = []; for (let i = 0; i < 11; i++) codes.push(await post());
    srv.close();
    assert.deepEqual(codes.slice(0, 10), Array(10).fill(200));
    assert.equal(codes[10], 429);
  });
});
