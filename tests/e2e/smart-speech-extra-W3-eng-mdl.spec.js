// tests/e2e/smart-speech-extra-W3-eng-mdl.spec.js
//
// Wave 3: model manager (MDL), security and privacy (SEC) and engine facts (ENG), in the REAL Smart Speech window, nothing mocked except
// where a test says so in its own title (a network interruption made with a route; a GPU device loss armed in the real worker).
// Run: node scripts/speech-live/run-locked.mjs w3-eng npx playwright test -c playwright.smart-speech.config.js tests/e2e/smart-speech-extra-W3-eng-mdl.spec.js
// APP=http://127.0.0.1:3221   Evidence: docs/evidence/smart-speech/wave3-engines-models/
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchPage, openPersonalizationModal, goToStep3, warmDevServer, whisperFiles, volume } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3221';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-engines-models');
const MARK = 'Zebrafish Quuxlington'; // a recipient-style name that must never reach a log or a request
const SUPER = /huggingface\.co\/Supertone\/supertonic-3\/resolve\/[0-9a-f]+\/onnx\//;
// The Personalizer page itself prefetches an image model (BiRefNet) when it opens; this file is about the speech engines.
const SPEECH_MODEL = /kokoro|supertonic|piper|sherpa|csukuangfj|whisper|rhasspy|diffusionstudio|vits|espeak|opus-mt|m2m100/i;
const speechModelRequests = () => requests.filter((r) => /huggingface\.co|hf\.co/.test(r.url) && SPEECH_MODEL.test(r.url));
const FREE = new Set(['local', 'multi', 'head', 'piper', 'sherpa']);
fs.mkdirSync(OUT, { recursive: true });
const save = (name, obj) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 2));

test.setTimeout(60 * 60 * 1000);
test.describe.configure({ mode: 'serial' });

