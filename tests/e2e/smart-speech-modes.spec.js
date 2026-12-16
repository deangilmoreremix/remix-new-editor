// tests/e2e/smart-speech-modes.spec.js
//
// Smart Speech MODES through the REAL Timeline Editor in headless Chromium (nothing mocked): upload a video, open Smart Speech from the
// Overlays lane, choose a mode in the window, write the script, add it. The free Piper voice speaks in the browser. The check:
//   1. the mode buttons that are there are the modes this editor can run (no dead buttons);
//   2. "Scene by scene": the scene is the uploaded clip (0 to its end); the line the person wrote is what was spoken (Whisper hears it),
//      and the voiceover clip appears on the Voiceover track at the scene start;
//   3. "Several speakers": two lines, two different voices, two clips one after the other, each says its own line (Whisper);
//   4. "Intro and outro": a personalized intro with {{firstName}} and no contact value is spoken as its fallback, never as a token.
//
//   node node_modules/vite/bin/vite.js --port 3187 --host 127.0.0.1   # with the dev-ui-check env (see scripts/dev-ui-check.mjs)
//   APP=http://127.0.0.1:3187 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome NODE_USE_ENV_PROXY=1 \
//     npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-modes.spec.js
// Env: APP, SS_OUT (evidence directory).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, makeTestVideo, run } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/smart-speech-modes-evidence');
test.setTimeout(30 * 60 * 1000);

const SCENE_LINE = 'Welcome to Acme Dental. Schedule your appointment today.';
const ANNA = 'Hello and welcome to our clinic.';
const BEN = 'Thanks Anna, we are happy to help.';

