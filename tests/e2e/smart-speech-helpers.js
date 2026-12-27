// tests/e2e/smart-speech-helpers.js
// Shared by the real-app Smart Speech specs: the "free path" network check and the checks run on a downloaded MP4
// (ffprobe, ffmpeg loudness, Whisper transcript). Nothing here is mocked.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect } from '@playwright/test';
import { assertNoPaidRequests } from '../../scripts/speech-live/paidRequestCheck.mjs';

// A paid inference call: a provider API host, or one of the app's own /api/ inference routes. The app's source modules
// (/src/..., which happen to be named recast/image-editor) and static images on cdn.muapi.ai are not inference calls.
export const PAID = /api\.openai\.com|api\.minimax|minimax\.io|minimaxi|elevenlabs|api\.muapi\.ai|\/api\/agent-audio|\/api\/api\/v1\/|\/api\/v1\/upload_file|\/api\/personalization\/(image-edit|image-smart-edit|image-analyze|recast)|openai-enhance/i;
export const isInference = (url) => { try { const u = new URL(url); return !/^\/(src|node_modules)\//.test(u.pathname) && PAID.test(url); } catch { return false; } };

export const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** Switch the product tours off and hide the tour overlay, before any page script runs. */
export async function disableTours(context) {
  await context.addInitScript(() => {
    const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } });
    for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v);
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.driver-overlay,.driver-popover{display:none!important}'; document.head.appendChild(s); });
  });
}

/** Records every host and every paid-inference request the context makes. */
export function watchNetwork(context) {
  const seen = new Set();
  const paid = [];
  const urls = [];
  const failed = []; // requests the browser could not complete (url + the browser's reason): the evidence for a network flake
  context.on('requestfailed', (r) => { failed.push({ url: r.url(), error: r.failure()?.errorText || 'unknown', t: new Date().toISOString() }); });
  context.on('request', (r) => { urls.push(r.url()); try { seen.add(new URL(r.url()).host); } catch { /* ignore */ } if (isInference(r.url())) paid.push(r.url()); });
  return { seen, paid, urls, failed };
}

/**
 * The paid-request assertion. Call it in the SAME test that generated the speech, after the generation: it fails when nothing was captured
 * (an empty list proves nothing), when a paid speech/inference endpoint was contacted, and (strict, the default off here because some
 * specs load studio sample media from cdn.muapi.ai) when a host outside the free allow-list was contacted. Returns the summary for the evidence file.
 */
export function expectNoPaid(net, { strictHosts = false } = {}) {
  expect(net.urls.length, 'requests were captured during the generation').toBeGreaterThan(0);
  expect(net.seen.size, 'at least one host was seen').toBeGreaterThan(0);
  expect(net.paid, 'no paid inference request').toEqual([]);
  return assertNoPaidRequests(net.urls, { strictHosts });
}

/** A silent 12 s 1280x720 H.264 test video, so the upload path is real and the only sound in the export is the narration. */
export function makeTestVideo(dir, seconds = 12) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'source-video.mp4');
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=1280x720:rate=24:duration=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', file]);
  return file;
}

/**
 * Checks a downloaded MP4: container and codecs, audible and not clipped, Whisper hears the line.
 * `prefix` names the evidence files written to `outDir`.
 */
