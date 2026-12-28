/* global window, document, localStorage, process, Event, URL, Buffer */
// VO-07: the free audio library, music, sound effects and ducking in the REAL Video Outreach studio, in REAL Chromium, with SYNTHETIC media.
//   PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --config=playwright.outreach-vo07.config.js --trace off
// STAND-INS (this is "browser (synthetic)" evidence, not live-provider evidence): Clerk, Supabase and storage (backend.js), the two audio search
// proxies (/api/openverse/picker/audio/search and /api/wikimedia/audio/search answer canned records whose Openverse layout is the one recorded
// from the real API in src/features/personalization/shared/personalization/__tests__/fixtures/openverse-audio.real.json), the provider file host
// (audio.standin.test serves a synthetic MP3) and the FFmpeg core (served from FFMPEG_CORE_DIR when set, else the finishing steps are skipped).
// What is real: the studio, its lazy-loaded library, Web Audio generation, WebCodecs export (MP4 and WebM), and the analysis of the exported files with ffprobe / ffmpeg.
import { test, expect, chromium } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startSiteRenderer, openStudio, log, HTTPS_ORIGIN } from './studio.js';
import { generate } from '../../../src/lib/outreach/audio/soundGen.js';

const OUT = process.env.VO07_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-vo07-out-'));
fs.mkdirSync(OUT, { recursive: true });
const CORE_DIR = process.env.FFMPEG_CORE_DIR || '';
const R = 8000;
const db = (v) => 20 * Math.log10(Math.max(v, 1e-7));
const rms = (x, a, z) => { const i = Math.round(a * R); const j = Math.min(x.length, Math.round(z * R)); let s = 0; for (let k = i; k < j; k += 1) s += x[k] * x[k]; return Math.sqrt(s / Math.max(1, j - i)); };
const pcm = (file) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(R), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const probe = (file) => {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }));
  const v = j.streams.find((s) => s.codec_type === 'video'); const a = j.streams.find((s) => s.codec_type === 'audio');
  const dec = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { encoding: 'utf8' });
  return { container: j.format.format_name, duration: Number(j.format.duration), v: v && { codec: v.codec_name, w: v.width, h: v.height }, a: a && { codec: a.codec_name, rate: Number(a.sample_rate) }, decodeOk: dec.status === 0 && !dec.stderr.trim() };
};
/** Where does clip `y` best sit inside `x`? Normalised cross-correlation over every lag: { at: seconds, corr }. */
function findClip(x, y) {
  const N = y.length; let ey = 0; for (let i = 0; i < N; i += 1) ey += y[i] * y[i];
  let ex = 0; for (let i = 0; i < N && i < x.length; i += 1) ex += x[i] * x[i];
  let best = { at: -1, corr: -1 };
  for (let lag = 0; lag + N <= x.length; lag += 1) {
    if (lag > 0) ex += x[lag + N - 1] ** 2 - x[lag - 1] ** 2;
    let c = 0; for (let i = 0; i < N; i += 2) c += x[lag + i] * y[i];
    const corr = Math.min(1, (2 * c) / (Math.sqrt(Math.max(ex, 1e-9) * ey) || 1));
    if (corr > best.corr) best = { at: lag / R, corr };
  }
  return best;
}
const wavOf = (g, file) => {
  const n = g.samples.length; const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(g.sampleRate, 24); b.writeUInt32LE(g.sampleRate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, g.samples[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b); return file;
};
const lufs = (f) => { const r = spawnSync('ffmpeg', ['-nostats', '-i', f, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }); const m = [...r.stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)]; return m.length ? Number(m[m.length - 1][1]) : null; };

