import { test, expect } from '@playwright/test';
import { collectErrors, openHarness } from './helpers.js';

// What every converted studio does to its finished-video card: the real helper swaps the plain <video> for the shared viewer
// in place, leaves everything else in the card alone, and hands back the viewer's real <video>.

let errors;
test.beforeEach(async ({ page }) => { errors = collectErrors(page); await openHarness(page); });
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

test('the plain result video becomes the shared viewer, in place, with the card\'s other buttons untouched', async ({ page }) => {
  expect(await page.evaluate(() => window.h.mountStudioResult())).toBe(true);
  await page.waitForSelector('#studio-card .pm-root', { timeout: 30_000 });
  await page.waitForFunction(() => { const v = document.querySelector('#studio-card video.media-el'); return v && v.readyState >= 2; });
  await expect(page.locator('#studio-card video')).toHaveCount(1);
  await expect(page.locator('#studio-card #plain')).toHaveCount(0);
  await expect(page.locator('#studio-card [data-panel="picture"]')).toHaveCount(1);
  await expect(page.locator('#studio-card #dl')).toHaveText('Download Video');
  expect(await page.evaluate(() => document.querySelector('#studio-card video').getAttribute('src'))).toBe('/fixture.webm');
  const kids = await page.evaluate(() => [...document.querySelector('#studio-card').children].map((c) => c.id || c.className));
  expect(kids[kids.length - 1]).toBe('dl'); // the card's own link is still last
});

test('the viewer\'s video plays, and a new result replaces it without stacking viewers', async ({ page }) => {
  await page.evaluate(() => window.h.mountStudioResult());
  await page.waitForSelector('#studio-card .pm-root');
  await page.locator('#studio-card [data-action="play-pause"]').click();
  await page.waitForFunction(() => document.querySelector('#studio-card video.media-el').currentTime > 0.3);
  await page.evaluate(() => window.h.mountStudioResult());
  await page.waitForSelector('#studio-card .pm-root');
  await expect(page.locator('.pm-root')).toHaveCount(1);
});

test('when no viewer is started the plain video is untouched', async ({ page }) => {
  expect(await page.evaluate(() => window.h.mountStudioResult({ skip: true }))).toBe(false);
  await expect(page.locator('#studio-card #plain')).toHaveCount(1);
  await expect(page.locator('.pm-root')).toHaveCount(0);
});
