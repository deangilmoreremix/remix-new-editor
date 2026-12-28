/* global window */
// The finishing filters (sound and picture) run by the REAL FFmpeg.wasm core that Video Outreach loads, in real Chromium. The input is a
// 6 s clip made with the system ffmpeg (a 220 Hz tone with steady noise, and a test picture). The output is read back with the system
// ffmpeg to measure what changed. Nothing is paid and nothing leaves this machine except the FFmpeg core download (unpkg, as in the app).
import { test, expect } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log, makeRecording, startSiteRenderer, openStudio, savedDraft } from './studio.js';

const level = (file, ss, t) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-ss', String(ss), '-t', String(t), '-i', file, '-vn', '-af', 'astats', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /RMS level dB: (-?[\d.]+|-inf)/.exec(r.stderr);
  return m ? (m[1] === '-inf' ? -120 : Number(m[1])) : NaN;
};


// Runs finishVideo (the app's own code) on a 6 s test clip in the real FFmpeg.wasm core and reads the result back with the system ffprobe.
async function wasmFinish(page, baseURL, tag, finish, { withAudio = true } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `outreach-${tag}-`));
  const input = path.join(tmp, 'in.mp4');
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25:duration=6', ...(withAudio ? ['-f', 'lavfi', '-i', 'sine=f=220:duration=6', '-shortest', '-c:a', 'aac'] : ['-an']), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', input]);
  const b64 = fs.readFileSync(input).toString('base64');
  try {
    await page.goto(`${baseURL}/robots.txt`);
    const out = await page.evaluate(async ({ data, finish, withAudio }) => {
      const media = await import('/src/lib/outreach/mediaTools.js');
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const blob = await media.finishVideo(new Blob([bytes], { type: 'video/mp4' }), { finish, duration: 6, hasAudio: withAudio, louder: false, quality: 'standard' });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { b64: btoa(s) };
    }, { data: b64, finish, withAudio });
    const file = path.join(tmp, 'out.mp4');
    fs.writeFileSync(file, Buffer.from(out.b64, 'base64'));
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file]).toString());
    const get = (t) => { const x = probe.streams.find((y) => y.codec_type === t); return x ? Number(x.duration) : null; };
    const frameHash = (ss) => { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(ss), '-i', file, '-frames:v', '1', path.join(tmp, `f${ss}.png`)]); return path.join(tmp, `f${ss}.png`); };
    const psnr = (a, b) => /average:(\S+)/.exec(spawnSync('ffmpeg', ['-i', a, '-i', b, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1];
    return { v: get('video'), a: get('audio'), frameHash, psnr, tmp, input };
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
}

test('the finishing filters run in the real FFmpeg.wasm core and change the sound and picture', async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-finish-'));
  const input = path.join(tmp, 'in.mp4');
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25:duration=6', '-f', 'lavfi', '-i', 'sine=f=220:duration=6', '-filter_complex', '[1:a]volume=0.4[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', input]);
  const b64 = fs.readFileSync(input).toString('base64');
  try {
    await page.goto(`${baseURL}/robots.txt`);
    const out = await page.evaluate(async (data) => {
      const media = await import('/src/lib/outreach/mediaTools.js');
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const finish = { voice: true, noise: true, compress: true, fadeIn: 1, fadeOut: 1, mute: [[2, 3.5]], sharpen: 0.6, smooth: true, autoLight: true, steady: true, shadows: 0.3, highlights: -0.2 };
      const blob = await media.finishVideo(new Blob([bytes], { type: 'video/mp4' }), { finish, duration: 6, louder: false, quality: 'standard' });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { type: blob.type, size: buf.length, b64: btoa(s) };
    }, b64);
    expect(out.type).toBe('video/mp4');
    const file = path.join(tmp, 'out.mp4');
    fs.writeFileSync(file, Buffer.from(out.b64, 'base64'));
    const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
    const vcodec = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', file]).toString().trim();
    expect(dur).toBeGreaterThan(5.8); expect(dur).toBeLessThan(6.3);
    expect(vcodec).toBe('h264');
    const before = level(input, 0, 6);
    const muted = level(file, 2.2, 1.1);
    const middle = level(file, 4, 0.8);
    const first = level(file, 0, 0.3);
    const last = level(file, 5.7, 0.3);
    log('input level', before, '| muted 2.2-3.3s', muted, '| middle 4-4.8s', middle, '| first 0.3s', first, '| last 0.3s', last, '| size', out.size);
    expect(muted).toBeLessThan(-60);            // the chosen section is silent
    expect(middle).toBeGreaterThan(-45);        // the rest still has the voice
    expect(first).toBeLessThan(middle - 6);     // fades up from nothing
    expect(last).toBeLessThan(middle - 6);      // fades down at the end
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('a playback speed change runs in the real FFmpeg.wasm core, with sound and picture the same new length', async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-speed-'));
  const input = path.join(tmp, 'in.mp4');
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25:duration=6', '-f', 'lavfi', '-i', 'sine=f=220:duration=6', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', input]);
  const b64 = fs.readFileSync(input).toString('base64');
  try {
    await page.goto(`${baseURL}/robots.txt`);
    const out = await page.evaluate(async (data) => {
      const media = await import('/src/lib/outreach/mediaTools.js');
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const blob = await media.finishVideo(new Blob([bytes], { type: 'video/mp4' }), { finish: { speed: 2, bass: 0.5, treble: -0.5, fadeOut: 0.5 }, duration: 6, louder: false, quality: 'standard' });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { b64: btoa(s) };
    }, b64);
    const file = path.join(tmp, 'out.mp4');
    fs.writeFileSync(file, Buffer.from(out.b64, 'base64'));
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file]).toString());
    const v = Number(probe.streams.find((x) => x.codec_type === 'video').duration);
    const a = Number(probe.streams.find((x) => x.codec_type === 'audio').duration);
    expect(v).toBeGreaterThan(2.8); expect(v).toBeLessThan(3.3);   // 6 s at double speed
    expect(Math.abs(v - a)).toBeLessThan(0.3);                     // sound and picture stay together
    expect(level(file, 2.6, 0.3)).toBeLessThan(level(file, 1, 0.6) - 3); // the fade out starts from the new end
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('split and reorder run in the real FFmpeg.wasm core: two parts swapped keep 6 s, sound and picture together', async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const r = await wasmFinish(page, baseURL, 'split', { segments: [[3, 6], [0, 3]] });
  try {
    expect(r.v).toBeGreaterThan(5.8); expect(r.v).toBeLessThan(6.3);
    expect(r.a).not.toBeNull(); expect(Math.abs(r.v - r.a)).toBeLessThan(0.3);
    // the output's first picture is the input's 3 s moment (not its 0 s moment)
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '3.1', '-i', r.input, '-frames:v', '1', path.join(r.tmp, 'src3.png')]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.1', '-i', r.input, '-frames:v', '1', path.join(r.tmp, 'src0.png')]);
    const first = r.frameHash(0.1);
    expect(Number(r.psnr(first, path.join(r.tmp, 'src3.png')))).toBeGreaterThan(Number(r.psnr(first, path.join(r.tmp, 'src0.png'))) + 5);
  } finally { fs.rmSync(r.tmp, { recursive: true, force: true }); }
});

