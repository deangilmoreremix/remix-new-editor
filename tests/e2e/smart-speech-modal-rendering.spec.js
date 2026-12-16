// tests/e2e/smart-speech-modal-rendering.spec.js
//
// REN rows through the REAL Personalization Modal (step 4): video size, shape, frame rate, the narration WAV, caption files, the timing file, and the
// rendered MP4 read back with ffprobe. The narration WAV and the MP4 are two independent writers of the same placement plan; the test compares where the
// speech starts in each (ffmpeg silencedetect). Nothing is mocked.
//   node scripts/speech-live/run-locked.mjs agent-h npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-modal-rendering.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, addSpeechFromStep3, probeFile, run } from './smart-speech-helpers.js';
import { soundSpan } from '../../scripts/speech-live/audioPlacementCheck.mjs';

const APP = process.env.APP || 'http://127.0.0.1:3207';
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/modal-rendering');
test.setTimeout(60 * 60 * 1000);

test('Personalization Modal: 720p 9:16 25 fps render, WAV, captions, timing file, placement check', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[mod] ${k}`, v === undefined ? '' : JSON.stringify(v).slice(0, 300)); };
  const context = await newAppContext(browser);
  await warmDevServer(context, APP);
  const { seen, paid } = watchNetwork(context);
  const page = await context.newPage();
  watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  await goToStep3(page, root);
  await addSpeechFromStep3(page, root, LINE, 'piper', note, OUT);

  // step 4 with the real controls: shape 9:16, 25 fps, 8 s
  const btn = (re) => root.getByRole('button', { name: re }).first();
  await btn(/^continue/i).click();
  await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
  await root.locator('#guided-fps').waitFor();
  const fpsOptions = await root.locator('#guided-fps option').allTextContents();
  note('fps options', fpsOptions);
  expect(fpsOptions).toEqual(expect.arrayContaining(['24', '25', '30', '50', '60']));
  await root.locator('#guided-fps').selectOption('25');
  await root.locator('#guided-duration').fill('8');
  await root.locator('#guided-aspect').selectOption({ label: '9:16' });
  await page.waitForTimeout(2500); // capability probes
  const res = root.locator('[data-testid="modal-export-resolution"]');
  const resOptions = await res.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, text: o.textContent, disabled: o.disabled })));
  const truth = await page.evaluate(async () => { const r = {}; for (const [n, w, h] of [['720p', 720, 1280], ['1080p', 1080, 1920], ['4k', 2160, 3840]]) { const a = await VideoEncoder.isConfigSupported({ codec: 'avc1.640034', width: w, height: h, bitrate: 8e6, framerate: 25 }); const v = await VideoEncoder.isConfigSupported({ codec: 'vp09.00.50.08', width: w, height: h, bitrate: 8e6, framerate: 25 }); r[n] = { h264: !!a.supported, vp9: !!v.supported }; } return r; });
  note('resolution options vs encoder truth', { resOptions, truth });
  fs.writeFileSync(path.join(OUT, 'capabilities.json'), JSON.stringify({ resOptions, browserEncoderTruth9x16: truth }, null, 2));
  for (const o of resOptions) expect(o.disabled, `${o.value} disabled exactly when no encoder takes the size`).toBe(!(truth[o.value].h264 || truth[o.value].vp9));
  await res.selectOption('720p');

  // files that need no render
  const save = async (testid, name) => { const dl = page.waitForEvent('download', { timeout: 60000 }); await root.locator(`[data-testid="${testid}"]`).click(); const f = path.join(OUT, name); await (await dl).saveAs(f); return f; };
  const wav = await save('modal-export-wav', 'narration.wav');
  const srt = await save('modal-export-srt', 'captions.srt');
  const vtt = await save('modal-export-vtt', 'captions.vtt');
  const cj = await save('modal-export-captions-json', 'captions.json');
  const tj = await save('modal-export-timing', 'timing.json');
  const wavProbe = probeFile(wav); note('wav', { codec: wavProbe.a?.codec_name, ch: wavProbe.a?.channels, rate: wavProbe.a?.sample_rate, dur: wavProbe.duration });
  expect(wavProbe.a.codec_name).toMatch(/pcm_s16le/);
  expect(fs.readFileSync(srt, 'utf8')).toMatch(/Sarah/);
  expect(fs.readFileSync(vtt, 'utf8').startsWith('WEBVTT')).toBe(true);
  expect(JSON.parse(fs.readFileSync(cj, 'utf8')).cues.length).toBeGreaterThan(0);
  expect(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', srt]).trim()).toBe('subrip'); // a real SRT parser accepts it
  const timing = JSON.parse(fs.readFileSync(tj, 'utf8'));
  const speech = timing.items.find((i) => i.kind === 'voiceover');
  note('timing speech item', speech);
  expect(speech).toBeTruthy();
  expect(timing.fps).toBe(25);
  const wavSpan = soundSpan(wav);
  note('wav span', { first: wavSpan.firstSoundSec, last: wavSpan.lastSoundSec, planStart: speech.start });

  // render
  const file = path.join(OUT, 'modal-720p-9x16-25fps.mp4');
  await btn(/approve this personalization/i).click();
  await root.locator('[data-testid="guided-rights-confirm"] input').click({ timeout: 60000 });
  const dl = page.waitForEvent('download', { timeout: 25 * 60 * 1000 });
  await btn(/render branded video/i).click({ timeout: 60000 });
  const gate = page.getByText('Look at these before rendering');
  if (await gate.waitFor({ timeout: 20000 }).then(() => true).catch(() => false)) {
    await page.getByLabel(/I have read these and want to render anyway/i).check({ timeout: 10000 });
    await page.getByRole('button', { name: /render anyway/i }).click({ timeout: 10000 });
  }
  const t0 = Date.now(); const pcts = new Set();
  const tick = setInterval(async () => { const t = await root.innerText().catch(() => ''); const m = /Rendering your branded video… (\d+)%/.exec(t); if (m) pcts.add(Number(m[1])); }, 400);
  try { await (await dl).saveAs(file); } finally { clearInterval(tick); }
  note('rendered', { seconds: (Date.now() - t0) / 1000, progressValues: [...pcts].sort((a, b) => a - b) });
  const p = probeFile(file);
  note('mp4', { v: `${p.v.codec_name} ${p.v.width}x${p.v.height} ${p.v.r_frame_rate}`, a: p.a?.codec_name, dur: p.duration });
  expect([p.v.codec_name, p.v.width, p.v.height, p.v.r_frame_rate, p.a.codec_name]).toEqual(['h264', 720, 1280, '25/1', 'aac']);
  expect(pcts.size, 'progress came from the renderer in several steps').toBeGreaterThanOrEqual(2);
  const mp4Span = soundSpan(file);
  const diff = mp4Span.firstSoundSec - wavSpan.firstSoundSec;
  fs.writeFileSync(path.join(OUT, 'placement-modal.json'), JSON.stringify({ planStartSec: speech.start, narrationWavFirstSound: wavSpan.firstSoundSec, mp4FirstSound: mp4Span.firstSoundSec, differenceSec: diff, narrationWavLastSound: wavSpan.lastSoundSec, mp4LastSound: mp4Span.lastSoundSec }, null, 2));
  expect(Math.abs(diff), 'speech starts at the same time in the narration WAV and in the exported MP4').toBeLessThan(0.15);
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify([...seen].sort(), null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(paid).toEqual([]);
});
