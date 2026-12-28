// A real PDF of the reports, printed by the service's own browser. Checks the file really is a multi-page PDF with the report's words, the agency name and a logo,
// that the page it prints can load nothing (no network, no script), that a missing or busy browser is said plainly without touching the other formats,
// and the route. Needs Chromium (skipped without one); text is read back with pdftotext and pages are counted from the file itself.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { runAudit } from '../src/audit.mjs';
import { createBrowserClient } from '../src/browser/client.mjs';
import { findChromium } from '../src/browser/render.mjs';
import { createWorker } from '../src/browser/worker.mjs';
import { buildReports, REPORT_IDS } from '../src/reports/model.mjs';
import { PdfUnavailable, renderReports } from '../src/reports/index.mjs';
import { reportsHtml } from '../src/reports/html.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const chromium = findChromium();
const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const pages = (pdf) => (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
const hasPdftotext = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const textOf = (pdf) => { const d = mkdtempSync(join(tmpdir(), 'pdf-')); try { const f = join(d, 'a.pdf'); writeFileSync(f, pdf); return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }); } finally { rmSync(d, { recursive: true, force: true }); } };

describe('PDF reports', { skip: !chromium && 'no Chromium here' }, () => {
  let site; let report; let worker; let client; let images; let logo;
  before(async () => {
    const l = await listen(goodSite); site = l.server;
    report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing', industry: 'craft=plumber', place: 'Austin, Texas' } });
    images = { 'desktop-fold.jpg': await sharp({ create: { width: 1366, height: 768, channels: 3, background: '#335577' } }).jpeg().toBuffer() };
    logo = { type: 'image/png', width: 160, height: 60, buf: await sharp({ create: { width: 160, height: 60, channels: 3, background: '#ff5500' } }).png().toBuffer() };
    worker = createWorker({ executablePath: chromium });
    client = createBrowserClient({ url: `http://127.0.0.1:${await worker.listen(0)}` });
  });
  after(async () => { site.close(); await worker.close(); });
  const model = (extra = {}) => buildReports(report, { agency: { name: 'Bright Reach Agency' }, images, logo, ...extra });

  it('prints the combined package as a long A4 PDF with the words, the agency and the logo', async () => {
    const f = await renderReports(model(), 'all', 'pdf', images, { print: client.pdf });
    assert.equal(f.type, 'application/pdf'); assert.match(f.name, /^smartreports-127\.0\.0\.1-package\.pdf$/);
    assert.equal(f.buf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pages(f.buf) >= 12, `only ${pages(f.buf)} pages`);
    assert.match(f.buf.toString('latin1'), /\/MediaBox\s*\[\s*0\s+0\s+595\.\d+\s+842\.\d+\s*\]/, 'A4');
    assert.ok(/\/Subtype\s*\/Image/.test(f.buf.toString('latin1')), 'it holds pictures (logo and screenshot)');
    if (hasPdftotext) {
      const t = textOf(f.buf);
      for (const w of ['Acme Plumbing', 'Bright Reach Agency', 'Comprehensive Business Audit', 'Personalized Sales Proposal', 'Verified']) assert.ok(t.includes(w), `missing "${w}"`);
      assert.match(t, /\b1 of \d+\b/, 'page n of m in the foot'); assert.ok(!/Print \/ save as PDF/.test(t), 'the on-screen print bar is not printed');
    }
  });
  it('fills the cover page: the package cover carries its contents list, and a single report’s cover stands alone before page 2 starts the report', async () => {
    if (!hasPdftotext) return;
    const pageText = (buf, n) => { const d = mkdtempSync(join(tmpdir(), 'pdf-')); try { const f = join(d, 'a.pdf'); writeFileSync(f, buf); return execFileSync('pdftotext', ['-f', String(n), '-l', String(n), '-layout', f, '-'], { encoding: 'utf8' }); } finally { rmSync(d, { recursive: true, force: true }); } };
    const all = await renderReports(model(), 'all', 'pdf', images, { print: client.pdf });
    const a1 = pageText(all.buf, 1); const a2 = pageText(all.buf, 2);
    assert.ok(/prepared by/i.test(a1) && /in this package/i.test(a1) && a1.includes('Personalized Sales Proposal'), 'cover and contents share page 1');
    assert.ok(!a1.includes('Executive summary'), 'the first report does not start on the cover');
    assert.ok(a2.includes('Executive summary'), 'page 2 is the first report, not a blank or a contents-only page');
    const one = await renderReports(model(), 'audit', 'pdf', images, { print: client.pdf });
    const o1 = pageText(one.buf, 1); const o2 = pageText(one.buf, 2);
    assert.ok(/prepared by/i.test(o1) && !o1.includes('Executive summary'), 'a single report’s cover is its own page');
    assert.ok(o2.includes('Executive summary'), 'the report starts on page 2');
  });
  it('prints each single report, and every one is a smaller document of its own', async () => {
    const sizes = [];
    for (const id of REPORT_IDS) {
      const f = await renderReports(model(), id, 'pdf', images, { print: client.pdf });
      assert.equal(f.buf.subarray(0, 5).toString(), '%PDF-', id); assert.ok(pages(f.buf) >= 1, id); sizes.push(pages(f.buf)); assert.match(f.name, new RegExp(`-${id}\\.pdf$`));
    }
    assert.ok(Math.max(...sizes) < 12, 'a single report is shorter than the package');
  });
  it('gives the page no network and no script: nothing it names is fetched, and a script does not run', async () => {
    const hits = [];
    const probe = http.createServer((req, res) => { hits.push(req.url); res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(); });
    const port = await new Promise((r) => probe.listen(0, '127.0.0.1', () => r(probe.address().port)));
    try {
      const html = `<!doctype html><html><body><h1>Plain words</h1><img src="http://127.0.0.1:${port}/img.png"><link rel="stylesheet" href="http://127.0.0.1:${port}/a.css"><iframe src="http://127.0.0.1:${port}/f"></iframe>
<script>document.body.insertAdjacentHTML('beforeend','<p>SCRIPT RAN</p>');fetch('http://127.0.0.1:${port}/x');</script></body></html>`;
      const pdf = await client.pdf(html);
      assert.equal(pdf.subarray(0, 5).toString(), '%PDF-'); assert.deepEqual(hits, [], 'the browser asked for nothing');
      if (hasPdftotext) { const t = textOf(pdf); assert.ok(t.includes('Plain words')); assert.ok(!t.includes('SCRIPT RAN'), 'script off'); }
    } finally { probe.close(); }
  });
  it('refuses a request with no page, an oversize one, and anything but POST /v1/pdf', async () => {
    const post = (body, path = '/v1/pdf') => new Promise((resolve, reject) => { const d = Buffer.from(body); const req = http.request({ host: '127.0.0.1', port: Number(new URL(`http://127.0.0.1:${worker.server.address().port}`).port), path, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': d.length } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }); req.on('error', reject); req.end(d); });
    assert.equal(await post('{}'), 400); assert.equal(await post('{"html":""}'), 400); assert.equal(await post('{"html":5}'), 400); assert.equal(await post('not json'), 400);
    assert.equal(await post(JSON.stringify({ html: 'x'.repeat(13 * 1024 * 1024) })), 413);
    assert.equal(await post('{"html":"<p>x</p>"}', '/v1/other'), 404);
  });
  it('is queued behind other browser work and gives up quietly when it waits too long or is cancelled', async () => {
    const slow = createBrowserClient({ url: `http://127.0.0.1:${worker.server.address().port}` });
    await assert.rejects(() => slow.pdf('<p>x</p>', { signal: AbortSignal.abort() }), /cancelled/);
    const first = slow.pdf('<p>one</p>'); const second = slow.pdf('<p>two</p>', { maxWait: 1 });
    await assert.rejects(second, /busy for too long/); assert.equal((await first).subarray(0, 5).toString(), '%PDF-');
  });
});

describe('PDF without a browser, and through the routes', () => {
  let dir; let web; let port; let routes; let id; let withBrowser; let worker; let store; let withStore; let site;
  before(async () => {
    const l = await listen(goodSite); site = l.server;
    const report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing', industry: 'craft=plumber', place: 'Austin, Texas' } });
    dir = mkdtempSync(join(tmpdir(), 'pr-pdf-'));
    store = createJobStore({ dir, run: async () => structuredClone(report), now: () => NOW });
    ({ id } = store.submit('me', 'http://127.0.0.1:9/'));
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
    routes = createFreeAuditRoutes({ store, now: () => NOW });
    web = http.createServer((req, res) => { if (!routes.handle(req, res, { sub: 'me' })) { res.writeHead(404); res.end(); } });
    port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    if (chromium) {
      worker = createWorker({ executablePath: chromium });
      const client = createBrowserClient({ url: `http://127.0.0.1:${await worker.listen(0)}` });
      withStore = createJobStore({ dir: mkdtempSync(join(tmpdir(), 'pr-pdf2-')), run: async () => structuredClone(report), now: () => NOW, auditOptions: { browser: client } });
      withBrowser = withStore.submit('me', 'http://127.0.0.1:9/').id;
      for (let i = 0; i < 300 && withStore.get('me', withBrowser).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
    }
  });
  after(async () => { web.close(); site.close(); rmSync(dir, { recursive: true, force: true }); if (worker) await worker.close(); });
  const get = (path) => new Promise((resolve, reject) => { http.get({ host: '127.0.0.1', port, path: `/_gate/free-audit${path}` }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); }).on('error', reject); });

  it('says plainly that there is no browser, offers no PDF in the list, and leaves the other formats working', async () => {
    await assert.rejects(() => renderReports(buildReports(store.get('me', id).report, {}), 'all', 'pdf', {}), PdfUnavailable);
    const r = await get(`/api/jobs/${id}/reports/all.pdf`);
    assert.equal(r.status, 503); assert.equal(JSON.parse(r.body).error, 'PDF_UNAVAILABLE'); assert.match(JSON.parse(r.body).message, /no browser is configured/i);
    const list = JSON.parse((await get(`/api/jobs/${id}/reports`)).body);
    assert.equal(list.pdf, false); assert.ok(!list.formats.includes('pdf'));
    assert.equal((await get(`/api/jobs/${id}/reports/all.docx`)).status, 200);
    assert.equal((await get(`/api/jobs/${id}/reports/all.html`)).status, 200);
    assert.equal((await get(`/api/jobs/${id}/reports/nope.pdf`)).status, 404);
  });
  it('serves the PDF with the right headers when the service has a browser, owner only', { skip: !chromium && 'no Chromium here' }, async () => {
    const r2 = createFreeAuditRoutes({ store: withStore, now: () => NOW });
    const srv = http.createServer((req, res) => { const sub = req.headers['x-sub'] || 'me'; if (!r2.handle(req, res, { sub })) { res.writeHead(404); res.end(); } });
    const p = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
    const call = (path, sub = 'me') => new Promise((resolve, reject) => { http.get({ host: '127.0.0.1', port: p, path: `/_gate/free-audit${path}`, headers: { 'x-sub': sub } }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) })); }).on('error', reject); });
    try {
      const list = JSON.parse((await call(`/api/jobs/${withBrowser}/reports`)).body);
      assert.equal(list.pdf, true); assert.ok(list.formats.includes('pdf'));
      const r = await call(`/api/jobs/${withBrowser}/reports/plan.pdf?agency=${encodeURIComponent('Bright & Co')}`);
      assert.equal(r.status, 200); assert.equal(r.headers['content-type'], 'application/pdf'); assert.match(r.headers['content-disposition'], /^attachment; filename="smartreports-127\.0\.0\.1-plan\.pdf"$/);
      assert.equal(r.headers['cache-control'], 'no-store'); assert.equal(r.body.subarray(0, 5).toString(), '%PDF-');
      if (hasPdftotext) assert.ok(textOf(r.body).includes('Bright & Co'));
      assert.equal((await call(`/api/jobs/${withBrowser}/reports/plan.pdf`, 'someone-else')).status, 404);
    } finally { srv.close(); }
  });
  it('turns a browser that fails into a plain 503, not a crash', { skip: !chromium && 'no Chromium here' }, async () => {
    const broken = { pdf: async () => { throw new Error('boom'); } };
    const s = createJobStore({ dir: mkdtempSync(join(tmpdir(), 'pr-pdf3-')), run: async () => structuredClone(store.get('me', id).report), now: () => NOW, auditOptions: { browser: broken } });
    const j = s.submit('me', 'http://127.0.0.1:9/').id;
    for (let i = 0; i < 300 && s.get('me', j).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
    await assert.rejects(() => s.reportFile('me', j, 'all', 'pdf', {}), (e) => e.status === 503 && e.code === 'PDF_FAILED' && !/boom/.test(e.message));
  });
  it('the web page itself still prints from the browser as before', () => {
    assert.ok(reportsHtml(buildReports(store.get('me', id).report, {}), 'all', {}).includes('Print / save as PDF'));
  });
});
