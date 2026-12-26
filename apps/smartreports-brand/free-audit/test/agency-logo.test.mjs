// The agency logo on report covers: what is accepted and refused (judged by the bytes, never the name), that the kept copy carries nothing from the original, that it is
// only ever the owner's, and that all six reports and the package carry it in every format and still open.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { runAudit } from '../src/audit.mjs';
import { findChromium } from '../src/browser/render.mjs';
import { LOGO_MAX_BYTES, LogoRefusal, cleanLogo, processLogo, sniffImage } from '../src/logo.mjs';
import { renderReports } from '../src/reports/index.mjs';
import { REPORT_IDS, buildReports } from '../src/reports/model.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const fakes = {
  now: () => NOW, allowPrivate: ['127.0.0.1'],
  probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 90 * 86_400_000).toISOString(), issuer: 'Test CA' }),
  rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
};
const px = (w, h, bg = { r: 200, g: 30, b: 60 }) => sharp({ create: { width: w, height: h, channels: 4, background: { ...bg, alpha: 1 } } });
const png = (w = 300, h = 100) => px(w, h).png().toBuffer();
const jpeg = (w = 300, h = 100, meta) => { const s = px(w, h).flatten({ background: '#fff' }).jpeg(); return (meta ? s.withExif(meta) : s).toBuffer(); };
const webp = (w = 300, h = 100) => px(w, h).webp().toBuffer();
const refused = async (buf, re) => assert.rejects(() => processLogo(buf), (e) => e instanceof LogoRefusal && re.test(e.message), String(re));
const noise = (w, h) => { const raw = Buffer.alloc(w * h * 3); for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761 >>> 7) & 255; return sharp(raw, { raw: { width: w, height: h, channels: 3 } }); };

