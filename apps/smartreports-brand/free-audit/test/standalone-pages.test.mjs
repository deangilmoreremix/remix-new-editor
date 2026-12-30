// The pod's own pages (kept live while the host apps move to the native studio) in a real browser: they start the one studio, with the same strict
// policy as before, and nothing is blocked. Needs Chromium; skipped otherwise. The video and Browser AI bundles are built here when esbuild is present.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { runAudit } from '../src/audit.mjs';
import { findChromium } from '../src/browser/render.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';
import { goodSite, listen } from './fixture.mjs';

const exe = findChromium();
const here = fileURLToPath(new URL('.', import.meta.url));
const need = [join(here, '../src/ui/video/video.js'), join(here, '../src/ui/ai.js')];
if (!need.every(existsSync)) { try { execFileSync(process.execPath, [join(here, '../video/build-video.mjs')], { stdio: 'ignore' }); execFileSync(process.execPath, [join(here, '../browser-ai/build-ai.mjs')], { stdio: 'ignore' }); } catch { /* no esbuild */ } }
const skip = !exe ? 'no Chromium on this machine' : !need.every(existsSync) ? 'the page bundles are not built (esbuild is a dev dependency)' : false;
const NOW = Date.parse('2026-06-01T12:00:00Z');

describe('the pod\'s own pages in Chromium', { skip, timeout: 200_000 }, () => {
  let site; let web; let browser; let wp; let id; let dir;
  before(async () => {
    let sitePort; ({ server: site, port: sitePort } = await listen(goodSite));
    const report = await runAudit(`http://127.0.0.1:${sitePort}/`, {
      now: () => NOW, allowPrivate: ['127.0.0.1'], publicApi: false,
      probeTls: async () => ({ authorized: true, protocol: 'TLSv1.3', validTo: new Date(NOW + 9e9).toISOString(), issuer: 'T' }), rdap: async () => null, resolver: { resolveMx: async () => [], resolveTxt: async () => [] },
    });
    dir = mkdtempSync(join(tmpdir(), 'pr-standalone-'));
    const store = createJobStore({ dir, run: async () => report, now: () => NOW });
    const routes = createFreeAuditRoutes({ store, now: () => NOW, frameAncestors: "'self' https://smartvid.app" });
    web = http.createServer((req, res) => { if (!routes.handle(req, res, { sub: 'me' })) { res.writeHead(404); res.end(); } });
    wp = await new Promise((r) => web.listen(0, '127.0.0.1', () => r(web.address().port)));
    ({ id } = store.submit('me', `http://127.0.0.1:${sitePort}/`));
    for (let i = 0; i < 300 && store.get('me', id).status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
    browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  });
  after(async () => { if (browser) await browser.close(); if (web) web.close(); if (site) site.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

  async function visit(path) {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    const page = await ctx.newPage(); const problems = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/remotion\.pro|ERR_TUNNEL|Failed to load resource/.test(m.text())) problems.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`));
    await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.effectiveDirective} ${e.blockedURI}`)); });
    await page.goto(`http://127.0.0.1:${wp}/_gate/free-audit${path}`);
    return { page, ctx, problems, csp: () => page.evaluate(() => window.__csp.filter((x) => !/remotion\.pro/.test(x))) };
  }

  it('the audit page starts the studio from its own modules, opens a finished audit and draws the report, with nothing blocked', async () => {
    const v = await visit(`#${id}`);
    await v.page.waitForSelector('.report', { timeout: 30_000 });
    assert.ok(await v.page.locator('text=Business overview').count());
    assert.ok(await v.page.locator('main#app.sr-studio').count(), 'the studio is mounted in the page\'s own element');
    assert.ok(await v.page.locator('#sr-reports').count());
    await v.page.waitForSelector('img.shot', { state: 'attached', timeout: 10_000 }).catch(() => {});
    assert.deepEqual(v.problems, []); assert.deepEqual(await v.csp(), []);
    await v.ctx.close();
  });

  it('the report links go to the video page (a bundle of the same studio) and back, and the market page starts too', async () => {
    const v = await visit(`#${id}`);
    await v.page.waitForSelector('.report', { timeout: 30_000 });
    await v.page.click('text=Create personalized video');
    await v.page.waitForURL(/\/video\?id=/); await v.page.waitForSelector('text=Make the video', { timeout: 20_000 });
    assert.deepEqual(v.problems, []); assert.deepEqual(await v.csp(), []);
    await v.ctx.close();
    const m = await visit('/market');
    await m.page.waitForSelector('text=Scan the market', { timeout: 20_000 });
    assert.deepEqual(m.problems, []); assert.deepEqual(await m.csp(), []);
    await m.ctx.close();
  });
});
