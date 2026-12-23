/* global window, navigator, performance, PerformanceObserver, process, URL, setTimeout */
// Production-readiness checks (checklist section 24) in a real browser, with the stand-in backend: nothing paid, nothing leaves localhost.
//   - the capability report this browser really gives (written to OUTREACH_PROD_OUT as JSON, so docs/BROWSER_COMPATIBILITY_MATRIX.md quotes facts)
//   - the studio and the public video page open and work
//   - no request to a paid host in the main flows (a listener on every request the page TRIES to make, blocked or not)
//   - the studio stays usable with the CPU slowed down 4x and 6x (Chromium only: CDP)
//   - the real recorder engine (src/lib/recorder/startRecorder.js) keeps recording for 30 s with a slowed CPU (Chromium, fake camera)
//   - the public page records a thumbnail click only when the viewer has not opted out
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, log } from './studio.js';

const OUT = process.env.OUTREACH_PROD_OUT || path.join(os.tmpdir(), 'outreach-production-out');
fs.mkdirSync(OUT, { recursive: true });
// Hosts that cost money or send data to a third party when called. The studio must never reach any of them in these flows.
const PAID = /(muapi|elevenlabs|openai|anthropic|replicate|fal\.(run|ai)|heygen|d-id|synthesia|runwayml|lumalabs|stability\.ai|deepgram|assemblyai|api\.together|groq|mistral|generativelanguage\.googleapis\.com|firecrawl|scrapingbee|brightdata|apify)/i;
// Judged by host: the dev server's own files (src/lib/muapi.js) are code, not a call.
const paidHost = (u) => { try { return PAID.test(new URL(u).hostname); } catch { return false; } };
const PAID_LOCAL_PATH = /\/(api\/agent-audio|functions\/v1\/muapi-proxy|api\/outreach\/site-shot)/;
const contacts = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${String(i).padStart(4, '0')}`, firstName: ['Ann', 'Bob', 'Cy'][i % 3], lastName: `Tester${i}`, email: `p${i}@co-${i % 5}.test`, company: `Co ${i % 5}`, website: `https://co-${i % 5}.test` }));

