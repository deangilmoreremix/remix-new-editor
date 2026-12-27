/* global window, document, localStorage, indexedDB, navigator, process, fetch, FileReader */
// VO-06 repairs in the REAL Video Outreach studio, in REAL Chromium, with SYNTHETIC media (ffmpeg-made clips, Chromium's fake devices).
// The stand-in backend (backend.js) answers every network call; nothing is paid and nothing leaves localhost.
//   1. real MP4 and WebM export from the Export tab (WebCodecs through the export runner), saved with a download, read back with ffprobe
//   2. Stop during an export, then Retry
//   3. a finished export is not offered for another campaign
//   4. a failed write through the File System Access picker leaves nothing behind and names the original error
//   5. two windows cannot recover the same take; a Screen + Camera take is recovered as the combined recording
import { test, expect, chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeRecording, startSiteRenderer, openStudio, savedDraft, log, HARNESS } from './studio.js';

const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]).toString());
// The export runner is a sandboxed iframe (allow-scripts only); its renderer reads localStorage once and the browser reports that as a page error.
// That code path is not part of this change (no file under src/export-runner or export-runner.html differs from develop), so it is filtered here.
const RUNNER_SANDBOX_NOISE = /Failed to read the 'localStorage' property from 'Window': The document is sandboxed/;
const realErrors = (errors) => errors.filter((e) => !RUNNER_SANDBOX_NOISE.test(e));
const contacts = [{ id: 'c0', firstName: 'Ann', lastName: 'T', email: 'a@co.test', company: 'Co', website: 'https://ok-0.test' }];

