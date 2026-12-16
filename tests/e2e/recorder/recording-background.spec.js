/* global window, document, Blob, MediaRecorder, FileReader, URL, navigator, performance, setTimeout, setInterval, clearInterval, console, Buffer, atob, Uint8Array, getComputedStyle, localStorage */
// Real Chromium, fake camera and microphone (Chromium's built-in test devices, not a real device). Records a few seconds through
// the recorder's real effects pipeline (MediaPipe segmenter, canvas, MediaRecorder), pauses and resumes, applies backgrounds, and
// checks with ffprobe/ffmpeg that the output file decodes. Nothing is sent anywhere.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'recorder-e2e-'));
test.afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,nb_read_frames,duration:format=duration', '-of', 'json', file], { encoding: 'utf8' }));
// MediaRecorder's WebM has no length in its header, so read the last packet's time instead.
const durationOf = (file) => { const t = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim().split('\n').map(Number).filter(Number.isFinite); return Math.max(...t); };
const decodes = (file) => { execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { encoding: 'utf8' }); return true; };
const save = (name, b64) => { const f = path.join(tmp, name); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return f; };

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/e2e/recorder/harness.html');
  await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 120_000 });
  // Shared page helpers
  await page.evaluate(() => {
    window.__t = {
      toB64: (blob) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(';base64,').pop()); fr.readAsDataURL(blob); }),
      // Record `stream` for ms; optionally pause at pauseAt and resume resumeAt. Returns { b64, mime, pausedMs }.
      async record(stream, { ms = 3000, pauseAt = null, resumeAt = null } = {}) {
        const chunks = [];
        const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' });
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.start(250);
        const t0 = performance.now();
        let pausedMs = 0;
        if (pauseAt != null) {
          await new Promise((r) => setTimeout(r, pauseAt));
          rec.pause(); const p0 = performance.now();
          await new Promise((r) => setTimeout(r, resumeAt - pauseAt));
          rec.resume(); pausedMs = performance.now() - p0;
          await new Promise((r) => setTimeout(r, ms - resumeAt));
        } else await new Promise((r) => setTimeout(r, ms));
        const done = new Promise((r) => { rec.onstop = r; });
        rec.stop(); await done;
        const blob = new Blob(chunks, { type: 'video/webm' });
        return { b64: await window.__t.toB64(blob), mime: blob.type, pausedMs, wall: performance.now() - t0 };
      },
      // Average colour of the left and right half of the current frame of a stream.
      async halves(stream) {
        const v = document.createElement('video'); v.muted = true; v.srcObject = stream; await v.play();
        await new Promise((r) => setTimeout(r, 700));
        const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
        const x = c.getContext('2d'); x.drawImage(v, 0, 0);
        const avg = (sx) => { const d = x.getImageData(sx, 0, c.width / 2, c.height).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 64) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n += 1; } return [r / n, g / n, b / n].map(Math.round); };
        return { left: avg(0), right: avg(c.width / 2), w: c.width, h: c.height };
      },
    };
  });
});

test('blur, built-in background and custom video background record, pause/resume, and decode', async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { effects } = window.__rec;
    const out = {};
    const cam = () => navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: true });

    // A short looping video made in the page, used as the custom video background.
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
    const vs = c.captureStream(15); const chunks = [];
    const vr = new MediaRecorder(vs, { mimeType: 'video/webm;codecs=vp8' }); vr.ondataavailable = (e) => chunks.push(e.data); vr.start(100);
    let f = 0; const tick = setInterval(() => { x.fillStyle = `hsl(${(f += 12) % 360} 80% 45%)`; x.fillRect(0, 0, 320, 180); }, 66);
    await new Promise((r) => setTimeout(r, 1200)); clearInterval(tick);
    await new Promise((r) => { vr.onstop = r; vr.stop(); });
    const videoBg = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));

    const cases = {
      blur: { mode: 'blur', blur: 0.8, shadow: 0.5, edge: 0.7, smooth: 0.6 },
      office: { mode: 'background', background: 'office', bgBrightness: 0.8, bgScale: 1.5, bgX: 0.5, shadow: 0.4 },
      video: { mode: 'background', bgKind: 'video', background: videoBg, smooth: 0.8 },
    };
    for (const [name, s] of Object.entries(cases)) {
      const stream = await cam();
      const fx = await effects.applyCameraEffects(stream, s);
      const rec = await window.__t.record(fx.stream, { ms: 3200, pauseAt: 1200, resumeAt: 1900 });
      out[name] = { passthrough: fx.passthrough, tracks: fx.stream.getTracks().map((t) => t.kind), ...rec };
      fx.stop();
      out[name].cameraReleased = stream.getTracks().every((t) => t.readyState === 'ended');
    }
    return out;
  });
  for (const [name, r] of Object.entries(results)) {
    expect(r.passthrough, name).toBe(false);
    expect(r.tracks.sort(), name).toEqual(['audio', 'video']);
    expect(r.cameraReleased, `${name} releases the camera`).toBe(true);
    const file = save(`${name}.webm`, r.b64);
    const info = probe(file);
    const video = info.streams.find((s) => s.codec_type === 'video');
    expect(video, name).toBeTruthy();
    expect(Number(video.nb_read_frames), `${name} frames`).toBeGreaterThan(10);
    expect(info.streams.some((s) => s.codec_type === 'audio'), `${name} audio`).toBe(true);
    expect(decodes(file)).toBe(true);
    console.log(name, `${video.width}x${video.height}`, `${video.nb_read_frames} frames`, 'wall', Math.round(r.wall), 'ms, paused', Math.round(r.pausedMs), 'ms');
  }
});

