import { test, expect } from '@playwright/test';
import { collectErrors, openHarness } from './helpers.js';

// The Remotion personalization player (live composition preview) with real PersonalizationComposition, playing real
// footage: frame stepping, Loop Section (Remotion's own inFrame/outFrame), shortcuts, hover frame preview, media keys.

let errors;
test.beforeEach(async ({ page }) => {
  errors = collectErrors(page);
  await openHarness(page);
  await page.evaluate(() => window.h.mountPlayer());
  await page.waitForSelector('[aria-label="Seek preview"]', { timeout: 60_000 });
});
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

const label = (page) => page.getByTestId('preview-frame-label');
const frameNo = async (page) => Number(/Frame (\d+) of/.exec(await label(page).textContent())[1]);
const totalFrames = async (page) => Number(/of (\d+)/.exec(await label(page).textContent())[1]);
const playBtn = (page) => page.getByRole('button', { name: 'Play preview', exact: true });
const pauseBtn = (page) => page.getByRole('button', { name: 'Pause preview', exact: true });
const advanced = (page) => page.getByLabel('Switch to advanced view').click();

test('Simple is the default; Advanced reveals frame tools and is remembered', async ({ page }) => {
  await expect(page.getByTestId('preview-advanced-bar')).toHaveCount(0);
  await advanced(page);
  await expect(page.getByTestId('preview-advanced-bar')).toBeVisible();
  await expect(label(page)).toHaveText(/^Frame \d+ of \d+$/);
  await page.evaluate(() => window.h.mountPlayer()); // a fresh mount reads the saved choice
  await expect(page.getByTestId('preview-advanced-bar')).toBeVisible();
});

test('previous / next / first / last frame step one frame at a time and clamp at the ends', async ({ page }) => {
  await advanced(page);
  const total = await totalFrames(page);
  expect(total).toBeGreaterThan(30);
  expect(await frameNo(page)).toBe(1);
  await page.getByLabel('Next frame').click();
  await expect.poll(() => frameNo(page)).toBe(2);
  await page.getByLabel('Next frame').click();
  await expect.poll(() => frameNo(page)).toBe(3);
  await page.getByLabel('Previous frame').click();
  await expect.poll(() => frameNo(page)).toBe(2);
  await page.getByLabel('Jump to last frame').click();
  await expect.poll(() => frameNo(page)).toBe(total);
  await page.getByLabel('Next frame').click(); // already at the end: stays
  await page.waitForTimeout(300);
  expect(await frameNo(page)).toBe(total);
  await page.getByLabel('Jump to first frame').click();
  await expect.poll(() => frameNo(page)).toBe(1);
  await page.getByLabel('Previous frame').click();
  await page.waitForTimeout(300);
  expect(await frameNo(page)).toBe(1);
});

test('stepping pauses playback first, so the frame shown is the frame reached', async ({ page }) => {
  await advanced(page);
  await playBtn(page).click();
  await expect(pauseBtn(page)).toBeVisible();
  await page.getByLabel('Next frame').click();
  await expect(playBtn(page)).toBeVisible(); // paused by the step
});

test('Loop Section keeps playback inside the chosen frames', async ({ page }) => {
  await advanced(page);
  const seek = page.getByLabel('Seek preview');
  await seek.fill('20'); await page.getByText('Set start').click();
  await seek.fill('70'); await page.getByText('Set end').click();
  await expect(page.getByTestId('preview-section-readout')).toContainText('Frames 21');
  await expect(page.getByText('Loop section', { exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => { window.__frames = []; });
  await playBtn(page).click();
  await page.waitForTimeout(5000); // longer than the 50-frame section, so it must wrap at least once
  const frames = await page.evaluate(() => window.__frames);
  expect(frames.length).toBeGreaterThan(20);
  expect(Math.min(...frames)).toBeGreaterThanOrEqual(19);
  expect(Math.max(...frames)).toBeLessThanOrEqual(72);
  await page.getByText('Clear', { exact: true }).click();
  await expect(page.getByTestId('preview-section-readout')).toHaveText('');
});

test('an end before the start is rejected', async ({ page }) => {
  await advanced(page);
  const seek = page.getByLabel('Seek preview');
  await seek.fill('70'); await page.getByText('Set start').click();
  await seek.fill('20'); await page.getByText('Set end').click();
  await expect(page.getByTestId('preview-section-readout')).toContainText('after the start');
  await expect(page.getByText('Loop section', { exact: true })).toBeDisabled();
});

test('keyboard: comma and period step frames; typing in a field does not', async ({ page }) => {
  const region = page.getByRole('region').first();
  await region.focus();
  await advanced(page);
  await region.focus();
  const start = await frameNo(page);
  await page.keyboard.press('.');
  await expect.poll(() => frameNo(page)).toBe(start + 1);
  await page.keyboard.press(',');
  await expect.poll(() => frameNo(page)).toBe(start);
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'probe'; document.querySelector('[role="region"]').appendChild(i); });
  await page.locator('#probe').focus();
  await page.keyboard.type('...');
  await page.waitForTimeout(300);
  expect(await frameNo(page)).toBe(start);
});

test('hovering the seek bar shows the time, then that frame of the composition', async ({ page }) => {
  const slider = page.getByLabel('Seek preview');
  const box = await slider.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width * 0.51, box.y + box.height / 2);
  const tip = page.getByTestId('preview-hover-tip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText(/\d+:\d\d/);
  // after the pointer settles, a real Remotion Thumbnail of that frame renders inside the tip
  await expect(tip.locator('div').first()).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => tip.evaluate((el) => el.getBoundingClientRect().height), { timeout: 10_000 }).toBeGreaterThan(60);
  await page.mouse.move(5, 5);
  await expect(tip).toHaveCount(0);
});

test('hardware media keys are registered while playing', async ({ page }) => {
  await playBtn(page).click();
  await page.waitForFunction(() => navigator.mediaSession?.metadata?.title === 'Personalized video preview', null, { timeout: 15_000 });
});
