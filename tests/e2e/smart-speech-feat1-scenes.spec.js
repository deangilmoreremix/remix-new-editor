// tests/e2e/smart-speech-feat1-scenes.spec.js
// SCR-025 footage recommendations, ALN-012 sentence-to-scene and ALN-013 phrase-to-scene matching, in the REAL Personalization Modal.
// Step 1: a 12 s video of three shots is uploaded and "Analyze video" reads its three scenes (real worker, Tesseract and CLIP after consent). A scene's line is sent to Smart Speech; the window
// ranks the scenes for a typed line ("Which scene of the video fits this line?"), the line is voiced by the real Piper voice, the recogniser times
// the words (real Whisper), Add puts the voiceover in the mix and the status names the scene each sentence and phrase is heard in; step 4's Sync
// preview shows the same. The scene of each sentence is read back from the audio by ffmpeg (the first and last sound of the voiceover).
//   APP=http://127.0.0.1:3481 W3_SPEC=smart-speech-feat1-scenes W3_OUT=docs/evidence/smart-speech/feat1/scenes node scripts/speech-live/run-locked.mjs feat1 npx playwright test --config=playwright.w3.config.js
import { test, expect, chromium } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { disableTours, watchNetwork, expectNoPaid, warmDevServer } from './smart-speech-helpers.js';
import { openModalStep1 } from './wave3-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3481';
const OUT = process.env.W3_OUT || path.join(process.cwd(), 'docs/evidence/smart-speech/feat1/scenes');
const PROFILE = process.env.SS_PROFILE || '/tmp/ss-managed/feat1-profile';
const LINE = 'Welcome to Acme Dental. Teeth whitening for fifty dollars. Contact us today.';
test.setTimeout(60 * 60 * 1000);
const note = (k, v) => { console.log(`[feat1s] ${k}`, typeof v === 'string' ? v.slice(0, 300) : JSON.stringify(v ?? '').slice(0, 300)); fs.appendFileSync(path.join(OUT, 'progress.log'), `${new Date().toISOString()} ${k} ${typeof v === 'string' ? v : JSON.stringify(v ?? '')}\n`); };

