import { test, expect } from '@playwright/test';
import { collectErrors, openHarness } from './helpers.js';

// The personalization modal's result screen: the real ResultView component, in a real browser, with a finished result
// (no paid generation). Original and Personalized both play in the shared viewer.

let errors;
test.beforeEach(async ({ page }) => { errors = collectErrors(page); await openHarness(page); });
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

const mount = (page, overrides) => page.evaluate((o) => window.h.mountResultView(o), overrides || {});

test('Original and Personalized play in the shared viewer, autoplaying muted on a loop as before', async ({ page }) => {
  await mount(page);
  await page.waitForSelector('[aria-label="Original video"] video.media-el');
  await page.waitForSelector('[aria-label="Personalized video"] video.media-el');
  await page.waitForFunction(() => [...document.querySelectorAll('video.media-el')].every((v) => v.readyState >= 2 && v.currentTime > 0.3));
  const states = await page.evaluate(() => [...document.querySelectorAll('video.media-el')].map((v) => ({ paused: v.paused, muted: v.muted, loop: v.loop })));
  expect(states).toEqual([{ paused: false, muted: true, loop: true }, { paused: false, muted: true, loop: true }]);
  await expect(page.locator('[data-panel="picture"]')).toHaveCount(2); // the viewing tools are on both
  await expect(page.locator('video:not(.media-el)')).toHaveCount(0); // no bare <video> left behind
});

test('the surrounding actions still work (Download)', async ({ page }) => {
  await mount(page);
  await page.getByRole('button', { name: /^download$/i }).click();
  expect(await page.evaluate(() => window.__downloaded)).toBe(true);
});

test('with no original clip, only the Personalized viewer shows', async ({ page }) => {
  await mount(page, { source: { id: 's1', title: 'Demo', mediaType: 'video', sourceMedia: null } });
  await page.waitForSelector('[aria-label="Personalized video"] video.media-el');
  await expect(page.locator('[aria-label="Original video"]')).toHaveCount(0);
});

test('the two viewers are independent, fit the page, and unmounting leaves no mini player', async ({ page }) => {
  await mount(page);
  await page.waitForSelector('[aria-label="Original video"] .pm-root');
  await page.locator('[aria-label="Original video"] [data-panel="picture"]').click();
  await expect(page.locator('[aria-label="Original video"] [data-panel-body="picture"]')).toBeVisible();
  await expect(page.locator('[aria-label="Personalized video"] [data-panel-body="picture"]')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.locator('[aria-label="Original video"] [data-action="mini"]').click();
  await expect(page.locator('.pm-mini')).toHaveCount(1);
  await page.evaluate(() => window.h.unmountReact());
  await expect(page.locator('.pm-mini')).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(0);
});

test('a viewing adjustment on the result changes only that viewer, not the file or the other viewer', async ({ page }) => {
  await mount(page);
  await page.waitForSelector('[aria-label="Original video"] .pm-root');
  await page.locator('[aria-label="Personalized video"] [data-panel="picture"]').click();
  await page.locator('[aria-label="Personalized video"] [data-picture-preset="vivid"]').click();
  const filters = await page.evaluate(() => ({
    personalized: getComputedStyle(document.querySelector('[aria-label="Personalized video"] .media-video')).filter,
    original: getComputedStyle(document.querySelector('[aria-label="Original video"] .media-video')).filter,
  }));
  expect(filters.personalized).not.toBe('none');
  expect(filters.original).toBe('none');
});
