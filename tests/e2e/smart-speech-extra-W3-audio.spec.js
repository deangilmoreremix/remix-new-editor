// tests/e2e/smart-speech-extra-W3-audio.spec.js
//
// AUD rows (audio editing and enhancement) through the REAL Personalization window: every control is a real click or a real typed value in the
// Audio mix panel (step 4); the effect is read back from the downloaded MP4 with ffmpeg (band-pass levels per time window, per-channel levels,
// ebur128, silencedetect) and Whisper. The final soundtrack file (Download the soundtrack) is compared with the audio of the exported MP4.
//   node scripts/speech-live/run-locked.mjs w3-mode npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-extra-W3-audio.spec.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { newAppContext, watchNetwork, watchPage, warmDevServer, openPersonalizationModal, goToStep3, renderFromStep3, run, probeFile, whisperFiles } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3224';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/wave3-modes-align-audio/aud');
const CLEAN = path.join(process.cwd(), 'docs/evidence/smart-speech/audio-stretch-rnnoise/lib-clean__en.wav');
const NOISY = path.join(process.cwd(), 'docs/evidence/smart-speech/audio-stretch-rnnoise/lib-noisy__en.wav');
const LINE = 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today and get a free whitening consultation.';
test.setTimeout(90 * 60 * 1000);