// 12 s recording; the "speech" is a 300-550 Hz glide at 0.35 amplitude during 0.5-3.5 s and 7-10 s, exact digital silence elsewhere (known speech ranges).
function makeRecording12(dir) {
  const out = path.join(dir, 'recording12.webm');
  const A = "aevalsrc='0.35*sin(2*PI*(300+250*mod(t,1))*t)*(between(t,0.5,3.5)+between(t,7,10))':s=48000:d=12";
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=12:size=640x360:rate=25', '-f', 'lavfi', '-i', A, '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libvorbis', '-shortest', out]);
  return out;
}
function makeProviderMp3(dir) {
  const out = path.join(dir, 'prov.mp3');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*(392+98*floor(mod(t,2)*2)/2)*t)*exp(-3*mod(t,0.5))':s=44100:d=8", '-c:a', 'libmp3lame', '-b:a', '128k', out]);
  return out;
}

const hit = (o) => ({ title: 'x', url: 'https://audio.standin.test/prov.mp3', creator: 'Ann Example', creator_url: 'https://example.org/ann', license: 'by', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/', source: 'jamendo', provider: 'jamendo', category: 'music', duration: 8000, filesize: 129193, filetype: 'mp3', foreign_landing_url: 'https://example.org/track', mature: false, genres: ['ambient'], ...o });
const OPENVERSE = { result_count: 5, page_count: 1, page: 1, results: [
  hit({ id: 'ov-by', title: 'Calm piano (stand-in)' }),
  hit({ id: 'ov-cc0', title: 'Soft bell (stand-in)', license: 'cc0', license_version: '1.0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', creator: '' }),
  hit({ id: 'ov-nc', title: 'Non-commercial track', license: 'by-nc' }),
  hit({ id: 'ov-fs', title: 'Freesound-hosted', source: 'freesound', provider: 'freesound', url: 'https://cdn.freesound.org/previews/1/1.mp3' }),
  hit({ id: 'ov-sa', title: 'Share-alike track', license: 'by-sa' })] };
const WIKIMEDIA = { ok: true, provider: 'wikimedia', page: 1, hasMore: false, hiddenByLicense: 0, results: [{ id: 'wikimedia-1', source: 'wikimedia', kind: 'audio', name: 'Gymnopedie (stand-in)', src: 'https://audio.standin.test/prov.mp3', duration: 8, filetype: 'mp3', user: 'Satie Example', pageURL: 'https://commons.wikimedia.org/wiki/File:Stand-in.ogg', license: { code: 'pdm', version: '', label: 'Public domain', url: '' }, attribution: '' }] };
const CORS = { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'accept-ranges': 'bytes' };

test.describe('Video Outreach: VO-07 audio library (synthetic media, stand-in providers)', () => {
  test.describe.configure({ mode: 'serial' });
  let tmp; let renderer; let browser;
  test.beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-vo07-'));
    renderer = await startSiteRenderer();
    browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  });
  test.afterAll(async () => { await browser?.close(); await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  test('discovery, licences, credits, add, mix, duck, export MP4 and WebM, save and reopen', async ({ baseURL }) => {
    test.setTimeout(30 * 60_000);
    const results = []; const facts = {};
    const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 400) }); expect.soft(!!ok, `${name} ${detail}`).toBe(true); };
    const note = (k, v) => { facts[k] = v; log(k, '=', typeof v === 'string' ? v : JSON.stringify(v)); };
    const recording = makeRecording12(tmp); const providerMp3 = makeProviderMp3(tmp);
    const base = HTTPS_ORIGIN; // the studio only keeps https audio addresses (storage urls are https), so the page is served from the made-up https origin of studio.js
    const { context, page, backend, errors } = await openStudio(browser, baseURL, {
      contacts: [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'a@co.test', company: 'Co', website: 'https://ok-0.test' }], recording, sitePage: renderer.page, https: true,
      draftExtra: {
        video: { url: `${base}/__stub/files/recording.webm`, duration: 12, width: 640, height: 360, type: 'upload', hasAudio: true },
        sourceVideo: { url: `${base}/__stub/files/recording.webm`, duration: 12, width: 640, height: 360 },
        captions: { lang: 'en', lines: [{ startMs: 500, endMs: 3500, text: 'Hi, I looked at your website.' }, { startMs: 7000, endMs: 10000, text: 'Here are three quick ideas.' }] },
      },
    });
    const apiLog = []; const provLog = [];
    try {
      // stand-in providers (registered after the backend's block-everything route, so they win)
      await context.route('https://audio.standin.test/**', (route) => {
        const body = fs.readFileSync(providerMp3); const h = route.request().headers(); const r = /bytes=(\d*)-(\d*)/.exec(h.range || '');
        provLog.push({ range: h.range || '', method: route.request().method() });
        if (r) { const a = Number(r[1] || 0); const z = Math.min(body.length - 1, r[2] ? Number(r[2]) : body.length - 1); return route.fulfill({ status: 206, headers: { ...CORS, 'content-type': 'audio/mpeg', 'content-range': `bytes ${a}-${z}/${body.length}` }, body: body.subarray(a, z + 1) }); }
        return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'audio/mpeg' }, body });
      });
      await context.route(/\/api\/(openverse\/picker|wikimedia)\/audio\/search/, (route) => {
        const u = new URL(route.request().url()); apiLog.push(u.pathname + u.search);
        return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(u.pathname.includes('openverse') ? OPENVERSE : WIKIMEDIA) });
      });
      if (CORE_DIR) {
        await context.route('https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/*', (route) => {
          const f = path.join(CORE_DIR, new URL(route.request().url()).pathname.split('/').pop());
          return fs.existsSync(f) ? route.fulfill({ status: 200, headers: { ...CORS, 'content-type': /wasm$/.test(f) ? 'application/wasm' : 'text/javascript' }, body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: '' });
        });
      }
      const requested = []; page.on('request', (r) => requested.push(r.url()));
      const consoleErrors = []; page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 240)); });
      const draftOf = () => page.evaluate(() => JSON.parse(localStorage.getItem('outreach-draft-v1') || 'null'));
      const sel = (x) => page.locator(x);
      const tab = async (name) => { await sel(`[data-tools-tab="${name}"]`).click(); await page.waitForTimeout(500); };
      const setRange = (q, v) => page.evaluate(({ q, v }) => { const el = document.querySelector(q); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, { q, v });
      const click = (q) => page.evaluate((s) => document.querySelector(s).click(), q);
      const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await page.waitForTimeout(150); } return false; };
      const openAudio = async () => { await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 }); await page.locator('[data-editor-tool="trim"]').first().click({ timeout: 60_000 }); await page.waitForTimeout(2000); await tab('audio'); };

      await openAudio();
      // 1. lazy: nothing of the library is loaded or searched until it is opened
      check('the Audio tab shows music and sound-effect entry points and no library yet', (await sel('[data-audio-browse-music]').count()) === 1 && (await sel('[data-audio-browse-sfx]').count()) === 1 && (await sel('[data-audio-library]').count()) === 0);
      check('nothing was searched and no library / generator chunk was requested before opening it', apiLog.length === 0 && !requested.some((u) => /AudioLibraryPane|soundGen/.test(u)), JSON.stringify({ apiLog, chunks: requested.filter((u) => /AudioLibraryPane|soundGen/.test(u)) }));

      // 2. discovery (STAND-IN responses), licence filter, attribution display
      await sel('[data-audio-browse-music]').click();
      await until(() => sel('[data-audio-results]').count().then((n) => n === 1), 8000); if (!(await sel('[data-audio-results]').count())) note('library did not open; console errors / blocked', { consoleErrors, blocked: backend.stats.blocked.slice(0, 6), apiLog });
      check('the library lists only commercially usable results', await until(() => sel('[data-audio-item]').count().then((n) => n === 2)), `items: ${await sel('[data-audio-item]').count()}`);
      const itemsText = await sel('[data-audio-results]').innerText(); note('Openverse results shown (stand-in)', itemsText.split('\n').filter(Boolean).slice(0, 12));
      check('CC BY and CC0 are shown; NC, Freesound-hosted and share-alike are not', /Calm piano/.test(itemsText) && /Soft bell/.test(itemsText) && !/Non-commercial|Freesound-hosted|Share-alike track/.test(itemsText), itemsText);
      check('creator, licence, source and licence link are shown', /by Ann Example/.test(itemsText) && /CC BY 4\.0/.test(itemsText) && /Openverse/.test(itemsText) && (await sel('[data-audio-item="openverse-ov-by"] a[href="https://creativecommons.org/licenses/by/4.0/"]').count()) === 1 && (await sel('[data-audio-item="openverse-ov-by"] a[href="https://example.org/track"]').count()) === 1);
      check('the page says how many results the licence rule left out', /left out because of their licence/.test(itemsText));
      const q = new URL(apiLog[0], 'http://x').searchParams; note('proxy request', apiLog[0]);
      check('the Openverse request asks for commercial + modification, CC0/PDM/BY only, and leaves Freesound out', new URL(apiLog[0], 'http://x').pathname === '/api/openverse/picker/audio/search' && q.get('license_type') === 'commercial,modification' && q.get('license') === 'cc0,pdm,by' && q.get('excluded_source') === 'freesound' && q.get('category') === 'music', apiLog[0]);
      await sel('[data-audio-sharealike]').click(); await page.waitForTimeout(500);
      check('share-alike on adds only the BY-SA result', (await sel('[data-audio-item]').count()) === 3 && /Share-alike track/.test(await sel('[data-audio-results]').innerText()) && !/Non-commercial/.test(await sel('[data-audio-results]').innerText()));
      await sel('[data-audio-sharealike]').click(); await page.waitForTimeout(500);
      await sel('[data-audio-provider="wikimedia"]').click();
      check('Wikimedia Commons results appear with their credit', await until(() => sel('[data-audio-item="wikimedia-1"]').count().then((n) => n === 1)) && /Satie Example/.test(await sel('[data-audio-results]').innerText()) && /Wikimedia Commons/.test(await sel('[data-audio-results]').innerText()));
      check('Freesound is not offered and was not requested', (await sel('[data-audio-provider="freesound"]').count()) === 0 && !requested.some((u) => /freesound/.test(new URL(u).hostname)));
      await sel('[data-audio-provider="openverse"]').click(); await page.waitForTimeout(500);

      // 3. preview streams the file; nothing is copied until Add
      const provBefore = provLog.length;
      await sel('[data-audio-play="openverse-ov-by"]').click(); await page.waitForTimeout(1500);
      check('Play streams the file and the button changes to Pause', provLog.length > provBefore && /Pause/.test(await sel('[data-audio-play="openverse-ov-by"]').innerText()), JSON.stringify(provLog));
      await sel('[data-audio-play="openverse-ov-by"]').click(); await page.waitForTimeout(300);
      check('Pause stops it', /Play/.test(await sel('[data-audio-play="openverse-ov-by"]').innerText()));
      check('nothing was uploaded by previewing', backend.stats.uploads === 0, String(backend.stats.uploads));

      // 4. Add: copied into storage, licence stored, credit shown
      await sel('[data-audio-add="openverse-ov-by"]').click();
      check('Add puts the music on the timeline', await until(() => sel('[data-music-row]').count().then((n) => n === 1)), `no music row; status: ${await sel('[data-audio-library] [role=status]').innerText().catch(() => '?')}; console: ${consoleErrors.slice(-3).join(' | ')}; blocked: ${backend.stats.blocked.slice(-3).join(' | ')}`);
      check('exactly one file was uploaded and its bytes are the provider file', backend.stats.uploads === 1 && [...backend.files.values()].some((f) => /audio\/mpeg|mp3/.test(f.type || '') && Buffer.compare(f.body, fs.readFileSync(providerMp3)) === 0), `uploads ${backend.stats.uploads}`);
      let d = await draftOf(); const m1 = d.edit.audio.music;
      note('stored music record', { name: m1.name, volume: m1.volume, license: m1.license });
      check('the project keeps creator, source URL, licence name and link, credit text and a modification note', m1.license.kind === 'cc' && m1.license.creator === 'Ann Example' && m1.license.sourceUrl === 'https://example.org/track' && m1.license.label === 'CC BY 4.0' && /creativecommons\.org\/licenses\/by\/4\.0/.test(m1.license.url) && /Calm piano \(stand-in\) by Ann Example, CC BY 4\.0/.test(m1.license.attribution) && /mixed with other audio/i.test(m1.license.modification), JSON.stringify(m1.license));
      const credits1 = await sel('[data-audio-credits]').innerText(); note('credits summary', credits1);
      check('a copyable credits summary is shown', /^Audio credits/.test(credits1) && /Ann Example/.test(credits1) && (await sel('[data-audio-credits-copy]').count()) === 1);

      // 5. replace with a generated loop (local, no credit); preview releases its object URL
      await sel('[data-music-replace]').click(); await page.waitForTimeout(800);
      await sel('[data-audio-tab="generated"]').click();
      check('the Generated tab lists the original presets', await until(() => sel('[data-audio-add="gen-music-bed-1"]').count().then((n) => n === 1)));
      await page.evaluate(() => { window.__live = new Map(); const mk = URL.createObjectURL.bind(URL); const rv = URL.revokeObjectURL.bind(URL); URL.createObjectURL = (x) => { const u = mk(x); window.__live.set(u, (x && x.type) || '?'); return u; }; URL.revokeObjectURL = (x) => { window.__live.delete(x); return rv(x); }; });
      const liveWav = () => page.evaluate(() => [...window.__live.values()].filter((t) => /audio\/(wav|x-wav)/.test(t)).length);
      const wav0 = await liveWav();
      await sel('[data-audio-play="gen-music-bed-1"]').click(); await page.waitForTimeout(1500); const wavPlaying = await liveWav();
      await sel('[data-audio-play="gen-music-bed-1"]').click(); await page.waitForTimeout(400); const wav1 = await liveWav();
      check('a generated preview holds one object URL while playing and none after it is stopped', wavPlaying - wav0 === 1 && wav1 === wav0, JSON.stringify({ wav0, wavPlaying, wav1 }));
      await sel('[data-audio-add="gen-music-bed-1"]').click();
      check('the generated bed replaces the provider track and needs no credit', await until(() => sel('[data-music-row]').innerText().then((t) => /Rhythmic bed/.test(t))) && (await sel('[data-audio-credits]').count()) === 0);
      d = await draftOf(); note('generated music record', { name: d.edit.audio.music.name, duration: d.edit.audio.music.duration, loop: d.edit.audio.music.loop, license: d.edit.audio.music.license.kind });
      check('the generated bed loops (9.6 s in a 12 s video) and is stored as an original', d.edit.audio.music.loop === true && Math.abs(d.edit.audio.music.duration - 9.6) < 0.05 && d.edit.audio.music.license.kind === 'generated');

      // sound effects at 5.0 s and 7.3 s
      await sel('[data-audio-add="gen-sfx-notification-1"]').click(); await until(() => sel('[data-sfx-row]').count().then((n) => n === 1));
      await sel('[data-audio-add="gen-sfx-impact-1"]').click(); await until(() => sel('[data-sfx-row]').count().then((n) => n === 2));
      for (const [i, v] of [[0, '5'], [1, '7.3']]) { await page.evaluate(({ i, v }) => { const a = [...document.querySelectorAll('[data-sfx-at]')]; a[i].value = v; a[i].dispatchEvent(new Event('change', { bubbles: true })); }, { i, v }); await page.waitForTimeout(500); }
      d = await draftOf(); note('sound effects in the project', d.edit.audio.sfx.map((x) => ({ name: x.name, at: x.at, volume: x.volume, license: x.license.kind })));
      check('two sound effects sit at 5.0 s and 7.3 s with their licence', d.edit.audio.sfx.length === 2 && d.edit.audio.sfx[0].at === 5 && d.edit.audio.sfx[1].at === 7.3);
      await setRange('[data-music-volume]', 0.5); await setRange('[data-music-fadeout]', 1.5); await setRange('[data-music-fadein]', 0);
      d = await draftOf(); note('ducking settings', d.edit.audio.duck);
      check('ducking is on by default for new music (35 % under speech)', d.edit.audio.duck.on === true && d.edit.audio.duck.amount === 0.35);

      // 6. real exports
      const doExport = async (name, { format = 'mp4', waitFor = 8 * 60_000 } = {}) => {
        await tab('export');
        await sel(`[data-export-format="${format}"]`).click(); await sel('[data-export-resolution="720p"]').click(); await sel('[data-export-fps="30"]').click(); await page.waitForTimeout(300);
        await page.evaluate(() => { window.showSaveFilePicker = undefined; });
        await sel('[data-edit-apply]').click(); const t0 = Date.now(); let end = '';
        while (Date.now() - t0 < waitFor) { end = await page.evaluate(() => { const m = /(Edits applied[^\n]*|Stopped[^\n]*|Could not[^\n]*|This browser cannot[^\n]*|The finishing[^\n]*)/.exec(document.body.innerText); return m ? m[1] : ''; }).catch(() => ''); if (end) break; await page.waitForTimeout(500); }
        note(`${name}: apply message`, `${end} (${Math.round((Date.now() - t0) / 1000)} s)`);
        if (!/Edits applied/.test(end)) { check(`${name}: export finished`, false, end); return null; }
        await tab('export');
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), sel('[data-edit-download]').click()]);
        const f = path.join(OUT, `${name}.${/\.webm$/.test(dl.suggestedFilename()) ? 'webm' : 'mp4'}`); await dl.saveAs(f); return f;
      };
      const E1 = await doExport('E1-mp4-voice-music-sfx');
      const pr1 = E1 && probe(E1); note('E1 ffprobe', pr1);
      check('E1 is a playable MP4 (H.264 + AAC, 12 s) that decodes completely', pr1 && pr1.decodeOk && pr1.v.codec === 'h264' && pr1.a.codec === 'aac' && Math.abs(pr1.duration - 12) < 0.3, JSON.stringify(pr1));
      await tab('audio'); await setRange('[data-audio-volume]', 0); await page.waitForTimeout(500);
      const E2 = await doExport('E2-mp4-music-duck-on-voice-muted');
      await tab('audio'); await click('[data-music-duck]'); await page.waitForTimeout(500);
      d = await draftOf(); check('ducking switched off in the project', d.edit.audio.duck.on === false);
      const E3 = await doExport('E3-mp4-music-duck-off-voice-muted');
      await tab('audio'); await click('[data-music-duck]'); await setRange('[data-audio-volume]', 1); await page.waitForTimeout(500);
      const E4 = await doExport('E4-webm-voice-music-sfx', { format: 'webm' });
      const pr4 = E4 && probe(E4); note('E4 ffprobe', pr4);
      check('E4 is a playable WebM with an audio track', pr4 && pr4.decodeOk && pr4.a && /opus|vorbis/.test(pr4.a.codec) && /webm|matroska/.test(pr4.container), JSON.stringify(pr4));
      let E5 = null; let E6 = null;
      if (CORE_DIR) {
        await tab('audio'); await click('[data-audio-louder]'); await page.waitForTimeout(500);
        E5 = await doExport('E5-mp4-louder-finishing-pass');
        const pr5 = E5 && probe(E5); note('E5 ffprobe', pr5);
        check('E5 (loudness through the FFmpeg finishing pass) is a playable MP4 with audio', pr5 && pr5.decodeOk && pr5.a && pr5.v, JSON.stringify(pr5));
        // a freeze frame at 2 s for 1 s: the finishing pass re-arranges the video, so the effects are mixed in AFTER it (deferredMix) on the finished timeline
        await tab('audio'); await click('[data-audio-louder]');
        await page.evaluate(() => { const k = 'outreach-draft-v1'; const dr = JSON.parse(localStorage.getItem(k)); dr.edit.finish = { ...(dr.edit.finish || {}), freeze: { at: 2, hold: 1 } }; localStorage.setItem(k, JSON.stringify(dr)); });
        await page.reload(); await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 }); await openAudio();
        E6 = await doExport('E6-mp4-freeze-frame-effects-after-finish');
        const pr6 = E6 && probe(E6); note('E6 ffprobe', pr6);
        check('E6 (freeze frame, so effects and voiceovers are mixed after the finishing pass) is a playable 13 s MP4', pr6 && pr6.decodeOk && Math.abs(pr6.duration - 13) < 0.4, JSON.stringify(pr6));
      } else note('E5/E6 (FFmpeg finishing pass)', 'skipped: FFMPEG_CORE_DIR not set');

      // 7. save and reopen
      await page.reload(); await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 }); await openAudio();
      check('after reload the music, effects, ducking and licence are still there', (await sel('[data-music-row]').count()) === 1 && (await sel('[data-sfx-row]').count()) === 2 && /Rhythmic bed/.test(await sel('[data-music-row]').innerText()));
      d = await draftOf(); note('edit.audio after reload', { music: d.edit.audio.music.name, sfx: d.edit.audio.sfx.length, duck: d.edit.audio.duck, licence: d.edit.audio.sfx[0].license.kind });

      // 8. analysis of the exported files
      await generate; // (imported above)
      const refOf = (id) => { const g = generate('sfx', id, { seed: 1 }); const f = wavOf(g, path.join(OUT, `ref-${id}.wav`)); return pcm(f); };
      const sfx1 = refOf('notification'); const sfx2 = refOf('impact');
      const X = {}; for (const [k, f] of Object.entries({ E1, E2, E3, E4, E5 })) if (f) X[k] = pcm(f);
      const pos = {};
      for (const k of ['E1', 'E4', 'E5']) if (X[k]) {
        const win = (arr, a, z) => arr.subarray(Math.round(a * R), Math.round(z * R));
        const a = findClip(win(X[k], 4.5, 6.7), sfx1); const b = findClip(win(X[k], 6.8, 9.9), sfx2);
        pos[k] = { notification: { at: Math.round((a.at + 4.5) * 1000) / 1000, corr: Math.round(a.corr * 1000) / 1000 }, impact: { at: Math.round((b.at + 6.8) * 1000) / 1000, corr: Math.round(b.corr * 1000) / 1000 } };
      }
      if (E6) { const x = pcm(E6); const win = (a, z) => x.subarray(Math.round(a * R), Math.round(z * R)); const a = findClip(win(4.5, 6.7), sfx1); const b = findClip(win(6.8, 9.9), sfx2); pos.E6 = { notification: { at: Math.round((a.at + 4.5) * 1000) / 1000, corr: Math.round(a.corr * 1000) / 1000 }, impact: { at: Math.round((b.at + 6.8) * 1000) / 1000, corr: Math.round(b.corr * 1000) / 1000 } }; }
      note('sound effect positions by cross-correlation (planned 5.0 and 7.3 s)', pos);
      for (const k of Object.keys(pos)) check(`${k}: the effects are at 5.0 s and 7.3 s (within 80 ms), correlation above 0.5 (notification) and 0.3 (impact)`, Math.abs(pos[k].notification.at - 5) < 0.08 && Math.abs(pos[k].impact.at - 7.3) < 0.08 && pos[k].notification.corr > 0.5 && pos[k].impact.corr > 0.3, JSON.stringify(pos[k]));
      if (X.E2 && X.E3) {
        const win = { 'speech 1 (0.9-3.1 s)': [0.9, 3.1], 'gap (3.9-4.9 s)': [3.9, 4.9], 'speech 2 (8.3-9.4 s)': [8.3, 9.4] };
        const depth = {}; for (const [k, [a, z]] of Object.entries(win)) depth[k] = Math.round((db(rms(X.E2, a, z)) - db(rms(X.E3, a, z))) * 100) / 100;
        note('ducking depth: music under speech with ducking vs the same music without, dB (35 % = -9.1 dB expected)', depth);
        const s1 = depth['speech 1 (0.9-3.1 s)']; const s2 = depth['speech 2 (8.3-9.4 s)'];
        check('ducking: about -9 dB under speech and about 0 dB in the gap', s1 < -7 && s1 > -11.5 && s2 < -7 && s2 > -11.5 && Math.abs(depth['gap (3.9-4.9 s)']) < 1.5, JSON.stringify(depth));
        const level = (a, z) => Math.round(db(rms(X.E3, a, z)) * 10) / 10;
        note('music level in E3 (dBFS RMS)', { 'first 0.5-1.5': level(0.5, 1.5), 'middle 4-5': level(4, 5), 'after the loop joins 9.8-10.5': level(9.8, 10.5), 'last 11.7-12': level(11.7, 12) });
        check('music is audible, keeps playing after the loop joins at 9.6 s, and fades out by the end', level(4, 5) > -40 && level(9.8, 10.5) > level(4, 5) - 6 && level(11.7, 12) < level(9.8, 10.5) - 12, JSON.stringify({ mid: level(4, 5), after: level(9.8, 10.5), end: level(11.7, 12) }));
        const ncorr = (x, y) => { let xy = 0; let xx = 0; let yy = 0; for (let i = 0; i < x.length; i += 1) { xy += x[i] * y[i]; xx += x[i] * x[i]; yy += y[i] * y[i]; } return xy / Math.sqrt(xx * yy || 1); };
        const seg = (a, z) => X.E3.subarray(Math.round(a * R), Math.round(z * R));
        const repeat = ncorr(seg(0.1, 0.9), seg(9.7, 10.5)); const control = ncorr(seg(0.1, 0.9), seg(5.1, 5.9));
        note('loop repeat correlation (start of the track vs 9.6 s later; unrelated stretch)', { repeat: Math.round(repeat * 1000) / 1000, control: Math.round(control * 1000) / 1000 });
        check('the second tile repeats the start of the track 9.6 s later', repeat > 0.95 && control < repeat - 0.3, JSON.stringify({ repeat, control }));
      }
      if (X.E1) { const speechRef = pcm(recording).subarray(Math.round(0.5 * R), Math.round(2.5 * R)); const sp = findClip(X.E1.subarray(0, Math.round(4 * R)), speechRef); note('speech found in E1', sp); check('E1: the recorded speech is still there at its original time', Math.abs(sp.at - 0.5) < 0.08 && sp.corr > 0.6, JSON.stringify(sp)); }
      if (E5) { const l = lufs(E5); note('E5 integrated loudness (LUFS)', l); check('E5 loudness is near -16 LUFS after the finishing pass', l !== null && l > -19 && l < -13, String(l)); }
      note('requests the harness blocked (Remotion licence telemetry from the existing export code; nothing left the machine)', [...new Set(backend.stats.blocked)]);
      check('no page errors during the whole run', errors.filter((e) => !/sandboxed/.test(e)).length === 0, errors.join('|'));
      check('nothing was requested from freesound.org or any paid audio API, and nothing left the machine', !requested.some((u) => /freesound|elevenlabs|suno|beam/i.test(new URL(u).hostname)) && backend.stats.blocked.filter((b) => !/audio\.standin\.test|unpkg\.com|remotion\.pro/.test(b)).length === 0, JSON.stringify(backend.stats.blocked.slice(0, 5)));
      await page.screenshot({ path: path.join(OUT, 'audio-tab.png') });
    } finally {
      fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results, facts }, null, 1));
      log(`${results.filter((r) => r.ok).length}/${results.length} checks passed; output in ${OUT}`);
      await context.close();
    }
  });
});
