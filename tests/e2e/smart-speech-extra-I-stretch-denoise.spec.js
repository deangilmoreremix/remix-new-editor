// tests/e2e/smart-speech-extra-I-stretch-denoise.spec.js
//
// Pitch-preserving stretch and RNNoise noise reduction through the REAL Timeline Editor, to a real MP4:
//   I1  a spoken line longer than its room, voice speed fixed at 1.00x so only the stretch can fit it -> Add -> Export -> the finished
//       file is measured: length (ffprobe, silencedetect), pitch (median F0 of the exported speech vs the unstretched generation),
//       Whisper hears the line.
//   I2  a real noisy recording (Piper speech + pink noise + hum, made by lib-proof.mjs) added in "Recorded or uploaded narration" mode
//       twice: once as it is, once with "Reduce background noise" ticked. Both are exported; the noise floor in the noise-only parts
//       of each MP4 is read with ffmpeg astats, and Whisper hears both.
// Run it holding the machine's browser lock:  node scripts/speech-live/audio-stretch-rnnoise/run-locked.mjs agent-A -- <the playwright command>
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, makeTestVideo, verifyMp4, warmDevServer } from './smart-speech-helpers.js';
import { activeSpan, astats, dur, medianF0, readF32 } from '../../scripts/speech-live/audio-stretch-rnnoise/audioMetrics.mjs';
import { managedDir, assertFreeMB, removeManaged, cleanManaged } from '../../scripts/speech-live/tempDirs.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3201';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/audio-stretch-rnnoise/real-app');
const LINE = process.env.SPEECH_LINE || 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today and get a free whitening consultation and cleaning.';
// what the noisy recording says (the line lib-proof.mjs spoke); the human-narration script box and Whisper's reference for I2
const NOISY_LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today and get a free whitening consultation.';
const NOISY = process.env.NOISY_WAV || path.join(process.cwd(), 'docs/evidence/smart-speech/audio-stretch-rnnoise/lib-noisy__en.wav');
const ROOM_VIDEO_SEC = Number(process.env.SS_VIDEO_SEC || 5);
test.setTimeout(60 * 60 * 1000);

async function openTimeline(context, page, note, source) {
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Stretch and noise test');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(source);
  await page.waitForTimeout(5000);
  const asset = page.getByText('source-video.mp4', { exact: false }).first();
  const v1Label = page.getByText('V1', { exact: true }).first();
  const lb = await v1Label.boundingBox(); const ab = await asset.boundingBox();
  if (!lb || !ab) throw new Error('could not find the media pool item or the V1 track to drag between');
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
  await page.mouse.down();
  await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 });
  await page.mouse.up();
  await page.waitForTimeout(3000);
  note('timeline ready');
}

async function exportMp4(context, page, file, note) {
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  const render = page.locator('.export-settings__render-btn');
  await render.waitFor({ timeout: 30000 });
  await expect(render).toBeEnabled({ timeout: 30000 });
  await render.click();
  const open = page.locator('.render-progress__download-btn');
  const t1 = Date.now();
  let lastSig = ''; let lastChange = Date.now();
  for (;;) {
    if (await open.isVisible().catch(() => false)) break;
    const failed = await page.locator('.render-progress').innerText().catch(() => '');
    if (/failed|error/i.test(failed)) { await page.screenshot({ path: path.join(OUT, 'render-failed.png') }); throw new Error('render failed: ' + failed.replace(/\s+/g, ' ').slice(0, 300)); }
    const sig = JSON.stringify(await page.evaluate(() => (window.__runnerMsgs || []).slice(-1)).catch(() => []));
    if (sig !== lastSig) { lastSig = sig; lastChange = Date.now(); }
    if (Date.now() - lastChange > 4 * 60 * 1000 || Date.now() - t1 > 25 * 60 * 1000) {
      await page.screenshot({ path: path.join(OUT, 'render-stall.png') });
      note('runner messages at stall', await page.evaluate(() => (window.__runnerMsgs || []).slice(-10)).catch(() => []));
      throw new Error('render did not finish: ' + failed.replace(/\s+/g, ' ').slice(0, 200));
    }
    await page.waitForTimeout(2000);
  }
  note('render complete', { seconds: (Date.now() - t1) / 1000 });
  const popupPromise = context.waitForEvent('page', { timeout: 20000 });
  await open.click();
  const popup = await popupPromise;
  const url = popup.url();
  const b64 = await page.evaluate(async (u) => { const r = await fetch(u); const blob = await r.blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); }, url);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  await popup.close().catch(() => {});
  note('downloaded', fs.statSync(file).size);
}

