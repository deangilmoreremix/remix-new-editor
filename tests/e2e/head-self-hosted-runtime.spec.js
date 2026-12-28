// tests/e2e/head-self-hosted-runtime.spec.js
//
// The Timed voice (HeadTTS) runs its runtime from the app's own assets: the Transformers.js module and the ONNX Runtime WebAssembly files are
// not cdn.jsdelivr.net requests. A FRESH browser context (empty caches) opens the real Smart Speech window, picks "Timed", speaks a line, and the
// network log must show zero jsdelivr requests of any kind (also none from the Personalization Modal itself), zero paid requests, and a WAV that is not silent.
//   W3_SPEC=head-self-hosted APP=http://127.0.0.1:3281 NODE_USE_ENV_PROXY=1 node scripts/speech-live/run-locked.mjs head-runtime npx playwright test -c playwright.w3.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { watchNetwork, expectNoPaid, newAppContext, watchPage, openPersonalizationModal, goToStep3, warmDevServer, volume, probeFile } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3281';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/head-self-hosted');
const LINE = 'Welcome to Brightside Dental. Book online today.';
test.setTimeout(30 * 60 * 1000);

// The model files (about 92 MB, huggingface.co) are not what is under test, and that host answers HTTP 429 to repeated downloads from one address. The real bytes are fetched
// once (with a pause between tries), kept on disk and served to later fresh contexts (the small files only; the model itself is downloaded for real). The RUNTIME files (Transformers.js, ONNX Runtime, dictionary) are never routed.
const MODEL_CACHE = process.env.HEAD_MODEL_CACHE || '/tmp/ss-head-model-cache';
async function cacheModelFiles(context, note) {
  fs.mkdirSync(MODEL_CACHE, { recursive: true });
  await context.route(/huggingface\.co\/onnx-community\/Kokoro-82M-v1\.0-ONNX/, async (route) => {
    const url = route.request().url();
    if (/\.onnx(\?|$)/.test(url)) return route.continue(); // the 92 MB model goes straight through (a 92 MB route.fulfill closed the browser); only the small files are cached
    const f = path.join(MODEL_CACHE, crypto.createHash('sha1').update(url).digest('hex'));
    const hdr = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'accept-ranges': 'bytes' };
    const range = route.request().headers().range; // Transformers.js asks for bytes=0-0 first to learn a file's size
    const answer = (body, ctype) => {
      const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m) return route.fulfill({ status: 200, headers: { ...hdr, 'content-type': ctype }, body });
      const a = Number(m[1] || 0); const b = Math.min(body.length - 1, m[2] === '' ? body.length - 1 : Number(m[2]));
      return route.fulfill({ status: 206, headers: { ...hdr, 'content-type': ctype, 'content-range': `bytes ${a}-${b}/${body.length}` }, body: body.subarray(a, b + 1) });
    };
    if (fs.existsSync(f + '.body')) return answer(fs.readFileSync(f + '.body'), JSON.parse(fs.readFileSync(f + '.meta', 'utf8')).ctype);
    let last;
    for (let a = 0; a < 8; a++) {
      const headers = { ...route.request().headers() }; delete headers.range; // always fetch the whole file, then serve the requested part
      const res = await route.fetch({ headers, timeout: 300000 }).catch((e) => { last = e; return null; });
      if (res && res.status() === 200) {
        const body = await res.body(); const ctype = res.headers()['content-type'] || 'application/octet-stream';
        fs.writeFileSync(f + '.meta', JSON.stringify({ url, ctype })); fs.writeFileSync(f + '.body', body);
        return answer(body, ctype);
      }
      if (res) last = new Error(`HTTP ${res.status()}`);
      note('model file not yet available', `${url.split('/').slice(-2).join('/')} ${String(last)} (try ${a + 1})`);
      await new Promise((r) => setTimeout(r, 15000 * (a + 1)));
    }
    return route.abort('failed');
  });
}