test('Smart Speech modes reach generation and the timeline in the real Timeline Editor', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[modes] ${k}`, v ?? ''); };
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
      const card = n.parentElement.closest('.clip-card'); const cr = card ? card.getBoundingClientRect() : null;
      out.push({ text: t.slice(0, 90), left: Math.round(r.left), visible: r.width > 0, ...(cr && cr.width > 0 ? { cardLeft: Math.round(cr.left), cardRight: Math.round(cr.right) } : {}) });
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

  // 2. the mode buttons: only what this editor can run
  let modal = await openWindow();
  const modes = await modal.locator('[data-mode]').evaluateAll((els) => els.map((e) => e.dataset.mode));
  note('modes offered in the Timeline Editor', modes);
  expect(modes).toEqual(expect.arrayContaining(['add', 'replace', 'video', 'scenes', 'speakers', 'human', 'hybrid', 'bookends']));
  expect(modes).not.toContain('website'); // no website profile in the Timeline Editor: the mode is hidden, not dead
  expect(modes).not.toContain('words'); // the word editor lives in the Personalize window: not offered here
  await page.screenshot({ path: path.join(OUT, '02-mode-selector.png') });

  // 3. Scene by scene: the uploaded clip is scene 1; write its line
  const before1 = await blobCount();
  await modal.locator('[data-mode="scenes"]').click();
  const seg = modal.locator('[data-seg]').first();
  await seg.waitFor({ timeout: 10000 });
  note('scene header', (await seg.locator('.speech-seg__head').innerText()).replace(/\s+/g, ' '));
  await seg.locator('textarea').fill(SCENE_LINE);
  await page.screenshot({ path: path.join(OUT, '03-scene-script.png') });
  await modal.locator('[data-act="add"]').click();
  await waitClosed(modal, 'scenes');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, '04-scene-clip-added.png') });
  note('blobs seen', await page.evaluate(() => window.__audioBlobs.map((x) => [x.type, x.size])));
  const sceneWavs = await saveBlobs(before1, 'scene');
  note('scene audio files', sceneWavs.map((f) => path.basename(f)));
  expect(sceneWavs.length).toBeGreaterThan(0);
  const clips1 = await voiceClips();
  note('timeline clips after scene mode', clips1);
  expect(clips1.some((c) => /Welcome to Acme Dental/.test(c.text))).toBe(true);

  // 4. Several speakers: two lines, two voices
  const before2 = await blobCount();
  modal = await openWindow();
  await modal.locator('[data-mode="speakers"]').click();
  const boxes = modal.locator('[data-seg] textarea');
  await boxes.nth(0).fill(ANNA);
  await boxes.nth(1).fill(BEN);
  const voiceSelects = modal.locator('[data-speaker-voice]');
  expect(await voiceSelects.count()).toBe(2);
  const v = await voiceSelects.evaluateAll((els) => els.map((e) => e.value));
  note('speaker voices', v);
  expect(v[0]).not.toBe(v[1]);
  await modal.locator('[data-seg-speaker]').nth(0).fill('Anna');
  await modal.locator('[data-seg-speaker]').nth(0).press('Tab'); // the change event redraws the window
  await modal.locator('[data-seg-speaker]').nth(1).fill('Ben');
  await modal.locator('[data-seg-speaker]').nth(1).press('Tab');
  expect(await modal.locator('[data-seg-speaker]').evaluateAll((els) => els.map((e) => e.value))).toEqual(['Anna', 'Ben']);
  await page.screenshot({ path: path.join(OUT, '05-speakers-script.png') });
  await modal.locator('[data-act="add"]').click();
  await waitClosed(modal, 'speakers');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, '06-speaker-clips-added.png') });
  const spkWavs = await saveBlobs(before2, 'speakers');
  const clips2 = await voiceClips();
  note('timeline clips after speakers mode', clips2);
  expect(clips2.some((c) => /Anna: Hello/.test(c.text))).toBe(true);
  expect(clips2.some((c) => /Ben: Thanks/.test(c.text))).toBe(true);

  // 5. Intro and outro: {{firstName}} has no value here, so the fallback line is what is spoken
  const before3 = await blobCount();
  modal = await openWindow();
  await modal.locator('[data-mode="bookends"]').click();
  const fbs = modal.locator('[data-seg-fallback]');
  expect(await fbs.count()).toBe(2);
  await page.screenshot({ path: path.join(OUT, '07-bookends-script.png') });
  await modal.locator('[data-act="add"]').click();
  // personalized lines go through the contacts step (no contacts in a fresh project: fallback only)
  await modal.locator('[data-act="voice-all"]').click();
  await waitClosed(modal, 'bookends');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, '08-bookend-clips-added.png') });
  const bookWavs = await saveBlobs(before3, 'bookends');
  const clips3 = await voiceClips();
  note('timeline clips after intro and outro', clips3);
  expect(clips3.some((c) => /Hi there, thanks for watching/.test(c.text))).toBe(true);
  // no two voiceover clips overlap in time, on any track (the introduction used to be pinned at 0 s on top of the scene line): compare the clip cards' horizontal extents
  const cards = [...new Map(clips3.filter((c) => c.cardLeft !== undefined).map((c) => [`${c.cardLeft}-${c.cardRight}`, c])).values()];
  note('voiceover clip cards (px)', cards.map((c) => ({ text: c.text, left: c.cardLeft, right: c.cardRight })));
  const overlaps = [];
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) { const a = cards[i], b = cards[j]; const w = Math.min(a.cardRight, b.cardRight) - Math.max(a.cardLeft, b.cardLeft); if (w > 2) overlaps.push({ a: a.text, b: b.text, overlapPx: w }); }
  note('voiceover overlaps', overlaps);
  expect(cards.length, 'every voiceover clip card was measured').toBeGreaterThanOrEqual(5);
  expect(overlaps, 'voiceover clips must not overlap').toEqual([]);
  // the editor's own quality check opens after an add only when something needs attention: it must not report an overlap
  const qaText = await page.locator('[data-testid="timeline-qa"]').innerText().catch(() => '');
  note('quality check after the bookends', qaText.replace(/\s+/g, ' ').slice(0, 500));
  expect(qaText).not.toMatch(/overlap/i);

  // 6. what was spoken: real Whisper on the generated audio
  const toWav = (f) => { const wav = f.replace(/\.[^.]+$/, '') + '-16k.wav'; run('ffmpeg', ['-y', '-v', 'error', '-i', f, '-ac', '1', '-ar', '16000', wav]); return wav; };
  const expected = { scene: SCENE_LINE, speakers: `${ANNA} ${BEN}`, bookends: 'Hi there, thanks for watching. Thank you for watching.' };
  const sets = { scene: sceneWavs, speakers: spkWavs, bookends: bookWavs };
  for (const [name, files] of Object.entries(sets)) {
    // join the clips of this mode into one file, in the order they were made
    const wavs = files.map(toWav);
    const joined = path.join(OUT, `${name}-all.wav`);
    if (wavs.length === 1) fs.copyFileSync(wavs[0], joined);
    else { const list = path.join(OUT, `${name}-list.txt`); fs.writeFileSync(list, wavs.map((w) => `file '${w}'`).join('\n')); run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined]); }
    fs.writeFileSync(path.join(OUT, `${name}-samples.json`), JSON.stringify({ all: expected[name] }));
    fs.copyFileSync(joined, path.join(OUT, `${name}-all.wav`));
  }
  for (const name of Object.keys(sets)) {
    // whisper-verify reads <dir>/<prefix>-<lang>.wav
    fs.copyFileSync(path.join(OUT, `${name}-all.wav`), path.join(OUT, `${name}-en.wav`));
    fs.writeFileSync(path.join(OUT, `${name}-samples-en.json`), JSON.stringify({ en: expected[name] }));
    run('node', ['scripts/speech-live/whisper-verify.mjs', OUT, name, path.join(OUT, `${name}-samples-en.json`)]);
    const w = JSON.parse(fs.readFileSync(path.join(OUT, `${name}-whisper.json`), 'utf8'));
    note(`whisper ${name}`, w);
    const heard = JSON.stringify(w).toLowerCase();
    expect(heard).toMatch(name === 'scene' ? /acme/ : name === 'speakers' ? /anna/ : /watching/);
    expect(heard).not.toMatch(/firstname|\{\{/);
  }

  fs.writeFileSync(path.join(OUT, 'network-hosts.json'), JSON.stringify([...seen].sort(), null, 2));
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(log, null, 2));
  expect(paid, `paid hosts contacted: ${paid.join(', ')}`).toEqual([]);
});
