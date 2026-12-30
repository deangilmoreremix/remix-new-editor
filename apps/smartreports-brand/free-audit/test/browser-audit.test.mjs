// The browser layer inside the audit and the job store: with a fake browser (always runs) and with the real worker and Chromium (skipped without one).
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { runAudit } from '../src/audit.mjs';
import { createBrowserClient } from '../src/browser/client.mjs';
import { findChromium } from '../src/browser/render.mjs';
import { createWorker } from '../src/browser/worker.mjs';
import { mergeContrast } from '../src/checks/browser.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null,
  resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, 1)]);
const side = (over = {}, shots = ['fold', 'full']) => ({
  finalUrl: 'http://x/', shots: shots.map((n) => ({ name: `${over.kind || 'desktop'}-${n}.jpg`, label: n, width: 1366, buffer: JPEG })),
  metrics: { words: 420, height: 2400, overflowX: false, hasViewportMeta: true, requests: 40, bytes: 900_000, failed: 0, consoleErrors: [], status: 200, ctaAboveFold: true, tapTargets: 20, smallTapTargets: 1, tinyText: 0, ...over },
  axe: null,
});
const lighthouse = (perf = 62) => ({ url: 'http://x/', scores: { performance: perf, accessibility: 90, bestPractices: 80, seo: 95 }, totalBytes: 900_000,
  metrics: [{ id: 'largest-contentful-paint', label: 'LCP', value: 4800, score: 0.2 }, { id: 'cumulative-layout-shift', label: 'CLS', value: 0.02, score: 1 }, { id: 'total-blocking-time', label: 'TBT', value: 120, score: 0.9 }],
  opportunities: [{ title: 'Properly size images', display: 'Potential savings of 300 KiB', savingsMs: 900 }], diagnostics: [], failed: { accessibility: [], bestPractices: ['Uses deprecated APIs'], seo: [] } });
const fakeBrowser = (over = {}) => async (url) => ({ errors: {}, desktop: side({ kind: 'desktop' }), mobile: side({ kind: 'mobile', words: 400 }, ['fold']), lighthouse: [{ ...lighthouse(), requestedUrl: url }], lighthouseErrors: [], blocked: [], ...over });

