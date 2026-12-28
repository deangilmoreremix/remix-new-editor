/* global window, document, localStorage, Buffer */
// VO-07 review fixes 1 and 4 in the REAL Video Outreach studio, in REAL Chromium, with SYNTHETIC media (browser (synthetic) evidence; no provider is used):
//   fix 1: speech that runs through the whole recording keeps ducking the music after BOTH ends are trimmed (no captions, so the pauses are read from the audio)
//   fix 4: a failed silence scan is said out loud (the export notice), the music then stays at full level, and the failure is NOT remembered: the next export ducks
//   PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --config=playwright.outreach-vo07.config.js --trace off
import { test, expect, chromium } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startSiteRenderer, openStudio, log, HTTPS_ORIGIN } from './studio.js';
import { blankEdit, normalizeEdit } from '../../../src/lib/outreach/editTools.js';

const OUT = process.env.VO07_FIX_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-vo07-fix-out-'));
fs.mkdirSync(OUT, { recursive: true });
const R = 8000;
const db = (v) => 20 * Math.log10(Math.max(v, 1e-7));
const rms = (x, a, z) => { const i = Math.round(a * R); const j = Math.min(x.length, Math.round(z * R)); let s = 0; for (let k = i; k < j; k += 1) s += x[k] * x[k]; return Math.sqrt(s / Math.max(1, j - i)); };
const pcm = (file) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(R), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const probe = (file) => { const dec = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { encoding: 'utf8' }); const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', file], { encoding: 'utf8' })); return { duration: Number(j.format.duration), decodeOk: dec.status === 0 && !dec.stderr.trim() }; };

// 12 s recording whose "speech" (a 300-550 Hz glide) never stops: there is no pause for the scan to find.
function makeRecording(dir) {
  const out = path.join(dir, 'continuous12.webm');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=12:size=640x360:rate=25', '-f', 'lavfi', '-i', "aevalsrc='0.35*sin(2*PI*(300+250*mod(t,1))*t)':s=48000:d=12", '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libvorbis', '-shortest', out]);
  return out;
}
function makeMusic(dir) {
  const out = path.join(dir, 'music.mp3');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*(392+98*floor(mod(t,2)*2)/2)*t)':s=44100:d=8", '-c:a', 'libmp3lame', '-b:a', '128k', out]);
  return out;
}
const CORS = { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'accept-ranges': 'bytes' };

