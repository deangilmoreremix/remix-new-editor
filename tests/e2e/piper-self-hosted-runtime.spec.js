// tests/e2e/piper-self-hosted-runtime.spec.js
//
// Piper's phonemiser runtime (piper_phonemize.wasm/.data) is the app's own pinned copy, not a cdn.jsdelivr.net request.
// Five consecutive FRESH browser contexts (empty OPFS and HTTP cache, so the runtime is really fetched each time): the real Smart Speech window speaks a line with Piper,
// and the network log must show the runtime files fetched from the app's own origin, none from jsdelivr, and no paid request.
//   W3_SPEC=piper-self-hosted APP=http://127.0.0.1:3281 NODE_USE_ENV_PROXY=1 node scripts/speech-live/run-locked.mjs piper-runtime npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { watchNetwork, expectNoPaid, newAppContext, watchPage, openPersonalizationModal, goToStep3, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3281';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/piper-self-hosted');
const RUNS = Number(process.env.PIPER_RUNS || 5);
test.setTimeout(60 * 60 * 1000);

// The voice FILE (about 60 MB, from huggingface.co) is not what is under test and the host rate-limits (HTTP 429) five downloads in a row: the real bytes are fetched once, kept on disk,
// and served to the next fresh contexts. The runtime files (piper_phonemize.*) are never routed: they are requested from the app every time.
const VOICE_CACHE = process.env.PIPER_VOICE_CACHE || '/tmp/ss-piper-voice-cache';
async function cacheVoiceFiles(context) {
  fs.mkdirSync(VOICE_CACHE, { recursive: true });
  await context.route(/huggingface\.co\/diffusionstudio\/piper-voices\//, async (route) => {
    const url = route.request().url();
    const f = path.join(VOICE_CACHE, crypto.createHash('sha1').update(url).digest('hex'));
    if (fs.existsSync(f + '.body')) { const meta = JSON.parse(fs.readFileSync(f + '.meta', 'utf8')); return route.fulfill({ status: 200, headers: meta.headers, body: fs.readFileSync(f + '.body') }); }
    let last;
    for (let a = 0; a < 6; a++) {
      const res = await route.fetch({ timeout: 300000 }).catch((e) => { last = e; return null; });
      if (res && res.ok()) {
        const body = await res.body();
        fs.writeFileSync(f + '.meta', JSON.stringify({ url, headers: { 'content-type': res.headers()['content-type'] || 'application/octet-stream', 'access-control-allow-origin': '*' } }));
        fs.writeFileSync(f + '.body', body);
        return route.fulfill({ status: 200, headers: { 'content-type': res.headers()['content-type'] || 'application/octet-stream', 'access-control-allow-origin': '*' }, body });
      }
      if (res) last = new Error(`HTTP ${res.status()}`);
      await new Promise((r) => setTimeout(r, 4000 * (a + 1)));
    }
    return route.abort('failed').finally(() => console.log('[piper-runtime] voice file not available:', url, String(last)));
  });
}

test('Piper speaks in %d fresh browsers with the runtime from the app\'s own assets and no jsdelivr request'.replace('%d', String(RUNS)), async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  for (let i = 1; i <= RUNS; i++) {
    const context = await newAppContext(browser);
    await cacheVoiceFiles(context);
    const net = watchNetwork(context);
    const notes = [];
    const note = (k, v) => notes.push({ k, v });
    if (i === 1) await warmDevServer(context, APP);
    const page = await context.newPage();
    watchPage(page, note);
    const cdnInitiators = [];
    context.on('request', (r) => { if (/jsdelivr/.test(r.url())) { let frame = ''; try { frame = r.frame()?.url() || ''; } catch { frame = 'worker'; } cdnInitiators.push({ url: r.url().split('/').slice(-1)[0], frame: frame.slice(0, 80), workers: page.workers().map((w) => w.url().split('/').pop().slice(0, 40)), type: r.resourceType() }); } });
    const root = await openPersonalizationModal(page, APP, note);
    await root.locator('#guided-business-name-step1').fill('Brightside Dental', { timeout: 60000 }).catch(() => {});
    await goToStep3(page, root);
    await root.locator('[data-testid="free-content-toggle"]').click();
    await root.locator('[data-testid="fc-script"]').fill('Welcome to Brightside Dental. Book online today.');
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill('Welcome to Brightside Dental. Book online today.');
    const t0 = Date.now();
    await modal.locator('[data-act="preview"]').click();
    let duration = 0;
    for (;;) {
      const ok = await modal.locator('audio.speech-modal__audio').evaluate((el) => (!el.hidden && !!el.src ? el.src : '')).catch(() => '');
      if (ok) { duration = await modal.locator('audio.speech-modal__audio').evaluate((el) => new Promise((r) => { if (el.duration > 0) return r(el.duration); el.addEventListener('loadedmetadata', () => r(el.duration), { once: true }); setTimeout(() => r(0), 15000); })); break; }
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) throw new Error(`run ${i}: Smart Speech reported: ${errs.join(' | ')}`);
      if (Date.now() - t0 > 10 * 60 * 1000) throw new Error(`run ${i}: generation did not finish`);
      await page.waitForTimeout(1500);
    }
    const runtimeUrls = net.urls.filter((u) => /piper_phonemize/.test(u));
    const cdn = net.urls.filter((u) => /jsdelivr/.test(u));
    const failed = net.failed.filter((f) => /piper_phonemize|piper-wasm/.test(f.url));
    const failedOther = net.failed.filter((f) => /jsdelivr/.test(f.url) && !/piper/.test(f.url));
    results.push({ run: i, seconds: (Date.now() - t0) / 1000, audioSec: duration, runtimeUrls, jsdelivrRequests: cdn, cdnInitiators, failedRuntime: failed, failedOtherCdn: failedOther, paid: net.paid.length, requests: net.urls.length });
    console.log('[piper-runtime]', JSON.stringify(results.at(-1)));
    expect(duration, `run ${i}: speech was generated`).toBeGreaterThan(0.5);
    expect(runtimeUrls.length, `run ${i}: the runtime files were requested (fresh context)`).toBeGreaterThanOrEqual(2);
    for (const u of runtimeUrls) expect(new URL(u).origin, `run ${i}: runtime from the app's own origin: ${u}`).toBe(new URL(APP).origin);
    expect(cdn.filter((u) => /piper_phonemize|piper-wasm/.test(u)), `run ${i}: no jsdelivr request for the Piper runtime`).toEqual([]);
    expect(failed, `run ${i}: no failed runtime request`).toEqual([]);
    expectNoPaid(net);
    await context.close();
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ app: APP, runs: results }, null, 2));
});
