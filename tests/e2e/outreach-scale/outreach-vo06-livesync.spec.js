/* global window, document, localStorage, navigator, AudioContext, MediaStream, performance, process, setInterval */
// Live sound/picture alignment of a take made through the studio's REAL recorder, with the audio chain off or on (gain, RNNoise, voice leveler).
// SYNTHETIC fixture: a canvas picture that flashes white and a 1 kHz tone that bursts at the same instant every 1.37 s, supplied through a stand-in
// getUserMedia. The take is recorded by the real MediaRecorder and measured afterwards with ffprobe/ffmpeg: (time the tone starts) minus
// (time the white frame appears); positive = sound late. Method from the sibling app's scripts/e2e-outreach-vo06/livesync.cjs.
//   LIVESYNC_LABEL=after PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --config=playwright.outreach-vo06.config.js -g "live sync"
import { test, expect, chromium } from '@playwright/test';
import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, log } from './studio.js';

const CONFIGS = {
  off: {},
  gain: { micGain: 2 },
  noise: { rnnoise: true },
  leveler: { voiceLeveler: true },
  all: { micGain: 2, rnnoise: true, voiceLeveler: true },
};
const FIXTURE = () => {
  const W = 640; const H = 360; const PERIOD = 1370; const FLASH = 160;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }); const g = canvas.getContext('2d');
  const ac = new AudioContext({ sampleRate: 48000 }); const osc = ac.createOscillator(); osc.frequency.value = 1000; const env = ac.createGain(); env.gain.value = 0;
  const dest = ac.createMediaStreamDestination(); osc.connect(env); env.connect(dest); osc.start();
  // a faint background hum so the noise stage and leveler have something to chew on (the burst is far above it)
  const hum = ac.createOscillator(); hum.frequency.value = 220; const hg = ac.createGain(); hg.gain.value = 0.01; hum.connect(hg); hg.connect(dest); hum.start();
  const camStream = canvas.captureStream(60);
  const t0 = performance.now() + 800; let scheduled = -1; let tick = 0;
  window.__events = [];
  const loop = () => {
    const now = performance.now(); const k = Math.floor((now - t0) / PERIOD); const into = now - t0 - k * PERIOD;
    const on = now >= t0 && into < FLASH;
    g.fillStyle = on ? '#fff' : '#000'; g.fillRect(0, 0, W, H); g.fillStyle = on ? '#000' : '#222'; g.fillRect((tick++ * 7) % W, 0, 8, 8); // the moving square keeps frames coming
    // schedule the tone burst of the NEXT event on the audio clock, 40 ms ahead
    const eventAt = t0 + (Math.floor((now + 40 - t0) / PERIOD)) * PERIOD;
    const ek = Math.round((eventAt - t0) / PERIOD);
    if (ek > scheduled && eventAt > now && eventAt - now <= 40 && ek >= 0) {
      scheduled = ek; const at = ac.currentTime + (eventAt - now) / 1000;
      env.gain.setValueAtTime(0, at - 0.001); env.gain.linearRampToValueAtTime(0.6, at); env.gain.setValueAtTime(0.6, at + FLASH / 1000); env.gain.linearRampToValueAtTime(0, at + FLASH / 1000 + 0.002);
      window.__events.push(eventAt);
    }
  };
  setInterval(loop, 4);
  const camTrack = camStream.getVideoTracks()[0]; const micTrack = dest.stream.getAudioTracks()[0];
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c = {}) => {
    ac.resume?.();
    const t = [];
    if (c.video) t.push(camTrack.clone());
    if (c.audio) t.push(micTrack.clone());
    if (!t.length) return gum(c);
    return new MediaStream(t);
  };
};

