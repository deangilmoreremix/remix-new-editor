// tests/e2e/smart-speech-app.spec.js
//
// Smart Speech through the REAL app: studio → Personalize button → guided modal → Smart Speech window → real local
// voice → add to the audio mix → approve → in-browser render → the real downloaded MP4 → ffprobe → ffmpeg audio →
// Whisper transcript. Nothing is mocked; any paid inference host seen on the network fails the test.
//
//   node scripts/dev-ui-check.mjs &            # serves the app on 127.0.0.1:3100 (no sign-in)
//   NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.smart-speech.config.js
// Env: APP, SPEECH_PROVIDER (piper default, head, multi, local), SPEECH_LINE, SS_OUT (evidence directory).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const PROVIDER = process.env.SPEECH_PROVIDER || 'piper';
const LINE = process.env.SPEECH_LINE || 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
// SS_VARIANT=nonarration renders the same project with no Smart Speech clip (A/B: is it the composition or the audio?).
const VARIANT = process.env.SS_VARIANT || '';
const RENDER_MIN = Number(process.env.SS_RENDER_MIN || 20);
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/smart-speech-app-evidence');
// A paid inference call: a provider API host, or one of the app's own /api/ inference routes. The app's source modules
// (/src/..., which happen to be named recast/image-editor) and static images on cdn.muapi.ai are not inference calls.
const PAID = /api\.openai\.com|api\.minimax|minimax\.io|minimaxi|elevenlabs|api\.muapi\.ai|\/api\/agent-audio|\/api\/api\/v1\/|\/api\/v1\/upload_file|\/api\/personalization\/(image-edit|image-smart-edit|image-analyze|recast)|openai-enhance/i;
const isInference = (url) => { try { const u = new URL(url); return !/^\/(src|node_modules)\//.test(u.pathname) && PAID.test(url); } catch { return false; } };

test.setTimeout(35 * 60 * 1000);

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

test(`Smart Speech (${PROVIDER}) in the real Personalization Modal renders an MP4 whose audio says the line`, async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[ss] ${k}`, v ?? ''); };
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await context.addInitScript(() => {
    const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } });
    for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v);
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.driver-overlay,.driver-popover{display:none!important}'; document.head.appendChild(s); });
  });
  const seen = new Set();
  const paid = [];
  context.on('request', (r) => { try { seen.add(new URL(r.url()).host); } catch { /* ignore */ } if (isInference(r.url())) paid.push(r.url()); });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept()); // the one-time model download confirmations (size shown first)
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && (!/Content Security Policy|ERR_ABORTED/.test(m.text()) || /script-src|worker-src|unsafe-eval|blob:/.test(m.text()))) note('console.error', m.text().slice(0, 200)); });
  page.on('requestfailed', (r) => r.failure()?.errorText !== 'net::ERR_ABORTED' && note('requestfailed', `${r.url().slice(0, 120)} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400 && !/remotion\.pro|\/rest\/v1\//.test(r.url())) note('http ' + r.status(), r.url().slice(0, 160)); });
  page.on('worker', (w) => { note('worker', w.url().slice(0, 120)); w.on('close', () => note('worker closed', w.url().slice(0, 80))); });
  page.on('console', (m) => { if (/piper|ort|onnx|wasm|phonem|worker/i.test(m.text())) note('console.' + m.type(), m.text().slice(0, 200)); });
  page.on('request', (r) => { if (/huggingface|jsdelivr|cdnjs|\.onnx|\.wasm/.test(r.url())) note('req', r.url().slice(0, 140)); });
  page.on('response', (r) => { if (/huggingface|jsdelivr|cdnjs|\.onnx|\.wasm/.test(r.url())) note('res ' + r.status(), r.url().slice(0, 140)); });
  page.on('dialog', (d) => note('dialog', d.message().slice(0, 140)));
  const root = page.locator('#remix-personalization-root');
  const btn = (re) => root.getByRole('button', { name: re }).first();

  // 1. the real app, a real studio, the real Personalize button
  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  // The dev server compiles the app on first load and may reload the page once; retry the click until the modal opens.
  for (let attempt = 1; ; attempt++) {
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(3000);
    await page.locator('.btn-personalize').first().click({ timeout: 60000 }).catch(() => {});
    const opened = await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
    if (opened) break;
    if (attempt >= 6) throw new Error('the Personalization Modal did not open');
  }
  note('modal open');

  // 2. step 1 → 2 → 3 (the studio passes its own sample video)
  await btn(/^continue/i).click();
  await btn(/^continue/i).waitFor({ timeout: 30000 });
  await btn(/^continue/i).click();
  await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 });

  if (VARIANT !== 'nonarration') {
    // 3. Smart Speech from the script tool
    await root.locator('[data-testid="free-content-toggle"]').click();
    const script = root.locator('[data-testid="fc-script"]');
    await script.waitFor({ timeout: 20000 });
    await script.fill(LINE);
    await root.locator('[data-testid="fc-speak-script"]').click();
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    note('smart speech open');

    // 4. pick the free engine, generate real audio, add it
    await modal.locator(`[data-provider="${PROVIDER}"]`).click();
    await modal.locator('[data-k="text"]').fill(LINE);
    const t0 = Date.now();
    await modal.locator('[data-act="preview"]').click();
    // Wait for real audio, but surface the window's own error text instead of hanging when generation fails.
    let lastTick = -1;
    const deadline = Date.now() + Number(process.env.SS_GEN_MIN || 15) * 60 * 1000;
    for (;;) {
      if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) { await page.screenshot({ path: path.join(OUT, 'app-smart-speech-error.png') }); throw new Error('Smart Speech reported: ' + errs.join(' | ')); }
      if (Date.now() > deadline) { await page.screenshot({ path: path.join(OUT, 'app-smart-speech-timeout.png') }); throw new Error('generation did not finish in 15 min'); }
      if (Math.floor((Date.now() - t0) / 30000) !== lastTick) { lastTick = Math.floor((Date.now() - t0) / 30000); note('waiting', { s: Math.round((Date.now() - t0) / 1000), busy: await modal.locator('.speech-modal__errors').innerText().catch(() => '') }); }
      await page.waitForTimeout(2000);
    }
    note('generated', { provider: PROVIDER, seconds: (Date.now() - t0) / 1000 });
    await page.screenshot({ path: path.join(OUT, 'app-smart-speech.png') });
    await modal.locator('[data-act="add"]').click();
    await modal.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
    note('added to the audio mix');

  }

  // 5. step 3 → 4, approve, confirm rights, render, download
  await btn(/^continue/i).click();
  note('step 4');
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  // A small output keeps a GPU-less CI browser fast; set through the real format controls.
  await root.locator('#guided-fps').selectOption('24').catch(() => {});
  await root.locator('#guided-duration').fill(process.env.SS_RENDER_SECONDS || '12').catch(() => {});
  const asp = root.locator('#guided-aspect');
  const opts = await asp.locator('option').allTextContents().catch(() => []);
  const square = opts.find((o) => /^1:1$/.test(o.trim()));
  if (square) await asp.selectOption({ label: square }).catch(() => {});
  note('render format', { opts, fps: 24 });
  await btn(/approve this personalization/i).click();
  note('approved');
  await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
  note('rights confirmed');
  page.on('crash', () => note('PAGE CRASHED'));
  const dl = page.waitForEvent('download', { timeout: RENDER_MIN * 60 * 1000 });
  await btn(/render branded video/i).click({ timeout: 60000 });
  // The app's pre-render check ("Look at these before rendering") can stop on sample-project warnings such as a layer with no
  // picture; a customer reads them and chooses Render anyway. Do exactly that, and record what the warning said.
  const gate = page.getByText('Look at these before rendering');
  if (await gate.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
    const warning = await page.locator('div:has(> h2:has-text("Look at these before rendering")), [role="dialog"]').first().innerText().catch(() => '');
    note('pre-render check', warning.replace(/\s+/g, ' ').slice(0, 300));
    await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
    await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
  }
  note('render started');
  let lastPct = ''; let sameFor = 0; let dumped = false;
  const tick = setInterval(async () => {
    const line = (await root.innerText().catch(() => '')).split('\n').filter((l) => /Rendering your branded video|Rendering…/i.test(l)).slice(0, 1).join(' | ').slice(0, 80);
    note('rendering', line);
    sameFor = line === lastPct ? sameFor + 15 : 0; lastPct = line;
    if (sameFor >= 90 && !dumped) {
      dumped = true;
      const cdp = await context.newCDPSession(page).catch(() => null);
      const metrics = cdp ? await cdp.send('Performance.getMetrics').catch(() => null) : null;
      const mem = await page.evaluate(() => performance.memory ? { used: performance.memory.usedJSHeapSize, limit: performance.memory.jsHeapSizeLimit } : null).catch(() => null);
      note('STALLED', { at: line, sameFor, mem, metrics: metrics && Object.fromEntries(metrics.metrics.filter((m) => /JSHeap|Nodes|Documents|TaskDuration|ScriptDuration/.test(m.name)).map((m) => [m.name, Math.round(m.value)])) });
      await page.screenshot({ path: path.join(OUT, 'app-render-stalled.png') }).catch(() => {});
    }
  }, 15000);
  const file = path.join(OUT, 'app-smart-speech.mp4');
  try { await (await dl).saveAs(file); } finally { clearInterval(tick); }
  note('downloaded', fs.statSync(file).size);

  // 6. inspect the real file
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  fs.writeFileSync(path.join(OUT, 'app-smart-speech-ffprobe.json'), JSON.stringify(probe, null, 2));
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  expect(v?.codec_name).toBe('h264');
  expect(a?.codec_name).toBe('aac');
  expect(Number(probe.format.duration)).toBeGreaterThan(1);
  if (VARIANT === 'nonarration') { note('variant nonarration finished', { duration: probe.format.duration }); fs.writeFileSync(path.join(OUT, 'log.json'), JSON.stringify(log, null, 2)); return; }
  const wav = path.join(OUT, 'app-en.wav');
  run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', wav]);
  const stderr = (() => { try { return execFileSync('sh', ['-c', `ffmpeg -i ${JSON.stringify(wav)} -af volumedetect -f null - 2>&1`], { encoding: 'utf8' }); } catch (e) { return String(e.stdout || ''); } })();
  const mean = Number((/mean_volume: (-?[\d.]+) dB/.exec(stderr) || [])[1]);
  const max = Number((/max_volume: (-?[\d.]+) dB/.exec(stderr) || [])[1]);
  note('audio level', { mean, max });
  expect(mean, 'the audio is not silent').toBeGreaterThan(-50);
  expect(max, 'the audio does not clip').toBeLessThan(-0.05);

  // 7. what is actually said (Whisper, CPU, local): agreement shows intelligibility, not pronunciation
  const samples = path.join(OUT, 'app-samples.json');
  fs.writeFileSync(samples, JSON.stringify({ en: LINE }));
  run('node', ['scripts/speech-live/whisper-verify.mjs', OUT, 'app', samples]);
  const w = JSON.parse(fs.readFileSync(path.join(OUT, 'app-whisper.json'), 'utf8'));
  note('whisper', w);
  const said = JSON.stringify(w).toLowerCase();
  for (const word of ['sarah', 'acme', 'dental', 'appointment']) expect(said, `transcript contains "${word}"`).toContain(word);

  // 8. free path: no paid inference host was contacted
  fs.writeFileSync(path.join(OUT, 'app-network-hosts.json'), JSON.stringify([...seen].sort(), null, 2));
  fs.writeFileSync(path.join(OUT, 'app-run-log.json'), JSON.stringify(log, null, 2));
  expect(paid, `paid hosts contacted: ${paid.join(', ')}`).toEqual([]);
});