test('a deleted part shortens the video in the real FFmpeg.wasm core', async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const r = await wasmFinish(page, baseURL, 'delete', { segments: [[0, 2], [4, 6]] });
  try { expect(r.v).toBeGreaterThan(3.8); expect(r.v).toBeLessThan(4.3); expect(Math.abs(r.v - r.a)).toBeLessThan(0.3); } finally { fs.rmSync(r.tmp, { recursive: true, force: true }); }
});

test('a 1.5 s freeze frame adds 1.5 s in the real FFmpeg.wasm core, holds the picture, and keeps sound in step', async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const r = await wasmFinish(page, baseURL, 'freeze', { freeze: { at: 2, hold: 1.5 } });
  try {
    expect(r.v).toBeGreaterThan(7.3); expect(r.v).toBeLessThan(7.8);   // 6 + 1.5
    expect(Math.abs(r.v - r.a)).toBeLessThan(0.3);
    // the picture does not move between 2.2 s and 3.3 s, and does move before the freeze
    expect(Number(r.psnr(r.frameHash(2.2), r.frameHash(3.3)))).toBeGreaterThan(50); // the same frame (only encoder noise differs)
    expect(Number(r.psnr(r.frameHash(1), r.frameHash(2.2)))).toBeLessThan(40);
  } finally { fs.rmSync(r.tmp, { recursive: true, force: true }); }
});

test('split, freeze and speed together, on a clip with no sound, run in the real FFmpeg.wasm core', async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const r = await wasmFinish(page, baseURL, 'combo', { segments: [[3, 6], [0, 3]], freeze: { at: 4, hold: 2 }, speed: 2 }, { withAudio: false });
  try { expect(r.a).toBeNull(); expect(r.v).toBeGreaterThan(3.8); expect(r.v).toBeLessThan(4.4); } finally { fs.rmSync(r.tmp, { recursive: true, force: true }); }
});