export function verifyMp4(file, outDir, line, prefix, note, expectWords = ['sarah', 'acme', 'dental', 'appointment']) {
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  fs.writeFileSync(path.join(outDir, `${prefix}-ffprobe.json`), JSON.stringify(probe, null, 2));
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  note('probe', { video: v && `${v.codec_name} ${v.width}x${v.height}`, audio: a?.codec_name, duration: probe.format.duration });
  expect(v?.codec_name, 'a video stream').toBeTruthy();
  expect(a?.codec_name, 'an audio stream').toBeTruthy();
  expect(Number(probe.format.duration)).toBeGreaterThan(1);
  const wav = path.join(outDir, `${prefix}-en.wav`);
  run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', wav]);
  const out = (() => { try { return execFileSync('sh', ['-c', `ffmpeg -i ${JSON.stringify(wav)} -af volumedetect -f null - 2>&1`], { encoding: 'utf8' }); } catch (e) { return String(e.stdout || ''); } })();
  const mean = Number((/mean_volume: (-?[\d.]+) dB/.exec(out) || [])[1]);
  const max = Number((/max_volume: (-?[\d.]+) dB/.exec(out) || [])[1]);
  note('audio level', { mean, max });
  expect(mean, 'the audio is not silent').toBeGreaterThan(-50);
  expect(max, 'the audio does not clip').toBeLessThan(-0.05);
  const samples = path.join(outDir, `${prefix}-samples.json`);
  fs.writeFileSync(samples, JSON.stringify({ en: line }));
  run('node', ['scripts/speech-live/whisper-verify.mjs', outDir, prefix, samples]);
  const w = JSON.parse(fs.readFileSync(path.join(outDir, `${prefix}-whisper.json`), 'utf8'));
  note('whisper', w);
  const said = JSON.stringify(w).toLowerCase();
  for (const word of expectWords) expect(said, `transcript contains "${word}"`).toContain(word);
  return { probe, mean, max, whisper: w };
}

/** The browser context every real-app extra spec uses: tours off, downloads accepted, one-time model-download confirms answered yes. */
export async function newAppContext(browser) {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  return context;
}