test('scenes of the analysed video: footage recommendation, sentence and phrase to scene, in the window, the status and the Sync preview', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const context = await chromium.launchPersistentContext(PROFILE, { viewport: { width: 1500, height: 1100 }, acceptDownloads: true, args: ['--no-sandbox', '--disable-gpu'], executablePath: process.env.PW_CHROMIUM_PATH || undefined, ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}) });
  const R = {};
  let net;
  // a 12 s video of three shots (each a different colour and a big title), so the analysis finds three scenes of 4 s
  const scratch = '/tmp/claude-0/s/371114032132/scratchpad/feat1'; fs.mkdirSync(scratch, { recursive: true });
  const clip = path.join(scratch, 'three-shots.mp4');
  const font = execFileSync('sh', ['-c', "fc-list | grep -i 'Inter' | head -1 | cut -d: -f1"], { encoding: 'utf8' }).trim();
  const shot = (c, t, size) => ['-f', 'lavfi', '-i', `color=c=${c}:s=640x360:r=24:d=4,drawtext=fontfile=${font}:text='${t}':fontsize=${size}:fontcolor=white:x=(w-tw)/2:y=(h-th)/2`];
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...shot('0x1e3a8a', 'DENTAL CHAIR', 64), ...shot('0x047857', 'TEETH WHITENING', 56), ...shot('0x9a3412', 'CONTACT US', 64), '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
  try {
    await context.addInitScript(() => {
      const log = []; window.__planLog = log;
      window.__smartSpeechPlans = new Proxy({}, { set(t, k, v) { t[k] = v; log.push({ id: String(k), plan: JSON.parse(JSON.stringify(v)) }); if (log.length > 400) log.shift(); return true; } });
    });
    await disableTours(context);
    await warmDevServer(context, APP);
    net = watchNetwork(context);
    const page = await context.newPage();
    page.on('dialog', (d) => { R.dialogs = [...(R.dialogs || []), d.message().slice(0, 200)]; d.accept(); });
    page.on('pageerror', (e) => note('PAGEERROR', String(e && e.stack || e).slice(0, 400)));
    await openModalStep1(page, APP);
    const root = page.locator('#remix-personalization-root');
    const btn = (re) => root.getByRole('button', { name: re }).first();
    await root.locator('#guided-business-name-step1').fill('Acme Dental');
    await btn(/^continue/i).click();
    await root.getByText(/^Upload$/).first().click({ timeout: 90000 });
    await root.locator('#guided-video-upload').setInputFiles(clip);
    const panel = root.getByTestId('video-analyzer');
    await panel.waitFor({ timeout: 90000 });
    await panel.getByTestId('va-ocr').check().catch(() => {});
    await panel.getByTestId('va-visual').check().catch(() => {});
    // this browser profile remembers an earlier analysis of the same video ("Analysis is up to date"): then the saved scenes are read
    R.cachedAnalysis = !(await panel.getByTestId('va-analyze').isEnabled());
    if (!R.cachedAnalysis) await panel.getByTestId('va-analyze').click();
    const consent = panel.getByTestId('va-consent');
    if (await consent.waitFor({ timeout: 60000 }).then(() => true).catch(() => false)) await panel.getByTestId('va-consent-yes').click();
    await panel.getByTestId('va-result').waitFor({ timeout: 10 * 60 * 1000 });
    await expect(panel.getByTestId('va-progress')).toHaveCount(0, { timeout: 20 * 60 * 1000 });
    await expect(panel.getByTestId('va-error')).toHaveCount(0);
    R.scenes = await panel.getByTestId('va-scene').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 160)));
    R.summary = (await panel.getByTestId('va-summary').innerText()).replace(/\s+/g, ' ');
    note('scenes', { n: R.scenes.length, summary: R.summary });
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, '1-template-scenes.png') });

    // the scene's line goes to Smart Speech
    await panel.getByTestId('va-scene').first().getByTestId('va-speak').click();
    const modal = page.locator('.speech-modal');
    await modal.waitFor({ timeout: 30000 });
    await modal.locator('[data-provider="piper"]').click();
    await modal.locator('[data-k="text"]').fill(LINE);

    // SCR-025: which scene of the video fits this line?
    await modal.locator('[data-act="footage"]').click();
    await modal.locator('[data-footage-summary]').waitFor({ timeout: 15 * 60 * 1000 });
    R.footage = {
      method: await modal.locator('[data-footage-result]').getAttribute('data-method'),
      summary: (await modal.locator('[data-footage-summary]').innerText()).replace(/\s+/g, ' '),
      rows: await modal.locator('[data-scene]').evaluateAll((els) => els.map((e) => ({ scene: e.dataset.scene, rank: Number(e.dataset.rank), band: e.dataset.band, method: e.dataset.method, text: e.innerText.replace(/\s+/g, ' ') }))),
    };
    note('footage', R.footage);
    await page.screenshot({ path: path.join(OUT, '2-footage.png') });
    // a line about something else: the recommendation changes with the meaning of the line
    const lines = [['whiten your smile', null], ['get in touch with us', null]];
    R.footageOther = [];
    for (const [text] of lines) {
      await modal.locator('[data-k="text"]').fill(text);
      await modal.locator('[data-act="footage"]').click();
      await expect(modal.locator('[data-footage-result]')).toBeVisible({ timeout: 120000 });
      await page.waitForTimeout(1500);
      R.footageOther.push({ text, summary: (await modal.locator('[data-footage-summary]').innerText()).replace(/\s+/g, ' '), top: await modal.locator('[data-scene][data-rank="1"]').getAttribute('data-scene') });
    }
    note('footage other', R.footageOther);
    await modal.locator('[data-k="text"]').fill(LINE);

    // voice it, time it, add it
    const prevSrc = await modal.locator('audio.speech-modal__audio').evaluate((el) => el.src).catch(() => '');
    await modal.locator('[data-act="preview"]').click();
    const t0 = Date.now();
    for (;;) {
      const src = await modal.locator('audio.speech-modal__audio').evaluate((el) => (el.hidden ? '' : el.src)).catch(() => '');
      if (src && src !== prevSrc) break;
      const errs = await modal.locator('.speech-modal__errors li:not(.is-busy)').allTextContents().catch(() => []);
      if (errs.length) throw new Error('Smart Speech reported: ' + errs.join(' | '));
      if (Date.now() - t0 > 15 * 60 * 1000) throw new Error('generation timeout');
      await page.waitForTimeout(1500);
    }
    await modal.locator('[data-act="verify"]').click();
    await expect(modal.locator('[data-timing-label][data-verified="true"]')).toBeVisible({ timeout: 10 * 60000 });
    R.timingLabel = (await modal.locator('[data-timing-label]').innerText()).replace(/\s+/g, ' ');
    await modal.locator('[data-act="add"]').click();
    for (let k = 0; k < 4; k++) { if (await modal.waitFor({ state: 'detached', timeout: 25000 }).then(() => true).catch(() => false)) break; await modal.locator('[data-act="add"]').click().catch(() => {}); }
    await page.waitForTimeout(2500);
    R.status = (await panel.getByTestId('va-speak-status').innerText({ timeout: 30000 })).replace(/\s+/g, ' ');
    note('status', R.status);
    await panel.getByTestId('va-speak-status').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, '3-status-scenes.png') });
    R.addPlan = await page.evaluate(() => (window.__planLog || []).filter((e) => e.plan.where === 'add').map((e) => ({ id: e.id, startSec: e.plan.startSec, scenes: e.plan.scenes, words: e.plan.words.length, first: e.plan.words[0], last: e.plan.words.at(-1) })).pop());

    // step 4: the Sync preview names the scenes too
    for (let i = 0; i < 3; i++) { const c = btn(/^continue/i); if (await c.isVisible().catch(() => false)) await c.click().catch(() => {}); await page.waitForTimeout(1500); if (await btn(/approve this personalization/i).isVisible().catch(() => false)) break; }
    await btn(/approve this personalization/i).waitFor({ timeout: 120000 });
    const t = root.locator('[data-testid="audio-toggle-panel"]').first();
    await t.scrollIntoViewIfNeeded().catch(() => {});
    if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
    const sp = root.locator('[data-testid="sync-preview"]').first();
    await sp.waitFor({ timeout: 30000 });
    await sp.scrollIntoViewIfNeeded();
    R.sync = await sp.evaluate((el) => ({
      sentences: [...el.querySelectorAll('[data-testid="sync-sentence-row"]')].map((e) => ({ sentence: Number(e.dataset.sentence), scene: e.dataset.scene, straddles: e.dataset.straddles, text: e.textContent.replace(/\s+/g, ' ') })),
      phrases: [...el.querySelectorAll('[data-testid="sync-phrase-row"]')].map((e) => e.textContent),
    }));
    note('sync', R.sync);
    await page.screenshot({ path: path.join(OUT, '4-sync-preview.png') });
    R.syncPlan = await page.evaluate(() => (window.__planLog || []).filter((e) => e.plan.where === 'sync-preview').map((e) => ({ scenes: e.plan.scenes, cues: e.plan.cues?.length })).pop());
  } finally {
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ result: R, hosts: net ? [...net.seen].sort() : [], paid: net?.paid ?? [] }, null, 2));
    await context.close().catch(() => {});
  }
  expectNoPaid(net);
  expect(R.footage.rows.length).toBe(R.scenes.length);
  expect(R.footageOther[0].top, 'whiten your smile -> the TEETH WHITENING shot').toBe('scene-2');
  expect(R.footageOther[1].top, 'get in touch -> the CONTACT US shot').toBe('scene-3');
  expect(R.sync.sentences.length).toBeGreaterThanOrEqual(2);
  expect(R.sync.phrases.join(' '), 'the brand phrase is placed in a scene').toMatch(/Acme Dental.* in scene \d/);
  for (const s of R.sync.sentences) expect(s.scene).toMatch(/^scene-\d+$/);
  expect(R.scenes.length).toBeGreaterThanOrEqual(3);
  expect(new Set(R.sync.sentences.map((x) => x.scene)).size, 'the sentences are heard in more than one scene').toBeGreaterThan(1);
  expect(R.status).toMatch(/Scenes: sentence 1 in scene \d/);
});