const sh = (c) => cp.execSync(c, { maxBuffer: 1 << 29, encoding: 'buffer', stdio: ['ignore', 'pipe', 'ignore'] });
function onsets(sig, hi, minGap) { const out = []; let armed = true; let last = -1e9; for (let i = 0; i < sig.length; i++) { const v = sig[i]; if (armed && v > hi && i - last > minGap) { out.push(i); last = i; armed = false; } if (v < hi * 0.3) armed = true; } return out; }
function analyze(file) {
  const j = JSON.parse(sh(`ffprobe -v error -show_streams -show_format -of json "${file}"`).toString());
  const v = j.streams.find((s) => s.codec_type === 'video'); const a = j.streams.find((s) => s.codec_type === 'audio');
  const vStart = Number(v.start_time || 0); const aStart = Number(a.start_time || 0);
  // video: pts of every frame, luma of every frame
  const pts = sh(`ffprobe -v error -select_streams v -show_entries frame=pts_time -of csv=p=0 "${file}"`).toString().trim().split('\n').map(Number).filter((x) => Number.isFinite(x));
  const Wd = 32; const Hd = 18; const raw = sh(`ffmpeg -v error -i "${file}" -an -fps_mode passthrough -vf scale=${Wd}:${Hd},format=gray -f rawvideo -`);
  const nF = Math.floor(raw.length / (Wd * Hd)); const luma = new Float32Array(nF);
  for (let i = 0; i < nF; i++) { let s = 0; for (let k = 0; k < Wd * Hd; k++) s += raw[i * Wd * Hd + k]; luma[i] = s / (Wd * Hd); }
  const vOn = onsets(luma, 140, 20).map((i) => pts[i]);
  // audio: 16 kHz mono, 2 ms envelope
  const buf = sh(`ffmpeg -v error -i "${file}" -vn -ac 1 -ar 16000 -f f32le -`); const x = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  const win = 32; const envl = new Float32Array(Math.floor(x.length / win)); for (let i = 0; i < envl.length; i++) { let m = 0; for (let k = 0; k < win; k++) m = Math.max(m, Math.abs(x[i * win + k])); envl[i] = m; }
  const aOn = onsets(envl, 0.25, 300).map((i) => aStart + (i * win) / 16000);
  const n = Math.min(vOn.length, aOn.length);
  // pair each audio onset with the nearest video onset (events are 1.37 s apart; the offset is far smaller)
  const deltas = []; for (const t of aOn) { let best = null; for (const u of vOn) if (best === null || Math.abs(u - t) < Math.abs(best - t)) best = u; if (best !== null && Math.abs(best - t) < 0.5) deltas.push((t - best) * 1000); }
  deltas.sort((p, q) => p - q);
  const mean = deltas.reduce((s, d) => s + d, 0) / (deltas.length || 1);
  return { events: { video: vOn.length, audio: aOn.length, paired: deltas.length, n }, vStart, aStart, deltasMs: deltas.map((d) => Math.round(d * 10) / 10), meanMs: Math.round(mean * 10) / 10, medianMs: deltas.length ? Math.round(deltas[Math.floor(deltas.length / 2)] * 10) / 10 : null, duration: Number(j.format.duration), vCodec: v.codec_name, aCodec: a.codec_name, fps: v.r_frame_rate };
}


test.describe('Video Outreach: live sound/picture alignment (synthetic fixture)', () => {
  test.setTimeout(10 * 60_000);
  let tmp; let recording; let renderer; let browser;
  test.beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-livesync-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  });
  test.afterAll(async () => { await browser?.close(); await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test('live sync: offset of the recorded sound against the picture, chain off and on', async ({ baseURL }) => {
    const rows = [];
    for (const [name, cfg] of Object.entries(CONFIGS)) {
      const { context, page } = await openStudio(browser, baseURL, { contacts: [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'a@co.test', company: 'Co', website: 'https://ok-0.test' }], recording, sitePage: renderer.page });
      try {
        await page.evaluate((st) => { localStorage.setItem('recorder-audio-settings', st); localStorage.setItem('recorder-countdown', '0'); localStorage.setItem('remix-rnnoise-consent', '1'); }, JSON.stringify({ noiseSuppression: false, echoCancellation: false, autoGainControl: false, ...cfg }));
        await page.evaluate(FIXTURE);
        await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
        await page.locator('[data-editor-record="camera"]').dispatchEvent('click');
        await page.locator('[data-action="start"]').click({ timeout: 90_000 });
        await expect(page.locator('[data-action="stop"]')).toBeVisible({ timeout: 60_000 });
        await page.waitForTimeout(16_000);
        await page.locator('[data-action="stop"]').click();
        await page.locator('[data-action="use-recording"]:not([disabled])').waitFor({ timeout: 60_000 });
        const d = await page.evaluate(async () => { const v = document.querySelector('.recorded-playback'); const blob = await (await fetch(v.src)).blob(); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768)); return { type: blob.type, b64: btoa(s) }; });
        const file = path.join(tmp, `livesync-${name}.${/mp4/.test(d.type) ? 'mp4' : 'webm'}`); fs.writeFileSync(file, Buffer.from(d.b64, 'base64'));
        const notice = (await page.locator('.recorder-notice').allInnerTexts().catch(() => [])).join(' ');
        const r = { config: name, notice, ...analyze(file) }; rows.push(r);
        log(name, 'mean', r.meanMs, 'ms median', r.medianMs, 'paired', r.events.paired, notice ? `notice: ${notice}` : '');
      } finally { await context.close(); }
    }
    const base = rows.find((r) => r.config === 'off');
    const table = rows.map((r) => ({ config: r.config, raw: r.meanMs, vsBaseline: Math.round((r.meanMs - base.meanMs) * 10) / 10, paired: r.events.paired }));
    log(JSON.stringify(table));
    fs.writeFileSync(`/tmp/claude-0/rne-vo06-livesync-${process.env.LIVESYNC_LABEL || 'run'}.json`, JSON.stringify({ ranAt: new Date().toISOString(), fixture: 'SYNTHETIC', table, rows }, null, 1));
    for (const r of rows) expect(r.events.paired).toBeGreaterThanOrEqual(8);
    // Before the one-context chain the sound ran +35 ms (noise removal) and +82 ms (all stages) behind the picture; now every setting is within 15 ms.
    for (const r of rows) expect(Math.abs(r.meanMs - base.meanMs)).toBeLessThan(15);
  });
});
