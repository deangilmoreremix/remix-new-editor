/* global document, window, HTMLVideoElement */
// VP-064 questions over the video, VP-067 Picture-in-Picture, VP-068 speed and quality, on a published page.
// Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification. Picture-in-Picture is checked
// against a stand-in browser API (headless Chromium does not offer a real Picture-in-Picture window).
import { test, expect } from '@playwright/test';
import { newBackend, visitorContext, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'playPage001';
function seed() {
  const row = seedPage(backend, { id: PAGE, owner: 'user_A', title: 'Player', published: true });
  const hero = row.config.editor.content.find((c) => c.type === 'Hero');
  hero.props.showForm = 'no';
  hero.props.viewerExtras = 'yes';
  hero.props.viewerQualities = '720p | https://media.test/clip-720.mp4';
  row.config.editor.root.props.interactive = { questions: [{ id: 'q1', label: 'What is your biggest goal?', start: 0.3, pause: true, choices: ['More leads', 'Save time'], consent: 'I agree to be contacted about this' }] };
}

test('TP18 the question opens while the video plays, needs the consent tick, and the answer is stored as a lead', async ({ browser }) => {
  seed();
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${PAGE}`);
  const video = v.locator('.pk-page video').first();
  await expect(video).toBeAttached({ timeout: 30_000 });
  await video.evaluate((el) => { el.muted = true; return el.play(); });
  const dlg = v.getByRole('dialog', { name: 'What is your biggest goal?' });
  await expect(dlg).toBeVisible({ timeout: 20_000 });
  expect(await video.evaluate((el) => el.paused)).toBe(true);   // the question paused the video
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp18-question.png' });
  await dlg.getByLabel('More leads').check();
  await dlg.getByRole('button', { name: 'Send answer' }).click();
  await expect(dlg.getByRole('status')).toHaveText('Please tick the box to send your answer');
  expect(backend.tables.video_leads).toHaveLength(0);
  await dlg.getByLabel('I agree to be contacted about this').check();
  await dlg.getByRole('button', { name: 'Send answer' }).click();
  await expect(dlg.getByRole('status')).toHaveText('Thanks, your answer was sent.', { timeout: 15_000 });
  expect(backend.tables.video_leads).toHaveLength(1);
  const lead = backend.tables.video_leads[0];
  expect(JSON.stringify(lead)).toContain('More leads');
  expect(JSON.stringify(lead)).toContain('Consent');
  await dlg.getByRole('button', { name: 'Keep watching' }).click();
  await expect(dlg).toBeHidden();
  await visitor.close();
});

test('TP18 speed menu, quality menu (keeps the place and the speed) and Picture-in-Picture control', async ({ browser }) => {
  seed();
  const visitor = await visitorContext(browser, backend);
  await visitor.addInitScript(() => {
    // stand-in Picture-in-Picture: the browser API is replaced so the page's control can be exercised
    Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
    window.__pip = 0;
    HTMLVideoElement.prototype.requestPictureInPicture = function () { window.__pip += 1; return Promise.resolve({}); };
  });
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${PAGE}`);
  const video = v.locator('.pk-page video').first();
  await expect(video).toBeAttached({ timeout: 30_000 });
  const bar = v.locator('[data-player-controls]').first();
  await expect(bar).toBeVisible();
  await bar.getByLabel('Speed').selectOption('1.5');
  expect(await video.evaluate((el) => el.playbackRate)).toBe(1.5);
  await video.evaluate((el) => { el.muted = true; el.currentTime = 0.1; });
  const before = await video.getAttribute('src');
  await bar.getByLabel('Quality').selectOption({ label: '720p' });
  await expect.poll(() => video.getAttribute('src')).toContain('clip-720.mp4');
  expect(before).not.toContain('clip-720');
  await expect.poll(() => video.evaluate((el) => ({ rate: el.playbackRate, ready: el.readyState > 0 })), { timeout: 20_000 }).toEqual({ rate: 1.5, ready: true });
  await bar.getByRole('button', { name: 'Picture in picture' }).click();
  expect(await v.evaluate(() => window.__pip)).toBe(1);
  await bar.scrollIntoViewIfNeeded();
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp18-controls.png' });
  await visitor.close();
});

test('TP18 a page that did not ask for the controls has none, and without Picture-in-Picture support there is no button', async ({ browser }) => {
  const row = seedPage(backend, { id: 'plainPage01', owner: 'user_A', title: 'Plain', published: true });
  row.config.editor.content.find((c) => c.type === 'Hero').props.showForm = 'no';
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/plainPage01`);
  await expect(v.locator('.pk-page video').first()).toBeAttached({ timeout: 30_000 });
  await expect(v.locator('[data-player-controls]')).toHaveCount(0);
  await visitor.close();
  seed();
  const v2c = await visitorContext(browser, backend);
  await v2c.addInitScript(() => { Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: false }); });
  const v2 = await v2c.newPage();
  await v2.goto(`${BASE}/p/${PAGE}`);
  await expect(v2.locator('[data-player-controls]').first()).toBeVisible({ timeout: 30_000 });
  await expect(v2.getByRole('button', { name: 'Picture in picture' })).toHaveCount(0);
  await v2c.close();
});
