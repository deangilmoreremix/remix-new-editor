// tests/e2e/video-analyzer.spec.js
//
// "Analyze video" in a real browser: the Web Worker reads scenes (WebCodecs), Tesseract reads the on-screen text, Whisper transcribes the
// original speech, the analysis is cached in IndexedDB and reused, scenes can be split / merged / described, and a scene's script goes to
// Smart Speech. No mocks. Writes evidence (index JSON, screenshots) to VA_OUT (default docs/evidence/video-analyzer).
//
//   node node_modules/vite/bin/vite.js --config scripts/video-analyzer/harness/vite.config.mjs --port 5471 &
//   scripts/video-analyzer/make-multi-scene.sh docs/evidence/video-analyzer/multi-scene.mp4
//   NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.video-analyzer.config.js
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const APP = process.env.APP || 'http://127.0.0.1:5471';
const OUT = process.env.VA_OUT || path.join(process.cwd(), 'docs/evidence/video-analyzer');
const MULTI = '/@fs' + path.join(process.cwd(), 'docs/evidence/video-analyzer/multi-scene.mp4');
const PRESENTER = '/media/outreach-sample/presenter.mp4';
const PAID = /api\.openai\.com|api\.minimax|minimax\.io|elevenlabs|muapi|\/api\/agent-audio/i;
const url = (src, extra = '') => `${APP}/?src=${encodeURIComponent(src)}&business=Acme+Dental&location=Austin&cta=Book+your+visit&website=acme.example${extra}`;

test.setTimeout(20 * 60 * 1000);

test('Analyze video: worker scenes, cache reuse, OCR + speech after consent, split / merge / describe, send to Smart Speech', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 900, height: 1500 }, acceptDownloads: true });
  const paid = [];
  context.on('request', (r) => { if (PAID.test(r.url())) paid.push(r.url()); });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const workers = [];
  if (process.env.VA_DEBUG) { page.on('console', (m) => console.log('[console]', m.type(), m.text().slice(0, 200))); page.on('dialog', (d) => console.log('[dialog]', d.message().slice(0, 80))); }
  page.on('worker', (w) => workers.push(w.url()));
  const scene = (n) => page.getByTestId('va-scene').nth(n);

  // 1. scenes only: no download, runs in a Web Worker
  await page.goto(url(MULTI), { waitUntil: 'domcontentloaded' });
  await page.getByTestId('va-analyze').click();
  await page.getByTestId('va-result').waitFor({ timeout: 120000 });
  await expect(page.getByTestId('va-scene')).toHaveCount(3);
  await expect(page.getByTestId('va-summary')).toContainText('in a Web Worker');
  expect(workers.some((w) => /structure\.worker/.test(w))).toBe(true);
  await expect(page.getByTestId('va-consent')).toHaveCount(0);
  // thumbnails are real pictures, boundaries are near the true cuts (6.0 s and 10.0 s)
  for (let i = 0; i < 3; i++) {
    const img = scene(i).locator('img');
    await expect(img).toBeVisible();
    expect(await img.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(scene(0)).toContainText('0:00.0–0:06.0');
  await expect(scene(2)).toContainText('0:10.0–0:14.0');
  await expect(scene(1).getByTestId('va-confidence')).toContainText('Cut confidence');
  await expect(scene(1)).toContainText('silent');
  await expect(scene(0).getByTestId('va-recommendation')).toContainText('not transcribed');
  await page.screenshot({ path: path.join(OUT, 'analyzer-scenes.png'), fullPage: true });

  // 2. the same video again (another recipient, the modal reopened): remembered in IndexedDB, nothing is read again
  const before = workers.length;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('va-result').waitFor({ timeout: 60000 });
  await expect(page.getByTestId('va-summary')).toContainText('reused from this browser');
  await expect(page.getByTestId('va-scene')).toHaveCount(3);
  expect(workers.length).toBe(before); // no analysis worker was started by the reload

  // 3. optional readers ask first, with sizes; then run for real
  await page.getByTestId('va-ocr').check();
  await page.getByTestId('va-speech').check();
  await page.getByTestId('va-analyze').click();
  const consent = page.getByTestId('va-consent');
  await consent.waitFor();
  await expect(consent).toContainText(/Text reader.*7 MB/);
  await expect(consent).toContainText(/Whisper.*MB/);
  await page.getByTestId('va-consent-yes').click();
  await expect(page.getByTestId('va-progress')).toBeVisible();
  await expect(page.getByTestId('va-progress')).toHaveCount(0, { timeout: 15 * 60 * 1000 });
  await expect(page.getByTestId('va-error')).toHaveCount(0);
  await expect(scene(2)).toContainText(/Grand Opening/i);
  await expect(scene(2)).toContainText(/acme\.example/i);
  // "Sale" reads as a promotion, so that line is held back until the person adds it; the web address is added
  await expect(scene(2).getByTestId('va-add-held')).toContainText(/Grand Opening Sale/i);
  await expect(scene(0)).toContainText('Says:');
  await expect(page.getByTestId('va-segments')).toBeVisible();
  await expect(scene(2).getByTestId('va-script')).toHaveValue(/acme\.example/i);
  await expect(scene(2).getByTestId('va-script')).not.toHaveValue(/Grand Opening/i);
  await scene(2).getByTestId('va-add-held').click();
  await expect(scene(2).getByTestId('va-script')).toHaveValue(/Grand Opening Sale/i);
  await page.screenshot({ path: path.join(OUT, 'analyzer-ocr-speech.png'), fullPage: true });

  // 4. manual correction
  await scene(1).getByTestId('va-split-at').fill('8');
  await scene(1).getByTestId('va-split').click();
  await expect(page.getByTestId('va-scene')).toHaveCount(4);
  await expect(scene(1)).toContainText('edited by you');
  await expect(scene(2).locator('img')).toBeVisible(); // the new scene got its own picture
  await scene(2).getByTestId('va-merge').click();
  await expect(page.getByTestId('va-scene')).toHaveCount(3);
  await scene(1).getByTestId('va-describe-input').fill('A colourful test pattern');
  await scene(1).getByTestId('va-describe-save').click();
  await expect(scene(1)).toContainText('Your description: A colourful test pattern');
  await expect(scene(1).getByTestId('va-basis')).toContainText('Your own description');

  // 5. a scene's line goes to Smart Speech exactly as edited
  const box = scene(2).getByTestId('va-script');
  await box.fill('Grand Opening Sale, come and see us.');
  await scene(2).getByTestId('va-speak').click();
  expect(await page.evaluate(() => window.__spoken.at(-1))).toBe('Grand Opening Sale, come and see us.');
  await expect(page.getByTestId('va-speak-status')).toBeVisible();

  // 6. evidence: the index, as downloaded by the real button
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('va-download').click()]);
  await dl.saveAs(path.join(OUT, 'multi-scene.index.json'));
  const index = JSON.parse(fs.readFileSync(path.join(OUT, 'multi-scene.index.json'), 'utf8'));
  expect(index.sources).toEqual(expect.arrayContaining(['shot-detection', 'ocr', 'speech-recognition']));
  expect(index.scenes).toHaveLength(3);

  // 7. forget removes it
  await page.getByTestId('va-forget').click();
  await expect(page.getByTestId('va-result')).toHaveCount(0);
  expect(paid).toEqual([]);
  expect(errors).toEqual([]);
});