describe('what is accepted', () => {
  it('reads the real type from the bytes', async () => {
    assert.equal(sniffImage(await png()), 'png'); assert.equal(sniffImage(await jpeg()), 'jpeg'); assert.equal(sniffImage(await webp()), 'webp');
    assert.equal(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null); assert.equal(sniffImage(Buffer.from('GIF89a......')), null); assert.equal(sniffImage('x'), null);
  });
  it('keeps a small PNG or JPEG of a valid PNG, JPEG or WebP, shrunk to fit and never enlarged', async () => {
    const p = await processLogo(await png(1200, 400)); assert.equal(p.type, 'image/png'); assert.ok(p.width <= 600 && p.height <= 240 && p.width === 600); assert.equal(sniffImage(p.buf), 'png');
    const j = await processLogo(await jpeg(2000, 500)); assert.equal(j.type, 'image/jpeg'); assert.ok(j.width <= 600 && j.height <= 240); assert.equal(sniffImage(j.buf), 'jpeg');
    const w = await processLogo(await webp(200, 80)); assert.equal(w.type, 'image/jpeg'); assert.deepEqual([w.width, w.height], [200, 80]); // an opaque WebP is kept as a JPEG
    const clear = await processLogo(await sharp({ create: { width: 90, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.4 } } }).webp().toBuffer());
    assert.equal(clear.type, 'image/png'); assert.equal((await sharp(clear.buf).metadata()).hasAlpha, true); // a WebP with a see-through background keeps it
    const small = await processLogo(await png(64, 32)); assert.deepEqual([small.width, small.height], [64, 32]);
  });
  it('keeps what a PNG with a see-through background needs and drops nothing that matters', async () => {
    const alpha = await sharp({ create: { width: 120, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const p = await processLogo(alpha); const meta = await sharp(p.buf).metadata(); assert.equal(meta.hasAlpha, true);
  });
});

describe('what is refused', () => {
  it('SVG and GIF, whatever the file is called, and anything that is not a picture', async () => {
    await refused(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>'), /SVG files are not accepted/);
    await refused(Buffer.from('<?xml version="1.0"?><svg></svg>'), /SVG files are not accepted/);
    await refused(Buffer.from('  \n<!DOCTYPE html><html></html>'), /SVG files are not accepted/);
    await refused(Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(40)]), /GIF files are not accepted/);
    await refused(Buffer.from('this is a text file pretending to be logo.png'), /not a PNG, JPEG or WebP/);
    await refused(Buffer.alloc(0), /Choose a picture/); await refused(null, /Choose a picture/); await refused('a string', /Choose a picture/);
    await refused(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0]), /damaged|could not be read/); // the PNG signature and nothing else
    await refused(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0]), /not a PNG, JPEG or WebP/); // a wrong signature
  });
  it('a file over 300 KB, and pictures that are far too small or far too large', async () => {
    const big = await noise(900, 900).png({ compressionLevel: 0 }).toBuffer(); assert.ok(big.length > LOGO_MAX_BYTES);
    await refused(big, /too large/);
    await refused(await png(8, 8), /too small/);
    await refused(await sharp({ create: { width: 4100, height: 20, channels: 3, background: '#fff' } }).png().toBuffer(), /too large \(4100 by 20\)/);
  });
  it('a damaged file, and a polyglot with something attached after the picture', async () => {
    const good = await png(); const j = await jpeg(); const w = await webp();
    await refused(good.subarray(0, good.length - 20), /damaged or has extra data/); await refused(j.subarray(0, j.length - 30), /damaged or has extra data/); await refused(w.subarray(0, w.length - 10), /damaged or has extra data/);
    await refused(Buffer.concat([good, Buffer.from('<script>alert(1)</script>')]), /damaged or has extra data/);
    await refused(Buffer.concat([j, Buffer.from('<?php system($_GET[1]); ?>')]), /damaged or has extra data/);
    await refused(Buffer.concat([good, Buffer.from('PK\u0003\u0004zip-bytes-appended')]), /damaged or has extra data/);
    const wrongRiff = Buffer.from(w); wrongRiff.writeUInt32LE(5, 4); await refused(wrongRiff, /damaged or has extra data/);
  });
  it('markup or script text hidden inside a real picture’s metadata', async () => {
    await refused(await jpeg(200, 80, { IFD0: { Copyright: '<script>alert(1)</script>' } }), /markup or script text/);
    await refused(await jpeg(200, 80, { IFD0: { ImageDescription: 'javascript:alert(1)' } }), /markup or script text/);
  });
  it('an animated picture', async () => {
    const frames = await sharp({ create: { width: 40, height: 80, channels: 3, background: '#f00' } }).webp().toBuffer();
    const anim = await sharp(Buffer.concat([await sharp({ create: { width: 40, height: 40, channels: 3, background: '#f00' } }).raw().toBuffer(), await sharp({ create: { width: 40, height: 40, channels: 3, background: '#00f' } }).raw().toBuffer()]), { raw: { width: 40, height: 80, channels: 3, pageHeight: 40 } }).webp({ loop: 0, delay: [100, 100] }).toBuffer();
    assert.ok(frames.length > 0); await refused(anim, /Animated pictures/);
  });
});

describe('what is kept', () => {
  it('has nothing left of the original: no EXIF, no owner name, no profile, and the orientation is applied', async () => {
    const src = await jpeg(200, 80, { IFD0: { Copyright: 'SECRET-OWNER-NAME', Artist: 'Jane Photographer' } });
    assert.ok(src.includes(Buffer.from('SECRET-OWNER-NAME')));
    const p = await processLogo(src); assert.ok(!p.buf.includes(Buffer.from('SECRET-OWNER-NAME')) && !p.buf.includes(Buffer.from('Jane Photographer')));
    const meta = await sharp(p.buf).metadata(); assert.equal(meta.exif, undefined); assert.equal(meta.icc, undefined);
    const turned = await sharp(await px(100, 40).jpeg().toBuffer()).withMetadata({ orientation: 6 }).toBuffer(); // stored sideways: it should be shown 40 wide and 100 tall
    const t = await processLogo(turned); assert.deepEqual([t.width, t.height], [40, 100]); assert.equal((await sharp(t.buf).metadata()).orientation, undefined);
  });
  it('is only accepted back by the report builders when it is really a small PNG or JPEG', async () => {
    const p = await processLogo(await png());
    assert.ok(cleanLogo(p)); assert.equal(cleanLogo(null), null); assert.equal(cleanLogo({ buf: 'x', width: 1, height: 1 }), null);
    assert.equal(cleanLogo({ buf: Buffer.from('<svg></svg>'), width: 10, height: 10 }), null);
    assert.equal(cleanLogo({ ...p, width: 5000 }), null); assert.equal(cleanLogo({ ...p, width: 0 }), null); assert.equal(cleanLogo({ buf: await webp(), width: 10, height: 10 }), null);
  });
});