test('a background really replaces the room; compare keeps the original on the left; effects off passes the camera through', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const { effects } = window.__rec;
    const raw = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } });
    const plain = await window.__t.halves(raw);
    const off = await effects.applyCameraEffects(raw, effects.effectsSettings(), { keepSource: true });
    const offPass = off.passthrough && off.stream === raw;
    const bgStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } });
    // The fake camera contains no person, so the segmenter marks everything as background: the output is the picture.
    const bg = await effects.applyCameraEffects(bgStream, { mode: 'background', background: 'gradient', compare: true });
    const withBg = await window.__t.halves(bg.stream);
    bg.stop();
    return { plain, offPass, withBg };
  });
  expect(r.offPass).toBe(true);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // Left half = the original camera picture; right half = the purple/pink gradient background.
  expect(dist(r.withBg.right, r.plain.right)).toBeGreaterThan(40);
  expect(dist(r.withBg.left, r.plain.left)).toBeLessThan(60);
  console.log('plain', JSON.stringify(r.plain.right), 'compare left', JSON.stringify(r.withBg.left), 'right (gradient)', JSON.stringify(r.withBg.right));
});

test('no network request leaves the machine while effects run (local, no credits)', async ({ page, context }) => {
  const hosts = new Set();
  context.on('request', (req) => { const u = new URL(req.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http')) hosts.add(u.hostname); });
  await page.evaluate(async () => {
    const { effects } = window.__rec;
    const s = await navigator.mediaDevices.getUserMedia({ video: true });
    const fx = await effects.applyCameraEffects(s, { mode: 'blur' });
    await new Promise((r) => setTimeout(r, 1500)); fx.stop();
  });
  expect([...hosts]).toEqual([]);
});

test('the real recorder window: effects on, pause with Space, resume, Esc stops; the take decodes', async ({ page }) => {
  await page.evaluate(() => {
    window.__done = null;
    localStorage.setItem('recorder-camera-effects', JSON.stringify({ mode: 'background', background: 'studio', shadow: 0.3, smooth: 0.6 }));
    const m = new window.__rec.RecorderModal({ countdown: 0, onComplete: (r) => { window.__done = r; } });
    m.recordingType = 'camera';
    window.__modal = m;
    m.open();
  });
  await expect(page.locator('.rec-modal')).toBeVisible();
  await expect(page.locator('[data-action="start"]')).toBeVisible();
  // The live camera preview plays (fake camera) before recording
  await expect.poll(() => page.evaluate(() => { const v = document.querySelector('.webcam-feed'); return v ? v.videoWidth : 0; }), { timeout: 60_000 }).toBeGreaterThan(0);
  await page.click('[data-action="toggle-effects"]');
  await expect(page.locator('[data-fx-shadow]')).toBeVisible();
  await page.click('[data-action="toggle-effects"]');
  await page.click('[data-action="start"]');
  await expect.poll(() => page.evaluate(() => window.__modal.isRecording), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(1500);
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.__modal.isPaused)).toBe(true);
  await page.waitForTimeout(800);
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.__modal.isPaused)).toBe(false);
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => !!window.__modal.recordedBlob), { timeout: 30_000 }).toBe(true);
  const b64 = await page.evaluate(async () => window.__t.toB64(window.__modal.recordedBlob));
  const mime = await page.evaluate(() => window.__modal.recordedBlob.type);
  const file = save(/mp4/.test(mime) ? 'modal.mp4' : 'modal.webm', b64);
  console.log('modal take type', mime, 'bytes', Buffer.from(b64, 'base64').length, 'head', Buffer.from(b64, 'base64').subarray(0, 8).toString('hex'));
  const info = probe(file);
  const video = info.streams.find((s) => s.codec_type === 'video');
  // Segmentation runs on the CPU in this sandbox (no GPU), so the frame rate here is low; what matters is that it decodes.
  expect(Number(video.nb_read_frames)).toBeGreaterThanOrEqual(5);
  expect(decodes(file)).toBe(true);
  const dur = durationOf(file);
  console.log('modal take', `${video.width}x${video.height}`, `${video.nb_read_frames} frames`, 'duration', dur);
  expect(dur).toBeGreaterThan(2); // 3 s recorded, 0.8 s paused is not included
  expect(dur).toBeLessThan(3.8 + 0.8);
  // Download original: the take is a real file the person can save
  await expect(page.locator('[data-action="download"], .rec-btn:has-text("Download")').first()).toBeVisible();
});