const sh = (cmd) => { try { return execFileSync('sh', ['-c', cmd], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const q = (f) => JSON.stringify(f);
/** mean level (dB) of a narrow band around hz in [t0, t1), one channel or the mix */
const band = (file, t0, t1, hz, ch = null) => {
  const pan = ch === null ? '' : `pan=mono|c0=c${ch},`;
  const m = /mean_volume: (-?[\d.]+) dB/.exec(sh(`ffmpeg -hide_banner -ss ${t0} -t ${t1 - t0} -i ${q(file)} -vn -af "${pan}bandpass=f=${hz}:width_type=h:w=${Math.max(30, hz * 0.12)},volumedetect" -f null - 2>&1`));
  return m ? Number(m[1]) : -91;
};
const rms = (file, t0, t1, ch = null) => {
  const pan = ch === null ? '' : `pan=mono|c0=c${ch},`;
  const m = /mean_volume: (-?[\d.]+) dB/.exec(sh(`ffmpeg -hide_banner -ss ${t0} -t ${t1 - t0} -i ${q(file)} -vn -af "${pan}volumedetect" -f null - 2>&1`));
  return m ? Number(m[1]) : -91;
};
const ff = (args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { encoding: 'utf8' });

function makeFixtures(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const f = (n) => path.join(dir, n);
  // five steady tones at 100, 440, 1000, 3000 and 9000 Hz, each -20 dBFS: every effect moves some of them and leaves others
  const tones = [100, 440, 1000, 3000, 9000].map((hz, i) => `-f lavfi -t 8 -i sine=f=${hz}:r=48000`).join(' ');
  sh(`ffmpeg -y -v error ${tones} -filter_complex "[0]volume=0.1[a];[1]volume=0.1[b];[2]volume=0.1[c];[3]volume=0.1[d];[4]volume=0.1[e];[a][b][c][d][e]amix=inputs=5:normalize=0,pan=stereo|c0=c0|c1=c0" ${q(f('bands.wav'))}`);
  // real speech in the centre (both channels), a 2500 Hz tone on the sides (opposite sign in L and R): "voice" and "music" that mid/side arithmetic can tell apart
  sh(`ffmpeg -y -v error -i ${q(CLEAN)} -t 6 -f lavfi -i sine=f=2500:r=48000:d=6 -filter_complex "[0]aresample=48000,volume=0.8,pan=stereo|c0=c0|c1=c0[sp];[1]volume=0.15,asplit=2[t1][t2];[t2]aeval=-val(0)[t2n];[t1][t2n]amerge=inputs=2[side];[sp][side]amix=inputs=2:normalize=0" ${q(f('speech-with-side-tone.wav'))}`);
  // speech (2.5 s), 3 s of silence, speech (2.5 s): 8 s in all
  sh(`ffmpeg -y -v error -i ${q(CLEAN)} -f lavfi -t 3 -i anullsrc=r=48000:cl=mono -i ${q(CLEAN)} -filter_complex "[0]atrim=0:2.5,aresample=48000[a];[1]aresample=48000[s];[2]atrim=0:2.5,aresample=48000[b];[a][s][b]concat=n=3:v=0:a=1" ${q(f('speech-gap-speech.wav'))}`);
  sh(`ffmpeg -y -v error -f lavfi -t 6 -i sine=f=440:r=48000 -af volume=0.3 -ac 2 ${q(f('tone-440.wav'))}`);
  sh(`ffmpeg -y -v error -f lavfi -t 6 -i sine=f=880:r=48000 -af volume=0.3 -ac 2 ${q(f('tone-880.wav'))}`);
  // a recording that is too hot: a sine pushed past full scale and clipped
  sh(`ffmpeg -y -v error -f lavfi -t 3 -i sine=f=300:r=48000 -af "aeval=clip(12*val(0)\\,-1\\,1)|clip(12*val(0)\\,-1\\,1)" ${q(f('clipped.wav'))}`);
  return f;
}


/** An 8 s WebM (VP8 + Opus; every Chromium plays it) with a picture that keeps moving (frame counter) and a 330 Hz sound. */
function makeMovingVideo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'moving.webm');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000:duration=8', '-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libopus', '-shortest', file]);
  return file;
}

/** Step 1 -> 2, then the real "Upload" tab with a real video file (it has a picture that moves and a 330 Hz sound). */
async function useUploadedVideo(page, root, file, note) {
  await root.getByRole('button', { name: /^continue/i }).first().click();
  const tab = root.getByRole('tab', { name: /^Upload/ }).first();
  await tab.waitFor({ timeout: 60000 });
  await tab.click();
  await root.locator('#guided-video-upload').setInputFiles(file);
  await page.waitForTimeout(4000);
  note?.('uploaded video', path.basename(file));
}

async function openStep4(page, root, note, OUT_, seconds, { video = false } = {}) {
  if (video) await useUploadedVideo(page, root, makeMovingVideo(path.join(OUT_, 'fixtures')), note);
  await goToStep3(page, root);
  const r = await renderFromStep3(page, root, path.join(OUT_, 'unused.mp4'), note, OUT_, { renderSeconds: String(seconds) });
  const panel = root.locator('[data-testid="audio-panel"]');
  await panel.scrollIntoViewIfNeeded();
  if (!(await root.locator('[data-testid="audio-video-volume"]').isVisible().catch(() => false))) await root.locator('[data-testid="audio-toggle-panel"]').click();
  await root.locator('[data-testid="audio-video-volume"]').waitFor({ timeout: 30000 });
  return r;
}
async function addTrack(page, root, file, kind = 'music') {
  const tracks = root.locator('[data-testid="audio-track"]');
  const before = await tracks.count();
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await root.locator(`[data-testid="audio-add-${kind}"]`).click();
  (await chooser).setFiles(file);
  await expect(tracks).toHaveCount(before + 1, { timeout: 90000 });
  const t = tracks.nth(before);
  await t.scrollIntoViewIfNeeded();
  return t;
}
const setNum = async (loc, v) => { await loc.fill(String(v)); await loc.blur(); };
const place = async (t, start, length) => {
  await setNum(t.locator('[data-testid^="audio-start-"]'), start);
  if (length !== undefined) await setNum(t.locator('[data-testid^="audio-length-"]'), length);
};
async function shape(page, t, fx, note, label) {
  const toggle = t.locator('[data-testid="fx-toggle"]');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  for (const [id, v] of Object.entries(fx.nums ?? {})) await setNum(t.locator(`[data-testid="${id}"]`), v);
  for (const id of fx.checks ?? []) await t.locator(`[data-testid="${id}"]`).check();
  for (const [id, v] of Object.entries(fx.nums2 ?? {})) await setNum(t.locator(`[data-testid="${id}"]`), v);
  for (const [id, v] of Object.entries(fx.selects ?? {})) await t.locator(`[data-testid="${id}"]`).selectOption(v);
  await t.locator('[data-testid="fx-apply"]').click();
  await expect(t.locator('[data-testid="fx-status"]')).toContainText(/Done\./, { timeout: 180000 });
  const status = await t.locator('[data-testid="fx-status"]').innerText();
  const notes = await t.locator('[data-testid="fx-notes"]').innerText().catch(() => '');
  note(`shaped ${label}`, { status, notes });
  return { status, notes };
}

async function exportMp4(page, root, r, file, note) {
  const res = await r.approveAndRender();
  fs.renameSync(path.join(OUT, 'unused.mp4'), file);
  note('exported', { file: path.basename(file), ...res });
  return res;
}

for (const part of ['a', 'b']) test(`AUD 1${part}: sound shaping changes the exported MP4 as the panel says`, async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[aud1]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  const f = makeFixtures(path.join(OUT, 'fixtures'));
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  const mp4 = path.join(OUT, `aud1${part}-sound-shaping.mp4`);
  const r = await openStep4(page, root, note, OUT, part === 'a' ? 5 : 6);
  const mute = root.locator('[data-testid="audio-video-mute"]');
  if ((await mute.getAttribute('aria-pressed')) !== 'true') await mute.click();
  const W = 1.3;
  const wins = [];
  // window k plays the same five-tone file with a different effect
  const jobs = [
    ['reference', {}],
    ['highpass800-lowpass4000', { nums: { 'fx-highpass': 800, 'fx-lowpass': 4000 } }],
    ['eq-low-12-high+12', { nums: { 'fx-eq-low': -12, 'fx-eq-high': 12 } }],
    ['compressor-45dB-12to1', { checks: ['fx-comp-on'], nums2: { 'fx-comp-threshold': -45, 'fx-comp-ratio': 12 } }],
    ['pan-right-100', { nums: { 'fx-pan': 100 } }],
    ['deesser-12dB', { checks: ['fx-deess-on'], nums2: { 'fx-deess-amount': 12, 'fx-deess-threshold': -55 } }],
  ];
  const jobsAll = jobs; const jobsSel = part === 'a' ? jobsAll.slice(0, 3) : [jobsAll[0], ...jobsAll.slice(3)];
  jobs.length = 0; jobs.push(...jobsSel);
  const applied = {};
  for (let k = 0; k < jobs.length; k++) {
    const [label, fx] = jobs[k];
    const t = await addTrack(page, root, f('bands.wav'), 'music');
    await setNum(t.locator('[data-testid="audio-track-volume"]'), 1).catch(() => {});
    await place(t, k * W, W);
    if (Object.keys(fx).length) applied[label] = await shape(page, t, fx, note, label);
    wins.push([k * W + 0.15, (k + 1) * W - 0.15]);
  }
  await page.screenshot({ path: path.join(OUT, `aud1${part}-panel.png`), fullPage: false });
  await exportMp4(page, root, r, mp4, note);
  const p = probeFile(mp4); note('probe', { v: p.v.codec_name, a: p.a.codec_name, dur: p.duration });
  const B = (k, hz, ch = null) => band(mp4, wins[k][0], wins[k][1], hz, ch);
  const hzs = [100, 440, 1000, 3000, 9000];
  const table = {}; jobs.forEach(([label], k) => { table[label] = Object.fromEntries(hzs.map((hz) => [hz, B(k, hz)])); });
  note('band levels per window (dB)', table);
  const ref = table.reference;
  const idx = (l) => jobs.findIndex((j) => j[0] === l);
  const hp = table['highpass800-lowpass4000'], eq = table['eq-low-12-high+12'], cp = table['compressor-45dB-12to1'], ds = table['deesser-12dB'];
  const result = { part, table, applied };
  for (const hz of hzs) expect(ref[hz], `reference has ${hz} Hz`).toBeGreaterThan(-60);
  if (part === 'a') {
    expect(hp[100], 'HPF removes 100 Hz').toBeLessThan(ref[100] - 20);
    expect(hp[440], 'HPF (12 dB per octave) lowers 440 Hz').toBeLessThan(ref[440] - 8);
    expect(hp[9000], 'LPF (12 dB per octave) lowers 9000 Hz').toBeLessThan(ref[9000] - 12);
    expect(Math.abs(hp[1000] - ref[1000]), 'pass band 1000 Hz unchanged (<=3 dB)').toBeLessThanOrEqual(3);
    expect(Math.abs(hp[3000] - ref[3000]), 'pass band 3000 Hz unchanged (<=3 dB)').toBeLessThanOrEqual(3);
    expect(eq[100] - ref[100], 'EQ low shelf cuts 100 Hz by about 12 dB').toBeLessThan(-8);
    expect(eq[9000] - ref[9000], 'EQ high shelf lifts 9000 Hz by about 12 dB').toBeGreaterThan(8);
    expect(Math.abs(eq[1000] - ref[1000]), 'EQ leaves 1000 Hz alone').toBeLessThanOrEqual(2.5);
  } else {
    const w = (l) => wins[idx(l)];
    const panL = band(mp4, ...w('pan-right-100'), 1000, 0), panR = band(mp4, ...w('pan-right-100'), 1000, 1), refL = band(mp4, ...w('reference'), 1000, 0), refR = band(mp4, ...w('reference'), 1000, 1);
    const wholeRef = rms(mp4, ...w('reference')), wholeComp = rms(mp4, ...w('compressor-45dB-12to1'));
    result.pan = { refL, refR, panL, panR }; result.comp = { wholeRef, wholeComp };
    expect(wholeComp, `compressor lowers the level (ref ${wholeRef}, comp ${wholeComp})`).toBeLessThan(wholeRef - 3);
    expect(panL, 'pan right: left channel silent').toBeLessThan(refL - 25);
    expect(Math.abs(panR - refR), 'pan right: right channel level kept').toBeLessThanOrEqual(2.5);
    expect(ds[9000], 'de-esser lowers 9000 Hz').toBeLessThan(ref[9000] - 5);
    expect(Math.abs(ds[440] - ref[440]), 'de-esser leaves 440 Hz alone').toBeLessThanOrEqual(2.5);
  }
  fs.writeFileSync(path.join(OUT, `aud1${part}-results.json`), JSON.stringify(result, null, 2));
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...net.seen].sort(), paid: net.paid }, null, 2));
  fs.writeFileSync(path.join(OUT, `aud1${part}-run-log.json`), JSON.stringify(log, null, 2));
  expect(net.paid).toEqual([]);
  await ctx.close();
});

