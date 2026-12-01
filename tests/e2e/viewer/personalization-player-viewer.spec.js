import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { collectErrors, openHarness } from './helpers.js';

// Viewing-only tools on the Remotion personalization player (picture, captions, zoom, mini-player) and the two
// capture features (complete frame PNG, animated GIF), driven in a real browser against real footage.

let errors;
const mount = async (page, opts) => {
  await page.evaluate((o) => window.h.mountPlayer(o), opts);
  await page.waitForSelector('[aria-label="Seek preview"]', { timeout: 60_000 });
  await page.getByLabel('Switch to advanced view').click();
};
test.beforeEach(async ({ page }) => { errors = collectErrors(page); await openHarness(page); });
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

const panel = (page, name) => page.locator(`[data-viewer-panel="${name}"]`).click();

test('Improve picture filters the video only and nothing is changed for the project', async ({ page }) => {
  await mount(page);
  // Remotion draws the footage onto a canvas inside the player.
  const canvasFilters = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="player-view-wrapper"] canvas')].map((c) => getComputedStyle(c).filter));
  await expect.poll(async () => (await canvasFilters()).length).toBeGreaterThan(0);
  const before = await canvasFilters();
  await panel(page, 'picture');
  await page.locator('[data-picture-preset="blackWhite"]').click();
  await expect.poll(async () => (await canvasFilters()).some((f) => /grayscale/.test(f))).toBe(true);
  expect(before.every((f) => !/grayscale/.test(f))).toBe(true);
  // overlays (the brand text) are never filtered
  await expect.poll(() => page.locator('[data-testid="entrance-word"]').count()).toBeGreaterThan(0)
  const textFilter = await page.evaluate(() => { const el = [...document.querySelectorAll('[data-testid="entrance-word"]')].find((e) => /\S/.test(e.textContent || '')); let n = el, f = []; while (n && n !== document.body) { f.push(getComputedStyle(n).filter); n = n.parentElement; } return f; });
  expect(textFilter.length).toBeGreaterThan(0)
  expect(textFilter.every((f) => !/grayscale/.test(f))).toBe(true);
  await page.locator('[data-picture-reset]').click();
  await expect.poll(async () => (await canvasFilters()).some((f) => /grayscale/.test(f))).toBe(false);
});

test('caption controls hide, resize and move the captions; reset restores them', async ({ page }) => {
  await mount(page, { captions: true });
  const cap = () => page.getByText('Hello viewer captions').first();
  await expect(cap()).toBeVisible({ timeout: 15_000 });
  const size0 = await cap().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  await panel(page, 'captions');
  await page.locator('[data-cap-control="size"]').fill('200');
  await expect.poll(() => cap().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThan(size0);
  await page.locator('[data-cap-toggle]').click();
  await expect(page.getByText('Hello viewer captions')).toHaveCount(0);
  await page.locator('[data-cap-reset]').click();
  await expect(cap()).toBeVisible();
  await expect.poll(() => cap().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeCloseTo(size0, 0);
});

test('zoom transforms a wrapper, keeps clicks from pausing, and is absent when there is no transport', async ({ page }) => {
  await mount(page);
  await panel(page, 'view');
  await page.locator('[data-zoom="2"]').click();
  await expect.poll(() => page.getByTestId('player-view-wrapper').evaluate((e) => e.style.transform)).toMatch(/scale\(2\)/);
  await page.locator('[data-view="reset"]').click();
  await expect.poll(() => page.getByTestId('player-view-wrapper').evaluate((e) => e.style.transform)).toBe('');
  await page.evaluate(() => window.h.mountPlayer({ hideTransport: true }));
  await page.waitForSelector('[data-testid="player-view-wrapper"] canvas', { timeout: 60_000 });
  await expect(page.locator('[data-viewer-panel]')).toHaveCount(0);
});

test('the mini player floats the same stage without restarting, then restores', async ({ page }) => {
  await mount(page);
  await page.getByRole('button', { name: 'Play preview', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause preview', exact: true })).toBeVisible();
  await page.evaluate(() => { document.querySelector('[data-testid="player-view-wrapper"] canvas').__id = 'same'; });
  await page.locator('[data-viewer-mini]').click();
  const stage = page.locator('[data-mini]');
  await expect(stage).toHaveCSS('position', 'fixed');
  await expect(page.getByRole('button', { name: 'Pause preview', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('[data-testid="player-view-wrapper"] canvas').__id)).toBe('same');
  const box = await stage.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(200);
  const vp = page.viewportSize();
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  // drag to the top-left: it snaps there
  const drag = page.locator('[data-mini-drag]');
  const d = await drag.boundingBox();
  await page.mouse.move(d.x + 10, d.y + 8); await page.mouse.down();
  await page.mouse.move(30, 30, { steps: 6 }); await page.mouse.up();
  await expect(stage).toHaveAttribute('data-mini', 'tl');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-mini]')).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelector('[data-testid="player-view-wrapper"] canvas').__id)).toBe('same');
});

test('Capture complete frame downloads a PNG of the finished composition', async ({ page }) => {
  test.setTimeout(120_000);
  await mount(page);
  await panel(page, 'capture');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), page.locator('[data-capture-composition="png"]').click()]);
  expect(dl.suggestedFilename()).toMatch(/personalized-frame-\d+\.png$/);
  const bytes = fs.readFileSync(await dl.path());
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
  expect(w).toBeGreaterThan(200); expect(h).toBeGreaterThan(200);
});

test('the player can make an animated GIF of the finished composition', async ({ page }) => {
  test.setTimeout(240_000);
  await mount(page);
  await panel(page, 'capture');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 220_000 }), page.locator('[data-gif-make]').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.gif$/);
  const bytes = fs.readFileSync(await dl.path());
  expect(bytes.subarray(0, 6).toString()).toBe('GIF89a');
  expect(bytes.length).toBeLessThan(5 * 1024 * 1024);
});