let ctx, page, cdp, root, modal, L;
let declineNext = false;
const notes = []; const consoleLines = []; const requests = []; const dialogs = []; const workers = [];
const note = (k, v) => { notes.push({ t: new Date().toISOString(), k, v }); console.log('[w3]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };

/** Resident memory of every process of this browser (renderer + workers' renderer, GPU, browser), MB. */
async function browserRssMB() {
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
  let kb = 0;
  for (const p of processInfo) { try { kb += Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${p.id}/status`, 'utf8'))?.[1] || 0); } catch { /* gone */ } }
  return Math.round(kb / 1024);
}
/** A second, light page (no Personalizer) of the same browser for the engine runs: the Personalizer page already holds about 4.7 GB, and a model load next to it crashed the tab. Same origin, so the same model storage. */
async function openLite() {
  const lp = await ctx.newPage();
  lp.on('dialog', (d) => { dialogs.push({ type: d.type(), message: d.message() }); d.accept(); });
  lp.on('console', (m) => consoleLines.push(m.text()));
  lp.on('request', (r) => requests.push({ url: r.url(), method: r.method(), post: r.postData() || '' }));
  lp.on('worker', (w) => workers.push(w.url()));
  await lp.goto(`${APP}/outcomes?dev`, { waitUntil: 'domcontentloaded' });
  await lp.waitForTimeout(6000);
  return lp;
}
const setMode = (m) => L.evaluate((v) => localStorage.setItem('remix.models.runMode', v), m);
const mm = () => modal.locator('[data-testid="model-manager"]');
const status = () => mm().locator('[data-mm-status]').innerText();

test.beforeAll(async ({ browser }) => {
  ctx = await newAppContext(browser);
  await ctx.addInitScript(() => {
    window.__long = []; window.__maxGap = 0;
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); } catch { /* unsupported */ }
    let last = performance.now();
    const tick = (t) => { window.__maxGap = Math.max(window.__maxGap, t - last); last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await warmDevServer(ctx, APP);
  cdp = await browser.newBrowserCDPSession();
  page = await ctx.newPage();
  watchPage(page, note);
  page.removeAllListeners('dialog'); // one dialog policy: accept, unless a test says the next question is declined
  page.on('dialog', (d) => { dialogs.push({ type: d.type(), message: d.message() }); if (declineNext) { declineNext = false; d.dismiss(); } else d.accept(); });
  page.on('console', (m) => consoleLines.push(m.text()));
  page.on('request', (r) => requests.push({ url: r.url(), method: r.method(), post: r.postData() || '' }));
  page.on('worker', (w) => workers.push(w.url()));
});
test.afterAll(async () => { save('run-notes.json', notes); await ctx?.close().catch(() => {}); });

test('W1 window opens local-first, models are not downloaded on open, capabilities are detected (MDL-001..006, MDL-033, SEC-002, SEC-016)', async () => {
  root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(`Hi ${MARK}, welcome to Acme Dental.`);
  await root.locator('[data-testid="fc-speak-script"]').click();
  modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  const chosen = await modal.locator('[data-provider][aria-checked="true"]').getAttribute('data-provider');
  note('default provider', chosen);
  expect(FREE.has(chosen), `default provider ${chosen} runs in the browser and is free`).toBe(true);
  expect(speechModelRequests(), 'no speech model was requested when the window opened').toHaveLength(0);

  await modal.locator('[data-testid="mm-toggle"]').click();
  await mm().waitFor();
  await expect(mm().locator('[data-mm-cap="webgpu"]')).toBeVisible({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelector('[data-mm-cap="encoder-h264"]'), null, { timeout: 20000 });
  const caps = await mm().locator('[data-mm-cap]').evaluateAll((els) => Object.fromEntries(els.map((e) => [e.dataset.mmCap, e.dataset.value])));
  note('capabilities as shown in the panel', caps);
  const truth = await page.evaluate(async () => ({
    wasm: typeof WebAssembly === 'object', gpu: !!navigator.gpu && !!(await navigator.gpu.requestAdapter().catch(() => null)),
    cores: navigator.hardwareConcurrency, h264: !!window.VideoEncoder && (await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 2e6, framerate: 30 }).catch(() => ({}))).supported === true,
    recorder: typeof MediaRecorder === 'function', opfs: typeof navigator.storage?.getDirectory === 'function', est: await navigator.storage.estimate(),
  }));
  expect(caps.wasm).toBe(truth.wasm ? 'yes' : 'no');
  expect(caps.webgpu).toBe(truth.gpu ? 'yes' : 'no');
  expect(caps.cores).toBe(String(truth.cores));
  expect(caps['encoder-h264']).toBe(truth.h264 ? 'yes' : 'no');
  expect(caps['encoder-recorder']).toBe(truth.recorder ? 'yes' : 'no');
  expect(caps.opfs).toBe(truth.opfs ? 'yes' : 'no');
  expect(Number(caps['storage-quota'])).toBeGreaterThan(0);
  expect(Math.abs(Number(caps['storage-quota']) - Math.floor(truth.est.quota / 1048576))).toBeLessThan(5);
  expect(caps.simd).toBe('yes');
  save('capabilities.json', { shownInPanel: caps, measuredDirectly: truth, userAgent: await page.evaluate(() => navigator.userAgent) });
  await page.screenshot({ path: path.join(OUT, 'model-manager-capabilities.png') });
  expect(speechModelRequests(), 'opening the manager downloaded no speech model').toHaveLength(0);
});

test('W2 consent first, storage limit, progress, cancel, interruption and resume, integrity (MDL-007..013, MDL-028, MDL-029, MDL-031, MDL-032, SEC-015)', async () => {
  const dl = mm().locator('[data-testid="mm-download"]').first();
  // 1. declined: nothing is requested, and the question names the size
  dialogs.length = 0;
  declineNext = true;
  await dl.click();
  await expect.poll(() => status()).toMatch(/not started/i);
  note('consent question', dialogs[0]);
  expect(dialogs[0].message).toMatch(/\d+ MB/);
  expect(requests.filter((r) => SUPER.test(r.url)), 'declined: no model file was requested').toHaveLength(0);

  // 2. the storage limit stops a download before it starts
  await mm().locator('[data-testid="mm-limit"]').fill('100');
  await mm().locator('[data-act="mm-save-limit"]').click();
  await dl.click();
  await expect(mm().locator('[data-mm-error]')).toContainText(/storage limit \(100 MB\)/, { timeout: 15000 });
  note('limit error', await mm().locator('[data-mm-error]').innerText());
  expect(requests.filter((r) => SUPER.test(r.url)), 'over the limit: nothing was downloaded').toHaveLength(0);
  await page.screenshot({ path: path.join(OUT, 'model-manager-limit-block.png') });
  await mm().locator('[data-testid="mm-limit"]').fill('0');
  await mm().locator('[data-act="mm-save-limit"]').click();

  // 3. start, watch progress rise, press Cancel; the part is kept
  const seenReq = [];
  await page.route(SUPER, async (route) => { seenReq.push({ url: route.request().url(), range: route.request().headers().range || '' }); await route.continue(); });
  await mm().locator('[data-act="mm-download"]').first().click();
  const samples = [];
  for (let i = 0; i < 400; i++) {
    const v = await mm().locator('[data-mm-progress]').getAttribute('data-mm-progress').catch(() => null);
    if (v != null) samples.push(Number(v));
    if (samples.length && samples.at(-1) >= 20) break;
    await page.waitForTimeout(150);
  }
  note('progress samples (percent)', samples);
  expect(new Set(samples).size, 'progress moved through several values').toBeGreaterThanOrEqual(3);
  await page.screenshot({ path: path.join(OUT, 'model-manager-downloading.png') });
  // a second click while busy must not start a second download of the same file
  await page.evaluate(() => { const b = document.querySelector('[data-act="mm-download"]'); b?.click(); b?.click(); });
  await mm().locator('[data-act="mm-cancel"]').click();
  await expect.poll(() => status(), { timeout: 20000 }).toMatch(/Cancelled/);
  const partialAfterCancel = await page.evaluate(async () => { const c = await caches.open('remix-model-partials'); let n = 0; for (const k of await c.keys()) n += (await (await c.match(k)).blob()).size; return n; });
  note('bytes kept after Cancel', partialAfterCancel);
  expect(partialAfterCancel).toBeGreaterThan(1_000_000);
  await expect(mm().locator('[data-mm-pack-status]')).toHaveAttribute('data-mm-pack-status', /partial|missing/);
  const firstFile = seenReq.filter((r) => /duration_predictor|text_encoder|vector_estimator|vocoder/.test(r.url));
  const dupes = Object.values(firstFile.reduce((a, r) => ({ ...a, [r.url]: (a[r.url] || 0) + 1 }), {})).filter((n) => n > 1);
  expect(dupes, 'one request per file while it downloads (no duplicate downloads)').toHaveLength(0);

  // 4. Continue: the first resumed request carries a Range from where it stopped; then the network drops once (a short body), and Try again resumes again
  await page.unroute(SUPER);
  let cut = false; const resumed = [];
  await page.route(SUPER, async (route) => {
    const u = route.request().url(); const range = route.request().headers().range || '';
    resumed.push({ file: u.split('/').pop(), range });
    if (!cut && /vector_estimator/.test(u) && range) { // the connection ends early on the resumed request: only the first 40 MB of the rest arrive
      cut = true;
      const r = await route.fetch();
      const body = (await r.body()).subarray(0, 40 * 1048576);
      await route.fulfill({ status: 206, headers: { 'content-type': 'application/octet-stream' }, body });
      return;
    }
    await route.continue();
  });
  dialogs.length = 0;
  await mm().locator('[data-act="mm-download"]').first().click();
  await expect(mm().locator('[data-mm-error]')).toBeVisible({ timeout: 240000 });
  note('error after the dropped connection', await mm().locator('[data-mm-error]').innerText());
  await expect(mm().locator('[data-mm-error]')).toContainText(/Try again to continue/);
  await expect(mm().locator('[data-testid="mm-retry"]')).toBeVisible();
  await expect(mm().locator('[data-act="mm-delete-partial"]')).toBeVisible(); // the recovery choices
  await page.screenshot({ path: path.join(OUT, 'model-manager-interrupted-recovery.png') });
  await expect(mm().locator('[data-mm-pack-status]')).toHaveAttribute('data-mm-pack-status', 'partial');
  note('pack status line', await mm().locator('[data-mm-pack-status]').innerText());
  await mm().locator('[data-testid="mm-retry"]').click();
  await expect(mm().locator('[data-mm-pack-status]')).toHaveAttribute('data-mm-pack-status', 'ready', { timeout: 300000 });
  note('status after resume', await status());
  const ranges = resumed.filter((r) => r.range);
  note('requests that carried a Range header', ranges);
  expect(ranges.length, 'the resumed download asked for the rest of the file only').toBeGreaterThanOrEqual(1);
  expect(await status()).toMatch(/continued from/);

  // 5. every stored file really has the pinned size and SHA-256 (checked here independently of the manager)
  const check = await page.evaluate(async () => {
    const { PACKS } = await import('/src/lib/editor/agent/modelManager.js');
    const pack = PACKS.supertonic; const c = await caches.open(pack.cacheName); const rows = [];
    for (const f of pack.files) {
      const buf = await (await c.match(f.url)).arrayBuffer();
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('');
      rows.push({ file: f.name, bytes: buf.byteLength, pinnedBytes: f.bytes, sha256: h, pinned: f.sha256, ok: h === f.sha256 && buf.byteLength === f.bytes });
    }
    return { revision: pack.revision, cacheName: pack.cacheName, rows };
  });
  note('stored files vs pins', check);
  expect(check.rows.every((r) => r.ok)).toBe(true);

  // 6. storage usage list shows the model with its real size
  const row = mm().locator('[data-mm-row^="supertonic3-"]');
  await expect(row).toHaveCount(1);
  const bytes = Number(await row.getAttribute('data-bytes'));
  expect(bytes).toBe(check.rows.reduce((a, r) => a + r.bytes, 0));
  const total = Number(await mm().locator('[data-mm-total]').getAttribute('data-mm-total'));
  note('storage list', { supertonicBytes: bytes, total });
  save('download-resume.json', { consent: dialogs.length ? dialogs[0] : 'asked before the first request (see run-notes)', samplesPercent: samples, partialAfterCancel, rangeRequests: ranges, check, storage: { supertonicBytes: bytes, total } });
  await page.screenshot({ path: path.join(OUT, 'model-manager-storage-list.png') });
});

test('W3 reuse: warm up and a real Supertonic line read the stored model, nothing is downloaded again; no UI freeze; workers; memory (MDL-014, 015, 023, 025, 026)', async () => {
  await page.unroute(SUPER);
  const before = requests.length;
  const rss0 = await browserRssMB();
  await mm().locator('[data-act="mm-warm"]').click();
  await expect.poll(() => status(), { timeout: 240000 }).toMatch(/loaded and ready \(([\d.]+) s\)/);
  const warm = Number(/\(([\d.]+) s\)/.exec(await status())[1]);
  const rss1 = await browserRssMB();
  const fresh = requests.slice(before).filter((r) => /huggingface|hf\.co/.test(r.url) && /\.onnx/.test(r.url));
  expect(fresh, 'the stored files were reused: no model file was requested again').toHaveLength(0);
  note('warm-up', { seconds: warm, rssBeforeMB: rss0, rssAfterMB: rss1 });
  expect(workers.some((w) => /supertonic\.worker/.test(w)), 'the engine runs in its own worker').toBe(true);
  const main = await page.evaluate(() => ({ ort: typeof window.ort, onnx: Object.keys(window).filter((k) => /^ort$|onnx|InferenceSession/i.test(k)) }));
  expect(main.ort).toBe('undefined'); expect(main.onnx).toHaveLength(0);
  const lt = await page.evaluate(() => ({ long: window.__long, maxGapMs: Math.round(window.__maxGap) }));
  note('main-thread responsiveness since the page started (includes a 398 MB download, hashing and warm-up)', lt);
  // the run mode control in the panel: the choice is stored and survives closing and reopening the window
  await mm().locator('[data-testid="mm-mode"]').selectOption('low-memory');
  expect(await page.evaluate(() => localStorage.getItem('remix.models.runMode'))).toBe('low-memory');
  await mm().locator('[data-testid="mm-mode"]').selectOption('quality');
  expect(await page.evaluate(() => localStorage.getItem('remix.models.runMode'))).toBe('quality');
  await mm().locator('[data-testid="mm-mode"]').selectOption('performance');
  expect(await page.evaluate(() => localStorage.getItem('remix.models.runMode'))).toBe('performance');
  await expect(mm().locator('[data-mm-mode-note]')).toContainText(/Keeps the last model loaded/);
  save('workers-and-freeze.json', { workers: [...new Set(workers)], mainThread: main, longTasksMs: lt.long, longestFrameGapMs: lt.maxGapMs, warmUpSeconds: warm, rssMB: { before: rss0, afterWarmUp: rss1 } });
  expect.soft(lt.maxGapMs, 'the page kept painting during download and warm-up').toBeLessThan(3000);
});

test('W4 engine facts and the model manager under load: Supertonic, Kokoro, one heavy engine at a time, run modes, GPU loss to WASM (ENG, MDL-018..024, 026, 027, 030)', async () => {
  L = await openLite();
  await L.evaluate(() => localStorage.setItem('remix.models.ortProxy', '0')); // this page: inference on the page thread (the measured baseline)
  const gen = (p) => L.evaluate(async (c) => {
    const { generateAudio } = await import('/src/lib/editor/agent/audioGen.js');
    const t0 = performance.now();
    const url = await generateAudio('tts', c);
    const buf = await (await (await fetch(url)).blob()).arrayBuffer(); const dv = new DataView(buf);
    const sr = dv.getUint32(24, true); const bits = dv.getUint16(34, true); const ch = dv.getUint16(22, true);
    let b64 = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) b64 += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return { ms: Math.round(performance.now() - t0), audioSeconds: (buf.byteLength - 44) / (sr * ch * (bits / 8)), sampleRate: sr, bytes: buf.byteLength, b64: btoa(b64) };
  }, p);
  const kState = (id = 'kokoro-82m-q8') => L.evaluate((i) => { const m = window.__audioModelManager; return m ? { ...m.getState(i), loaded: m.hasRuntime(i) } : { loaded: false, missing: true }; }, id);
  const gateInfo = () => L.evaluate(() => { const g = window.__heavyGate; return { log: g.log.map((x) => ({ event: x.event, engine: x.engine, running: x.running })), active: g.activeCount, states: g.states(), supertonicLoaded: !!g.states().find((s) => s.name === 'supertonic')?.loaded }; });
  const longSince = (mark) => L.evaluate((m) => ({ tasks: window.__long.slice(m), maxGap: Math.round(window.__maxGap) }), mark);
  const longMark = () => L.evaluate(() => { window.__maxGap = 0; return window.__long.length; });
  const facts = {};
  const baseRss = await browserRssMB();
  const line = 'Hello, welcome to Acme Dental. Your appointment is confirmed for Tuesday at nine in the morning.';
  const save64 = (name, r) => fs.writeFileSync(path.join(OUT, name), Buffer.from(r.b64, 'base64'));

  // Supertonic (worker): real speech, speed
  let mark = await longMark();
  const r = await gen({ provider: 'multi', voice: 'F1', language: 'en', text: line, speed: 1 });
  const superFreeze = await longSince(mark);
  const rssSuper = await browserRssMB();
  save64('supertonic-en.wav', r);
  const slow = await gen({ provider: 'multi', voice: 'F1', language: 'en', text: line, speed: 0.8 });
  const fast = await gen({ provider: 'multi', voice: 'F1', language: 'en', text: line, speed: 1.25 });
  facts.supertonic = { genSeconds: r.ms / 1000, audioSeconds: r.audioSeconds, realtimeFactor: +(r.ms / 1000 / r.audioSeconds).toFixed(2), sampleRate: r.sampleRate, rssDeltaMBWithModelLoaded: rssSuper - baseRss, rssTotalMB: rssSuper, device: 'WASM (ONNX Runtime Web, CPU), in a worker', downloadMB: 398, languages: 31, voices: 10, speedSeconds: { at0_8: slow.audioSeconds, at1_0: r.audioSeconds, at1_25: fast.audioSeconds }, mainThread: superFreeze };
  expect(slow.audioSeconds).toBeGreaterThan(r.audioSeconds * 1.1); expect(fast.audioSeconds).toBeLessThan(r.audioSeconds * 0.9);
  note('supertonic', facts.supertonic);

  // Kokoro (the Smart Speech path: the on-demand model manager, main thread). Switching engines releases the idle Supertonic worker first.
  const g0 = await gateInfo(); expect(g0.supertonicLoaded).toBe(true);
  dialogs.length = 0;
  mark = await longMark();
  const rK = await gen({ provider: 'local', voice: 'af_heart', language: 'en', text: line, speed: 1 });
  const kFreeze = await longSince(mark);
  const g1 = await gateInfo();
  note('gate after Kokoro started', g1);
  expect(g1.log.some((e) => e.event === 'released-idle' && e.engine === 'supertonic'), 'the idle Supertonic worker was released before Kokoro ran').toBe(true);
  expect(g1.supertonicLoaded).toBe(false);
  const ks = await kState(); expect(ks.loaded).toBe(true); expect(ks.device).toBe('wasm');
  const rssKokoro = await browserRssMB();
  save64('kokoro-af_heart.wav', rK);
  expect(dialogs.map((d) => d.message).some((m) => /Kokoro/i.test(m) && /93 MB/.test(m)), 'Kokoro asked before downloading, with its size').toBe(true);
  const slowK = await gen({ provider: 'local', voice: 'af_heart', language: 'en', text: line, speed: 0.8 });
  const fastK = await gen({ provider: 'local', voice: 'af_heart', language: 'en', text: line, speed: 1.25 });
  const rBr = await gen({ provider: 'local', voice: 'bf_emma', language: 'en', text: line, speed: 1 }); save64('kokoro-bf_emma.wav', rBr);
  const longText = Array.from({ length: 4 }, () => line).join(' ');
  mark = await longMark();
  const rLong = await gen({ provider: 'local', voice: 'af_heart', language: 'en', text: longText, speed: 1 }); save64('kokoro-long.wav', rLong);
  const longFreeze = await longSince(mark);
  facts.kokoro = {
    americanAfHeart: { genSeconds: rK.ms / 1000, audioSeconds: rK.audioSeconds, realtimeFactor: +(rK.ms / 1000 / rK.audioSeconds).toFixed(2), sampleRate: rK.sampleRate },
    britishBfEmma: { genSeconds: rBr.ms / 1000, audioSeconds: rBr.audioSeconds },
    speedSeconds: { at0_8: slowK.audioSeconds, at1_0: rK.audioSeconds, at1_25: fastK.audioSeconds },
    longForm: { words: longText.split(/\s+/).length, genSeconds: rLong.ms / 1000, audioSeconds: rLong.audioSeconds, realtimeFactor: +(rLong.ms / 1000 / rLong.audioSeconds).toFixed(2) },
    rssDeltaMBWithModelLoaded: rssKokoro - baseRss, rssTotalMB: rssKokoro, state: ks, downloadMB: 93, voicesEnglish: 28, mainThreadFirstLine: kFreeze, mainThreadLongForm: longFreeze,
  };
  expect(slowK.audioSeconds).toBeGreaterThan(rK.audioSeconds * 1.1); expect(fastK.audioSeconds).toBeLessThan(rK.audioSeconds * 0.9);
  note('kokoro', facts.kokoro);

  // Whisper listens to the real audio
  const heard = whisperFiles(OUT, 'w3', [
    { id: 'supertonic-en', file: path.join(OUT, 'supertonic-en.wav'), text: line }, { id: 'kokoro-af_heart', file: path.join(OUT, 'kokoro-af_heart.wav'), text: line },
    { id: 'kokoro-bf_emma', file: path.join(OUT, 'kokoro-bf_emma.wav'), text: line }, { id: 'kokoro-long', file: path.join(OUT, 'kokoro-long.wav'), text: longText },
  ]);
  facts.whisper = Object.fromEntries(heard.map((h) => [h.id, h.similarity]));
  note('whisper', facts.whisper);
  for (const h of heard) expect(h.similarity, `${h.id} heard back`).toBeGreaterThanOrEqual(0.7);

  // main-thread cost of Kokoro on the plain path (above), then in a second page of the same browser (shared model cache) with ONNX Runtime's own worker doing the inference
  await L.evaluate(async () => { await window.__audioModelManager.release('kokoro-82m-q8'); });
  const page2 = await ctx.newPage();
  page2.on('dialog', (d) => d.accept());
  let rProxy; let proxyError = ''; let proxyFreeze = {};
  try {
    await page2.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
    await page2.waitForTimeout(8000);
    await page2.evaluate(() => localStorage.removeItem('remix.models.ortProxy')); // the shipped default: ONNX Runtime's own worker
    const m2 = await page2.evaluate(() => window.__long.length);
    await page2.evaluate(() => { window.__maxGap = 0; });
    rProxy = await page2.evaluate(async (c) => {
      const { generateAudio } = await import('/src/lib/editor/agent/audioGen.js');
      const t0 = performance.now(); const url = await generateAudio('tts', c); const buf = await (await (await fetch(url)).blob()).arrayBuffer(); const dv = new DataView(buf);
      return { ms: Math.round(performance.now() - t0), audioSeconds: (buf.byteLength - 44) / (dv.getUint32(24, true) * dv.getUint16(22, true) * (dv.getUint16(34, true) / 8)) };
    }, { provider: 'local', voice: 'af_heart', language: 'en', text: longText, speed: 1 });
    proxyFreeze = await page2.evaluate((m) => ({ tasks: window.__long.slice(m), maxGap: Math.round(window.__maxGap) }), m2);
  } catch (e) { proxyError = String(e.message).slice(0, 200); }
  await page2.close().catch(() => {});
  await L.evaluate(() => localStorage.removeItem('remix.models.ortProxy'));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  facts.ortWorkerProxy = rProxy ? { works: true, genSeconds: rProxy.ms / 1000, mainThreadWithProxy: { ...proxyFreeze, totalBlockedMs: sum(proxyFreeze.tasks || []) }, mainThreadPlain: { ...longFreeze, totalBlockedMs: sum(longFreeze.tasks) } } : { works: false, error: proxyError, mainThreadPlain: { ...longFreeze, totalBlockedMs: sum(longFreeze.tasks) } };
  note('ONNX Runtime worker proxy', facts.ortWorkerProxy);
  expect.soft(facts.ortWorkerProxy.works, `Kokoro runs with the inference in ONNX Runtime's worker: ${proxyError}`).toBe(true);
  expect.soft(facts.ortWorkerProxy.mainThreadWithProxy?.maxGap, 'the page keeps painting while Kokoro speaks').toBeLessThan(3000);
  expect.soft(facts.ortWorkerProxy.mainThreadWithProxy?.totalBlockedMs).toBeLessThan(facts.ortWorkerProxy.mainThreadPlain.totalBlockedMs / 3);

  // Quality: the full-precision file is requested (aborted, 326 MB is not downloaded here)
  await setMode('quality');
  const fp32Seen = [];
  const KFILE = /Kokoro-82M-v1\.0-ONNX\/resolve\/main\/onnx\/model(_quantized)?\.onnx/;
  await L.route(KFILE, async (route) => { fp32Seen.push(route.request().url()); await route.abort(); });
  dialogs.length = 0;
  const q = await L.evaluate(async () => { try { const { generateAudio } = await import('/src/lib/editor/agent/audioGen.js'); await generateAudio('tts', { provider: 'local', voice: 'af_heart', language: 'en', text: 'Quality mode check.', speed: 1 }); return 'ok'; } catch (e) { return String(e.message).slice(0, 160); } });
  note('quality mode attempt', { result: q, requested: fp32Seen, asked: dialogs.map((d) => d.message) });
  expect(fp32Seen.some((u) => /onnx\/model\.onnx$/.test(u)), 'Quality mode asks for the full-precision Kokoro file').toBe(true);
  expect(fp32Seen.some((u) => /model_quantized/.test(u)), 'and not the 8-bit one').toBe(false);
  expect(dialogs.map((d) => d.message).some((m) => /326 MB/.test(m)), 'the question names the larger size').toBe(true);
  await L.unroute(KFILE);
  facts.quantization = { quality: 'fp32 onnx/model.onnx, about 326 MB, asked first and requested', other: 'q8 onnx/model_quantized.onnx, about 93 MB', requested: fp32Seen };

  // Low memory: the engine is released the moment its job ends
  await setMode('low-memory');
  await gen({ provider: 'local', voice: 'af_heart', language: 'en', text: 'Low memory mode.', speed: 1 });
  const lm = await kState(); const g2 = await gateInfo();
  note('low-memory mode', { state: lm, log: g2.log.slice(-4) });
  expect(lm.loaded, 'released as soon as the job ended').toBe(false);
  facts.memory = { rssWithKokoroLoadedMB: rssKokoro, rssAfterLowMemoryReleaseMB: await browserRssMB() };
  await setMode('performance');

  // two heavy engines asked at once: one runs at a time
  await L.evaluate(() => { const g = window.__heavyGate; g.log.length = 0; window.__peak = 0; window.__poll = setInterval(() => { window.__peak = Math.max(window.__peak, g.activeCount); }, 10); });
  await Promise.all([
    gen({ provider: 'local', voice: 'af_heart', language: 'en', text: 'First engine, Kokoro.', speed: 1 }),
    gen({ provider: 'multi', voice: 'F1', language: 'en', text: 'Second engine, Supertonic.', speed: 1 }),
  ]);
  const conc = await L.evaluate(() => { clearInterval(window.__poll); return { peak: window.__peak, log: window.__heavyGate.log.map((x) => ({ event: x.event, engine: x.engine, running: x.running })) }; });
  note('two engines asked at once', conc);
  expect(conc.peak, 'at most one heavy engine ran at a time').toBeLessThanOrEqual(1);
  expect(conc.log.filter((e) => e.event === 'start')).toHaveLength(2);
  facts.oneHeavyAtATime = conc;

  // WebGPU device loss: armed in the real manager; the job reloads on WASM and the audio is real
  await L.evaluate(() => { window.__audioModelManager.armDeviceLoss('kokoro-82m-q8'); });
  const lossLine = 'The graphics card stopped, this line still plays.';
  const loss = await gen({ provider: 'local', voice: 'af_heart', language: 'en', text: lossLine, speed: 1 });
  const afterLoss = await kState();
  save64('device-loss-recovered.wav', loss);
  const vol = volume(path.join(OUT, 'device-loss-recovered.wav'));
  const hl = whisperFiles(OUT, 'w3loss', [{ id: 'loss', file: path.join(OUT, 'device-loss-recovered.wav'), text: lossLine }]);
  facts.deviceLoss = { fellBack: afterLoss.fellBack, deviceAfter: afterLoss.device, volume: vol, whisper: hl[0].similarity, genSeconds: loss.ms / 1000, note: 'No GPU exists in this sandbox, so the loss is armed in the real manager (it raises the same message a lost GPUDevice does). The reload on WASM and the audio that came back are real.' };
  note('device loss', facts.deviceLoss);
  expect(afterLoss.fellBack).toBe(true); expect(afterLoss.device).toBe('wasm'); expect(vol.max).toBeGreaterThan(-30); expect(hl[0].similarity).toBeGreaterThanOrEqual(0.7);

  // CPU choice in the window
  const wasmOpt = (await modal.locator('[data-k="exec"] option[value="webgpu"]').count()) ? await modal.locator('[data-k="exec"] option[value="webgpu"]').evaluate((o) => o.disabled) : 'no exec select for this provider';
  facts.cpuFallback = { webgpuOptionDisabledInWindow: wasmOpt, note: 'WebGPU is listed as not available here; the Kokoro and Supertonic runs above are the WASM (CPU) path.' };
  save('engine-facts.json', facts);
  await L.close().catch(() => {}); L = null;
});

test('W8 Piper and Sherpa-ONNX facts: measured size, speed, memory, speed control, previews (ENG)', async () => {
  L = await openLite();
  const gen = (c) => L.evaluate(async (c) => {
    const { generateAudio } = await import('/src/lib/editor/agent/audioGen.js');
    const t0 = performance.now(); const url = await generateAudio('tts', c);
    const buf = await (await (await fetch(url)).blob()).arrayBuffer(); const dv = new DataView(buf);
    const sr = dv.getUint32(24, true); const bits = dv.getUint16(34, true); const ch = dv.getUint16(22, true);
    let b64 = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) b64 += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return { ms: Math.round(performance.now() - t0), audioSeconds: (buf.byteLength - 44) / (sr * ch * (bits / 8)), sampleRate: sr, b64: btoa(b64) };
  }, c);
  const line = 'Hello, welcome to Acme Dental. Your appointment is confirmed for Tuesday at nine in the morning.';
  const facts = {};
  const storageNow = () => L.evaluate(async () => { const { listStorage } = await import('/src/lib/editor/agent/modelManager.js'); return (await listStorage()).map((r) => ({ label: r.label, mb: +(r.bytes / 1048576).toFixed(1) })); });
  const before = await storageNow();
  // Piper
  const p1 = await gen({ provider: 'piper', voice: 'en_US-amy-low', language: 'en', text: line, speed: 1 });
  const rssPiper = await browserRssMB();
  fs.writeFileSync(path.join(OUT, 'piper-en_US-amy-low.wav'), Buffer.from(p1.b64, 'base64'));
  const p2 = await gen({ provider: 'piper', voice: 'en_US-amy-low', language: 'en', text: line, speed: 0.8 });
  const p3 = await gen({ provider: 'piper', voice: 'en_US-amy-low', language: 'en', text: line, speed: 1.25 });
  const afterPiper = await storageNow();
  facts.piper = { voice: 'en_US-amy-low', firstRunSeconds: p1.ms / 1000, audioSeconds: p1.audioSeconds, realtimeFactor: +(p1.ms / 1000 / p1.audioSeconds).toFixed(2), sampleRate: p1.sampleRate, rssMBWithVoiceLoaded: rssPiper, speedSeconds: { at0_8: p2.audioSeconds, at1_0: p1.audioSeconds, at1_25: p3.audioSeconds }, storedAfter: afterPiper.filter((r) => /piper/i.test(r.label)), listedDownloadMB: 63, device: 'WASM (ONNX Runtime Web) in a worker', languages: 34 };
  expect(p2.audioSeconds).toBeGreaterThan(p1.audioSeconds * 1.1); expect(p3.audioSeconds).toBeLessThan(p1.audioSeconds * 0.9);
  // Sherpa-ONNX (Kokoro int8 model through the Sherpa runtime). A damaged download stays in the cache, so the recovery path is the model manager: delete the model, then try again.
  let sherpaTries = 0; let s1; let s2; const sherpaErrors = [];
  const sherpaRun = async () => { sherpaTries += 1; s1 = await gen({ provider: 'sherpa', voice: 'kokoro-multi/bf_emma', language: 'en', text: line, speed: 1 }); s2 = await gen({ provider: 'sherpa', voice: 'kokoro-multi/bf_emma', language: 'en', text: line, speed: 1.25 }); };
  try { await sherpaRun(); } catch (e) {
    sherpaErrors.push(String(e.message).slice(0, 200));
    await L.evaluate(async () => { const m = await import('/src/lib/editor/agent/modelManager.js'); for (const r of await m.listStorage()) if (/Sherpa/.test(r.label)) await m.deleteModel(r); });
    try { await sherpaRun(); } catch (e2) { sherpaErrors.push(String(e2.message).slice(0, 200)); }
  }
  const rssSherpa = await browserRssMB();
  if (s1) fs.writeFileSync(path.join(OUT, 'sherpa-kokoro-bf_emma.wav'), Buffer.from(s1.b64, 'base64'));
  const afterSherpa = await storageNow();
  facts.sherpa = s1 && s2 ? { voice: 'kokoro-multi/bf_emma', tries: sherpaTries, errorsBeforeRetry: sherpaErrors, firstRunSeconds: s1.ms / 1000, audioSeconds: s1.audioSeconds, realtimeFactor: +(s1.ms / 1000 / s1.audioSeconds).toFixed(2), sampleRate: s1.sampleRate, rssMBWithModelLoaded: rssSherpa, speedSeconds: { at1_0: s1.audioSeconds, at1_25: s2.audioSeconds }, storedAfter: afterSherpa.filter((r) => /sherpa/i.test(r.label)), device: 'WASM (Sherpa-ONNX runtime) in a worker' } : { failed: true, errors: sherpaErrors };
  expect.soft(s1 && s2 ? s2.audioSeconds : 99, 'Sherpa-ONNX ran, and speed 1.25 is shorter').toBeLessThan((s1?.audioSeconds ?? 0) * 0.9);
  const heard = whisperFiles(OUT, 'w3ps', [{ id: 'piper', file: path.join(OUT, 'piper-en_US-amy-low.wav'), text: line }, ...(s1 ? [{ id: 'sherpa', file: path.join(OUT, 'sherpa-kokoro-bf_emma.wav'), text: line }] : [])]);
  facts.whisper = Object.fromEntries(heard.map((h) => [h.id, h.similarity]));
  for (const h of heard) expect(h.similarity, `${h.id} heard back`).toBeGreaterThanOrEqual(0.7);
  facts.storageBefore = before;
  note('piper and sherpa', facts);
  save('engine-facts-piper-sherpa.json', facts);
  await L.close().catch(() => {}); L = null;
});

test('W9 a stalled worker is stopped after its timeout, a cancelled job stops its worker, both in a real browser (SEC-010, SEC-011, MDL-025)', async () => {
  const r = await page.evaluate(async () => {
    const { createWorkerClient } = await import('/src/lib/editor/ml/mlClient.js');
    const code = 'self.onmessage = (e) => { if (e.data.task === "echo") self.postMessage({ id: e.data.id, type: "done", result: { ok: true, inWorker: typeof document === "undefined" && typeof window === "undefined" } }); };'; // "stall" never answers
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    let created = 0; let terminated = 0;
    const client = createWorkerClient(() => { created += 1; const w = new Worker(url); const t = w.terminate.bind(w); w.terminate = () => { terminated += 1; t(); }; return w; }, { name: 'probe' });
    const out = {};
    out.echo = await client.run('echo', {});
    const t0 = performance.now();
    try { await client.run('stall', {}, { stallMs: 1200 }); out.stall = 'resolved'; } catch (e) { out.stall = { message: e.message, ms: Math.round(performance.now() - t0) }; }
    out.afterStall = { pending: client.pendingCount, terminated };
    const ctl = new AbortController();
    const p = client.run('stall', {}, { signal: ctl.signal, stallMs: 60000 });
    setTimeout(() => ctl.abort(), 300);
    try { await p; out.cancel = 'resolved'; } catch (e) { out.cancel = { name: e.name, message: e.message }; }
    out.afterCancel = { pending: client.pendingCount, terminated, created };
    return out;
  });
  note('worker timeout and cancel', r);
  expect(r.echo.inWorker, 'the work runs in a worker, not on the page').toBe(true);
  expect(r.stall.message).toMatch(/stopped responding/);
  expect(r.stall.ms).toBeGreaterThan(1000); expect(r.stall.ms).toBeLessThan(5000);
  expect(r.afterStall).toMatchObject({ pending: 0, terminated: 1 });
  expect(r.cancel.name).toBe('AbortError');
  expect(r.afterCancel).toMatchObject({ pending: 0, terminated: 2 });
  save('worker-timeout-cancel.json', r);
});

test('W5 delete a model from the manager, the list and the cache follow (MDL-016, MDL-017)', async () => {
  await modal.locator('[data-testid="mm-toggle"], [data-act="mm-toggle"]').last().click(); // close and reopen: the list is read again, so it shows what the engine runs added
  await modal.locator('[data-testid="mm-toggle"]').click();
  await mm().waitFor();
  const row = mm().locator('[data-mm-row^="supertonic3-"]');
  await expect(row).toHaveCount(1);
  const labels = await mm().locator('[data-mm-row] > span').allInnerTexts();
  note('stored models listed', labels);
  const rowsOf = () => page.evaluate(async () => { const m = await import('/src/lib/editor/agent/modelManager.js'); return (await m.listStorage()).map((r) => ({ id: r.id, label: r.label, bytes: r.bytes })); });
  const rowsBefore = await rowsOf();
  const superBytes = rowsBefore.filter((r) => /^supertonic3-/.test(r.id)).reduce((a, r) => a + r.bytes, 0);
  const before = Number(await mm().locator('[data-mm-total]').getAttribute('data-mm-total'));
  await row.locator('[data-act="mm-delete"]').click();
  await expect(mm().locator('[data-mm-row^="supertonic3-"]')).toHaveCount(0, { timeout: 30000 });
  const after = Number(await mm().locator('[data-mm-total]').getAttribute('data-mm-total'));
  const left = await page.evaluate(async () => (await caches.keys()).filter((n) => /^supertonic3-/.test(n)).length ? (await (await caches.open((await caches.keys()).find((n) => /^supertonic3-/.test(n)))).keys()).length : 0);
  const rowsAfter = await rowsOf();
  note('delete', { before, after, superBytes, rowsBefore, rowsAfter, filesLeft: left, status: await status() });
  // The Supertonic row is gone and every other stored model is untouched by the delete (the page may add its own image model meanwhile).
  expect(rowsAfter.some((r) => /^supertonic3-/.test(r.id))).toBe(false);
  for (const r of rowsBefore.filter((x) => !/^supertonic3-/.test(x.id))) expect(rowsAfter.find((x) => x.id === r.id)?.bytes ?? 0, `${r.label} must not shrink`).toBeGreaterThanOrEqual(r.bytes);
  expect(superBytes).toBeGreaterThan(300_000_000);
  expect(left).toBe(0);
  expect(await mm().locator('[data-mm-pack-status]').getAttribute('data-mm-pack-status')).toBe('missing');
  await page.screenshot({ path: path.join(OUT, 'model-manager-after-delete.png') });
});

test('W6 integrity: a changed file is refused and not kept; recovery choices shown (MDL-012, MDL-031, MDL-032, SEC-015)', async () => {
  let tampered = 0;
  await page.route(SUPER, async (route) => {
    if (/duration_predictor/.test(route.request().url())) {
      const r = await route.fetch(); const b = Buffer.from(await r.body()); b[1000] ^= 0xff; tampered += 1;
      await route.fulfill({ status: 200, headers: { 'content-type': 'application/octet-stream' }, body: b });
    } else await route.continue();
  });
  await mm().locator('[data-act="mm-download"]').first().click();
  await expect(mm().locator('[data-mm-error]')).toContainText(/integrity check/, { timeout: 60000 });
  const kept = await page.evaluate(async () => { const { PACKS } = await import('/src/lib/editor/agent/modelManager.js'); const c = await caches.open(PACKS.supertonic.cacheName); return !!(await c.match(PACKS.supertonic.files[0].url)); });
  note('integrity', { tampered, keptInCache: kept, error: await mm().locator('[data-mm-error]').innerText() });
  expect(kept).toBe(false);
  await expect(mm().locator('[data-testid="mm-retry"]')).toBeVisible();
  await expect(mm().locator('[data-act="mm-delete-partial"]')).toBeVisible();
  await page.screenshot({ path: path.join(OUT, 'model-manager-integrity-refused.png') });
  await page.unroute(SUPER);
  save('integrity.json', { tampered, keptInCache: kept, message: await mm().locator('[data-mm-error]').innerText() });
});

test('W4b Kokoro through the window: Preview, the speed slider changes the real audio, a repeated Preview is served from cache (ENG-015, ENG-016, ENG-022)', async () => {
  const text = 'Hello, welcome to Acme Dental. Your appointment is confirmed for Tuesday at nine in the morning.';
  await modal.locator('[data-provider="local"]').click();
  await modal.locator('[data-k="language"]').selectOption('en').catch(() => {});
  await modal.locator('[data-k="voice"]').selectOption('af_heart').catch(() => {});
  await modal.locator('[data-k="text"]').fill(text);
  const audio = modal.locator('audio.speech-modal__audio');
  const dispatches = () => page.evaluate(() => window.__smartSpeechDispatchLog.length);
  const setSpeed = (v) => modal.locator('[data-k="speed"]').evaluate((el, x) => { el.value = String(x); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  const preview = async (tag) => {
    const n0 = await dispatches(); const t0 = Date.now();
    await modal.locator('[data-act="preview"]').click();
    await expect(audio).toBeVisible({ timeout: 300000 });
    await expect.poll(() => audio.evaluate((el) => !!el.src), { timeout: 300000 }).toBe(true);
    const dur = await audio.evaluate((el) => new Promise((res) => { if (el.duration) res(el.duration); else el.addEventListener('loadedmetadata', () => res(el.duration), { once: true }); }));
    const b64 = await audio.evaluate(async (el) => { const b = await (await fetch(el.src)).arrayBuffer(); let o = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(o); });
    fs.writeFileSync(path.join(OUT, `window-preview-${tag}.wav`), Buffer.from(b64, 'base64'));
    return { seconds: (Date.now() - t0) / 1000, duration: dur, newDispatches: (await dispatches()) - n0 };
  };
  await setSpeed(1);
  const a = await preview('speed1');
  const again = await preview('speed1-again');
  await setSpeed(1.25);
  const f = await preview('speed1_25');
  await page.screenshot({ path: path.join(OUT, 'window-kokoro-preview.png') });
  note('window previews', { a, again, f });
  expect(a.newDispatches, 'the first Preview ran the engine once').toBe(1);
  expect(again.newDispatches, 'the same line and settings were served from the Preview cache').toBe(0);
  expect(f.newDispatches).toBe(1);
  expect(f.duration, 'the speed slider changed the real audio').toBeLessThan(a.duration * 0.9);
  const heard = whisperFiles(OUT, 'w3win', [{ id: 'speed1', file: path.join(OUT, 'window-preview-speed1.wav'), text }, { id: 'speed1_25', file: path.join(OUT, 'window-preview-speed1_25.wav'), text }]);
  note('whisper on the window previews', heard.map((h) => [h.id, h.similarity]));
  for (const h of heard) expect(h.similarity).toBeGreaterThanOrEqual(0.7);
  save('window-kokoro-preview.json', { a, again, f, whisper: Object.fromEntries(heard.map((h) => [h.id, h.similarity])) });
});

test('W7 privacy: no paid host, no customer text in logs or requests, local default (SEC-002, SEC-017, SEC-018)', async () => {
  const hosts = [...new Set(requests.map((r) => { try { return new URL(r.url).host; } catch { return ''; } }))].filter(Boolean).sort();
  const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
  const localHost = (u) => /^(127\.0\.0\.1|localhost)$/.test(hostOf(u));
  // A paid request is a call to a paid speech or media API: an outside host that is one of them, any non-GET to muapi, or the app's own paid-audio route.
  // The page's own source files (src/lib/muapi.js ...) and a static model icon image fetched with GET are not calls to a paid API.
  const PAID_HOST = /(^|\.)(openai\.com|minimax\.io|minimaxi\.com|elevenlabs\.io|beam\.cloud|beam\.run)$|minimax/i;
  const paid = requests.filter((r) => /\/api\/agent-audio/.test(r.url) || (!localHost(r.url) && (PAID_HOST.test(hostOf(r.url)) || (/muapi/i.test(hostOf(r.url)) && r.method !== 'GET'))));
  const staticIcons = requests.filter((r) => !localHost(r.url) && /muapi/i.test(hostOf(r.url)) && r.method === 'GET').map((r) => r.url);
  const leaks = [...requests.filter((r) => r.url.includes('Zebrafish') || r.post.includes('Zebrafish')).map((r) => r.url), ...consoleLines.filter((l) => /Zebrafish|Quuxlington/.test(l))];
  const hostsNonLocal = hosts.filter((h) => !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h));
  const isLocal = (u) => { try { return /^(127\.0\.0\.1|localhost)$/.test(new URL(u).hostname); } catch { return true; } };
  const externalWrites = requests.filter((r) => !/^(GET|HEAD|OPTIONS)$/.test(r.method) && !isLocal(r.url));
  note('hosts contacted', hosts); note('static icon images fetched with GET from a media host (not a paid call)', staticIcons);
  expect(externalWrites.map((r) => `${r.method} ${new URL(r.url).host}`), 'nothing was uploaded to any outside host (no text, audio or media leaves the device)').toHaveLength(0);
  expect(paid, 'no paid host was contacted in the free path').toHaveLength(0);
  expect(leaks, 'the recipient name appears in no console line and no request').toHaveLength(0);
  expect.soft(hostsNonLocal.filter((h) => !/huggingface\.co$|\.hf\.co$|^hf\.co$|jsdelivr\.net$|remotion\.pro$|^cdn\.muapi\.ai$|^fonts\.(googleapis|gstatic)\.com$/.test(h)), 'only model hosts, the ONNX runtime CDN, the Remotion licence ping and the page own web fonts and icon images (GET only)').toHaveLength(0);
  save('network-and-privacy.json', { externalUploads: externalWrites.length, hostsContacted: hosts, paidRequests: paid.length, staticIconGets: staticIcons.length, requestsTotal: requests.length, consoleLines: consoleLines.length, markerFoundInLogsOrRequests: leaks.length, workers: [...new Set(workers)] });
});

test('W10 a failed or cut-short voice download is not kept, the error says what to do, nothing paid is tried, a retry works (MDL-010, MDL-011, MDL-013, MDL-031, MDL-032)', async ({ browser }) => {
  // A fresh browser window with empty storage, so this test does not depend on what the earlier tests stored.
  const c10 = await newAppContext(browser);
  await warmDevServer(c10, APP);
  const lite = await c10.newPage();
  const reqs10 = [];
  lite.on('dialog', (d) => d.accept());
  lite.on('console', (m) => consoleLines.push(m.text()));
  lite.on('request', (r) => reqs10.push({ url: r.url(), method: r.method() }));
  await lite.goto(`${APP}/outcomes?dev`, { waitUntil: 'domcontentloaded' });
  await lite.waitForTimeout(6000);
  const gen = (c) => lite.evaluate(async (c) => { const { generateAudio } = await import('/src/lib/editor/agent/audioGen.js'); try { const u = await generateAudio('tts', c); return { ok: true, bytes: (await (await fetch(u)).blob()).size }; } catch (e) { return { ok: false, message: String(e.message || e) }; } }, c);
  const piperBytes = () => lite.evaluate(async () => { const m = await import('/src/lib/editor/agent/modelManager.js'); return (await m.listStorage()).filter((r) => /Piper/.test(r.label)).reduce((a, r) => a + r.bytes, 0); });
  const piperFiles = () => lite.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('piper', { create: true }); const n = []; for await (const [k] of d.entries()) n.push(k); return n; });
  const before = await piperFiles();
  const voice = 'en_US-ryan-low';
  // 1) the server answers 503 for the voice file: refused, nothing stored
  await lite.route(/piper-voices.*en_US-ryan-low\.onnx$/, (r) => r.fulfill({ status: 503, body: 'unavailable' }));
  const r503 = await gen({ provider: 'piper', voice, language: 'en', text: 'This should not be spoken.', speed: 1 });
  const afterFail = await piperFiles();
  note('503', { r503, before, afterFail });
  expect(r503.ok, 'a refused download is an error').toBe(false);
  expect(r503.message).toMatch(/503|failed|download/i);
  expect(afterFail.filter((f) => /ryan.*\.onnx$/.test(f)), 'no model file of the refused voice was stored (its small .json settings file is fine)').toHaveLength(0);
  await lite.unroute(/piper-voices.*en_US-ryan-low\.onnx$/);
  // 2) the connection ends early: the shorter file is refused, not stored
  await lite.route(/piper-voices.*en_US-ryan-low\.onnx$/, async (r) => {
    const real = await r.fetch();
    const body = await real.body();
    await r.fulfill({ status: 200, headers: { ...real.headers(), 'content-length': String(body.length) }, body: body.subarray(0, Math.floor(body.length / 3)) });
  });
  const rCut = await gen({ provider: 'piper', voice, language: 'en', text: 'This should not be spoken.', speed: 1 });
  const afterCut = await piperFiles();
  note('cut short', { rCut, afterCut });
  expect(rCut.ok, 'a file cut short is an error, never a stored model').toBe(false);
  expect(afterCut.filter((f) => /ryan.*\.onnx$/.test(f)), 'no model file of the cut-short voice was stored').toHaveLength(0);
  await lite.unroute(/piper-voices.*en_US-ryan-low\.onnx$/);
  // 3) a retry on a good connection works and is stored once
  const ok = await gen({ provider: 'piper', voice, language: 'en', text: 'The retry works.', speed: 1 });
  const afterOk = await piperFiles();
  const est = await lite.evaluate(async () => { const e = await navigator.storage.estimate(); return { quotaMB: Math.round(e.quota / 1048576), usageMB: Math.round(e.usage / 1048576) }; });
  note('retry', { ok, afterOk, storage: est, consoleAboutStorage: consoleLines.filter((l) => /Piper voice file|Quota|stored completely|NotAllowed|createWritable/i.test(l)).slice(-5) });
  expect(ok.ok, 'the retry produced audio').toBe(true);
  expect(ok.bytes).toBeGreaterThan(10000);
  expect(afterOk.some((f) => /ryan.*\.onnx$/.test(f))).toBe(true);
  const paid = reqs10.filter((x) => /openai\.com|minimax|elevenlabs|\/api\/agent-audio|beam\.cloud|beam\.run/i.test(x.url) && !/127\.0\.0\.1.*\/src\//.test(x.url));
  expect(paid, 'no paid engine was tried after the free engine failed').toHaveLength(0);
  save('failed-download-not-kept.json', { before, afterFail, afterCut, afterOk, r503, rCut, retryBytes: ok.bytes, paidRequests: paid.length });
  await c10.close().catch(() => {});
});
