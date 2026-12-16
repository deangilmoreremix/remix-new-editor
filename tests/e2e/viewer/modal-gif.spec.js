import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { collectErrors, openHarness, waitPlayable } from './helpers.js';

// "Make GIF" in the viewer modal's Capture & Share panel, on real footage, in real Chromium.

async function open(page) {
  await openHarness(page);
  await page.evaluate((o) => window.h.openModal(o), { userId: 'e2e' });
  await page.waitForSelector('.media-el');
  await waitPlayable(page);
  await page.click('[data-action="ui-mode"]');
  await page.click('[data-panel="capture"]');
}

let errors;
test.beforeEach(async ({ page }) => { errors = collectErrors(page); });
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

test('Make GIF downloads a real animated GIF without disturbing the video being watched', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { const v = document.querySelector('.media-el'); v.pause(); v.currentTime = 4; v.__id = 'same'; });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.click('[data-capture="gif"]')]);
  expect(dl.suggestedFilename()).toMatch(/\.gif$/);
  const bytes = fs.readFileSync(await dl.path());
  expect(bytes.subarray(0, 6).toString()).toBe('GIF89a');
  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes.length).toBeLessThan(5 * 1024 * 1024);
  const w = bytes.readUInt16LE(6);
  expect(w).toBeLessThanOrEqual(480);
  await expect(page.locator('[data-gif-status]')).toContainText(/GIF saved/);
  const after = await page.evaluate(() => { const v = document.querySelector('.media-el'); return { id: v.__id, t: v.currentTime }; });
  expect(after.id).toBe('same');
  expect(after.t).toBeCloseTo(4, 0); // the visible video was not seeked
  await expect(page.locator('[data-capture="gif"]')).toBeEnabled();
});

test('Cancel GIF stops it and downloads nothing', async ({ page }) => {
  await open(page);
  let downloaded = false;
  page.on('download', () => { downloaded = true; });
  await page.click('[data-capture="gif"]');
  await page.click('[data-capture="gif-cancel"]');
  await expect(page.locator('[data-gif-status]')).toContainText(/cancelled/i);
  await page.waitForTimeout(500);
  expect(downloaded).toBe(false);
  await expect(page.locator('[data-capture="gif"]')).toBeEnabled();
});
