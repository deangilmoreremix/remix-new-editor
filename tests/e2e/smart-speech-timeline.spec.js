// tests/e2e/smart-speech-timeline.spec.js
//
// Smart Speech through the REAL Timeline Editor: upload a video → lane "Smart Speech" button → real local voice → add →
// EXPORT tab → Render → the finished file → ffprobe → ffmpeg audio → Whisper. Nothing is mocked; any paid inference host
// seen on the network fails the test.
//
//   node scripts/dev-ui-check.mjs &            # serves the app on 127.0.0.1:3100 (no sign-in)
//   NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.smart-speech.config.js tests/e2e/smart-speech-timeline.spec.js
// Env: APP, SPEECH_PROVIDER (piper default), SPEECH_LINE, SS_OUT, SS_RENDER_MIN (render wait, default 20).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, makeTestVideo, verifyMp4, warmDevServer } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3100';
const PROVIDER = process.env.SPEECH_PROVIDER || 'piper';
const LINE = process.env.SPEECH_LINE || 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.';
const OUT = process.env.SS_OUT || path.join(process.cwd(), 'test-results/smart-speech-timeline-evidence');
const RENDER_MIN = Number(process.env.SS_RENDER_MIN || 20);
const GEN_MIN = Number(process.env.SS_GEN_MIN || 15);

test.setTimeout(40 * 60 * 1000);

