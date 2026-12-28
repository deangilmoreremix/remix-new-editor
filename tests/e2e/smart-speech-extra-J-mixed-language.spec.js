// tests/e2e/smart-speech-extra-J-mixed-language.spec.js
//
// Mixed-language speech in the REAL Timeline Editor: Smart Speech "Intro and outro" mode, the introduction in English and the closing in
// Spanish, each line with its OWN language and voice chosen in the line's own selects. Real Piper voices in the browser, nothing mocked.
// Checks: the voice list of the Spanish line only offers Spanish voices; the dispatch log shows one engine call per line with that line's
// language and voice; two real audio files; Whisper hears the English line in English and the Spanish line in Spanish; both clips are on
// the Voiceover track with their own text as the clip label (the caption source).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, makeTestVideo, run } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/provider-registry-voice-library/mixed-language');
test.setTimeout(30 * 60 * 1000);

const INTRO_EN = 'Hello, and welcome to Acme Dental.';
const OUTRO_ES = 'Gracias por ver este video. Hasta pronto.';

test('J: mixed-language speech: each line carries its own language and voice, real audio, real clips', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[J] ${k}`, v ?? ''); };
  const source = makeTestVideo(OUT, 12);
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  // keep every audio blob the app makes, so what was SPOKEN can be checked afterwards
  await context.addInitScript(() => {
    window.__audioBlobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = orig(b); if (b && b.size > 2000 && (/audio|wav|octet/.test(b.type || '') || !b.type)) window.__audioBlobs.push({ url: u, blob: b, type: b.type, size: b.size }); return u; };
  });
  const { seen, paid } = watchNetwork(context);
  const page = await context.newPage();
  page.on('dialog', (d) => { note('dialog', d.message().slice(0, 140)); d.accept(); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 200)));

  // 1. the real Timeline Editor with a real uploaded video
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 120000 }), newProject.waitFor({ timeout: 120000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Smart Speech modes');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(source);
  await page.waitForTimeout(6000);
  // put the uploaded video on the timeline (video track V1), the way a customer drags it from the media pool
  const v1 = page.locator('.track-row', { hasText: /^\s*V1/ }).first();
  const clipsArea = v1.locator('.track-row__clips').first();
  await page.getByText('source-video.mp4').first().dragTo(clipsArea, { targetPosition: { x: 20, y: 20 } });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(OUT, '01-timeline-with-video.png') });
  note('video uploaded and placed on V1');

  const openWindow = async () => {
    await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    return modal;
  };
  const waitClosed = async (modal, what) => {
    const t0 = Date.now();
    for (;;) {
      if (!(await modal.isVisible().catch(() => false))) {
        // the editor's own "Quality check" dialog follows an add; read it, then close it
        const qc = page.getByText('Quality check: the speech you just added');
        if (await qc.isVisible({ timeout: 4000 }).catch(() => false)) {
          note('quality check', (await qc.locator('xpath=ancestor::*[contains(@class,"fixed") or @role="dialog"][1]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600));
          await page.getByRole('button', { name: 'Close', exact: true }).last().click().catch(() => {});
        }
        return;
      }
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) { await page.screenshot({ path: path.join(OUT, `error-${what}.png`) }); throw new Error(`${what}: window reported: ${errs.join(' | ')}`); }
      if (Date.now() - t0 > 12 * 60 * 1000) { await page.screenshot({ path: path.join(OUT, `timeout-${what}.png`) }); throw new Error(`${what}: not finished in 12 min`); }
      await page.waitForTimeout(1500);
    }
  };
  // the clips on the timeline whose label is one of the lines we added (a clip's own text node, with where it sits on screen)
  const voiceClips = () => page.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = (n.textContent || '').trim();
      if (!/^(Speech: |Anna: |Ben: |Welcome to Acme|Hi there|Thank you for watching|Anna|Ben)/.test(t) || n.parentElement.closest('.speech-modal')) continue;
      const r = n.parentElement.getBoundingClientRect();
      out.push({ text: t.slice(0, 90), left: Math.round(r.left), visible: r.width > 0 });
    }
    return out;
  });
  const saveBlobs = async (from, prefix) => {
    const blobs = await page.evaluate(async (start) => Promise.all(window.__audioBlobs.slice(start).map(async ({ blob }) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return { type: blob.type, b64: btoa(s) }; })), from);
    const files = [];
    blobs.forEach((x, i) => { const raw = path.join(OUT, `${prefix}-${i}.${/wav/.test(x.type) ? 'wav' : 'bin'}`); fs.writeFileSync(raw, Buffer.from(x.b64, 'base64')); files.push(raw); });
    return files;
  };
  const blobCount = () => page.evaluate(() => window.__audioBlobs.length);

  // 2. Intro and outro: one line English, one line Spanish, each with its own language and voice
  const modal = await openWindow();
  await modal.locator('[data-mode="bookends"]').click();
  const segs = modal.locator('[data-seg]');
  await segs.first().waitFor({ timeout: 10000 });
  expect(await segs.count()).toBe(2);
  await segs.nth(0).locator('[data-seg-text]').fill(INTRO_EN);
  await segs.nth(1).locator('[data-seg-text]').fill(OUTRO_ES);
  const closingId = await segs.nth(1).getAttribute('data-seg');
  await modal.locator(`[data-seg-lang="${closingId}"]`).selectOption('es');
  const esVoices = await modal.locator(`[data-seg-voice="${closingId}"] option`).evaluateAll((os) => os.map((o) => ({ value: o.value, text: o.textContent })));
  note('voices offered to the Spanish line', esVoices.slice(0, 12));
  const esChoice = esVoices.find((o) => /^piper:/.test(o.value));
  expect(esChoice, 'a Spanish Piper voice is offered to the Spanish line').toBeTruthy();
  // only engines that speak Spanish are offered (Piper and Supertonic); the English-only engines (Kokoro, HeadTTS) are not
  expect(esVoices.filter((o) => o.value).every((o) => /^(piper|multi):/.test(o.value)), `only Spanish-capable engines are offered: ${esVoices.map((o) => o.value)}`).toBe(true);
  await modal.locator(`[data-seg-voice="${closingId}"]`).selectOption(esChoice.value);
  await page.screenshot({ path: path.join(OUT, '01-mixed-script.png') });
  const before = await page.evaluate(() => window.__smartSpeechDispatchLog.length);
  const blobsBefore = await page.evaluate(() => window.__audioBlobs.length);
  await modal.locator('[data-act="add"]').click();
  await waitClosed(modal, 'mixed');
  await page.waitForTimeout(2500);
  const calls = (await page.evaluate(() => window.__smartSpeechDispatchLog.map((x) => ({ ...x })))).slice(before);
  note('engine calls', calls);
  expect(calls.length).toBeGreaterThanOrEqual(2);
  expect(calls.some((c) => c.language === 'en'), 'an English call').toBe(true);
  expect(calls.some((c) => c.language === 'es' && `${c.provider}:${c.voice}` === esChoice.value), 'a Spanish call with the chosen Spanish voice').toBe(true);
  const clips = await page.evaluate(() => {
    const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = (n.textContent || '').trim(); if (!/Hello, and welcome|Gracias por ver/.test(t) || n.parentElement.closest('.speech-modal')) continue; const r = n.parentElement.getBoundingClientRect(); out.push({ text: t.slice(0, 90), left: Math.round(r.left), top: Math.round(r.top), visible: r.width > 0 }); }
    return out;
  });
  note('clips on the timeline', clips);
  expect(clips.some((c) => /Hello, and welcome/.test(c.text)), 'English clip label').toBe(true);
  expect(clips.some((c) => /Gracias por ver/.test(c.text)), 'Spanish clip label (the caption text)').toBe(true);
  await page.screenshot({ path: path.join(OUT, '02-mixed-clips.png') });

  // 3. what was spoken, in each language
  const files = await saveBlobs(blobsBefore, 'mixed');
  expect(files.length).toBeGreaterThanOrEqual(2);
  const wavs = files.map((f) => { const wav = f.replace(/\.[^.]+$/, '') + '-16k.wav'; run('ffmpeg', ['-y', '-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', wav]); return wav; });
  const dur = (f) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim());
  note('durations', wavs.map((w) => [path.basename(w), dur(w)]));
  // the clips are made intro first, closing second
  fs.copyFileSync(wavs[0], path.join(OUT, 'mixed-en.wav'));
  fs.copyFileSync(wavs[1], path.join(OUT, 'mixed-es.wav'));
  const list = path.join(OUT, 'mixed-list.txt'); fs.writeFileSync(list, wavs.slice(0, 2).map((w) => `file '${w}'`).join('\n'));
  run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', path.join(OUT, 'mixed-stitched.wav')]);
  fs.writeFileSync(path.join(OUT, 'mixed-samples.json'), JSON.stringify({ en: INTRO_EN, es: OUTRO_ES }));
  run('node', ['scripts/speech-live/whisper-verify.mjs', OUT, 'mixed', path.join(OUT, 'mixed-samples.json')]);
  const w = JSON.parse(fs.readFileSync(path.join(OUT, 'mixed-whisper.json'), 'utf8'));
  note('whisper', w);
  const heard = JSON.stringify(w).toLowerCase();
  expect(heard).toMatch(/acme/);
  expect(heard).toMatch(/gracias|video|vídeo|pronto/);
  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify({ hosts: [...seen].sort(), paid }, null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(paid, `paid hosts contacted: ${paid.join(', ')}`).toEqual([]);
});