test.describe('Video Outreach: VO-06 repairs (synthetic media)', () => {
  test.describe.configure({ mode: 'serial' });
  let tmp; let recording; let renderer; let browser;
  test.beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'outreach-vo06-'));
    recording = makeRecording(tmp);
    renderer = await startSiteRenderer();
    browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  });
  test.afterAll(async () => { await browser?.close(); await renderer?.browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  const open = (baseURL, extra = {}) => openStudio(browser, baseURL, { contacts, recording, sitePage: renderer.page, ...extra });

  async function openExportTab(page) {
    await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
    await page.locator('[data-editor-tool="trim"]').first().click({ timeout: 60_000 });
    await page.locator('[data-tools-tab="export"]').click({ timeout: 60_000 });
  }
  // Waits for the studio's "Edits applied" message; when it does not come, the page's own status text and console errors say why.
  const applied = async (page, timeout = 5 * 60_000) => {
    const seen = [];
    page.on('console', (m) => { if (m.type() === 'error') seen.push(m.text().slice(0, 200)); });
    try { await page.waitForFunction(() => /Edits applied/.test(document.body?.innerText || ''), null, { timeout, polling: 500 }); } catch (e) {
      const status = await page.locator('[data-outreach-busy]').first().innerText().catch(() => '(no status line)');
      throw new Error(`${e.message}\nstatus line: ${status}\nconsole errors: ${seen.slice(0, 8).join(' | ')}`);
    }
  };

  for (const [format, vcodec, acodec] of [['mp4', 'h264', 'aac'], ['webm', /vp[89]|av1/, 'opus']]) {
    test(`a real ${format.toUpperCase()} export is made, downloaded and plays (ffprobe)`, async ({ baseURL }) => {
      const { context, page, errors } = await open(baseURL);
      try {
        await page.evaluate(() => { window.showSaveFilePicker = undefined; }); // a browser without the picker: the normal download
        await openExportTab(page);
        await page.locator(`[data-export-format="${format}"]`).click();
        await page.locator('[data-export-resolution="720p"]').click();
        await page.locator('[data-export-fps="24"]').click();
        await page.locator('[data-edit-apply]').click();
        await applied(page);
        const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-edit-download]').click()]);
        const file = path.join(tmp, `export.${format}`);
        await download.saveAs(file);
        const p = probe(file);
        const v = p.streams.find((s) => s.codec_type === 'video'); const a = p.streams.find((s) => s.codec_type === 'audio');
        log(format, 'download:', download.suggestedFilename(), `${v.codec_name} ${v.width}x${v.height} ${v.r_frame_rate}`, a?.codec_name, `${Number(p.format.duration).toFixed(2)}s`, `${(fs.statSync(file).size / 1e3).toFixed(0)} kB`);
        expect(download.suggestedFilename()).toMatch(new RegExp(`720p-24fps\\.${format}$`));
        expect(String(v.codec_name)).toMatch(vcodec); expect(v.height).toBe(720);
        expect(a?.codec_name).toBe(acodec);
        expect(Number(p.format.duration)).toBeGreaterThan(5); expect(Number(p.format.duration)).toBeLessThan(7.5);
        expect(realErrors(errors)).toEqual([]);
      } finally { await context.close(); }
    });
  }

  test('Stop during an export releases it, and Retry then finishes the export', async ({ baseURL }) => {
    const { context, page, errors } = await open(baseURL);
    try {
      await page.evaluate(() => { window.showSaveFilePicker = undefined; });
      await openExportTab(page);
      await page.locator('[data-export-format="webm"]').click();
      await page.locator('[data-export-resolution="1080p"]').click();
      await page.locator('[data-export-fps="30"]').click();
      await page.locator('[data-edit-apply]').click();
      await page.waitForFunction(() => /Rendering your edits|Applying edits/.test(document.body?.innerText || ''), null, { timeout: 120_000, polling: 200 });
      await page.locator('[data-edit-stop]').click();
      const retry = page.locator('[data-export-retry]');
      await expect(retry).toBeVisible({ timeout: 60_000 });
      log('after Stop:', (await page.locator('[data-outreach-busy]').first().innerText()).replace(/\s+/g, ' ').slice(0, 160));
      await expect(retry).toBeEnabled();
      await retry.click(); // the guard was released: this starts a new job instead of doing nothing
      await applied(page);
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-edit-download]').click()]);
      const file = path.join(tmp, 'retry.webm'); await download.saveAs(file);
      const p = probe(file); log('retry result:', p.streams.map((s) => s.codec_name).join('+'), `${Number(p.format.duration).toFixed(2)}s`);
      expect(Number(p.format.duration)).toBeGreaterThan(5);
      expect(realErrors(errors)).toEqual([]);
    } finally { await context.close(); }
  });

  test('a finished export is not offered for another campaign', async ({ baseURL }) => {
    const other = { name: 'Other campaign', campaign: { id: 'other1', links: [] }, contacts: [], video: { url: 'about:blank', duration: 5, hasAudio: true, type: 'upload' }, edit: {} };
    const { context, page, errors } = await open(baseURL);
    try {
      await page.evaluate((o) => { window.showSaveFilePicker = undefined; localStorage.setItem('outreach-library-v1', JSON.stringify({ other1: { savedAt: Date.now(), draft: o } })); }, other);
      await openExportTab(page);
      await page.locator('[data-export-format="webm"]').click();
      await page.locator('[data-export-resolution="720p"]').click();
      await page.locator('[data-export-fps="24"]').click();
      await page.locator('[data-edit-apply]').click();
      await applied(page);
      await expect(page.locator('[data-edit-download]')).toHaveCount(1);
      // Close the editor, open the other saved campaign from the Videos page, and open its editor (all inside one page session).
      await page.locator('[data-editor-close]').click();
      await page.locator('[data-library-item="other1"] button', { hasText: 'Open' }).first().click({ timeout: 30_000 });
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 30_000 });
      await page.locator('[data-editor-tool="trim"]').first().click({ timeout: 30_000 });
      await expect(page.locator('[data-edit-download]')).toHaveCount(0); // campaign A's video is not offered in campaign B
      expect(realErrors(errors).filter((e) => !/about:blank|play|load/i.test(e))).toEqual([]);
    } finally { await context.close(); }
  });

  test('a failed write through the picker keeps the original error, aborts the file and does not fall back to a second save', async ({ baseURL }) => {
    const { context, page } = await open(baseURL);
    try {
      await page.evaluate(() => {
        window.__picker = { aborted: 0, closed: 0, downloads: 0 };
        window.showSaveFilePicker = async () => ({ createWritable: async () => ({ write: async () => { throw new Error('disk full (simulated)'); }, close: async () => { window.__picker.closed += 1; }, abort: async () => { window.__picker.aborted += 1; } }) });
        document.addEventListener('click', (e) => { if (e.target?.closest?.('a[download]')) window.__picker.downloads += 1; }, true);
      });
      await openExportTab(page);
      await page.locator('[data-export-format="webm"]').click();
      await page.locator('[data-export-resolution="720p"]').click();
      await page.locator('[data-export-fps="24"]').click();
      await page.locator('[data-edit-apply]').click();
      await applied(page);
      await page.locator('[data-edit-download]').click();
      await page.waitForFunction(() => /Could not save the file/.test(document.body?.innerText || ''), null, { timeout: 30_000 });
      expect(await page.evaluate(() => document.body.innerText)).toContain('disk full (simulated)'); // the original error, not a close() error
      expect(await page.evaluate(() => window.__picker)).toEqual({ aborted: 1, closed: 0, downloads: 0 });
    } finally { await context.close(); }
  });

  // ---- recovery -----------------------------------------------------------------------------------------------------------------
  const journals = (page) => page.evaluate(() => new Promise((resolve) => {
    indexedDB.databases().then((list) => {
      if (!list.some((d) => d.name === 'keyval-store')) return resolve(0);
      const open = indexedDB.open('keyval-store');
      open.onsuccess = () => {
        const st = open.result.transaction('keyval').objectStore('keyval'); const keys = st.getAllKeys();
        keys.onsuccess = () => { open.result.close(); resolve(keys.result.filter((k) => String(k).startsWith('smartvideo-rec-journal-v1')).length); };
      };
    });
  }));

  async function seedBoth(page, { camFile, scrFile }) {
    const cam = fs.readFileSync(camFile).toString('base64'); const scr = fs.readFileSync(scrFile).toString('base64');
    await page.evaluate(async ({ cam, scr }) => {
      const { openJournal } = await import('/src/lib/outreach/recordingRecovery.js');
      const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const startedAt = Date.now() - 120_000; const old = () => startedAt + 6000; // long quiet: not "still recording"
      const w = await openJournal({ id: `webcam${startedAt}`, prefix: 'webcam', mimeType: 'video/webm;codecs=vp8,opus', startedAt, now: old });
      const d = await openJournal({ id: `display${startedAt}`, prefix: 'display', mimeType: 'video/webm;codecs=vp8', startedAt, now: old });
      await w.append(new Blob([bytes(cam)], { type: 'video/webm' })); await d.append(new Blob([bytes(scr)], { type: 'video/webm' }));
    }, { cam, scr });
  }

  test('two windows cannot recover the same take, and a Screen + Camera take is recovered as the combined recording', async ({ baseURL }) => {
    const camFile = path.join(tmp, 'cam.webm'); const scrFile = path.join(tmp, 'scr.webm');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=duration=4:size=640x480:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=4', '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libvorbis', '-shortest', camFile]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'smptebars=duration=4:size=1280x720:rate=25', '-c:v', 'libvpx', '-b:v', '400k', scrFile]);
    const { context, page, errors } = await open(baseURL);
    try {
      const before = (await savedDraft(page)).video.url;
      await seedBoth(page, { camFile, scrFile });
      await page.reload();
      await page.waitForFunction(() => window.__harnessReady === true, null, { timeout: 60_000 });
      const offer = page.locator('[data-outreach-recovery]');
      await expect(offer).toBeVisible({ timeout: 90_000 });
      const text = (await offer.innerText()).replace(/\s+/g, ' ');
      log('offer:', text);
      expect(text).toMatch(/Screen \+ camera recording from/);
      // Another window holds the claim on this take: Recover must not run here.
      const startedAt = await page.locator('[data-recovery-take]').first().getAttribute('data-recovery-take');
      const other = await context.newPage();
      await other.goto(`${baseURL}/robots.txt`);
      await other.evaluate((id) => { window.__hold = null; navigator.locks.request(`smartvideo-recover:take${id}`, () => new Promise((r) => { window.__hold = r; })); }, startedAt);
      await expect.poll(() => other.evaluate(() => typeof window.__hold), { timeout: 5000 }).toBe('function');
      await offer.getByRole('button', { name: 'Recover unfinished recording' }).click();
      await page.waitForFunction(() => /Another window is recovering or deleting/.test(document.body?.innerText || ''), null, { timeout: 30_000 });
      expect((await savedDraft(page)).video.url).toBe(before); // nothing was recovered
      expect(await journals(page)).toBeGreaterThan(0); // and nothing was deleted
      // The other window lets go: Recover now works and the take comes back combined.
      await other.evaluate(() => window.__hold());
      await expect(page.locator('[data-outreach-recovery]').getByRole('button', { name: 'Recover unfinished recording' })).toBeEnabled();
      await page.locator('[data-outreach-recovery]').getByRole('button', { name: 'Recover unfinished recording' }).click();
      await expect.poll(async () => (await savedDraft(page))?.video?.url, { timeout: 4 * 60_000, intervals: [1000] }).not.toBe(before);
      const d = await savedDraft(page);
      log('video after recovery:', JSON.stringify(d.video));
      expect(d.video.type).toBe('both'); expect(d.video.hasAudio).toBe(true); // the composed file keeps the camera's sound and says so
      const b64 = await page.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }, d.video.url);
      const out = path.join(tmp, 'recovered-both.mp4'); fs.writeFileSync(out, Buffer.from(b64, 'base64'));
      const p = probe(out); const v = p.streams.find((s) => s.codec_type === 'video');
      log('recovered combined file:', `${v.codec_name} ${v.width}x${v.height}`, `${Number(p.format.duration).toFixed(2)}s`);
      log('recovered audio stream:', p.streams.filter((x) => x.codec_type === 'audio').map((x) => x.codec_name).join(',') || 'none');
      expect(v.width).toBe(1920); expect(v.height).toBe(1080); // the composition (screen + camera window), not the 640x480 camera file
      await expect.poll(() => journals(page), { timeout: 30_000 }).toBe(0);
      expect(realErrors(errors)).toEqual([]);
    } finally { await context.close(); }
  });

  test('the presenter window is remembered per studio and the preview uses the final video proportions', async ({ baseURL }) => {
    const { context, page } = await open(baseURL);
    try {
      await page.evaluate(() => { localStorage.setItem('recorder-presenter', JSON.stringify({ shape: 'rounded', layout: { size: 0.25, left: 0.4, bottom: 0.2 } })); localStorage.setItem('recorder-countdown', '0'); });
      await page.getByRole('button', { name: /Record/ }).first().click({ timeout: 60_000 });
      await page.locator('[data-editor-record="both"]').dispatchEvent('click');
      const win = page.locator('[data-cam-window]');
      await expect(win).toBeVisible({ timeout: 90_000 });
      const style = await win.getAttribute('style');
      log('preview window style:', style.slice(0, 200));
      expect(style).toContain('cqw');
      await page.locator('[data-shape="rect"]').click();
      const saved = await page.evaluate(() => ({ outreach: localStorage.getItem('recorder-presenter:outreach'), shared: localStorage.getItem('recorder-presenter') }));
      expect(JSON.parse(saved.outreach).shape).toBe('rect');
      expect(JSON.parse(saved.shared).shape).toBe('rounded'); // the older shared value is untouched
    } finally { await context.close(); }
  });
});