test(`Smart Speech (${PROVIDER}) in the real Timeline Editor exports an MP4 whose audio says the line`, async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[tl] ${k}`, v ?? ''); };
  const source = makeTestVideo(OUT);
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  // Diagnostics only: keep what the sandboxed export runner posts back (type and progress) so a stall can be read, not guessed.
  await context.addInitScript(() => { window.__runnerMsgs = []; window.addEventListener('message', (e) => { const d = e.data; if (d && typeof d === 'object' && d.type && window.__runnerMsgs.length < 400) window.__runnerMsgs.push({ t: Date.now(), type: String(d.type), progress: d.progress, message: d.message ? String(d.message).slice(0, 160) : undefined }); }); });
  const { seen, paid } = watchNetwork(context);
  const page = await context.newPage();
  page.on('dialog', (d) => { note('dialog', d.message().slice(0, 140)); d.accept(); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && (!/Content Security Policy|ERR_ABORTED|Failed to load resource/.test(m.text()) || /script-src|worker-src|unsafe-eval|blob:/.test(m.text()))) note('console.error', m.text().slice(0, 200)); });

  // 1. the real Timeline Editor, an empty project
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
  // The editor opens on the Project Manager when there is no project yet: start one, the way a customer does.
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Smart Speech test');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await page.screenshot({ path: path.join(OUT, 'tl-after-new-project.png') });
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  note('editor open');

  // 2. upload the video the way a customer does (the "Add your video" card's file chooser)
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(source);
  await page.waitForFunction(() => /1 clip|clips/.test(document.body.innerText) && !/0 clips/.test((document.querySelector('.media-pool, [class*="media"]')?.innerText) || ''), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(OUT, 'tl-after-upload.png') });
  note('video uploaded');

  // The upload lands in the media pool. Drag it onto the V1 track, the way a customer builds the sequence, so the export has the video.
  const asset = page.getByText('source-video.mp4', { exact: false }).first();
  const v1Label = page.getByText('V1', { exact: true }).first();
  const lb = await v1Label.boundingBox();
  const ab = await asset.boundingBox();
  if (!lb || !ab) throw new Error('could not find the media pool item or the V1 track to drag between');
  // drop at the start of the V1 lane (the lane begins right of the track buttons, at the 0:00 mark), so the video starts at 0
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
  await page.mouse.down();
  await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 });
  await page.mouse.up();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(OUT, 'tl-after-drag.png') });
  const clipsNow = await page.evaluate(() => (document.body.innerText.match(/(\d+) clips?/g) || []).join(' | ')).catch(() => '');
  note('timeline after drag', clipsNow);

  // 3. Smart Speech from the Overlays lane
  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  note('smart speech open');
  await modal.locator(`[data-provider="${PROVIDER}"]`).click();
  await modal.locator('[data-k="text"]').fill(LINE);
  const t0 = Date.now();
  await modal.locator('[data-act="preview"]').click();
  const deadline = Date.now() + GEN_MIN * 60 * 1000;
  for (;;) {
    if (await modal.locator('audio.speech-modal__audio').evaluate((el) => !el.hidden && !!el.src).catch(() => false)) break;
    const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
    if (errs.length) { await page.screenshot({ path: path.join(OUT, 'tl-speech-error.png') }); throw new Error('Smart Speech reported: ' + errs.join(' | ')); }
    if (Date.now() > deadline) { await page.screenshot({ path: path.join(OUT, 'tl-speech-timeout.png') });
      const dump = await page.evaluate(() => { const m = document.querySelector('.speech-modal'); return m ? { present: true, text: m.innerText.replace(/\s+/g, ' ').slice(0, 600), audio: !!m.querySelector('audio.speech-modal__audio'), audioHidden: m.querySelector('audio.speech-modal__audio')?.hidden } : { present: false }; }).catch((e) => ({ err: String(e) }));
      note('modal at timeout', dump);
      throw new Error(`generation did not finish in ${GEN_MIN} min`); }
    await page.waitForTimeout(2000);
  }
  note('generated', { provider: PROVIDER, seconds: (Date.now() - t0) / 1000 });
  await modal.locator('[data-act="add"]').click();
  await modal.waitFor({ state: 'detached', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'tl-after-add.png') });
  note('added to the timeline');

  // The timeline quality check may open after a Smart Speech line is added; record what it says, then close it.
  const qa = page.locator('[role="dialog"]').filter({ hasText: /quality|check/i }).first();
  if (await qa.isVisible().catch(() => false)) { note('timeline quality check', (await qa.innerText()).replace(/\s+/g, ' ').slice(0, 300)); await page.keyboard.press('Escape'); }

  // 4. EXPORT tab → Render → wait for the finished file (screenshot-first on any surprise)
  await page.locator('.top-nav__tab', { hasText: /^\s*EXPORT\s*$/i }).click();
  const render = page.locator('.export-settings__render-btn');
  await render.waitFor({ timeout: 30000 });
  await expect(render, `Render is enabled (blocked reason: ${await page.locator('[data-testid="export-blocked-hint"]').innerText().catch(() => 'none')})`).toBeEnabled({ timeout: 30000 });
  if (process.env.SS_DRAFT) await page.getByRole('button', { name: /Draft/ }).click();
  await page.screenshot({ path: path.join(OUT, 'tl-export-tab.png') });
  await render.click();
  note('render started');
  const open = page.locator('.render-progress__download-btn');
  const t1 = Date.now();
  let lastSig = ''; let lastChange = Date.now(); let stallDumped = false;
  for (;;) {
    const sig = JSON.stringify(await page.evaluate(() => (window.__runnerMsgs || []).slice(-1)).catch(() => []));
    if (sig !== lastSig) { lastSig = sig; lastChange = Date.now(); }
    if (!stallDumped && Date.now() - lastChange > 90000) {
      stallDumped = true;
      await page.screenshot({ path: path.join(OUT, 'tl-render-stall.png') });
      note('runner messages at stall', await page.evaluate(() => (window.__runnerMsgs || []).slice(-8)).catch(() => []));
    }
    if (await open.isVisible().catch(() => false)) break;
    const failed = await page.locator('.render-progress').innerText().catch(() => '');
    if (/failed|error/i.test(failed)) { await page.screenshot({ path: path.join(OUT, 'tl-render-failed.png') }); throw new Error('render failed: ' + failed.replace(/\s+/g, ' ').slice(0, 300)); }
    if (Date.now() - t1 > RENDER_MIN * 60 * 1000) { await page.screenshot({ path: path.join(OUT, 'tl-render-timeout.png') }); throw new Error('render did not finish: ' + failed.replace(/\s+/g, ' ').slice(0, 200)); }
    if (Math.floor((Date.now() - t1) / 30000) !== Math.floor((Date.now() - t1 - 2000) / 30000)) note('rendering', failed.replace(/\s+/g, ' ').slice(0, 100));
    await page.waitForTimeout(2000);
  }
  note('render complete', { seconds: (Date.now() - t1) / 1000 });

  // 5. "Open Export" opens the finished file in a new tab; read its bytes and save them
  const popupPromise = context.waitForEvent('page', { timeout: 20000 });
  await open.click();
  const popup = await popupPromise;
  const url = popup.url();
  note('export url', url.slice(0, 60));
  const file = path.join(OUT, 'tl-smart-speech.mp4');
  const b64 = await page.evaluate(async (u) => { const r = await fetch(u); const blob = await r.blob(); return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); }, url);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  note('downloaded', fs.statSync(file).size);

  // 6. inspect the real file, then the free-path check
  const res = verifyMp4(file, OUT, LINE, 'tl', note);
  expect(Number(res.probe.format.duration), 'the export contains the uploaded 12 s video, not only the narration').toBeGreaterThan(10);
  fs.writeFileSync(path.join(OUT, 'tl-network-hosts.json'), JSON.stringify([...seen].sort(), null, 2));
  fs.writeFileSync(path.join(OUT, 'tl-run-log.json'), JSON.stringify(log, null, 2));
  expect(paid, `paid hosts contacted: ${paid.join(', ')}`).toEqual([]);
});
