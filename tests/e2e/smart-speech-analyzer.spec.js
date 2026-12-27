// tests/e2e/smart-speech-analyzer.spec.js
// The Timeline Editor's video analyzer, in REAL Chromium: upload a real 14 s three-scene video with text on screen, open Smart Speech,
// "From the video" -> "Look at the video to find its scenes" (scene detection of the uploaded clip + the text on screen after the person
// says yes to the 7 MB reader). Before the click the lines come only from the clip and titles (one scene); after it, from the picture.
//
//   DEV_UI_PORT=3203 node scripts/dev-ui-check.mjs &
//   (see smart-speech-alignment.spec.js for the run command; this file is matched by playwright.smart-speech-alignment.config.js)
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { disableTours, watchNetwork, warmDevServer, expectNoPaid } from './smart-speech-helpers.js';

const APP = process.env.APP || 'http://127.0.0.1:3203';
const EV = process.env.SS_EVIDENCE || path.join(process.cwd(), 'docs/evidence/smart-speech/alignment-analyzer-scrapling');
const VIDEO = path.join(process.cwd(), 'docs/evidence/video-analyzer/multi-scene.mp4');
test.setTimeout(30 * 60 * 1000);

test('analyzer: the Timeline Editor reads the uploaded clip (scenes + on-screen text) for From the video / Scene by scene', async ({ browser }) => {
  fs.mkdirSync(EV, { recursive: true });
  const log = [];
  const note = (k, v) => { log.push({ t: new Date().toISOString(), k, v }); console.log(`[an] ${k}`, v === undefined ? '' : (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 400)); };
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await disableTours(context);
  await warmDevServer(context, APP);
  const net = watchNetwork(context);
  const page = await context.newPage();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); note('dialog', d.message().slice(0, 200)); d.accept(); });
  page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 160)));
  const workers = []; page.on('worker', (w) => workers.push(w.url().slice(-60)));
  await page.goto(`${APP}/?dev#/timeline`, { waitUntil: 'domcontentloaded' });
  const skip = page.getByRole('button', { name: 'Skip for now' });
  await skip.waitFor({ timeout: 8000 }).then(() => skip.click()).catch(() => {});
  await page.evaluate(() => document.querySelectorAll('div.fixed.inset-0').forEach((e) => { if (/API keys/.test(e.innerText)) e.remove(); })).catch(() => {});
  const editTab = page.locator('.top-nav__tab', { hasText: /^\s*EDIT\s*$/i });
  const newProject = page.getByRole('button', { name: 'New Project', exact: true });
  await Promise.race([editTab.waitFor({ timeout: 90000 }), newProject.waitFor({ timeout: 90000 })]).catch(() => {});
  if (!(await editTab.isVisible().catch(() => false))) {
    await newProject.click();
    const nameBox = page.getByRole('textbox').first();
    if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) await nameBox.fill('Analyzer test');
    const create = page.getByRole('button', { name: /^(create|start|ok|continue)/i }).first();
    if (await create.isVisible({ timeout: 3000 }).catch(() => false)) await create.click();
  }
  await editTab.click({ timeout: 120000 });
  await page.locator('[data-testid="overlay-lane"]').waitFor({ timeout: 60000 });
  note('editor open');

  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.getByText('Add your video', { exact: true }).first().click();
  await (await chooser).setFiles(VIDEO);
  await page.waitForTimeout(5000);
  const asset = page.getByText('multi-scene.mp4', { exact: false }).first();
  const v1Label = page.getByText('V1', { exact: true }).first();
  const lb = await v1Label.boundingBox(); const ab = await asset.boundingBox();
  if (!lb || !ab) throw new Error('could not find the media pool item or the V1 track to drag between');
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
  await page.mouse.down();
  await page.mouse.move(lb.x + 160, lb.y + lb.height / 2, { steps: 15 });
  await page.mouse.up();
  await page.waitForTimeout(3000);
  note('video on the timeline');

  await page.locator('[data-testid="overlay-lane"] button[aria-label^="Smart Speech"]').click({ timeout: 30000 });
  const modal = page.locator('.speech-modal');
  await modal.waitFor({ timeout: 30000 });
  await modal.locator('[data-mode="video"]').click();
  // before: only the clip (one scene)
  const before = await modal.locator('[data-seg-text]').count();
  note('scenes before analysing (from the clip)', before);
  expect(before).toBe(1);
  await expect(modal.locator('[data-analyze]')).toBeVisible();
  await page.screenshot({ path: path.join(EV, 'timeline-before-analyze.png') });

  // text reader: the person is asked first (7 MB); the page's dialog handler says yes
  await modal.locator('[data-analyze-ocr]').check();
  dialogs.length = 0;
  await modal.locator('[data-act="analyze-scenes"]').click();
  await expect(modal.locator('[data-analyze-status]')).toContainText(/scenes? found/, { timeout: 10 * 60 * 1000 });
  const asked = dialogs.find((m) => /7 MB/.test(m));
  note('consent shown', asked);
  expect(asked, 'asked before the text reader download, with its size').toMatch(/about 7 MB/);
  const status = await modal.locator('[data-analyze-status]').innerText();
  note('status', status);
  const count = await modal.locator('[data-seg-text]').count();
  expect(count, 'three scenes from the picture').toBe(3);
  const lines = await modal.locator('[data-seg-text]').evaluateAll((els) => els.map((e) => e.value));
  const heads = await modal.locator('.speech-seg__head b').allInnerTexts();
  note('scene heads', heads); note('scene lines', lines.map((l) => l.slice(0, 60)));
  await page.screenshot({ path: path.join(EV, 'timeline-after-analyze.png') });
  // scenes cut where the video was cut (6.0 s and 10.0 s after the clip's own start; the sampled frames find a cut within 0.4 s)
  const all = (await modal.innerText()).replace(/\s+/g, ' ');
  const starts = heads.map((h) => Number((h.match(/· ([\d.]+)s/) || [])[1]));
  note('scene starts (timeline seconds)', starts);
  expect(starts[1] - starts[0], 'second scene starts about 6 s into the clip').toBeGreaterThan(5.6); expect(starts[1] - starts[0]).toBeLessThan(6.4);
  expect(starts[2] - starts[0], 'third scene starts about 10 s into the clip').toBeGreaterThan(9.6); expect(starts[2] - starts[0]).toBeLessThan(10.4);
  expect(all, 'on-screen text read from the picture').toMatch(/Grand Opening|acme\.example/i);

  // Scene by scene: the same analysis feeds the per-scene mode, each line placed where its scene starts
  await modal.locator('[data-mode="scenes"]').click();
  const sceneLines = await modal.locator('[data-seg-text]').count();
  note('scene-by-scene lines', sceneLines);
  await page.screenshot({ path: path.join(EV, 'timeline-scene-by-scene.png') });
  const report = { app: 'real Chromium, Timeline Editor (/?dev#/timeline), uploaded multi-scene.mp4 (14 s, cuts at 6.0 s and 10.0 s)', before, after: count, status, heads, lines: lines.map((l) => l.slice(0, 80)), consent: asked, sceneByScene: sceneLines, workers: workers.filter((w) => /structure|ocr|tesseract/i.test(w)), hosts: [...net.seen].sort(), log };
  fs.writeFileSync(path.join(EV, 'timeline-analyzer-run.json'), JSON.stringify(report, null, 2));
  expectNoPaid(net);
});