describe('audit with a browser', () => {
  let site; let sitePort;
  before(async () => { ({ server: site, port: sitePort } = await listen(goodSite)); });
  after(() => site.close());
  const url = () => `http://127.0.0.1:${sitePort}/`;

  it('adds performance and visual categories, stores screenshots and counts them in the score', async () => {
    const saved = [];
    const r = await runAudit(url(), { ...fakes, browser: fakeBrowser(), saveAsset: async (n, b, t) => { saved.push([n, b.length, t]); return true; } });
    const perf = r.categories.find((c) => c.id === 'performance');
    const vis = r.categories.find((c) => c.id === 'visual');
    assert.ok(perf && vis);
    assert.equal(perf.weight, 14);
    assert.ok(perf.findings.some((f) => /62\/100/.test(f.text) && f.severity === 'warn'));
    assert.ok(perf.findings.some((f) => /Largest Contentful Paint/.test(f.text) && f.severity === 'fail'));
    assert.ok(perf.findings.some((f) => /Properly size images/.test(f.text)));
    assert.equal(r.screenshots.length, 3);
    assert.deepEqual(saved.map((s) => s[0]).sort(), ['desktop-fold.jpg', 'desktop-full.jpg', 'mobile-fold.jpg']);
    assert.ok(saved.every((s) => s[2] === 'image/jpeg'));
    assert.equal(vis.data.screenshots.length, 3);
    assert.ok(!JSON.stringify(r).includes('base64'));
    assert.ok(r.priorityFixes.some((x) => x.category === 'performance'));
    assert.match(r.notes[0], /real browser/);
    assert.equal(r.version, 5); // 5: findings carry a source and time, and the report may carry a competitor comparison
  });

  it('never reports another page\'s Lighthouse scores as the homepage\'s when the homepage run failed', async () => {
    const home = url();
    const browser = async (u) => ({ ...(await fakeBrowser()(u)), lighthouse: [{ ...lighthouse(99), requestedUrl: `${home}about` }], lighthouseErrors: [{ url: home, message: 'Timed out loading the page' }] });
    const r = await runAudit(home, { ...fakes, browser, saveAsset: async () => true });
    const perf = r.categories.find((c) => c.id === 'performance');
    assert.ok(!perf.findings.some((f) => /99\/100/.test(f.text)), 'the /about score must not be shown as the homepage\'s');
    assert.ok(perf.findings.some((f) => /Lighthouse could not score the homepage \(Timed out/.test(f.text)));
    assert.equal(perf.data.homeIndex, -1);
    assert.equal(perf.data.lighthouse.length, 1, 'the other page\'s run is still kept, labelled by its own address');
  });

  it('uses the homepage run even when it is not the first one', async () => {
    const home = url();
    const browser = async (u) => ({ ...(await fakeBrowser()(u)), lighthouse: [{ ...lighthouse(99), requestedUrl: `${home}about` }, { ...lighthouse(41), requestedUrl: home }], lighthouseErrors: [] });
    const r = await runAudit(home, { ...fakes, browser, saveAsset: async () => true });
    const perf = r.categories.find((c) => c.id === 'performance');
    assert.equal(perf.data.homeIndex, 1);
    assert.ok(perf.findings.some((f) => /homepage 41\/100/.test(f.text)));
    assert.ok(!perf.findings.some((f) => /99\/100/.test(f.text)));
  });

  it('scores a page the browser measured as blank (zero words) as missing content, not as nothing measured', async () => {
    const blank = fakeBrowser({ desktop: side({ kind: 'desktop', words: 0 }), mobile: side({ kind: 'mobile', words: 0 }, ['fold']) });
    const one = fakeBrowser({ desktop: side({ kind: 'desktop', words: 1 }), mobile: side({ kind: 'mobile', words: 1 }, ['fold']) });
    const a = await runAudit(url(), { ...fakes, browser: blank, saveAsset: async () => true });
    const b = await runAudit(url(), { ...fakes, browser: one, saveAsset: async () => true });
    const va = a.categories.find((c) => c.id === 'visual');
    const vb = b.categories.find((c) => c.id === 'visual');
    assert.ok(va.findings.some((x) => x.severity === 'fail' && /blank when the browser loaded it/.test(x.text)), va.findings.map((x) => x.text).join(' | '));
    assert.ok(vb.findings.some((x) => x.severity === 'fail' && /about 1 words/.test(x.text)));
    assert.equal(va.score, vb.score, 'a blank page must not score better than a nearly blank one');
    assert.equal(va.data.renderedWords, 0);
    // Only when neither size reported a count is the check skipped.
    const none = fakeBrowser({ desktop: { ...side({ kind: 'desktop' }), metrics: { ...side().metrics, words: undefined } }, mobile: { ...side({ kind: 'mobile' }, ['fold']), metrics: { ...side().metrics, words: undefined } } });
    const c = await runAudit(url(), { ...fakes, browser: none, saveAsset: async () => true });
    assert.ok(!c.categories.find((x) => x.id === 'visual').findings.some((x) => /blank|Visitors see|shows about/.test(x.text)));
  });

  it('judges the homepage content for each screen size, so one size cannot hide a blank other size', async () => {
    const run = (browser) => runAudit(url(), { ...fakes, browser, saveAsset: async () => true }).then((r) => r.categories.find((c) => c.id === 'visual'));
    const phoneBlank = await run(fakeBrowser({ desktop: side({ kind: 'desktop', words: 500 }), mobile: side({ kind: 'mobile', words: 0 }, ['fold']) }));
    const phoneThin = await run(fakeBrowser({ desktop: side({ kind: 'desktop', words: 500 }), mobile: side({ kind: 'mobile', words: 12 }, ['fold']) }));
    const deskBlank = await run(fakeBrowser({ desktop: side({ kind: 'desktop', words: 0 }), mobile: side({ kind: 'mobile', words: 400 }, ['fold']) }));
    const fine = await run(fakeBrowser({ desktop: side({ kind: 'desktop', words: 500 }), mobile: side({ kind: 'mobile', words: 480 }, ['fold']) }));
    const text = (v) => v.findings.map((x) => `${x.severity}: ${x.text}`).join('\n');
    assert.match(text(phoneBlank), /fail: On a phone the homepage was blank when the browser loaded it, while on a desktop screen it shows about 500 words/);
    assert.match(text(phoneThin), /fail: On a phone the homepage shows very little \(about 12 words once it has loaded\), while on a desktop screen it shows about 500 words/);
    assert.match(text(deskBlank), /fail: On a desktop screen the homepage was blank when the browser loaded it, while on a phone it shows about 400 words/);
    for (const v of [phoneBlank, phoneThin, deskBlank]) assert.ok(!/pass: The homepage shows about/.test(text(v)), 'a thin size must not also be reported as carrying its content');
    assert.match(text(fine), /pass: The homepage shows about 500 words to visitors/);
    assert.ok(!/very little|was blank/.test(text(fine)));
    assert.ok(phoneBlank.score < fine.score, 'a blank phone render must lower the score');
  });

  it('marks the score provisional when the browser measured nothing, and not when it did', async () => {
    const refused = await runAudit(url(), { ...fakes, browser: async () => ({ errors: { desktop: 'The site answered the browser with HTTP 403', mobile: 'The site answered the browser with HTTP 403' }, blocked: [], lighthouse: [], lighthouseErrors: [] }), saveAsset: async () => true });
    assert.equal(refused.partial, true);
    assert.deepEqual(refused.missing.map((x) => x.id), ['performance', 'visual']);
    const down = await runAudit(url(), { ...fakes, browser: async () => { throw new Error('browser worker is down'); }, saveAsset: async () => true });
    assert.equal(down.partial, true);
    const measured = await runAudit(url(), { ...fakes, browser: fakeBrowser(), saveAsset: async () => true });
    assert.equal(measured.partial, false);
    assert.deepEqual(measured.missing, []);
    const plain = await runAudit(url(), { ...fakes });
    assert.equal(plain.partial, false, 'no browser configured is a different, already-noted mode, not a refused one');
  });

  it('compares the same text on both sides, so a big menu and footer are not reported as content added by JavaScript', async () => {
    const words = (n, w) => Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ');
    const html = (main) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acme</title></head><body><header>${words(60, 'head')}</header><nav>${words(200, 'menu')}</nav><main><h1>Acme</h1><p>${main}</p></main><footer>${words(200, 'foot')}</footer></body></html>`;
    const serve = async (body) => { const { server, port } = await listen((p) => new Promise((resolve) => { const srv = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(body); }); srv.listen(p, '127.0.0.1', () => resolve(srv)); })); return { server, home: `http://127.0.0.1:${port}/` }; };
    const browser = (n) => async (u) => ({ ...(await fakeBrowser()(u)), desktop: side({ kind: 'desktop', words: n }), mobile: side({ kind: 'mobile', words: n }, ['fold']) });
    const visual = async (home, n) => (await runAudit(home, { ...fakes, browser: browser(n), saveAsset: async () => true })).categories.find((c) => c.id === 'visual');
    // Server-rendered: 200 words of main text, 460 more in the header, menu and footer. The browser sees all 660 (+ the 1-word heading). Nothing was added by scripts.
    const ssr = await serve(html(words(200, 'main')));
    try {
      const v = await visual(ssr.home, 661);
      assert.ok(!v.findings.some((x) => /added by JavaScript/.test(x.text)), v.findings.map((x) => x.text).join(' | '));
      assert.ok(v.findings.some((x) => x.severity === 'pass' && /the page itself carries the content/.test(x.text)));
    } finally { ssr.server.close(); }
    // The same page with the content really drawn by scripts: the served page has almost no text, the browser sees plenty. The warning must still appear.
    const shell = await serve(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Acme</title></head><body><div id="app"></div></body></html>`);
    try {
      const v = await visual(shell.home, 661);
      assert.ok(v.findings.some((x) => x.severity === 'warn' && /added by JavaScript/.test(x.text)), v.findings.map((x) => x.text).join(' | '));
    } finally { shell.server.close(); }
  });

  it('counts a speed result with no score (Lighthouse failed, nothing else measured) as a missing measurement', async () => {
    const home = url();
    const base = fakeBrowser();
    const browser = async (u) => {
      const b = await base(u);
      return { ...b, lighthouse: [], lighthouseErrors: [{ url: home, message: 'Timed out loading the page' }], desktop: { ...b.desktop, metrics: { ...b.desktop.metrics, bytes: 0, requests: 0, consoleErrors: [], failed: 0 } } };
    };
    const r = await runAudit(home, { ...fakes, browser, saveAsset: async () => true });
    const perf = r.categories.find((c) => c.id === 'performance');
    assert.equal(perf.score, null, 'only info lines, so no score');
    assert.ok(perf.findings.some((f) => /Lighthouse could not score the homepage/.test(f.text)));
    assert.equal(r.partial, true, 'the report must carry the provisional warning');
    assert.deepEqual(r.missing.map((x) => x.id), ['performance']);
  });

  it('matches the homepage run when Lighthouse wrote the address without the trailing slash', async () => {
    const home = url();
    const bare = home.replace(/\/$/, ''); // same address, written the other way
    assert.notEqual(bare, home);
    const browser = async (u) => ({ ...(await fakeBrowser()(u)), lighthouse: [{ ...lighthouse(41), requestedUrl: bare }], lighthouseErrors: [] });
    const r = await runAudit(home, { ...fakes, browser, saveAsset: async () => true });
    const perf = r.categories.find((c) => c.id === 'performance');
    assert.equal(perf.data.homeIndex, 0);
    assert.ok(perf.findings.some((f) => /homepage 41\/100/.test(f.text)));
    assert.ok(!perf.findings.some((f) => /could not score the homepage/.test(f.text)));
  });

  it('measures colour contrast in the real page and says so', async () => {
    const axe = { passes: 30, violations: [{ id: 'color-contrast', impact: 'serious', help: 'x', count: 6, sample: [{ target: 'p', ratio: 2.3, needs: 4.5 }] }] };
    const r = await runAudit(url(), { ...fakes, browser: fakeBrowser({ desktop: { ...side({ kind: 'desktop' }), axe } }), saveAsset: async () => true });
    const a = r.categories.find((c) => c.id === 'accessibility');
    assert.ok(a.findings.some((f) => f.severity === 'fail' && /Low colour contrast: 6 pieces/.test(f.text) && /2\.3:1/.test(f.text)));
    // axe sends the needed ratio as the string "4.5:1"; the sentence must not say "4.5:1:1", and one piece of text is "is", not "are".
    const real = mergeContrast({ findings: [], score: 80, data: {} }, { passes: 30, violations: [{ id: 'color-contrast', impact: 'serious', help: 'x', count: 1, sample: [{ target: 'p', ratio: 1.9, needs: '4.5:1' }] }] });
    const one = real.findings.find((f) => /Low colour contrast/.test(f.text)).text;
    assert.ok(/1 piece of text is hard to read/.test(one), one); assert.ok(/1\.9:1 where 4\.5:1 is needed/.test(one) && !/:1:1/.test(one), one);
    assert.ok(!a.findings.some((f) => /not measured by this scan\. They need a real browser/.test(f.text)));
    assert.equal(a.data.contrast.failing, 6);
    const clean = await runAudit(url(), { ...fakes, browser: fakeBrowser({ desktop: { ...side({ kind: 'desktop' }), axe: { passes: 30, violations: [] } } }), saveAsset: async () => true });
    assert.ok(clean.categories.find((c) => c.id === 'accessibility').findings.some((f) => f.severity === 'pass' && /enough colour contrast/.test(f.text)));
  });

  it('flags a phone page that scrolls sideways, tiny tap targets and an empty-looking page', async () => {
    const r = await runAudit(url(), { ...fakes, browser: fakeBrowser({ mobile: side({ kind: 'mobile', overflowX: true, tapTargets: 20, smallTapTargets: 12, hasViewportMeta: false }, ['fold']), desktop: side({ kind: 'desktop', words: 20, ctaAboveFold: false }) }), saveAsset: async () => true });
    const vis = r.categories.find((c) => c.id === 'visual');
    const t = vis.findings.map((f) => `${f.severity}: ${f.text}`).join('\n');
    assert.match(t, /fail: On a phone the page is wider than the screen/);
    assert.match(t, /fail: .*12 of 20 buttons/);
    assert.match(t, /fail: The page has no viewport setting/);
    assert.match(t, /warn: No call-to-action/);
  });

  it('a missing or failing browser never fails the audit; it is skipped and noted', async () => {
    const none = await runAudit(url(), { ...fakes });
    assert.ok(!none.categories.some((c) => c.id === 'performance'));
    assert.deepEqual(none.screenshots, []);
    const boom = await runAudit(url(), { ...fakes, browser: async () => { throw new Error('The browser worker is not running.'); } });
    assert.ok(!boom.categories.some((c) => c.id === 'performance' || c.id === 'visual'));
    assert.ok(boom.notes.some((n) => /skipped: The browser worker is not running/.test(n)));
    assert.equal(boom.categories.length, 17);
  });

  it('a browser that was refused (403, 429) measures nothing: the audit says so and scores nothing from the refusal page', async () => {
    const msg = 'The site answered the browser with HTTP 403, so the page was not measured';
    const refused = await runAudit(url(), { ...fakes, browser: async (u) => ({ errors: { desktop: msg, mobile: msg }, lighthouse: [], lighthouseErrors: [{ url: u, message: 'Status code: 403' }], blocked: [] }), saveAsset: async () => true });
    assert.ok(!refused.categories.some((c) => c.id === 'visual'), 'no look-and-mobile card was invented');
    assert.deepEqual(refused.screenshots, []);
    assert.ok(refused.notes.some((n) => /could not be opened in the browser \(The site answered the browser with HTTP 403/.test(n) && /not measured/.test(n)), refused.notes.join(' | '));
    const none = await runAudit(url(), { ...fakes });
    assert.equal(refused.categories.length, none.categories.length + (refused.categories.some((c) => c.id === 'performance') ? 1 : 0));
  });

  it('keeps screenshots out of the report when nothing can store them', async () => {
    const r = await runAudit(url(), { ...fakes, browser: fakeBrowser() });
    assert.deepEqual(r.screenshots, []);
    assert.equal(r.categories.find((c) => c.id === 'visual').data.screenshots.length, 0);
  });

  it('mergeContrast leaves an accessibility scan that did not run alone', () => {
    const a = { findings: [], data: { error: true }, score: null };
    assert.equal(mergeContrast(a, { violations: [] }), a);
    assert.deepEqual(a.findings, []);
  });
});

describe('screenshots in the job store and routes', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'fa-shots-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));
  const run = async (u, o) => { await o.saveAsset('desktop-fold.jpg', JPEG, 'image/jpeg'); await o.saveAsset('../evil.jpg', JPEG, 'image/jpeg'); await o.saveAsset('mobile-full.jpg', Buffer.alloc(3_000_000), 'image/jpeg'); return { overall: 70, grade: 'C', host: 'x', url: u, categories: [], priorityFixes: [], counts: { fail: 0, warn: 0 }, pages: [], notes: [], business: {}, palette: [], screenshots: [{ name: 'desktop-fold.jpg' }] }; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function done(store, sub, id) { for (let i = 0; i < 200; i++) { const j = store.get(sub, id); if (j && j.status === 'done') return j; await wait(10); } throw new Error('never finished'); }
  const get = (port, path) => new Promise((resolve) => { http.get({ host: '127.0.0.1', port, path }, (res) => { const c = []; res.on('data', (x) => c.push(x)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); }); });

  it('saves only valid, reasonably sized screenshots, to the owner’s audit only', async () => {
    const store = createJobStore({ dir, run });
    const { id } = store.submit('user_a', 'example.com');
    await done(store, 'user_a', id);
    assert.ok(existsSync(join(dir, `${id}.assets`, 'desktop-fold.jpg')));
    assert.ok(!existsSync(join(dir, `${id}.assets`, 'mobile-full.jpg')), 'too large');
    assert.ok(!existsSync(join(dir, 'evil.jpg')) && !existsSync(join(dir, `${id}.assets`, '..', 'evil.jpg')));
    assert.equal(store.asset('user_a', id, 'desktop-fold.jpg').buf.length, JPEG.length);
    assert.equal(store.asset('user_b', id, 'desktop-fold.jpg'), null);
    assert.equal(store.asset('user_a', id, '../x.json'), null);
    assert.equal(store.remove('user_a', id), true);
    assert.ok(!existsSync(join(dir, `${id}.assets`)));
  });

  it('serves them over HTTP with safe headers, 404 for others and for bad names', async () => {
    const routes = createFreeAuditRoutes({ dir, run });
    let session = { sub: 'user_a' };
    const server = http.createServer((q, s) => { if (!routes.handle(q, s, session)) { s.writeHead(404); s.end(); } });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    try {
      const { id } = routes.store.submit('user_a', 'example.com');
      await done(routes.store, 'user_a', id);
      const ok = await get(port, `/_gate/free-audit/api/jobs/${id}/assets/desktop-fold.jpg`);
      assert.equal(ok.status, 200);
      assert.equal(ok.headers['content-type'], 'image/jpeg');
      assert.equal(ok.headers['x-content-type-options'], 'nosniff');
      assert.match(ok.headers['cache-control'], /private/);
      assert.deepEqual(ok.body, JPEG);
      assert.equal((await get(port, `/_gate/free-audit/api/jobs/${id}/assets/mobile-fold.jpg`)).status, 404);
      assert.equal((await get(port, `/_gate/free-audit/api/jobs/${id}/assets/..%2Fx.jpg`)).status, 404);
      assert.equal((await get(port, `/_gate/free-audit/api/jobs/${id}/assets/desktop-fold.png`)).status, 404);
      session = { sub: 'user_b' };
      assert.equal((await get(port, `/_gate/free-audit/api/jobs/${id}/assets/desktop-fold.jpg`)).status, 404);
    } finally { server.close(); }
  });

  it('works without a disk: screenshots stay in memory', async () => {
    const store = createJobStore({ run });
    const { id } = store.submit('user_a', 'example.com');
    await done(store, 'user_a', id);
    assert.equal(store.asset('user_a', id, 'desktop-fold.jpg').buf.length, JPEG.length);
  });
});

const chromium = findChromium();
describe('audit with the real browser worker', { skip: chromium ? false : 'no Chromium on this machine', timeout: 240_000 }, () => {
  let site; let sitePort; let worker; let client; const saved = new Map();
  before(async () => {
    ({ server: site, port: sitePort } = await listen(goodSite));
    worker = createWorker({ executablePath: chromium, allowPrivate: ['127.0.0.1'] });
    client = createBrowserClient({ url: `http://127.0.0.1:${await worker.listen(0)}` });
  });
  after(async () => { await worker.close(); site.close(); });

  it('produces real screenshots, Lighthouse scores and a contrast reading for the fixture site', async () => {
    const r = await runAudit(`http://127.0.0.1:${sitePort}/`, { ...fakes, browser: client, saveAsset: async (n, b) => { saved.set(n, b); return true; } });
    assert.ok(r.categories.some((c) => c.id === 'performance'), r.notes.join(' | '));
    assert.ok(r.categories.some((c) => c.id === 'visual'));
    assert.ok(saved.get('desktop-fold.jpg').length > 2000 && saved.get('mobile-fold.jpg').length > 2000);
    const perf = r.categories.find((c) => c.id === 'performance');
    assert.ok(perf.data.lighthouse.length >= 1 && perf.data.lighthouse.length <= 3);
    assert.ok(r.categories.find((c) => c.id === 'accessibility').data.contrast);
    assert.ok(r.overall >= 0 && r.overall <= 100);
  });
});