/** Logs the page's own errors, workers and failed requests into `note`, the way the main app spec does. */
export function watchPage(page, note) {
  page.on('dialog', (d) => { note('dialog', d.message().slice(0, 140)); d.accept(); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' && (!/Content Security Policy|ERR_ABORTED|Failed to load resource/.test(m.text()) || /script-src|worker-src|unsafe-eval|blob:/.test(m.text()))) note('console.error', m.text().slice(0, 200)); });
  page.on('crash', () => note('PAGE CRASHED'));
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED' && !/remotion\.pro|127\.0\.0\.1:54321/.test(r.url())) note('requestfailed', `${r.url().slice(0, 130)} ${r.failure()?.errorText}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !/remotion\.pro|127\.0\.0\.1:54321/.test(r.url())) note('http ' + r.status(), r.url().slice(0, 130)); });
  page.on('worker', (w) => { note('worker', w.url().slice(0, 100)); w.on('close', () => note('worker closed', w.url().slice(0, 70))); });
  page.on('console', (m) => { if (m.type() !== 'error' && /piper|ort|onnx|phonem|batch|speech|render|export/i.test(m.text())) note('console.' + m.type(), m.text().slice(0, 160)); });
}

/** Opens /?dev#/image, clicks Personalize until "STEP 1" shows, and returns the modal root locator. */
export async function openPersonalizationModal(page, APP, note) {
  await page.goto(`${APP}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  for (let attempt = 1; ; attempt++) {
    await page.waitForLoadState('load').catch(() => {});
    await page.waitForTimeout(3000);
    await page.locator('.btn-personalize').first().click({ timeout: 60000 }).catch(() => {});
    const opened = await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
    if (opened) break;
    if (attempt >= 6) throw new Error('the Personalization Modal did not open');
  }
  note?.('modal open');
  return page.locator('#remix-personalization-root');
}

/** Step 1 -> 2 -> 3 (the studio passes its own sample video). */
export async function goToStep3(page, root) {
  // The modal remembers where it was, so after a reload it may open on step 3 or 4: walk forward or back until step 3 is on screen.
  const toggle = root.locator('[data-testid="free-content-toggle"]');
  for (let i = 0; i < 8; i++) {
    if (await toggle.isVisible().catch(() => false)) return;
    const step3 = root.getByRole('button', { name: /Personalize.*Step 3\s*$/ }).first();
    if (await step3.isVisible().catch(() => false)) { await step3.click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(2500); continue; }
    const cont = root.getByRole('button', { name: /^continue/i }).first();
    const back = root.getByRole('button', { name: /^back/i }).first();
    const onFour = await root.getByRole('button', { name: /approve this personalization|approved/i }).first().isVisible().catch(() => false);
    if (onFour && await back.isVisible().catch(() => false)) await back.click();
    else if (await cont.isVisible().catch(() => false) && await cont.isEnabled().catch(() => false)) await cont.click();
    await page.waitForTimeout(2500);
  }
  try { await root.locator('[data-testid="free-content-toggle"]').waitFor({ timeout: 60000 }); } catch (e) {
    fs.mkdirSync('test-results', { recursive: true });
    await page.screenshot({ path: `test-results/goto-step3-failed-${Date.now()}.png` }).catch(() => {});
    console.log('[goToStep3] failed; modal text:', (await root.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600));
    throw e;
  }
}

/** Ticks one personalization option in step 3's picker (opens the picker and its category when closed). */
export async function tickFeature(root, id) {
  const cb = root.locator(`[data-testid="ptype-cb-${id}"]`);
  if (!(await cb.isVisible().catch(() => false))) {
    const toggle = root.locator('[data-testid="ptype-toggle"]');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    for (const t of await root.locator('[data-testid^="pcat-toggle-"]').all()) {
      if (await cb.isVisible().catch(() => false)) break;
      if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
    }
  }
  await cb.scrollIntoViewIfNeeded();
  if (!(await cb.isChecked())) await cb.check();
}

/** ffprobe a file: returns { v, a, duration }. */
export function probeFile(file) {
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  return { probe, v: probe.streams.find((s) => s.codec_type === 'video'), a: probe.streams.find((s) => s.codec_type === 'audio'), duration: Number(probe.format.duration) };
}

/** mean/max volume of a file's audio (dB) via ffmpeg volumedetect. */
export function volume(file) {
  const out = (() => { try { return execFileSync('sh', ['-c', `ffmpeg -i ${JSON.stringify(file)} -vn -af volumedetect -f null - 2>&1`], { encoding: 'utf8' }); } catch (e) { return String(e.stdout || ''); } })();
  return { mean: Number((/mean_volume: (-?[\d.]+) dB/.exec(out) || [])[1]), max: Number((/max_volume: (-?[\d.]+) dB/.exec(out) || [])[1]) };
}

/** Whisper (local CPU) over many MP4s in one model load. items = [{ id, file, text, lang }]. Returns rows { id, heard, similarity }. */
export function whisperFiles(outDir, prefix, items) {
  const samples = {};
  for (const it of items) {
    const wav = path.join(outDir, `${prefix}-${it.id}__${it.lang || 'en'}.wav`);
    run('ffmpeg', ['-y', '-v', 'error', '-i', it.file, '-vn', '-ac', '1', '-ar', '16000', wav]);
    samples[`${it.id}__${it.lang || 'en'}`] = it.text;
  }
  const sf = path.join(outDir, `${prefix}-samples.json`);
  fs.writeFileSync(sf, JSON.stringify(samples, null, 2));
  run('node', ['scripts/speech-live/whisper-verify.mjs', outDir, prefix, sf]);
  const w = JSON.parse(fs.readFileSync(path.join(outDir, `${prefix}-whisper.json`), 'utf8'));
  return w.rows.map((r) => ({ ...r, id: r.lang.split('__')[0] }));
}

/** Levenshtein distance. */
export function lev(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
/** True when some heard word is within `tol` edits of `name`. */
export const heardName = (heard, name, tol = 1) => heard.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).some((w) => w && lev(w, name.toLowerCase()) <= tol);

/** Opens Smart Speech from step 3's script tool, generates `line` with `provider`, adds it to the audio mix. Returns seconds taken. */
export async function addSpeechFromStep3(page, root, line, provider, note, OUT) {
  await root.locator('[data-testid="free-content-toggle"]').click();
  await root.locator('[data-testid="fc-script"]').fill(line);
  await root.locator('[data-testid="fc-speak-script"]').click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator(`[data-provider="${provider}"]`).click();
  await modal.locator('[data-k="text"]').fill(line);
  const t0 = Date.now();
  await modal.locator('[data-act="preview"]').click();
  for (;;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) { await page.screenshot({ path: path.join(OUT, 'speech-error.png') }); throw new Error('Smart Speech reported: ' + errs.join(' | ')); }
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation did not finish in 15 min');
    await page.waitForTimeout(2000);
  }
  const seconds = (Date.now() - t0) / 1000;
  note?.('generated', { provider, seconds });
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
  note?.('added to the audio mix');
  return seconds;
}

/** Step 3 -> 4, small 1:1 24 fps output, approve, rights, render (through the pre-render dialog), save the downloaded MP4. */
export async function renderFromStep3(page, root, file, note, OUT, { renderSeconds = process.env.SS_RENDER_SECONDS || '8', renderMin = Number(process.env.SS_RENDER_MIN || 25), gate = 'read-then-render' } = {}) {
  const btn = (re) => root.getByRole('button', { name: re }).first();
  await btn(/^continue/i).click();
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  await root.locator('#guided-fps').selectOption('24').catch(() => {});
  await root.locator('#guided-duration').fill(String(renderSeconds)).catch(() => {});
  const asp = root.locator('#guided-aspect');
  const opts = await asp.locator('option').allTextContents().catch(() => []);
  const square = opts.find((o) => /^1:1$/.test(o.trim()));
  if (square) await asp.selectOption({ label: square }).catch(() => {});
  return { btn, opts, async approveAndRender() {
    // changing the format after approval resets approval, so the format is set first (above), then approve
    await btn(/approve this personalization/i).click();
    note?.('approved');
    await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
    const dl = page.waitForEvent('download', { timeout: renderMin * 60 * 1000 });
    await btn(/render branded video/i).click({ timeout: 60000 });
    const g = page.getByText('Look at these before rendering');
    let warning = '';
    if (await g.waitFor({ timeout: 20000 }).then(() => true).catch(() => false)) {
      warning = (await page.locator('[data-testid="qa-gate"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
      note?.('pre-render check', warning.slice(0, 600));
      await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
      await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
    }
    note?.('render started');
    const t0 = Date.now();
    const d = await dl;
    await d.saveAs(file);
    note?.('downloaded', { bytes: fs.statSync(file).size, renderSeconds: (Date.now() - t0) / 1000 });
    return { warning, renderSeconds: (Date.now() - t0) / 1000 };
  } };
}

/** Integrated loudness (LUFS) and true peak of a file's audio via ffmpeg ebur128. */
export function loudness(file) {
  const out = (() => { try { return execFileSync('sh', ['-c', `ffmpeg -nostats -i ${JSON.stringify(file)} -vn -af ebur128=peak=true -f null - 2>&1`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); } catch (e) { return String(e.stdout || ''); } })();
  const sum = out.slice(out.lastIndexOf('Summary:'));
  return { lufs: Number((/I:\s+(-?[\d.]+) LUFS/.exec(sum) || [])[1]), truePeak: Number((/Peak:\s+(-?[\d.]+) dBFS/.exec(sum.slice(sum.indexOf('True peak'))) || [])[1]), lra: Number((/LRA:\s+([\d.]+) LU/.exec(sum) || [])[1]) };
}

/**
 * On a cold Vite dev server the first import of a heavy dependency (onnxruntime-web, first used by the Piper worker) makes Vite
 * re-optimise and RELOAD the page, which closes the Smart Speech window mid-generation. That is a dev-server artifact (a
 * production build is bundled ahead of time). Requesting the worker modules once, before the test opens a page, lets Vite finish
 * optimising first. Harmless against a built site (the requests just 404).
 */
export async function warmDevServer(context, app) {
  for (const f of ['piper.worker.js', 'supertonic.worker.js']) {
    await context.request.get(`${app}/src/lib/editor/ml/${f}`, { timeout: 60000 }).catch(() => {});
  }
  await new Promise((r) => setTimeout(r, 6000));
}