const newPage = async (browser, note) => {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  // Diagnostics only: keep what the sandboxed export runner posts back, so a stalled render can be read, not guessed.
  await context.addInitScript(() => { window.__runnerMsgs = []; window.addEventListener('message', (e) => { const d = e.data; if (d && typeof d === 'object' && d.type && window.__runnerMsgs.length < 400) window.__runnerMsgs.push({ t: Date.now(), type: String(d.type), progress: d.progress, message: d.message ? String(d.message).slice(0, 160) : undefined }); }); });
  await warmDevServer(context, APP);
  const net = watchNetwork(context);
  const page = await context.newPage();
  page.on('dialog', (d) => { note('dialog', d.message().slice(0, 140)); d.accept(); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' && (!/Content Security Policy|ERR_ABORTED|Failed to load resource/.test(m.text()) || /script-src|worker-src|unsafe-eval|blob:/.test(m.text()))) note('console.error', m.text().slice(0, 200)); });
  page.on('request', (r) => { if (/vendor-soundtouch|vendor-rnnoise|soundtouchjs|rnnoise-sync/.test(r.url())) note('lazy chunk requested', r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 120)); });
  return { context, page, net };
};

test('I1: a line the voice cannot fit is stretched with the pitch kept; the exported MP4 has the shorter line at the same pitch', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  assertFreeMB(600, 'the stretch export');
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[I1]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const tmp = managedDir('ss-I1');
  const source = makeTestVideo(OUT, ROOM_VIDEO_SEC);
  const { context, page, net } = await newPage(browser, note);
  await openTimeline(context, page, note, source);
  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  await expect(modal.locator('audio.speech-modal__audio')).toHaveJSProperty('hidden', false, { timeout: 15 * 60 * 1000 });
  await page.waitForTimeout(1500);
  const roomText = (await modal.locator('[data-fit-panel] h4').innerText()).replace(/\s+/g, ' ');
  note('room', roomText);
  // the unstretched generation, exactly as the voice made it: the control for length and pitch
  const unstretched = path.join(OUT, 'i1-unstretched-generation.wav');
  const b64 = await page.evaluate(async () => { const a = document.querySelector('.speech-modal audio.speech-modal__audio'); const r = await fetch(a.src); const blob = await r.blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); });
  fs.writeFileSync(unstretched, Buffer.from(b64, 'base64'));
  // the voice's own speed stays at 1.00x (a person's explicit choice), so nothing but the stretch can make the line fit
  await modal.locator('[data-fit="manualRate"]').selectOption('1');
  await page.waitForTimeout(500);
  const status = (await modal.locator('[data-fit-status]').innerText()).replace(/\s+/g, ' ');
  note('fit before Add', status);
  await page.screenshot({ path: path.join(OUT, 'i1-fit-panel.png') });
  expect(status, 'the plan names the stretch').toMatch(/Stretched [\d.]+× \(pitch kept\)/);
  const stretchRate = Number(/Stretched ([\d.]+)×/.exec(status)[1]);
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'i1-after-add.png') });
  const clip = await page.evaluate(() => { const c = [...document.querySelectorAll('[data-clip-id], .timeline-clip, [class*="clip"]')].filter((e) => /speech/i.test(e.textContent || '')).slice(0, 1)[0]; return c ? (c.textContent || '').slice(0, 80) : null; });
  note('speech clip on the timeline', clip);

  const file = path.join(OUT, 'i1-stretched-export.mp4');
  await exportMp4(context, page, file, note);
  const res = verifyMp4(file, OUT, LINE, 'i1', note);

  const d0 = dur(unstretched);
  const sUn = readF32(unstretched, tmp); const sExp = readF32(file, tmp);
  const speechUn = activeSpan(sUn, 48000).lengthSec; const speechExp = activeSpan(sExp, 48000).lengthSec;
  const f0Un = medianF0(sUn, 48000); const f0Exp = medianF0(sExp, 48000);
  const semitones = 12 * Math.log2(f0Exp.medianHz / f0Un.medianHz);
  const m = { room: roomText, planned: status, stretchRate, unstretchedGenerationSec: +d0.toFixed(3), spokenSecUnstretched: +speechUn.toFixed(3), spokenSecInExport: +speechExp.toFixed(3), measuredSpeechRatio: +(speechExp / speechUn).toFixed(3), expectedRatio: +(1 / stretchRate).toFixed(3), medianF0HzUnstretched: +f0Un.medianHz.toFixed(1), medianF0HzExport: +f0Exp.medianHz.toFixed(1), f0ShiftSemitones: +semitones.toFixed(3), exportDurationSec: Number(res.probe.format.duration), levels: astats(file) };
  note('measured', m);
  fs.writeFileSync(path.join(OUT, 'i1-results.json'), JSON.stringify({ ...m, whisper: res.whisper }, null, 2));
  expect(Math.abs(m.measuredSpeechRatio - m.expectedRatio), 'the spoken part got shorter by the planned rate (+-6%)').toBeLessThan(0.06);
  expect(Math.abs(semitones), 'pitch did not move (under half a semitone)').toBeLessThan(0.5);
  fs.writeFileSync(path.join(OUT, 'i1-network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'i1-run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid).toEqual([]);
  await context.close();
  removeManaged(tmp); // only the directory this test made; other agents' temp dirs and the browser lock are never touched
});