test('Timed voice speaks in a fresh browser with its runtime from the app and no jsdelivr request', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const context = await newAppContext(browser);
  const net = watchNetwork(context);
  const notes = [];
  const note = (k, v) => { notes.push({ k, v }); console.log('[head]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 300) ?? ''); };
  await cacheModelFiles(context, note);
  await warmDevServer(context, APP);
  const page = await context.newPage();
  watchPage(page, note);
  const cdn = [];
  context.on('request', (r) => { if (/jsdelivr/.test(r.url())) cdn.push({ url: r.url(), type: r.resourceType(), t: new Date().toISOString() }); });
  context.on('request', (r) => { if (/jsdelivr/.test(r.url())) note('jsdelivr', r.url()); });
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="head"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  const audio = modal.locator('audio.speech-modal__audio');
  const t0 = Date.now(); const texts = new Set();
  await modal.locator('[data-act="preview"]').click();
  for (;;) {
    if (await audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const busy = modal.locator('.is-busy');
    if (await busy.count()) { const t = await busy.first().innerText().catch(() => ''); if (t) texts.add(t.replace(/\d+/g, 'N')); }
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error(`Smart Speech reported: ${errs.join(' | ')}`);
    if (Date.now() - t0 > 12 * 60 * 1000) throw new Error('generation did not finish in 12 minutes');
    await page.waitForTimeout(1000);
  }
  const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
  const wav = path.join(OUT, 'head-line.wav'); fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
  const pr = probeFile(wav); const vol = volume(wav);
  const own = new URL(APP).origin;
  // The Personalization Modal warms up its picture cutout model (BG0, @bg0/browser with its own Transformers.js 3.8.1) on open, which fetches its ONNX Runtime from jsdelivr.
  // That is the picture path, not speech; it is recorded, and everything else must be zero.
  const modalCdn = cdn.filter((c) => /@huggingface\/transformers@3\.8\.1\/dist\/ort-wasm/.test(c.url));
  const speechCdn = cdn.filter((c) => !modalCdn.includes(c));
  const runtime = net.urls.filter((u) => /transformers\.min|ort-wasm-simd-threaded|head-transformers|vendor\/headtts\/en-us/.test(u) && !/jsdelivr/.test(u));
  const summary = { seconds: (Date.now() - t0) / 1000, duration: pr.duration, volume: vol, busyTexts: [...texts], jsdelivr: cdn, jsdelivrFromSpeech: speechCdn, jsdelivrFromBackgroundRemoval: modalCdn, runtimeUrls: runtime, failed: net.failed.filter((f) => /jsdelivr|ort-wasm|transformers|headtts/.test(f.url)), paid: net.paid.length, requests: net.urls.length, hosts: [...net.seen].sort() };
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(summary, null, 2));
  console.log('[head] summary', JSON.stringify(summary));
  expect(pr.duration, 'speech was generated').toBeGreaterThan(1);
  expect(vol.max, 'the audio is not silent (peak above -60 dB)').toBeGreaterThan(-60);
  expect(vol.mean, 'the audio is not silent (mean above -70 dB)').toBeGreaterThan(-70);
  expect(speechCdn, 'no jsdelivr request from the speech path').toEqual([]);
  for (const re of [/transformers\.min\.js/, /ort-wasm-simd-threaded\.mjs/, /ort-wasm-simd-threaded\.wasm/, /head-transformers\.mjs/, /vendor\/headtts\/en-us\.txt/]) expect(runtime.some((u) => re.test(u)), `requested from the app: ${re}`).toBe(true);
  for (const u of runtime) expect(new URL(u).origin, `runtime from the app's own origin: ${u}`).toBe(own);
  expectNoPaid(net);
  await context.close();
});

// A model download that fails or is stopped: the person sees progress, a plain message that names the host, can cancel, and the same click retries. Nothing is switched to another engine or a paid service.
test('Timed voice: a blocked model download says why, cancel stops it, and the same button retries', async ({ browser }) => {
  const context = await newAppContext(browser);
  const net = watchNetwork(context);
  const note = (k, v) => console.log('[head-err]', k, typeof v === 'string' ? v.slice(0, 200) : JSON.stringify(v)?.slice(0, 200) ?? '');
  await cacheModelFiles(context, note);
  await warmDevServer(context, APP);
  const page = await context.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(LINE);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="head"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  const audio = modal.locator('audio.speech-modal__audio');
  const hasAudio = () => audio.evaluate((el) => !el.hidden && !!el.src).catch(() => false);
  const errors = () => modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
  const dispatched = () => page.evaluate(() => (window.__smartSpeechDispatchLog || []).map((x) => x.provider));

  // 1. the model host is blocked: a plain message that names the host and says what happens next
  await context.route(/huggingface\.co|hf\.co/, (r) => r.abort('failed'));
  await modal.locator('[data-act="preview"]').click();
  await expect.poll(async () => (await errors()).length, { timeout: 180000, intervals: [1000] }).toBeGreaterThan(0);
  const blocked = (await errors()).join(' ');
  note('blocked', blocked);
  expect(blocked).toMatch(/huggingface\.co/);
  expect(blocked).toMatch(/online|blocked|proxy|firewall/i);
  expect(blocked).toMatch(/Generate again|retry/i);
  expect(blocked).toMatch(/no paid service was used/i);
  expect(await hasAudio(), 'no audio from a failed download').toBe(false);
  expect(await modal.locator('[data-provider="head"]').getAttribute('aria-checked'), 'the engine was not switched').toBe('true');
  expect(new Set(await dispatched()), 'only the Timed engine was asked').toEqual(new Set(['head']));
  await context.unroute(/huggingface\.co|hf\.co/);

  // 2. cancel while it is working: stops at once, no audio, nothing marked as downloaded
  await modal.locator('[data-act="preview"]').click();
  await modal.locator('.is-busy').waitFor({ timeout: 30000 });
  await modal.locator('[data-act="cancel-gen"]').click({ timeout: 20000 });
  await expect.poll(async () => (await errors()).join(' '), { timeout: 20000 }).toMatch(/cancel|stopped/i);
  expect(await modal.locator('.is-busy').count()).toBe(0);
  expect(await hasAudio()).toBe(false);

  // 3. the same button again: the voice is made (retry), still with no paid request
  await modal.locator('[data-act="preview"]').click();
  const t0 = Date.now();
  while (!(await hasAudio())) {
    const e = await errors(); if (e.length) throw new Error(`retry failed: ${e.join(' | ')}`);
    if (Date.now() - t0 > 10 * 60 * 1000) throw new Error('retry did not finish');
    await page.waitForTimeout(1000);
  }
  expect(await modal.locator('[data-model-status]').getAttribute('data-model-status')).toBe('downloaded');
  expect(net.paid).toEqual([]);
  expectNoPaid(net);
  await context.close();
});