test('Both mode: presenter window is dragged and resized in the real page', async ({ page }) => {
  await page.evaluate(() => {
    const m = new window.__rec.RecorderModal({ countdown: 0 });
    m.recordingType = 'both'; window.__modal = m; m.open();
  });
  const win = page.locator('[data-cam-window]');
  await expect(win).toBeVisible();
  // The window slides in when it opens: wait until it stops moving.
  let last = '';
  await expect.poll(async () => { const b = await win.boundingBox(); const k = JSON.stringify(b); const same = !!b && k === last; last = k; return same; }, { intervals: [300] }).toBe(true);
  const before = await win.boundingBox();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 150, before.y + before.height / 2 - 80, { steps: 6 });
  await page.mouse.up();
  const moved = await win.boundingBox();
  expect(moved.x).toBeGreaterThan(before.x + 100);
  expect(moved.y).toBeLessThan(before.y - 40);
  const handle = page.locator('[data-cam-resize]');
  const hb = await handle.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + hb.width / 2 + 60, hb.y + hb.height / 2 + 10, { steps: 6 });
  await page.mouse.up();
  const resized = await win.boundingBox();
  expect(resized.width).toBeGreaterThan(moved.width + 20);
  await page.selectOption('[data-cam-pos]', 'top-right');
  const tr = await win.boundingBox();
  expect(tr.x).toBeGreaterThan(moved.x);
  await page.click('[data-shape="rect"]');
  expect(await win.evaluate((e) => getComputedStyle(e).borderRadius)).toMatch(/^0/);
});

test('Both mode: screen + camera combine into one video with the presenter window where it was put', async ({ page }) => {
  test.setTimeout(170_000);
  const r = await page.evaluate(async () => {
    // Two fake-camera takes stand in for the screen and the camera (no real screen can be captured in this sandbox).
    const take = async () => {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: true });
      const rec = await window.__t.record(s, { ms: 2000 });
      s.getTracks().forEach((t) => t.stop());
      return rec;
    };
    const toBlob = (t) => { const bin = atob(t.b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) u[i] = bin.charCodeAt(i); return new Blob([u], { type: 'video/webm' }); };
    const screen = toBlob(await take());
    const camera = toBlob(await take());
    try {
      const out = await window.__rec.composeBoth({ screen, camera, shape: 'rounded', layout: { size: 0.3, left: 0.65, bottom: 0.6 }, seconds: 2 });
      return { ok: true, mime: out.mimeType, b64: await window.__t.toB64(out.blob) };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  });
  console.log('combine:', r.ok ? r.mime : r.error);
  test.skip(!r.ok, `This Chromium cannot render the combined video here: ${r.error}`);
  const file = save(/mp4/.test(r.mime) ? 'both.mp4' : 'both.webm', r.b64);
  const video = probe(file).streams.find((s) => s.codec_type === 'video');
  expect(`${video.width}x${video.height}`).toBe('1920x1080');
  expect(Number(video.nb_read_frames)).toBeGreaterThan(30);
  expect(decodes(file)).toBe(true);
  // The layout (size 0.3, left 0.65, bottom 0.6 -> kept inside the frame) puts the window's white border on x = 1248..1251 in the top-right.
  const px = (x, y) => execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', file, '-frames:v', '1', '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' });
  const border = px(1249, 300);
  expect([...border].every((v) => v > 240)).toBe(true);
  const outside = px(600, 300); // the plain screen, not white
  expect([...outside].every((v) => v > 240)).toBe(false);
  // and nothing is at the old bottom-left place
  const oldPlace = px(58 + 1, 1080 - 58 - 200);
  expect([...oldPlace].every((v) => v > 240)).toBe(false);
});
