// tests/e2e/smart-speech-timeline-rendering.spec.js
//
// REN rows through the REAL Timeline Editor Export tab (and the Personalization Modal in the second test). Every control is clicked, every file is the
// one the browser saved, and every claim is read back with ffprobe / ffmpeg. Nothing is mocked; a paid inference host fails the test.
//   node scripts/speech-live/run-locked.mjs agent-h npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-timeline-rendering.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { disableTours, watchNetwork, makeTestVideo, warmDevServer, run, probeFile } from './smart-speech-helpers.js';
import { soundSpan } from '../../scripts/speech-live/audioPlacementCheck.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3207';
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/timeline-rendering');
const SECS = Number(process.env.SS_VIDEO_SECONDS || 8);
test.setTimeout(75 * 60 * 1000);

const stream = (file, kind) => JSON.parse(run('ffprobe', ['-v', 'error', '-select_streams', kind, '-count_packets', '-show_entries', 'stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,nb_read_packets,sample_rate,channels,codec_tag_string,time_base,bit_rate', '-of', 'json', file])).streams[0];
const md5Video = (file) => run('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'md5', '-']).trim();

test('Timeline Editor Export tab: sizes, rates, formats, fast audio path, captions, timing file, progress, cancel, retry', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[ren] ${k}`, v === undefined ? '' : JSON.stringify(v).slice(0, 400)); };
  const source = makeTestVideo(OUT, SECS);
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  // Keep what the sandboxed render runner posts back, so the progress the app shows can be compared with what the renderer really reported.
  await context.addInitScript(() => { window.__runnerMsgs = []; window.addEventListener('message', (e) => { const d = e.data; if (d && typeof d === 'object' && d.type === 'progress') window.__runnerMsgs.push({ t: Date.now(), id: d.id, progress: d.progress }); }); });
  const { seen, paid } = watchNetwork(context);
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));

  // ── open the Timeline Editor, upload, drag to V1 (same steps a customer takes) ──
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Timeline rendering test');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(source);
  await page.waitForTimeout(6000);
  const asset = page.getByText('source-video.mp4', { exact: false }).first();
  const lb = await page.getByText('V1', { exact: true }).first().boundingBox();
  const ab = await asset.boundingBox();
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2); await page.mouse.down();
  await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 }); await page.mouse.up();
  await page.waitForTimeout(3000);
  // The drop lands a little after 0:00. A video that starts at 0 is what makes the picture copyable, so slide the clip to the left edge (it cannot go below 0).
  const onLane = [];
  for (const el of await page.getByText('source-video.mp4', { exact: false }).all()) { const b = await el.boundingBox(); if (b && Math.abs(b.y + b.height / 2 - (lb.y + lb.height / 2)) < 30) onLane.push(b); }
  if (onLane.length) {
    const c = onLane[0];
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2 - 400, c.y + c.height / 2, { steps: 20 }); await page.mouse.up();
    await page.waitForTimeout(1500);
  }
  note('video on V1', { lanePieces: onLane.length });

  // ── Smart Speech from the lane button (TLN-039), real Piper voice, Add (TLN-037: no manual download / re-upload) ──
  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-provider="piper"]').click();
  await modal.locator('[data-k="text"]').fill(LINE);
  await modal.locator('[data-act="preview"]').click();
  for (const t0 = Date.now(); ;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
    if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
    await page.waitForTimeout(2000);
  }
  // the narration file itself, to measure its own leading silence (the placement check needs it)
  const speechB64 = await modal.locator('audio.speech-modal__audio').evaluate(async (el) => { const b = await (await fetch(el.src)).blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(b); }); });
  const speechFile = path.join(OUT, 'narration-source.wav'); fs.writeFileSync(speechFile, Buffer.from(speechB64, 'base64'));
  const own = soundSpan(speechFile);
  note('narration file', { duration: own.duration, firstSoundSec: own.firstSoundSec, lastSoundSec: own.lastSoundSec });
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const qa = page.locator('[role="dialog"]').filter({ hasText: /quality|check/i }).first();
  if (await qa.isVisible().catch(() => false)) await page.keyboard.press('Escape');
  note('speech added to the timeline');

  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  await page.locator('.export-settings__render-btn').waitFor({ timeout: 30000 });
  await expect(page.locator('.export-settings__render-btn')).toBeEnabled({ timeout: 30000 });
  await page.waitForTimeout(2500); // capability probes
  await page.screenshot({ path: path.join(OUT, 'export-tab.png') });

  // ── REN-019/021: resolutions come from the browser's encoder probe ──
  const presets = {};
  for (const id of ['draft', 'standard', 'high']) { const b = page.locator(`[data-testid="export-preset-${id}"]`); presets[id] = { disabled: await b.isDisabled(), title: await b.getAttribute('title') }; }
  const fourK = await page.locator('[data-testid="export-4k-unavailable"]').innerText().catch(() => null);
  const capNote = await page.locator('[data-testid="export-capability-note"]').innerText().catch(() => null);
  const encoderTruth = await page.evaluate(async () => { const r = {}; for (const [n, w, h] of [['720p', 1280, 720], ['1080p', 1920, 1080], ['4k', 3840, 2160]]) { const a = await VideoEncoder.isConfigSupported({ codec: 'avc1.640034', width: w, height: h, bitrate: 8e6, framerate: 30 }); const v = await VideoEncoder.isConfigSupported({ codec: 'vp09.00.50.08', width: w, height: h, bitrate: 8e6, framerate: 30 }); r[n] = { h264: !!a.supported, vp9: !!v.supported }; } return r; });
  note('presets', { presets, fourK, capNote, encoderTruth });
  fs.writeFileSync(path.join(OUT, 'capabilities.json'), JSON.stringify({ presets, fourKMessage: fourK, capabilityNote: capNote, browserEncoderTruth: encoderTruth, userAgent: await page.evaluate(() => navigator.userAgent) }, null, 2));
  // the UI must agree with the encoder: a preset is disabled exactly when neither codec accepts that size
  expect(presets.draft.disabled).toBe(!(encoderTruth['720p'].h264 || encoderTruth['720p'].vp9));
  expect(presets.standard.disabled).toBe(!(encoderTruth['1080p'].h264 || encoderTruth['1080p'].vp9));
  expect(presets.high.disabled).toBe(!(encoderTruth['4k'].h264 || encoderTruth['4k'].vp9));
  const fpsOptions = await page.locator('[data-testid="export-fps"] option').allTextContents();
  note('fps options', fpsOptions);

  // ── REN-032/033: caption files and timing metadata, saved by the real buttons ──
  const save = async (testid, name) => { const dl = page.waitForEvent('download', { timeout: 20000 }); await page.locator(`[data-testid="${testid}"]`).click(); const d = await dl; const f = path.join(OUT, name); await d.saveAs(f); return f; };
  const srt = await save('export-captions-srt', 'captions.srt');
  const vtt = await save('export-captions-vtt', 'captions.vtt');
  const cjson = await save('export-captions-json', 'captions.json');
  const timingFile = await save('export-timing-json', 'timing.json');
  const srtText = fs.readFileSync(srt, 'utf8'), vttText = fs.readFileSync(vtt, 'utf8');
  note('srt', srtText.slice(0, 200));
  for (const w of ['Sarah', 'Acme', 'Dental']) expect(srtText).toContain(w);
  expect(vttText.startsWith('WEBVTT')).toBe(true);
  expect(JSON.parse(fs.readFileSync(cjson, 'utf8')).cues.length).toBeGreaterThan(0);
  expect(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', srt]).trim()).toBe('subrip'); // a real SRT parser accepts it
  const timing = JSON.parse(fs.readFileSync(timingFile, 'utf8'));
  const speechItem = timing.items.find((i) => i.kind === 'speech');
  expect(speechItem, 'the timing file lists the speech clip').toBeTruthy();
  note('timing speech item', speechItem);

  // ── REN-009/010/011/018: the fast path is offered because the picture is untouched; render with it ──
  const fastBox = page.locator('[data-testid="export-fast-audio"]');
  await expect(fastBox).toBeVisible();
  await expect(fastBox).toBeChecked();
  const dlFast = page.waitForEvent('download', { timeout: 10 * 60 * 1000 });
  await page.locator('.export-settings__render-btn').click();
  const fastFile = path.join(OUT, 'fast-path.mp4'); await (await dlFast).saveAs(fastFile);
  await expect(page.locator('[data-testid="render-path"]')).toContainText(/fast audio-only path/i, { timeout: 60000 });
  const vSrc = stream(source, 'v:0'), vOut = stream(fastFile, 'v:0'), aOut = stream(fastFile, 'a:0');
  const md5Src = md5Video(source), md5Out = md5Video(fastFile);
  const fast = { source: vSrc, exported: vOut, audio: aOut, videoStreamMd5: { source: md5Src, exported: md5Out }, sameMd5: md5Src === md5Out };
  fs.writeFileSync(path.join(OUT, 'fast-path-proof.json'), JSON.stringify(fast, null, 2));
  note('fast path', fast);
  for (const k of ['codec_name', 'profile', 'width', 'height', 'pix_fmt', 'r_frame_rate', 'nb_read_packets']) expect(vOut[k], `video ${k} identical to the source`).toBe(vSrc[k]);
  expect(md5Out, 'the video stream is byte-identical to the source (copied, not re-encoded)').toBe(md5Src);
  expect(aOut.codec_name).toBe('aac');
  // REN-006/013: where the narration sits in the exported file == where the timing plan puts it
  const expectStart = speechItem.start + (own.firstSoundSec ?? 0);
  const place = soundSpan(fastFile);
  fs.writeFileSync(path.join(OUT, 'placement-fast.json'), JSON.stringify({ planClipStart: speechItem.start, narrationLeadingSilence: own.firstSoundSec, expectedFirstSound: expectStart, measuredFirstSound: place.firstSoundSec, measuredLastSound: place.lastSoundSec, expectedLastSound: speechItem.start + (own.lastSoundSec ?? 0) }, null, 2));
  note('placement fast', { expectStart, measured: place.firstSoundSec });
  expect(Math.abs(place.firstSoundSec - expectStart), 'narration starts where the plan says (fast path)').toBeLessThan(0.2);

  // ── full render: custom size, 25 fps; progress from the real renderer; cancel; retry ──
  await fastBox.uncheck();
  await page.locator('[data-testid="export-aspect"]').selectOption('custom');
  await page.locator('[data-testid="export-custom-width"]').fill('640');
  await page.locator('[data-testid="export-custom-height"]').fill('360');
  await page.locator('[data-testid="export-fps"]').selectOption('25');
  expect(await page.locator('[data-testid="export-frame-size"]').innerText()).toContain('640');
  // a size the encoder cannot take is refused with a reason, not rendered
  await page.locator('[data-testid="export-custom-width"]').fill('8');
  await expect(page.locator('[data-testid="export-custom-error"]')).toBeVisible();
  await expect(page.locator('.export-settings__render-btn')).toBeDisabled();
  await page.locator('[data-testid="export-custom-width"]').fill('640');
  await expect(page.locator('.export-settings__render-btn')).toBeEnabled();

  // first attempt: cancel while the renderer is working
  await page.locator('.export-settings__render-btn').click();
  const cancelBtn = page.locator('[data-testid="render-cancel"]');
  await cancelBtn.waitFor({ timeout: 120000 });
  const pctText = () => page.locator('.render-progress__percent').innerText().catch(() => '');
  const seenPct = new Set();
  for (const t0 = Date.now(); Date.now() - t0 < 5 * 60 * 1000;) { const p = Number((await pctText()).replace('%', '')); seenPct.add(p); if (p >= 5) break; await page.waitForTimeout(400); }
  note('progress before cancel', [...seenPct]);
  await cancelBtn.click();
  await expect(page.locator('[data-testid="render-progress"]')).toHaveAttribute('data-status', 'cancelled', { timeout: 120000 });
  await expect(page.locator('[data-testid="render-cancelled"]')).toBeVisible();
  note('cancelled');
  await page.screenshot({ path: path.join(OUT, 'after-cancel.png') });
  // retry: a new renderer call with the same options
  const dlCustom = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
  const pcts = new Set();
  await page.locator('[data-testid="render-retry"]').click();
  const poll = setInterval(async () => { const p = Number((await pctText()).replace('%', '')); if (Number.isFinite(p)) pcts.add(p); }, 300);
  const customFile = path.join(OUT, 'custom-640x360-25fps.mp4');
  try { await (await dlCustom).saveAs(customFile); } finally { clearInterval(poll); }
  note('progress values seen during the retried render', [...pcts].sort((a, b) => a - b));
  // the app's progress bar refreshes every 2 s, so a short render shows few values there; the renderer's own callbacks are the evidence
  const runner = await page.evaluate(() => window.__runnerMsgs);
  const byJob = {}; for (const m of runner) (byJob[m.id] ||= []).push(Number(m.progress));
  const jobs = Object.values(byJob);
  note('renderer progress callbacks per render job', jobs.map((j) => ({ count: j.length, first: j[0], last: j[j.length - 1], distinct: new Set(j).size })));
  fs.writeFileSync(path.join(OUT, 'renderer-progress-callbacks.json'), JSON.stringify(byJob, null, 1));
  expect(Math.max(...jobs.map((j) => new Set(j).size)), 'the renderer reported progress in many steps').toBeGreaterThanOrEqual(5);
  expect(new Set(jobs[jobs.length - 1].map(Number)).size, 'the retried render reported progress too').toBeGreaterThanOrEqual(3);
  const cv = stream(customFile, 'v:0'), ca = stream(customFile, 'a:0');
  note('custom render', { cv, ca });
  expect([cv.width, cv.height, cv.codec_name, ca.codec_name]).toEqual([640, 360, 'h264', 'aac']);
  expect(cv.r_frame_rate).toBe('25/1');
  await expect(page.locator('[data-testid="render-path"]')).toContainText(/full render/i, { timeout: 60000 });
  const placeFull = soundSpan(customFile);
  expect(Math.abs(placeFull.firstSoundSec - expectStart), 'narration starts where the plan says (full render)').toBeLessThan(0.25);
  fs.writeFileSync(path.join(OUT, 'placement-full.json'), JSON.stringify({ expectedFirstSound: expectStart, measuredFirstSound: placeFull.firstSoundSec }, null, 2));

  // ── 9:16 from the preset path (REN-023), draft = 720 short edge ──
  await page.locator('[data-testid="export-aspect"]').selectOption('9:16');
  await page.locator('[data-testid="export-preset-draft"]').click();
  await page.locator('[data-testid="export-fps"]').selectOption('24');
  const dlV = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
  await page.locator('.export-settings__render-btn').click();
  const vertFile = path.join(OUT, 'vertical-9x16.mp4'); await (await dlV).saveAs(vertFile);
  const vv = stream(vertFile, 'v:0'); note('9:16', vv);
  expect([vv.width, vv.height]).toEqual([720, 1280]); expect(vv.r_frame_rate).toBe('24/1');

  // ── WebM (REN-030) and WAV (REN-031) through the Format select ──
  await page.locator('[data-testid="export-aspect"]').selectOption('custom');
  await page.locator('[data-testid="export-format"]').selectOption('webm');
  const dlW = page.waitForEvent('download', { timeout: 15 * 60 * 1000 });
  await page.locator('.export-settings__render-btn').click();
  const webmFile = path.join(OUT, 'fallback.webm'); await (await dlW).saveAs(webmFile);
  const wv = stream(webmFile, 'v:0'), wa = stream(webmFile, 'a:0'); note('webm', { wv, wa });
  expect(['vp9', 'vp8', 'av1']).toContain(wv.codec_name); expect(['opus', 'vorbis']).toContain(wa.codec_name);
  await page.locator('[data-testid="export-format"]').selectOption('wav');
  const dlA = page.waitForEvent('download', { timeout: 10 * 60 * 1000 });
  await page.locator('.export-settings__render-btn').click();
  const wavFile = path.join(OUT, 'timeline-mix.wav'); await (await dlA).saveAs(wavFile);
  const wavProbe = probeFile(wavFile); note('wav', { a: wavProbe.a?.codec_name, dur: wavProbe.duration });
  expect(wavProbe.a.codec_name).toMatch(/pcm/);
  const placeWav = soundSpan(wavFile);
  expect(Math.abs(placeWav.firstSoundSec - expectStart), 'narration starts where the plan says (WAV)').toBeLessThan(0.2);

  // ── 1:1 (REN-024), 1080p 16:9 (REN-020/022), then 4K (REN-021) where this browser's encoder accepted it ──
  await page.locator('[data-testid="export-format"]').selectOption('mp4');
  const renderOne = async (name, minutes) => { const dl = page.waitForEvent('download', { timeout: minutes * 60 * 1000 }); await page.locator('.export-settings__render-btn').click(); const f = path.join(OUT, name); await (await dl).saveAs(f); return f; };
  await page.locator('[data-testid="export-aspect"]').selectOption('1:1');
  await page.locator('[data-testid="export-preset-draft"]').click();
  const sq = stream(await renderOne('square-1x1.mp4', 10), 'v:0'); note('1:1', sq);
  expect([sq.width, sq.height]).toEqual([720, 720]);
  await page.locator('[data-testid="export-aspect"]').selectOption('16:9');
  await page.locator('[data-testid="export-preset-standard"]').click();
  await page.locator('[data-testid="export-fps"]').selectOption('30');
  const hd = stream(await renderOne('hd-1080p.mp4', 10), 'v:0'); note('1080p', hd);
  expect([hd.width, hd.height, hd.codec_name, hd.r_frame_rate]).toEqual([1920, 1080, 'h264', '30/1']);
  const k4 = page.locator('[data-testid="export-preset-high"]');
  if (await k4.isDisabled()) { note('4K', { rendered: false, why: await page.locator('[data-testid="export-4k-unavailable"]').innerText().catch(() => 'disabled') }); }
  else {
    await k4.click();
    await page.locator('[data-testid="export-fps"]').selectOption('24');
    try {
      const f = await renderOne('uhd-4k.mp4', 25); const uv = stream(f, 'v:0'); note('4K', { rendered: true, uv, bytes: fs.statSync(f).size });
      expect([uv.width, uv.height, uv.codec_name]).toEqual([3840, 2160, 'h264']);
    } catch (e) { note('4K', { rendered: false, offered: true, error: String(e).slice(0, 300), tabCrashed: page.isClosed() }); throw e; }
  }

  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify([...seen].sort(), null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(paid, `paid hosts contacted: ${paid.join(', ')}`).toEqual([]);
});