test('Analyze video: the real presenter clip (one scene, real speech), written to the index', async ({ browser }) => {
  fs.mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 900, height: 1300 }, acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(url(PRESENTER), { waitUntil: 'domcontentloaded' });
  await page.getByTestId('va-speech').check();
  await page.getByTestId('va-analyze').click();
  await page.getByTestId('va-consent').waitFor();
  await page.getByTestId('va-consent-yes').click();
  await page.getByTestId('va-result').waitFor({ timeout: 120000 });
  await expect(page.getByTestId('va-progress')).toHaveCount(0, { timeout: 15 * 60 * 1000 });
  await expect(page.getByTestId('va-error')).toHaveCount(0);
  await expect(page.getByTestId('va-scene')).toHaveCount(1);
  await expect(page.getByTestId('va-scene').first()).toContainText('Says:');
  await expect(page.getByTestId('va-scene').first().getByTestId('va-recommendation')).toContainText('Keep the original');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('va-download').click()]);
  await dl.saveAs(path.join(OUT, 'presenter.index.json'));
  await page.screenshot({ path: path.join(OUT, 'analyzer-presenter.png'), fullPage: true });
  const index = JSON.parse(fs.readFileSync(path.join(OUT, 'presenter.index.json'), 'utf8'));
  expect(index.scenes[0].speech.text.length).toBeGreaterThan(20);
});

test('Analyze video: a structured template uses its own scenes, no frames, no download', async ({ page }) => {
  await page.goto(url(PRESENTER, '&template=1'), { waitUntil: 'domcontentloaded' });
  await page.getByTestId('va-analyze').click();
  await expect(page.getByTestId('va-scene')).toHaveCount(2);
  await expect(page.getByTestId('va-summary')).toContainText('2 scenes');
  await expect(page.getByTestId('va-result')).toContainText('template-metadata');
  await expect(page.getByTestId('va-consent')).toHaveCount(0);
  await expect(page.getByTestId('va-split')).toHaveCount(0); // nothing to split by pixels
});

test('Analyze video: the real Personalization Modal shows the panel and sends a scene line to Smart Speech', async ({ browser }) => {
  test.skip(!process.env.APP_MODAL, 'set APP_MODAL=http://127.0.0.1:3100 (node scripts/dev-ui-check.mjs) to drive the real modal');
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await context.addInitScript(() => {
    const v = JSON.stringify({ __disabled__: { version: 1, seenAt: new Date().toISOString() } });
    for (const u of ['guest', 'dev']) localStorage.setItem('smartvideo-tours-v1:' + u, v);
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.driver-overlay,.driver-popover{display:none!important}'; document.head.appendChild(s); });
  });
  const page = await context.newPage();
  const root = page.locator('#remix-personalization-root');
  await page.goto(`${process.env.APP_MODAL}/?dev#/image`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.btn-personalize', { timeout: 180000 });
  await page.locator('.btn-personalize').first().click();
  await page.getByText('STEP 1', { exact: false }).first().waitFor({ timeout: 180000 });
  const panel = root.getByTestId('video-analyzer');
  await panel.waitFor({ timeout: 120000 });
  await panel.getByTestId('va-analyze').click();
  await panel.getByTestId('va-result').waitFor({ timeout: 180000 });
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, 'analyzer-in-modal.png') });
  const script = panel.getByTestId('va-script').first();
  await script.fill('Hello from scene one.');
  await panel.getByTestId('va-speak').first().click();
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await expect(modal.locator('[data-k="text"]')).toHaveValue('Hello from scene one.');
  await page.screenshot({ path: path.join(OUT, 'analyzer-smart-speech.png') });
});