describe('who it belongs to', () => {
  for (const onDisk of [true, false]) {
    it(`is kept per person, replaced by a new one, and removed ${onDisk ? '(on disk)' : '(in memory)'}`, async () => {
      const dir = onDisk ? mkdtempSync(join(tmpdir(), 'pr-logo-')) : undefined;
      try {
        const store = createJobStore({ dir, run: async () => ({}), now: () => NOW });
        assert.equal(store.logoGet('alice'), null);
        const a = await store.logoSave('alice', await png(300, 100)); assert.equal(a.type, 'image/png');
        assert.ok(store.logoGet('alice')); assert.equal(store.logoGet('bob'), null, 'another person sees nothing');
        await store.logoSave('bob', await jpeg(200, 50)); assert.equal(store.logoGet('bob').type, 'image/jpeg'); assert.equal(store.logoGet('alice').type, 'image/png');
        await store.logoSave('alice', await jpeg(100, 100)); assert.equal(store.logoGet('alice').type, 'image/jpeg'); assert.deepEqual([store.logoGet('alice').width, store.logoGet('alice').height], [100, 100]);
        if (dir) assert.equal(readdirSync(dir).filter((n) => n.startsWith('agency-')).length, 2, 'one file each, the earlier one replaced');
        assert.equal(store.logoRemove('alice'), true); assert.equal(store.logoGet('alice'), null); assert.ok(store.logoGet('bob')); assert.equal(store.logoRemove('alice'), false);
        await assert.rejects(() => store.logoSave('alice', Buffer.from('<svg/>')), LogoRefusal); assert.equal(store.logoGet('alice'), null, 'a refused file keeps nothing');
      } finally { if (dir) rmSync(dir, { recursive: true, force: true }); }
    });
  }
});

let site; let report; let logo;
before(async () => {
  const l = await listen(goodSite); site = l.server;
  report = await runAudit(`http://127.0.0.1:${l.port}/`, { ...fakes, input: { name: 'Acme Plumbing' } });
  logo = await processLogo(await png(240, 90));
});
after(() => site.close());

const mediaOf = async (buf, folder) => { const z = await JSZip.loadAsync(buf); return Promise.all(Object.keys(z.files).filter((n) => n.startsWith(folder) && !z.files[n].dir).map((n) => z.files[n].async('nodebuffer'))); };

describe('the six reports and the package, in every format', () => {
  const agency = { name: 'Bright Reach', contact: 'hi@example.com' };
  for (const which of [...REPORT_IDS, 'all']) {
    it(`${which}: the logo is on the cover of the web page, Word, PowerPoint and Excel files, and each still opens`, async () => {
      const withLogo = buildReports(report, { agency, logo }); const without = buildReports(report, { agency });
      const html = (await renderReports(withLogo, which, 'html', {})).buf.toString('utf8');
      assert.ok(html.includes(`<img class="agency-logo" alt="Bright Reach logo"`) && html.includes(`src="data:image/png;base64,${logo.buf.toString('base64')}"`));
      assert.ok(!(await renderReports(without, which, 'html', {})).buf.toString('utf8').includes('agency-logo"'), 'nothing changes without a logo');
      const docx = (await renderReports(withLogo, which, 'docx', {})).buf; assert.ok((await mediaOf(docx, 'word/media/')).some((b) => b.equals(logo.buf)), 'docx carries the picture');
      const pptx = (await renderReports(withLogo, which, 'pptx', {})).buf; assert.ok((await mediaOf(pptx, 'ppt/media/')).some((b) => b.equals(logo.buf)), 'pptx carries the picture');
      const xlsx = (await renderReports(withLogo, which, 'xlsx', {})).buf; assert.ok((await mediaOf(xlsx, 'xl/media/')).some((b) => b.equals(logo.buf)), 'xlsx carries the picture');
      const wb = new ExcelJS.Workbook(); await wb.xlsx.load(xlsx); assert.ok(wb.worksheets.length >= 1);
      assert.equal((await mediaOf((await renderReports(without, which, 'xlsx', {})).buf, 'xl/media/')).length, 0);
      assert.equal((await mediaOf((await renderReports(without, which, 'docx', {})).buf, 'word/media/')).filter((b) => b.equals(logo.buf)).length, 0);
    });
  }
  it('a JPEG logo is carried as a JPEG, and the agency name in the picture’s description is plain text', async () => {
    const j = await processLogo(await jpeg(300, 100)); const evil = { name: '"><img src=x onerror=alert(1)>', contact: 'x' };
    const m = buildReports(report, { agency: evil, logo: j });
    const html = (await renderReports(m, 'audit', 'html', {})).buf.toString('utf8');
    assert.ok(html.includes('data:image/jpeg;base64,')); assert.ok(!html.includes('<img src=x onerror=alert(1)>') && html.includes('&quot;&gt;&lt;img src=x onerror=alert(1)&gt; logo'));
    assert.ok((await mediaOf((await renderReports(m, 'all', 'docx', {})).buf, 'word/media/')).some((b) => b.equals(j.buf)));
    assert.ok((await mediaOf((await renderReports(m, 'all', 'pptx', {})).buf, 'ppt/media/')).some((b) => b.equals(j.buf)));
  });
  it('a bad value passed in is dropped, not written into a file', async () => {
    for (const bad of [{ buf: Buffer.from('<svg onload=alert(1)>'), width: 10, height: 10 }, { buf: 'nope', width: 1, height: 1 }, 'x', 7]) {
      const m = buildReports(report, { agency, logo: bad }); assert.equal(m.meta.logo, null);
      assert.ok(!(await renderReports(m, 'audit', 'html', {})).buf.toString('utf8').includes('agency-logo"'));
    }
  });
});