test('I2: "Reduce background noise" on a real noisy recording lowers the noise floor of the exported MP4; Whisper still hears the line', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  assertFreeMB(900, 'two noise exports');
  expect(fs.existsSync(NOISY), `noisy recording ${NOISY} (run scripts/speech-live/audio-stretch-rnnoise/lib-proof.mjs first)`).toBe(true);
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[I2]', k, typeof v === 'string' ? v : JSON.stringify(v) ?? ''); };
  const source = makeTestVideo(OUT, 12);
  const lineSec = 5.75; // from lib-proof.mjs: the clean line is 5.75 s, preceded by 1.2 s of noise only
  const results = {};
  for (const variant of ['control', 'denoised']) {
    const { context, page, net } = await newPage(browser, (k, v) => note(`${variant}: ${k}`, v));
    await openTimeline(context, page, (k, v) => note(`${variant}: ${k}`, v), source);
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-mode="human"]').click();
    await modal.locator('[data-human-file]').setInputFiles(NOISY);
    await expect(modal.locator('[data-human-info]')).toBeVisible({ timeout: 30000 });
    const box = modal.locator('[data-k="humanDenoise"]');
    await expect(box).not.toBeChecked(); // off by default
    if (variant === 'denoised') await box.check();
    await modal.locator('[data-k="humanScript"]').fill(NOISY_LINE);
    await page.screenshot({ path: path.join(OUT, `i2-${variant}-human-mode.png`) });
    const t0 = Date.now();
    await modal.locator('[data-act="add-human"]').click();
    await modal.waitFor({ state: 'detached', timeout: 10 * 60 * 1000 }).catch(() => {});
    note(`${variant}: added`, { seconds: (Date.now() - t0) / 1000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(OUT, `i2-${variant}-after-add.png`) });
    const file = path.join(OUT, `i2-${variant}-export.mp4`);
    await exportMp4(context, page, file, (k, v) => note(`${variant}: ${k}`, v));
    const res = verifyMp4(file, OUT, NOISY_LINE, `i2-${variant}`, (k, v) => note(`${variant}: ${k}`, v), ['sarah', 'dental', 'appointment']);
    const lead = astats(file, 'atrim=start=0.15:end=1.05'); const tail = astats(file, `atrim=start=${(1.2 + lineSec + 0.3).toFixed(2)}:end=${(1.2 + lineSec + 1.1).toFixed(2)}`);
    const speech = astats(file, `atrim=start=${(1.4).toFixed(2)}:end=${(1.2 + lineSec - 0.2).toFixed(2)}`);
    results[variant] = { noiseOnlyLeadRmsDb: lead.rmsDb, noiseOnlyTailRmsDb: tail.rmsDb, noiseFloorMeanDb: +((lead.rmsDb + tail.rmsDb) / 2).toFixed(2), speechRmsDb: speech.rmsDb, wholeFile: astats(file), exportDurationSec: Number(res.probe.format.duration), whisper: res.whisper.rows?.map((r) => ({ similarity: r.similarity, heard: r.heard })) };
    note(`${variant}: measured`, results[variant]);
    expect(net.paid).toEqual([]);
    fs.writeFileSync(path.join(OUT, `i2-${variant}-network-hosts.json`), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
    await context.close();
  }
  const drop = results.control.noiseFloorMeanDb - results.denoised.noiseFloorMeanDb;
  results.noiseFloorDropDb = +drop.toFixed(2);
  results.speechLevelChangeDb = +(results.denoised.speechRmsDb - results.control.speechRmsDb).toFixed(2);
  fs.writeFileSync(path.join(OUT, 'i2-results.json'), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(OUT, 'i2-run-log.json'), JSON.stringify(log, null, 2));
  note('noise floor drop (dB)', drop);
  expect(drop, 'the exported noise floor fell by more than 15 dB').toBeGreaterThan(15);
  expect(Math.abs(results.speechLevelChangeDb), 'the speech level stayed within 3 dB').toBeLessThan(3);
  cleanManaged(60); // stale managed dirs only (older than an hour)
});