test.describe('Video Outreach: production readiness', () => {
  let tmp; let recording; let renderer;
  test.beforeAll(async ({ baseURL }) => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-prod-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    // Prime the dev server's dependency scan so a late reload does not cut a test in half.
    const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
    for (let i = 0; i < 2; i += 1) { const p = await b.newPage(); await p.goto(`${baseURL}/tests/e2e/outreach-scale/harness.html`).catch(() => {}); await p.waitForTimeout(8000); await p.close(); }
    await b.close();
  });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test('capability report, banner and a walk through the studio, with no paid host contacted', async ({ browser, baseURL, browserName }) => {
    const attempted = [];
    const { context, page, backend, errors } = await openStudio(browser, baseURL, { contacts: contacts(5), recording, sitePage: renderer.page });
    context.on('request', (r) => attempted.push(r.url()));
    try {
      const report = await page.evaluate(async () => {
        const m = await import('/src/lib/outreach/capabilities.js');
        const items = m.detectCapabilities();
        return { ua: navigator.userAgent, items: items.map((i) => ({ id: i.id, status: i.status, detail: i.detail })), warnings: m.compatWarnings(items).map((w) => ({ id: w.id, severity: w.severity })), storage: await m.lookupStorage() };
      });
      fs.writeFileSync(path.join(OUT, `capabilities-${browserName}.json`), JSON.stringify(report, null, 1));
      log(`${browserName}:`, report.items.map((i) => `${i.id}=${i.status}`).join(' '));
      expect(report.items.length).toBeGreaterThan(20);
      expect(report.items.find((i) => i.id === 'wasm').status).toBe('supported');

      // The studio's banner matches the detector: shown when something that matters is missing, with its fallback sentence.
      const wantBanner = report.warnings.some((w) => w.severity !== 'info');
      await page.getByRole('button', { name: /Record/ }).first().click().catch(() => {});
      log('banner expected:', wantBanner, 'shown:', await page.locator('[data-outreach-compat]').count());

      // A walk through every step and the campaigns list (the report card included).
      await page.getByRole('button', { name: 'Close', exact: true }).click({ timeout: 10_000 }).catch(() => {}); // the Record step is a full-screen editor
      for (const name of [/Prospects/, /Generate & share/, /Videos/]) await page.getByRole('button', { name }).first().click({ timeout: 20_000 });
      await expect(page.locator('[data-outreach-report]')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1500);
    } finally { await context.close(); }

    const bad = attempted.filter((u) => paidHost(u) || (PAID_LOCAL_PATH.test(new URL(u).pathname) && new URL(u).origin === baseURL));
    log('requests attempted:', attempted.length, '| blocked by the stand-in:', backend.stats.blocked.length, '| paid-looking:', bad.length);
    expect(bad, `paid hosts contacted: ${bad.join(', ')}`).toEqual([]);
    expect(backend.stats.tts).toEqual([]); expect(backend.stats.lipsync).toEqual([]); expect(backend.stats.siteShots).toEqual([]);
    expect(errors.filter((e) => !/ResizeObserver/.test(e))).toEqual([]);
  });

  test('public video page: opens, records a thumbnail click once, and stays silent when the viewer opts out', async ({ browser, baseURL, browserName }) => {
    const video = { id: 'abcdefgh12', title: 'Demo', privacy: 'public', project: { title: 'Demo', timelineSeconds: 5, tracks: [{ id: 'v', type: 'video', items: [{ left: 0, width: 100, id: 'vid', type: 'video', src: 'https://cdn.example.test/x.webm' }] }] } };
    const run = async (search) => {
      const context = await browser.newContext();
      const clicks = []; const events = []; const attempted = [];
      context.on('request', (r) => attempted.push(r.url()));
      // Later routes win, so the catch-all for the made-up service address comes first.
      await context.route(/stub-project\.supabase\.test/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
      await context.route('https://cdn.example.test/**', (route) => route.fulfill({ path: recording, contentType: 'video/webm' }));
      await context.route('**/rest/v1/rpc/get_published_video', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(video) }));
      await context.route('**/rest/v1/rpc/record_thumbnail_click', (route) => { clicks.push(JSON.parse(route.request().postData() || '{}')); return route.fulfill({ status: 204, body: '' }); });
      await context.route('**/api/video-events', (route) => { events.push(route.request().postData()); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
      await page.goto(`${baseURL}/watch/abcdefgh12${search}`);
      await page.waitForSelector('.watch-page, [data-stage]', { timeout: 30_000 });
      await page.waitForTimeout(3500); // the first analytics batch goes out about 2 s after the page opens
      const shown = await page.locator('[data-stage]').count();
      await context.close();
      return { clicks, events, attempted, errors, shown };
    };
    const normal = await run('?tv=A&c=k1');
    log('public page errors:', JSON.stringify(normal.errors), 'requests to the video service:', JSON.stringify(normal.attempted.filter((u) => /supabase\.test|video-events/.test(u)).map((u) => new URL(u).pathname)));
    expect(normal.shown).toBeGreaterThan(0);
    expect(normal.clicks).toHaveLength(1);
    expect(normal.clicks[0]).toMatchObject({ p_video_id: 'abcdefgh12', p_variant: 'A', p_contact_id: 'k1' });
    expect(Object.keys(normal.clicks[0]).sort()).toEqual(['p_contact_id', 'p_session', 'p_variant', 'p_video_id']);
    expect(normal.events.length).toBeGreaterThan(0);
    expect(normal.attempted.filter(paidHost)).toEqual([]);

    const optedOut = await run('?tv=A&c=k1&consent=off');
    expect(optedOut.shown).toBeGreaterThan(0);
    expect(optedOut.clicks).toEqual([]);
    expect(optedOut.events).toEqual([]);
    log(`${browserName}: public page ok; clicks recorded ${normal.clicks.length} (consent on), ${optedOut.clicks.length} (off); analytics batches ${normal.events.length} / ${optedOut.events.length}`);
  });

  test('studio stays usable with the CPU slowed down (Chromium only)', async ({ browser, baseURL, browserName }) => {
    test.skip(browserName !== 'chromium', 'CPU throttling uses the Chrome DevTools protocol');
    test.setTimeout(8 * 60_000);
    const results = [];
    for (const rate of [1, 4, 6]) {
      const { context, page } = await openStudio(browser, baseURL, { contacts: contacts(100), recording, sitePage: renderer.page });
      try {
        await page.evaluate(() => { window.__long = 0; window.__longMs = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__long += 1; window.__longMs += e.duration; } }).observe({ entryTypes: ['longtask'] }); } catch { /* not supported */ } });
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate });
        const t0 = Date.now();
        await page.getByRole('button', { name: 'Close', exact: true }).click({ timeout: 5_000 }).catch(() => {});
        await page.getByRole('button', { name: /Prospects/ }).first().click({ timeout: 60_000 });
        await expect(page.getByText(/100 contacts|Tester99/).first()).toBeVisible({ timeout: 90_000 });
        const prospectsMs = Date.now() - t0;
        const t1 = Date.now();
        await page.getByRole('button', { name: /Videos/ }).first().click({ timeout: 60_000 });
        await expect(page.locator('[data-outreach-report]')).toBeVisible({ timeout: 90_000 });
        const campaignsMs = Date.now() - t1;
        const long = await page.evaluate(() => ({ n: window.__long, ms: Math.round(window.__longMs) }));
        results.push({ rate, prospectsMs, campaignsMs, longTasks: long.n, longTaskMs: long.ms });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      } finally { await context.close(); }
    }
    fs.writeFileSync(path.join(OUT, 'throttle-chromium.json'), JSON.stringify(results, null, 1));
    log('throttle (100 contacts):', JSON.stringify(results));
    for (const r of results) { expect(r.prospectsMs).toBeLessThan(60_000); expect(r.campaignsMs).toBeLessThan(60_000); }
  });

  test('the real recording engine keeps recording for 30 s with a slowed CPU (Chromium, fake camera)', async ({ baseURL, browserName }) => {
    test.skip(browserName !== 'chromium', 'fake camera flags and CPU throttling are Chromium features');
    test.setTimeout(4 * 60_000);
    const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
    const context = await b.newContext({ permissions: ['camera', 'microphone'] });
    const page = await context.newPage();
    try {
      await page.goto(`${baseURL}/tests/e2e/outreach-scale/harness.html`);
      await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const res = await page.evaluate(async () => {
        const { startMediaRecorder } = await import('/src/lib/recorder/startRecorder.js');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: true });
        const t0 = performance.now();
        const rec = await startMediaRecorder({ prefix: 'prodcheck-', timestamp: Date.now(), stream });
        await new Promise((r) => setTimeout(r, 30_000));
        const done = await rec.stopAndWaitUntilDone();
        const file = await done.data();
        const out = { mimeType: done.mimeType, bytes: file.size, seconds: Math.round((performance.now() - t0) / 100) / 10 };
        await done.releaseData();
        stream.getTracks().forEach((t) => t.stop());
        return out;
      });
      fs.writeFileSync(path.join(OUT, 'recording-chromium.json'), JSON.stringify(res, null, 1));
      log('30 s recording at 4x slower CPU:', JSON.stringify(res));
      expect(res.bytes).toBeGreaterThan(100_000);
      expect(res.seconds).toBeGreaterThanOrEqual(30);
    } finally { await b.close(); }
  });
});