describe('the logo routes', () => {
  let dir; let web; let port; let store; let ids = {};
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'pr-logo-routes-'));
    store = createJobStore({ dir, run: async () => structuredClone(report), now: () => NOW });
    const routes = createFreeAuditRoutes({ store, now: () => NOW });
    web = http.createServer((req, res) => { const sub = req.headers['x-test-sub'] || 'me'; if (!routes.handle(req, res, { sub })) { res.writeHead(404); res.end(); } });
    port = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    for (const sub of ['me', 'other']) { ids[sub] = store.submit(sub, 'http://127.0.0.1:9/').id; for (let i = 0; i < 300 && store.get(sub, ids[sub]).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20)); }
  });
  after(() => { web.close(); rmSync(dir, { recursive: true, force: true }); });
  const call = (method, path, { sub = 'me', body, headers } = {}) => new Promise((resolve, reject) => {
    const write = method !== 'GET';
    const rq = http.request({ host: '127.0.0.1', port, path: `/_gate/free-audit${path}`, method, headers: { 'x-test-sub': sub, ...(write ? { 'x-requested-with': 'smartreports' } : {}), ...(method === 'PUT' ? { 'content-type': 'application/octet-stream' } : {}), ...(headers || {}), ...(body ? { 'content-length': body.length } : {}) } }, (res) => {
      const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(c) }));
    });
    rq.on('error', reject); if (body) rq.write(body); rq.end();
  });
  it('refuses a save from another site’s form (no header, wrong content type) and shows nothing before one is saved', async () => {
    const good = await png();
    assert.equal((await call('PUT', '/api/agency/logo', { body: good, headers: { 'x-requested-with': 'other' } })).status, 403);
    assert.equal((await call('PUT', '/api/agency/logo', { body: good, headers: { 'content-type': 'multipart/form-data; boundary=x' } })).status, 403);
    assert.equal((await call('DELETE', '/api/agency/logo', { headers: { 'x-requested-with': '' } })).status, 403);
    assert.equal((await call('GET', '/api/agency/logo')).status, 404);
    assert.deepEqual(JSON.parse((await call('GET', '/api/agency/logo?info=1')).body.toString()), { has: false });
  });
  it('saves a valid picture for its owner only and answers with a refusal a person can read for the rest', async () => {
    const ok = await call('PUT', '/api/agency/logo', { body: await png(500, 200) }); assert.equal(ok.status, 200);
    const j = JSON.parse(ok.body.toString()); assert.equal(j.ok, true); assert.equal(j.logo.type, 'image/png'); assert.ok(j.logo.width <= 600 && j.logo.bytes < 200 * 1024);
    const mine = await call('GET', '/api/agency/logo'); assert.equal(mine.status, 200); assert.equal(mine.headers['content-type'], 'image/png'); assert.equal(sniffImage(mine.body), 'png');
    assert.match(mine.headers['cache-control'], /no-store/); assert.equal((await call('GET', '/api/agency/logo', { sub: 'other' })).status, 404);
    assert.deepEqual(JSON.parse((await call('GET', '/api/agency/logo?info=1')).body.toString()), { has: true, width: j.logo.width, height: j.logo.height }); assert.deepEqual(JSON.parse((await call('GET', '/api/agency/logo?info=1', { sub: 'other' })).body.toString()), { has: false });
    const svg = await call('PUT', '/api/agency/logo', { body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') }); assert.equal(svg.status, 415); assert.match(JSON.parse(svg.body.toString()).message, /SVG/);
    const big = await call('PUT', '/api/agency/logo', { body: Buffer.alloc(LOGO_MAX_BYTES + 5000, 7) }); assert.equal(big.status, 413);
    const poly = await call('PUT', '/api/agency/logo', { body: Buffer.concat([await png(), Buffer.from('<script>x</script>')]) }); assert.equal(poly.status, 400);
    assert.equal(sniffImage((await call('GET', '/api/agency/logo')).body), 'png', 'a refused upload does not replace the saved logo');
  });
  it('puts it on the cover of that person’s downloads, and never on another person’s', async () => {
    const mineHtml = (await call('GET', `/api/jobs/${ids.me}/reports/all.html?agency=Bright%20Reach&view=1`)).body.toString('utf8');
    assert.ok(mineHtml.includes('class="agency-logo"'));
    const theirs = (await call('GET', `/api/jobs/${ids.other}/reports/all.html?agency=Other`, { sub: 'other' })).body.toString('utf8'); assert.ok(!theirs.includes('agency-logo"'));
    const wrongOwner = await call('GET', `/api/jobs/${ids.me}/reports/all.html`, { sub: 'other' }); assert.equal(wrongOwner.status, 404);
    const docx = await call('GET', `/api/jobs/${ids.me}/reports/audit.docx`); assert.equal(docx.status, 200); assert.ok((await mediaOf(docx.body, 'word/media/')).some((b) => sniffImage(b) === 'png' && b.length < 200 * 1024));
    assert.equal((await mediaOf((await call('GET', `/api/jobs/${ids.other}/reports/audit.xlsx`, { sub: 'other' })).body, 'xl/media/')).length, 0);
  });
  it('removes it, and the next download has none', async () => {
    const d = await call('DELETE', '/api/agency/logo'); assert.equal(d.status, 200); assert.equal(JSON.parse(d.body.toString()).removed, true);
    assert.equal((await call('GET', '/api/agency/logo')).status, 404);
    assert.ok(!(await call('GET', `/api/jobs/${ids.me}/reports/all.html?view=1`)).body.toString('utf8').includes('agency-logo"'));
    assert.equal(JSON.parse((await call('DELETE', '/api/agency/logo')).body.toString()).removed, false);
  });
});

const exe = findChromium();
describe('the web page in a real browser', { skip: exe ? false : 'no Chromium here' }, () => {
  let browser;
  before(async () => { browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] }); });
  after(async () => { if (browser) await browser.close(); });
  it('shows the logo on the cover under the page’s own policy, and runs nothing from the agency name', async () => {
    const m = buildReports(report, { agency: { name: '"><img src=x onerror="window.__pwned=1">', contact: 'x' }, logo });
    const html = (await renderReports(m, 'all', 'html', {})).buf.toString('utf8');
    const page = await browser.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.setContent(html);
    const info = await page.$eval('.cover img.agency-logo', (i) => ({ ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth, h: i.naturalHeight, boxW: i.getBoundingClientRect().width }));
    assert.equal(info.ok, true); assert.equal(info.w, logo.width); assert.ok(info.boxW <= 240);
    assert.equal(await page.evaluate(() => window.__pwned || 0), 0); assert.equal(await page.$$eval('img[src="x"]', (n) => n.length), 0, 'the name did not become a picture');
    await page.setViewportSize({ width: 390, height: 800 });
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, 'no sideways scroll on a phone');
    assert.deepEqual(errs, []); await page.close();
  });
});