test.describe('the finishing controls in the real studio', () => {
  let tmp; let recording; let renderer;
  test.beforeAll(async () => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-finish-ui-')); recording = makeRecording(tmp); renderer = await startSiteRenderer(); });
  test.afterAll(async () => { await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test('sound and picture finishing are saved in the edit, and a bad mute is refused', async ({ browser, baseURL }) => {
    const contacts = [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'ann@co.test', company: 'Co', website: 'https://ok-0.test' }];
    const { context, page, errors, dialogs } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page });
    try {
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
      await page.locator('[data-editor-tool="trim"]').first().click({ timeout: 60_000 });
      await page.locator('[data-tools-tab="audio"]').click();
      await page.locator('[data-finish-noise]').check();
      await page.locator('[data-finish-voice]').check();
      await page.locator('[data-finish-mute-from]').fill('1'); await page.locator('[data-finish-mute-to]').fill('1.05');
      await page.locator('[data-finish-mute-add]').click(); // under 0.1 s: refused
      await expect(page.locator('[data-finish-mutes] > div')).toHaveCount(0);
      await page.locator('[data-finish-mute-to]').fill('2'); await page.locator('[data-finish-mute-add]').click();
      await expect(page.locator('[data-finish-mutes] > div')).toHaveCount(1);
      let f = (await savedDraft(page)).edit.finish;
      expect(f).toMatchObject({ noise: true, voice: true, mute: [[1, 2]] });
      await page.locator('[data-tools-tab="look"]').click();
      await page.locator('[data-finish-autolight]').check();
      await page.locator('[data-finish-steady]').check();
      await page.locator('[data-finish-speed]').fill('1.5');
      f = (await savedDraft(page)).edit.finish;
      expect(f).toMatchObject({ noise: true, autoLight: true, steady: true, speed: 1.5, mute: [[1, 2]] });
      await page.locator('[data-tools-tab="audio"]').click();
      await page.locator('[data-finish-bass]').fill('0.5'); await page.locator('[data-finish-treble]').fill('-0.5');
      expect((await savedDraft(page)).edit.finish).toMatchObject({ bass: 0.5, treble: -0.5 });
      await page.locator('[data-finish-mute-remove="0"]').click();
      expect((await savedDraft(page)).edit.finish.mute).toEqual([]);
      expect(errors).toEqual([]); expect(dialogs).toEqual([]);
    } finally { await context.close(); }
  });

  test('frame stepping, split, reorder, delete and freeze are saved in the edit', async ({ browser, baseURL }) => {
    const contacts = [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'ann@co.test', company: 'Co', website: 'https://ok-0.test' }];
    const { context, page, errors, dialogs } = await openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page });
    try {
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
      await page.locator('[data-editor-tool="trim"]').first().click({ timeout: 60_000 });
      await expect(page.locator('[data-edit-preview]')).toBeAttached({ timeout: 30_000 });
      await expect(page.locator('[data-edit-frame]')).toContainText('frame 0');
      await page.locator('[data-edit-next-frame]').click();
      await page.locator('[data-edit-next-frame]').click();
      await expect(page.locator('[data-edit-frame]')).toContainText('frame 2');
      await page.keyboard.press('.');
      await expect(page.locator('[data-edit-frame]')).toContainText('frame 3');
      await page.keyboard.press(',');
      await page.locator('[data-edit-prev-frame]').click();
      await expect(page.locator('[data-edit-frame]')).toContainText('frame 1');
      // split at the playhead (frame 1 is too close to the start: refused), then move the playhead further in
      await page.locator('[data-split-here]').click();
      await expect(page.locator('[data-split-msg]')).toContainText('inside a part');
      for (let i = 0; i < 12; i += 1) await page.locator('[data-edit-next-frame]').click();
      await page.locator('[data-split-here]').click();
      await expect(page.locator('[data-split-part]')).toHaveCount(2);
      let f = (await savedDraft(page)).edit.finish;
      expect(f.segments).toHaveLength(2); expect(f.segments[0][1]).toBe(f.segments[1][0]);
      const [a, b] = f.segments;
      await page.locator('[data-split-later="0"]').click();
      f = (await savedDraft(page)).edit.finish;
      expect(f.segments).toEqual([b, a]);
      await page.locator('[data-freeze-here]').click();
      f = (await savedDraft(page)).edit.finish;
      expect(f.freeze).toMatchObject({ hold: 1 }); expect(f.freeze.at).toBeGreaterThan(0);
      await page.locator('[data-freeze-hold]').fill('2.5');
      expect((await savedDraft(page)).edit.finish.freeze.hold).toBe(2.5);
      await page.locator('[data-split-delete="1"]').click();
      expect((await savedDraft(page)).edit.finish.segments).toHaveLength(1);
      await page.locator('[data-freeze-remove]').click();
      expect((await savedDraft(page)).edit.finish.freeze).toBe(null);
      expect(errors).toEqual([]); expect(dialogs).toEqual([]);
    } finally { await context.close(); }
  });
});