test.describe('Video Outreach: VO-07 review fixes (synthetic media)', () => {
  test.describe.configure({ mode: 'serial' });
  let tmp; let renderer; let browser;
  test.beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-vo07-fix-'));
    renderer = await startSiteRenderer();
    browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  });
  test.afterAll(async () => { await browser?.close(); await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test('continuous speech still ducks after trimming both ends; a failed scan is announced and not remembered', async ({ baseURL }) => {
    test.setTimeout(20 * 60_000);
    const results = []; const facts = {};
    const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 400) }); expect.soft(!!ok, `${name} ${detail}`).toBe(true); };
    const note = (k, v) => { facts[k] = v; log(k, '=', typeof v === 'string' ? v : JSON.stringify(v)); };
    const recording = makeRecording(tmp); const music = makeMusic(tmp);
    const base = HTTPS_ORIGIN;
    const edit = normalizeEdit({ ...blankEdit(), trimStart: 3, trimEnd: 9, audio: { ...blankEdit().audio, volume: 0, music: { src: 'https://audio.standin.test/music.mp3', name: 'Stand-in music', duration: 8, volume: 0.5, loop: false, fadeIn: 0, fadeOut: 0, license: { kind: 'generated' } }, duck: { on: true, amount: 0.35 } } });
    const { context, page, errors } = await openStudio(browser, baseURL, {
      contacts: [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'a@co.test', company: 'Co', website: 'https://ok-0.test' }], recording, sitePage: renderer.page, https: true,
      draftExtra: {
        video: { url: `${base}/__stub/files/recording.webm`, duration: 12, width: 640, height: 360, type: 'upload', hasAudio: true },
        sourceVideo: { url: `${base}/__stub/files/recording.webm`, duration: 12, width: 640, height: 360 },
        captions: { lang: 'en', lines: [] }, edit,
      },
    });
    try {
      await context.route('https://audio.standin.test/**', (route) => route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'audio/mpeg' }, body: fs.readFileSync(music) }));
      // Make the browser's audio decoder fail while window.__failScan is set (the silence scan decodes the recording's audio).
      await page.evaluate(() => {
        window.__failScan = true; window.__decodes = 0; // failing from the start: the preview's first scan fails too
        const orig = OfflineAudioContext.prototype.decodeAudioData;
        OfflineAudioContext.prototype.decodeAudioData = function patched(...a) { window.__decodes += 1; return window.__failScan ? Promise.reject(new Error('injected decode failure')) : orig.apply(this, a); };
      });
      const sel = (x) => page.locator(x);
      const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await page.waitForTimeout(150); } return false; };
      const doExport = async (name) => {
        await sel('[data-tools-tab="export"]').click(); await page.waitForTimeout(400);
        await sel('[data-export-format="mp4"]').click(); await sel('[data-export-resolution="720p"]').click(); await sel('[data-export-fps="30"]').click(); await page.waitForTimeout(300);
        await page.evaluate(() => { window.showSaveFilePicker = undefined; });
        await sel('[data-edit-apply]').click(); const t0 = Date.now(); let end = '';
        while (Date.now() - t0 < 6 * 60_000) { end = await page.evaluate(() => { const m = /(Edits applied[^\n]*|Stopped[^\n]*|Could not[^\n]*|This browser cannot[^\n]*)/.exec(document.body.innerText); return m ? m[1] : ''; }).catch(() => ''); if (end) break; await page.waitForTimeout(500); }
        note(`${name}: apply message`, end);
        if (!/Edits applied/.test(end)) { check(`${name}: export finished`, false, end); return { file: null, message: end }; }
        await sel('[data-tools-tab="export"]').click(); await page.waitForTimeout(400);
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), sel('[data-edit-download]').click()]);
        const f = path.join(OUT, `${name}.mp4`); await dl.saveAs(f); return { file: f, message: end };
      };
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
      await page.locator('[data-editor-tool="trim"]').first().click({ timeout: 60_000 }); await page.waitForTimeout(2500);
      const d0 = await page.evaluate(() => JSON.parse(localStorage.getItem('outreach-draft-v1')));
      check('the project has both ends trimmed (3 s to 9 s of 12 s), music and ducking on, and no captions', d0.edit.trimStart === 3 && d0.edit.trimEnd === 9 && d0.edit.audio.duck.on && (d0.captions?.lines || []).length === 0, JSON.stringify({ t: [d0.edit.trimStart, d0.edit.trimEnd], duck: d0.edit.audio.duck }));

      // A: the scan fails. The export says so and the music stays at full level.
      const A = await doExport('A-scan-fails');
      check('fix 4: the export says ducking was unavailable (not silently dropped)', /Ducking is unavailable/.test(A.message), A.message);
      const decodesAfterA = await page.evaluate(() => window.__decodes);
      // B: the decoder works again. The failure was not remembered: the scan runs again and the music ducks.
      await page.evaluate(() => { window.__failScan = false; });
      await sel('[data-tools-tab="audio"]').click(); await page.waitForTimeout(500);
      // a change that cannot alter the level in the windows measured below (a 0.1 s fade at the very end), so that Apply is offered again
      await page.evaluate(() => { const el = document.querySelector('[data-music-fadeout]'); el.value = '0.1'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(500);
      const B = await doExport('B-scan-works-continuous-speech-trimmed');
      const decodesAfterB = await page.evaluate(() => window.__decodes);
      check('fix 4: after a failure the scan is tried again (not cached as "no speech")', decodesAfterB > decodesAfterA, JSON.stringify({ decodesAfterA, decodesAfterB }));
      check('fix 4: no notice when the scan worked', B.file && !/Ducking is unavailable/.test(B.message), B.message);
      // C: ducking switched off, the reference level.
      await sel('[data-tools-tab="audio"]').click(); await page.waitForTimeout(500);
      await page.evaluate(() => document.querySelector('[data-music-duck]').click()); await page.waitForTimeout(500);
      const dC = await page.evaluate(() => JSON.parse(localStorage.getItem('outreach-draft-v1')));
      check('ducking switched off for the reference export', dC.edit.audio.duck.on === false);
      const C = await doExport('C-duck-off-reference');

      for (const [k, v] of Object.entries({ A: A.file, B: B.file, C: C.file })) if (v) { const p = probe(v); note(`${k} ffprobe`, p); check(`${k} is a playable MP4 of about 6 s (3 s to 9 s kept)`, p.decodeOk && Math.abs(p.duration - 6) < 0.4, JSON.stringify(p)); }
      if (A.file && B.file && C.file) {
        const [xa, xb, xc] = [pcm(A.file), pcm(B.file), pcm(C.file)];
        const depth = (x) => ({ 'in the middle (1.5-4.5 s)': Math.round((db(rms(x, 1.5, 4.5)) - db(rms(xc, 1.5, 4.5))) * 100) / 100, 'near the start (0.8-1.6 s)': Math.round((db(rms(x, 0.8, 1.6)) - db(rms(xc, 0.8, 1.6))) * 100) / 100, 'near the end (4.4-5.2 s)': Math.round((db(rms(x, 4.4, 5.2)) - db(rms(xc, 4.4, 5.2))) * 100) / 100 });
        const dA = depth(xa); const dB = depth(xb);
        note('level vs ducking off, dB (35 % = -9.1 dB)', { 'A (scan failed)': dA, 'B (continuous speech, trimmed)': dB });
        check('fix 1: with continuous speech after trimming both ends the music is about -9 dB under it', Object.values(dB).every((v) => v < -7 && v > -11.5), JSON.stringify(dB));
        check('fix 4: when the scan failed the music is at full level (the notice is the only change)', Object.values(dA).every((v) => Math.abs(v) < 1), JSON.stringify(dA));
      }
      check('no page errors', errors.filter((e) => !/sandboxed/.test(e)).length === 0, errors.join('|'));
    } finally {
      fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results, facts }, null, 1));
      log(`${results.filter((r) => r.ok).length}/${results.length} checks passed; output in ${OUT}`);
      await context.close();
    }
  });
});
