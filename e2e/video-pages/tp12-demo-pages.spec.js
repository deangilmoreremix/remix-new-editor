/* global document */
// The demo surfaces for the newer Video Pages features, in Chromium against local stand-in services (NOT production):
//  1. the free Find My Brand page: the "From a found brand to a Video Page" section renders, fits at 390 px, and links to the guide;
//  2. the Video Pages guide page: the newer features and their pictures render.
import { test, expect } from '@playwright/test';
import { newBackend, visitorContext, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const SHOTS = 'docs/video-pages/browser-results';

async function openFindMyBrand(page) {
  await page.goto(`${BASE}/#/find-my-brand`, { waitUntil: 'domcontentloaded' });
  const sec = page.locator('[data-testid="free-demo-video-pages"]');
  await expect(sec).toBeAttached({ timeout: 60_000 });
  // the page opens the Brand Kit window on arrival; close it so the section is the thing on screen
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelectorAll('[data-brand-kit-modal], [role=dialog]').forEach((d) => d.remove()));
  return sec;
}

test('free Find My Brand page: the Video Pages section renders at 1280 and 390 with no overflow', async ({ browser }) => {
  for (const [name, mobile] of [['desktop', false], ['phone', true]]) {
    const ctx = await visitorContext(browser, backend, { mobile });
    const page = await ctx.newPage();
    if (!mobile) await page.setViewportSize({ width: 1280, height: 800 });
    const sec = await openFindMyBrand(page);
    await sec.scrollIntoViewIfNeeded();
    await expect(sec.getByRole('heading', { level: 2, name: 'From a found brand to a Video Page' })).toBeVisible();
    await expect(sec.locator('ol > li')).toHaveCount(3);
    await expect(sec).toContainText('does not build a page');
    await expect(sec).toContainText('not counted until a calendar or checkout confirms');
    await expect(sec.getByRole('link', { name: 'Read the Video Pages guide' })).toHaveAttribute('href', '/studios/video-pages');
    const link = await sec.getByRole('link', { name: 'Read the Video Pages guide' }).boundingBox();
    expect(link.height, 'link tap height').toBeGreaterThanOrEqual(43.5);
    const over = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
    expect(over, `${name} horizontal overflow`).toBe(0);
    await page.screenshot({ path: `${SHOTS}/tp12-free-demo-${name}.png` });
    await ctx.close();
  }
});

test('Video Pages guide page: the newer features render with their pictures', async ({ browser }) => {
  const ctx = await visitorContext(browser, backend, { mobile: false });
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${BASE}/studios/video-pages`, { waitUntil: 'domcontentloaded' });
  for (const name of ['Website review and approval', 'Featured item and video', 'Bulk personalized pages', 'After the form is sent', 'Analytics headline numbers and click kinds', 'Save protection']) {
    await expect(page.getByText(name, { exact: true }).first()).toBeAttached({ timeout: 60_000 });
  }
  const featured = page.locator('img[src$="/guides/video-pages/featured-item-and-video.webp"]').first();
  await featured.scrollIntoViewIfNeeded();
  await expect(featured).toBeVisible();
  await expect.poll(() => featured.evaluate((i) => i.complete && i.naturalWidth > 0), { message: 'picture loaded', timeout: 20_000 }).toBe(true);
  await page.screenshot({ path: `${SHOTS}/tp12-guide-featured.png` });
  await ctx.close();
});