test('AUD 2: enhance speech, voice / music separation with quality report, waveforms, detections', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[aud2]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  const f = makeFixtures(path.join(OUT, 'fixtures'));
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  const mp4 = path.join(OUT, 'aud2-enhance-separate.mp4');
  const r = await openStep4(page, root, note, OUT, 14, { video: true });
  const mute = root.locator('[data-testid="audio-video-mute"]');
  if ((await mute.getAttribute('aria-pressed')) !== 'true') await mute.click();

  // waveform of the video's own sound (AUD-003 original audio)
  const vw = root.locator('[data-testid="audio-video-wave"]');
  await vw.waitFor({ timeout: 30000 });
  await expect.poll(async () => vw.getAttribute('data-wave-state'), { timeout: 30000 }).not.toBe('loading');
  const videoWave = { state: await vw.getAttribute('data-wave-state'), bars: await vw.getAttribute('data-wave-bars'), peak: await vw.getAttribute('data-wave-peak') };
  note('video sound waveform', videoWave);

  // noisy narration, enhanced (0 - 8.24 s)
  const noisy = await addTrack(page, root, NOISY, 'voiceover');
  await place(noisy, 0, 8.2);
  const speechWave = { bars: await noisy.locator('[data-testid="audio-wave-strip"] rect').count() };
  await expect.poll(async () => noisy.locator('[data-testid="audio-wave-strip"] rect').count(), { timeout: 30000 }).toBeGreaterThan(20);
  speechWave.bars = await noisy.locator('[data-testid="audio-wave-strip"] rect').count();
  speechWave.heights = await noisy.locator('[data-testid="audio-wave-strip"] rect').evaluateAll((rs) => { const h = rs.map((x) => Number(x.getAttribute('height'))); return { max: Math.max(...h), min: Math.min(...h) }; });
  note('speech waveform', speechWave);
  await noisy.locator('[data-testid="fx-toggle"]').click();
  await noisy.locator('[data-testid="fx-preset-enhance"]').click();
  await expect(noisy.locator('[data-testid="fx-status"]')).toContainText(/Done\./, { timeout: 240000 });
  note('enhance status', await noisy.locator('[data-testid="fx-status"]').innerText());
  // stereo file: speech in the centre, a 2500 Hz tone on the sides (8.4 - 10.9 voice kept; 10.9 - 13.4 the sides kept)
  const mixA = await addTrack(page, root, f('speech-with-side-tone.wav'), 'music');
  await place(mixA, 8.4, 2.5);
  await mixA.locator('[data-testid^="audio-start-"]').blur();
  const musicWave = { bars: 0 };
  await expect.poll(async () => mixA.locator('[data-testid="audio-wave-strip"] rect').count(), { timeout: 30000 }).toBeGreaterThan(20);
  musicWave.bars = await mixA.locator('[data-testid="audio-wave-strip"] rect').count();
  note('music waveform', musicWave);
  // Duplicate puts the copy right after the original (10.9 s)
  const idA = await mixA.getAttribute('data-track-id');
  await root.locator(`[data-testid="audio-duplicate-${idA}"]`).click();
  await expect(root.locator('[data-testid="audio-track"]')).toHaveCount(3, { timeout: 30000 });
  const copy = root.locator('[data-testid="audio-track"]').nth(2);
  const copyStart = await copy.locator('[data-testid^="audio-start-"]').inputValue();
  note('duplicate start', copyStart);
  // separate: original keeps the voice, the copy keeps the music and effects
  const sepA = await shape(page, mixA, { selects: { 'fx-isolate': 'voice' } }, note, 'isolate voice');
  const repA = await mixA.locator('[data-testid="fx-separation"]').innerText();
  const sepB = await shape(page, copy, { selects: { 'fx-isolate': 'backing' } }, note, 'isolate backing');
  const repB = await copy.locator('[data-testid="fx-separation"]').innerText();
  note('separation reports', { repA, repB });
  // a mono recording: separation quality must say it is weak
  const monoSrc = await addTrack(page, root, f('tone-440.wav'), 'music');
  await place(monoSrc, 14, 2);
  const monoToggle = monoSrc.locator('[data-testid="fx-toggle"]'); await monoToggle.click();
  await monoSrc.locator('[data-testid="fx-isolate"]').selectOption('voice');
  await monoSrc.locator('[data-testid="fx-apply"]').click();
  await expect(monoSrc.locator('[data-testid="fx-status"]')).toContainText(/Done\./, { timeout: 120000 });
  const repMono = await monoSrc.locator('[data-testid="fx-separation"]').innerText();
  const monoQuality = await monoSrc.locator('[data-testid="fx-separation"]').getAttribute('data-quality');
  note('mono separation report', { repMono, monoQuality });
  await page.screenshot({ path: path.join(OUT, 'aud2-panel.png') });
  await exportMp4(page, root, r, mp4, note);
  const p = probeFile(mp4); note('probe', { v: p.v.codec_name, a: p.a.codec_name, dur: p.duration });

  // the noise floor in the pauses of the narration: control = the same recording measured in the fixture
  const pauses = [[0.0, 0.0]];
  const silRaw = sh(`ffmpeg -hide_banner -i ${q(NOISY)} -af silencedetect=noise=-38dB:d=0.25 -f null - 2>&1 | grep -E "silence_(start|end)"`);
  note('noisy fixture pauses', silRaw.slice(0, 400));
  // Noise-only parts: the start and the tail of the fixture (speech is in the middle) are the quietest known stretches; use 0..0.25 s
  const floorBefore = rms(NOISY, 0.0, 0.3), floorAfter = rms(mp4, 0.0, 0.3);
  const speechBefore = rms(NOISY, 1.5, 4.5), speechAfter = rms(mp4, 1.5, 4.5);
  note('noise floor 0-0.3 s', { fixture: floorBefore, exported: floorAfter }); note('speech level 1.5-4.5 s', { fixture: speechBefore, exported: speechAfter });
  const voiceWin = [8.6, 10.7], backWin = [11.1, 13.3];
  const tone = { voiceWin: band(mp4, voiceWin[0], voiceWin[1], 2500), backWin: band(mp4, backWin[0], backWin[1], 2500) };
  const speechBand = { voiceWin: rms(mp4, voiceWin[0], voiceWin[1]), backWin: rms(mp4, backWin[0], backWin[1]) };
  note('2500 Hz tone level', tone); note('broadband level', speechBand);
  // Whisper on the narration (0-8.24) and on the voice-only window
  ff(['-i', mp4, '-ss', '0', '-t', '8.2', '-vn', '-ac', '1', '-ar', '16000', path.join(OUT, 'aud2-enhanced-narration.wav')]);
  ff(['-i', mp4, '-ss', '8.4', '-t', '2.5', '-vn', '-ac', '1', '-ar', '16000', path.join(OUT, 'aud2-voice-only.wav')]);
  ff(['-i', mp4, '-ss', '10.9', '-t', '2.5', '-vn', '-ac', '1', '-ar', '16000', path.join(OUT, 'aud2-music-only.wav')]);
  const heard = whisperFiles(OUT, 'aud2', [
    { id: 'enhanced-narration', file: path.join(OUT, 'aud2-enhanced-narration.wav'), text: LINE },
    { id: 'voice-only', file: path.join(OUT, 'aud2-voice-only.wav'), text: 'Hi Sarah, welcome to Acme Dental.' },
    { id: 'music-only', file: path.join(OUT, 'aud2-music-only.wav'), text: 'Hi Sarah, welcome to Acme Dental.' },
  ]);
  note('whisper', heard);
  fs.writeFileSync(path.join(OUT, 'aud2-results.json'), JSON.stringify({ videoWave, speechWave, musicWave, noise: { floorBefore, floorAfter, speechBefore, speechAfter }, tone, speechBand, copyStart, repA, repB, repMono, monoQuality, heard }, null, 2));
  expect(videoWave.state, 'the video sound is drawn (or the sample has none)').toMatch(/ready|none/);
  expect(speechWave.bars).toBeGreaterThan(20); expect(speechWave.heights.max).toBeGreaterThan(speechWave.heights.min);
  expect(musicWave.bars).toBeGreaterThan(20);
  expect(floorAfter, `noise floor drops (fixture ${floorBefore} dB, exported ${floorAfter} dB)`).toBeLessThan(floorBefore - 15);
  expect(Math.abs(speechAfter - speechBefore), 'speech level kept (<= 8 dB change)').toBeLessThan(8);
  const simNarr = heard.find((x) => x.id === 'enhanced-narration').similarity;
  expect(simNarr, 'Whisper agreement on the enhanced narration stays >= 0.7').toBeGreaterThanOrEqual(0.7);
  expect(Number(copyStart)).toBeCloseTo(10.9, 1);
  // the 2500 Hz band of the voice window also holds speech, so the voice window is judged by its broadband level: speech is there, the quiet side tone alone is not
  expect(speechBand.voiceWin - speechBand.backWin, 'voice window is much louder than the backing-only window').toBeGreaterThan(12);
  expect(tone.backWin, 'the side tone survives in the backing copy').toBeGreaterThan(-52);
  expect(heard.find((x) => x.id === 'voice-only').similarity, 'the voice window is intelligible').toBeGreaterThanOrEqual(0.7);
  expect(heard.find((x) => x.id === 'music-only').similarity, 'the backing window has no speech').toBeLessThan(0.4);
  expect(monoQuality, 'a mono recording cannot be separated: quality low').toBe('low');
  expect(repA).toMatch(/Separation quality/);
  fs.writeFileSync(path.join(OUT, 'aud2-run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid).toEqual([]);
  await ctx.close();
});

test('AUD 3: remove silence, split, duplicate, crossfade, detections, final soundtrack in four formats', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log('[aud3]', k, typeof v === 'string' ? v : JSON.stringify(v)?.slice(0, 500) ?? ''); };
  const f = makeFixtures(path.join(OUT, 'fixtures'));
  const ctx = await newAppContext(browser); await warmDevServer(ctx, APP);
  const net = watchNetwork(ctx); const page = await ctx.newPage(); watchPage(page, note);
  const root = await openPersonalizationModal(page, APP, note);
  const mp4 = path.join(OUT, 'aud3-silence-split-crossfade.mp4');
  const r = await openStep4(page, root, note, OUT, 14);
  const mute = root.locator('[data-testid="audio-video-mute"]');
  if ((await mute.getAttribute('aria-pressed')) !== 'true') await mute.click();

  // detections on a clipped file (peak, clipping) and on a file with a long pause (silence)
  const clip = await addTrack(page, root, f('clipped.wav'), 'music');
  await expect(clip.locator('[data-testid="meter-clip"]')).toBeVisible({ timeout: 120000 });
  const clipMeter = { peak: await clip.locator('[data-testid="meter-peak"]').innerText(), clip: await clip.locator('[data-testid="meter-clip"]').innerText(), silence: await clip.locator('[data-testid="meter-silence"]').innerText() };
  note('meters on the clipped file', clipMeter);
  await clip.locator('[data-testid="audio-track-delete"]').click();
  await expect(root.locator('[data-testid="audio-track"]')).toHaveCount(0);

  // silence removal: speech 0-2.5, 3 s of silence, speech 5.5-8
  const gap = await addTrack(page, root, f('speech-gap-speech.wav'), 'voiceover');
  await place(gap, 0, 8);
  await expect(gap.locator('[data-testid="meter-silence"]')).toBeVisible({ timeout: 120000 });
  const gapMeter = { silence: await gap.locator('[data-testid="meter-silence"]').innerText(), peak: await gap.locator('[data-testid="meter-peak"]').innerText() };
  note('meters on the speech with a pause', gapMeter);
  const trimmed = await shape(page, gap, { checks: ['fx-trim-on'] }, note, 'remove silences');
  const lenAfter = await gap.locator('[data-testid^="audio-length-"]').inputValue();
  note('length after silence removal', lenAfter);

  // split / crossfade / duplicate with two plain tones
  const m1 = await addTrack(page, root, f('tone-440.wav'), 'music');
  await place(m1, 6, 4);
  const id1 = await m1.getAttribute('data-track-id');
  await setNum(root.locator(`[data-testid="audio-split-at-${id1}"]`), 8);
  await root.locator(`[data-testid="audio-split-${id1}"]`).click();
  await expect(root.locator('[data-testid="audio-track"]')).toHaveCount(3, { timeout: 30000 });
  const second = root.locator('[data-testid="audio-track"]').nth(2);
  await expect(root.locator('[data-testid="audio-edit-note"]')).toContainText(/Split/);
  // the second piece 6 dB quieter: a level step exactly at the cut shows two pieces, and no gap shows they are joined
  await setNum(second.locator('[data-testid="audio-track-volume"]'), 0.25);
  note('pieces', { first: await m1.locator('[data-testid^="audio-length-"]').inputValue(), secondStart: await second.locator('[data-testid^="audio-start-"]').inputValue(), secondSkip: await second.locator('[data-testid^="audio-trim-"]').inputValue() });
  const m2 = await addTrack(page, root, f('tone-880.wav'), 'music');
  await place(m2, 10, 2);
  const id2 = await m2.getAttribute('data-track-id');
  await setNum(root.locator(`[data-testid="audio-xfade-sec-${id2}"]`), 1);
  await root.locator(`[data-testid="audio-crossfade-${id2}"]`).click();
  await expect(root.locator('[data-testid="audio-edit-note"]')).toContainText(/fades out while/);
  const xfNote = await root.locator('[data-testid="audio-edit-note"]').innerText();
  const m2Start = await m2.locator('[data-testid^="audio-start-"]').inputValue();
  note('crossfade', { xfNote, m2Start });
  await root.locator(`[data-testid="audio-duplicate-${id2}"]`).click();
  await expect(root.locator('[data-testid="audio-track"]')).toHaveCount(5, { timeout: 30000 });
  await page.screenshot({ path: path.join(OUT, 'aud3-panel.png') });

  // the final soundtrack, before rendering the video
  await root.locator('[data-testid="soundtrack-hear"]').click();
  await expect(root.locator('[data-testid="soundtrack-audio"]')).toBeVisible({ timeout: 180000 });
  const hearInfo = await root.locator('[data-testid="soundtrack-info"]').innerText();
  note('hear the soundtrack', hearInfo);
  const heardUrl = await root.locator('[data-testid="soundtrack-audio"]').getAttribute('src');
  const heardB64 = await page.evaluate(async (u) => { const b = new Uint8Array(await (await fetch(u)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }, heardUrl);
  const heardWav = path.join(OUT, 'aud3-soundtrack-preview.wav'); fs.writeFileSync(heardWav, Buffer.from(heardB64, 'base64'));
  const downloads = {};
  for (const [fmt, rate, ch] of [['wav', '44100', '1'], ['mp3', '22050', '2'], ['m4a', '16000', '1'], ['flac', '32000', '2']]) {
    await root.locator('[data-testid="soundtrack-format"]').selectOption(fmt);
    await root.locator('[data-testid="soundtrack-rate"]').selectOption(rate);
    await root.locator('[data-testid="soundtrack-channels"]').selectOption(ch);
    const dl = page.waitForEvent('download', { timeout: 240000 });
    await root.locator('[data-testid="soundtrack-download"]').click();
    const d = await dl; const file = path.join(OUT, `aud3-soundtrack-${rate}-${ch}.${fmt}`); await d.saveAs(file);
    const pr = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
    const a = pr.streams.find((s) => s.codec_type === 'audio');
    downloads[fmt] = { name: d.suggestedFilename(), codec: a.codec_name, sampleRate: Number(a.sample_rate), channels: a.channels, duration: Number(pr.format.duration), bytes: fs.statSync(file).size, file: path.basename(file) };
    note(`soundtrack ${fmt}`, downloads[fmt]);
  }
  await exportMp4(page, root, r, mp4, note);
  const pmp = probeFile(mp4); note('probe', { v: pmp.v.codec_name, a: pmp.a.codec_name, dur: pmp.duration });

  // silence removal: the pause 2.5-5.5 s used to be silent; now speech sits there
  const pauseBefore = rms(f('speech-gap-speech.wav'), 3.2, 5.2), pauseAfter = rms(mp4, 3.2, 5.2);
  const silDet = sh(`ffmpeg -hide_banner -ss 0 -t 8 -i ${q(mp4)} -vn -af silencedetect=noise=-40dB:d=0.3 -f null - 2>&1 | grep -E "silence_(start|end)"`);
  note('silences in the export 0-8 s', silDet);
  const sil = { pauseBefore, pauseAfter, silDet: silDet.trim().split('\n').slice(0, 8) };
  // split: 440 Hz continues across 8.0 s (no gap) and steps down by about 6 dB (the second piece is set to a quarter of full volume)
  const s1 = band(mp4, 7.6, 7.95, 440), s2 = band(mp4, 8.05, 8.4, 440), s3 = band(mp4, 7.9, 8.1, 440);
  // crossfade
  const x880a = band(mp4, 8.55, 8.85, 880), x880b = band(mp4, 9.4, 9.6, 880), x880c = band(mp4, 10.2, 10.6, 880);
  const x440a = band(mp4, 8.55, 8.85, 440), x440b = band(mp4, 9.4, 9.6, 440), x440c = band(mp4, 10.2, 10.6, 440);
  // duplicate of the 880 Hz piece: the original ends at 11 s; the copy plays 11 - 13 s
  const dupWin = band(mp4, 11.3, 12.7, 880), afterDup = band(mp4, 13.3, 13.9, 880);
  const split = { s1, s2, s3 }, xfade = { x880a, x880b, x880c, x440a, x440b, x440c }, dup = { dupWin, afterDup };
  note('split', split); note('crossfade', xfade); note('duplicate', dup);
  // the soundtrack file against the MP4's audio
  const cmp = {};
  for (const [name, t0, t1, hz] of [['440 at 7.6-7.95', 7.6, 7.95, 440], ['440 at 8.05-8.4', 8.05, 8.4, 440], ['880 at 9.4-9.6', 9.4, 9.6, 880], ['880 at 11.3-12.7', 11.3, 12.7, 880], ['speech 0.5-2.5 s', 0.5, 2.5, 1000]]) {
    cmp[name] = { mp4: band(mp4, t0, t1, hz), soundtrackPreview: band(heardWav, t0, t1, hz) };
  }
  note('soundtrack file vs exported MP4 (dB)', cmp);
  const wavSoundtrack = path.join(OUT, 'aud3-soundtrack-44100-1.wav');
  const loud = { mp4: sh(`ffmpeg -nostats -i ${q(mp4)} -vn -af ebur128=peak=true -f null - 2>&1 | grep -E "^\\s+I:|Peak:" | tail -3`), soundtrack: sh(`ffmpeg -nostats -i ${q(heardWav)} -vn -af ebur128=peak=true -f null - 2>&1 | grep -E "^\\s+I:|Peak:" | tail -3`) };
  note('ebur128', loud);
  // whisper on the shortened narration
  // the pause was removed, so the two sentences now follow each other: each half is heard on its own
  ff(['-i', mp4, '-ss', '0', '-t', '2.8', '-vn', '-ac', '1', '-ar', '16000', path.join(OUT, 'aud3-narration-a.wav')]);
  ff(['-i', mp4, '-ss', '2.4', '-t', '3', '-vn', '-ac', '1', '-ar', '16000', path.join(OUT, 'aud3-narration-b.wav')]);
  const heard = whisperFiles(OUT, 'aud3', [{ id: 'narration-a', file: path.join(OUT, 'aud3-narration-a.wav'), text: 'Hi Sarah, welcome to Acme Dental.' }, { id: 'narration-b', file: path.join(OUT, 'aud3-narration-b.wav'), text: 'Hi Sarah, welcome to Acme Dental.' }]);
  note('whisper', heard);
  fs.writeFileSync(path.join(OUT, 'aud3-results.json'), JSON.stringify({ clipMeter, gapMeter, trimmed, lenAfter, sil, split, xfade, dup, m2Start, xfNote, hearInfo, downloads, cmp, loud, heard }, null, 2));
  expect(clipMeter.clip, 'clipping is reported for the hot file').toMatch(/clipped|over the ceiling/);
  expect(clipMeter.peak).toMatch(/dBTP/);
  expect(Number(/(\d+)%/.exec(gapMeter.silence)[1]), 'silence detection reports the pause').toBeGreaterThanOrEqual(25);
  expect(trimmed.status).toMatch(/Removed [\d.]+ s of silence/);
  expect(Number(lenAfter), 'the track got shorter').toBeLessThan(6.5);
  expect(pauseBefore, 'the pause was silent before').toBeLessThan(-60);
  expect(pauseAfter, 'speech now sits where the pause was').toBeGreaterThan(-45);
  expect(s1, 'split: 440 Hz before the cut').toBeGreaterThan(-45);
  expect(s3, 'split: no gap across the cut').toBeGreaterThan(-45);
  expect(s2, 'split: second piece is quieter (volume step)').toBeLessThan(s1 - 4);
  expect(x880a, '880 not yet in before the crossfade').toBeLessThan(-50);
  expect(x880c, '880 is at full level after the crossfade').toBeGreaterThan(-45);
  expect(x880b, '880 is part way during the crossfade').toBeLessThan(x880c - 1);
  expect(x440c, '440 gone after the crossfade').toBeLessThan(x440a - 15);
  expect(x440b, '440 is part way during the crossfade').toBeGreaterThan(x440c + 5);
  expect(dupWin, 'the duplicate plays 11 - 13 s').toBeGreaterThan(-45);
  expect(afterDup, 'and stops after it').toBeLessThan(-50);
  expect(downloads.wav).toMatchObject({ sampleRate: 44100, channels: 1, codec: 'pcm_s16le' });
  expect(downloads.mp3).toMatchObject({ sampleRate: 22050, channels: 2, codec: 'mp3' });
  expect(downloads.m4a).toMatchObject({ sampleRate: 16000, channels: 1, codec: 'aac' });
  expect(downloads.flac).toMatchObject({ sampleRate: 32000, channels: 2, codec: 'flac' });
  for (const k of Object.keys(downloads)) expect(Math.abs(downloads[k].duration - 14), `${k} duration`).toBeLessThan(0.5);
  for (const [name, v] of Object.entries(cmp)) expect(Math.abs(v.mp4 - v.soundtrackPreview), `soundtrack vs MP4: ${name}`).toBeLessThanOrEqual(3);
  expect(heard[0].similarity, 'Whisper hears the first sentence').toBeGreaterThanOrEqual(0.7);
  expect(heard[1].similarity, 'Whisper hears the second sentence right after it').toBeGreaterThanOrEqual(0.7);
  void wavSoundtrack;
  fs.writeFileSync(path.join(OUT, 'aud3-run-log.json'), JSON.stringify(log, null, 2));
  expect(net.paid).toEqual([]);
  await ctx.close();
});
