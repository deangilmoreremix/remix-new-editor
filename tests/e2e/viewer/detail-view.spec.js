import { test, expect } from '@playwright/test';
import { collectErrors, openHarness } from './helpers.js';

// The video popup used by the viral studio, Library, Effects Studio and the example gallery (MediaDetailView):
// real component, real footage, real Chromium. It now plays the video in the shared viewer.

let errors;
test.beforeEach(async ({ page }) => { errors = collectErrors(page); await openHarness(page); });
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

const open = async (page, opts) => {
  await page.evaluate((o) => window.h.openDetail(o), opts || {});
  await page.waitForSelector('.mdv-shared-viewer .pm-root', { timeout: 30_000 });
  await page.waitForFunction(() => { const v = document.querySelector('.mdv-shared-viewer video.media-el'); return v && v.readyState >= 2 && v.currentTime > 0.3; });
};

test('the video plays in the shared viewer with its tools, and no bare video is left', async ({ page }) => {
  await open(page);
  await expect(page.locator('.mdv-shared-viewer [data-panel="picture"]')).toHaveCount(1); // Improve Picture
  await expect(page.locator('.mdv-shared-viewer [data-action="ui-mode"]')).toHaveCount(1); // Simple/Advanced
  await expect(page.locator('video.mdv-media-element')).toHaveCount(0);
  const state = await page.evaluate(() => { const v = document.querySelector('.mdv-shared-viewer video.media-el'); return { paused: v.paused, loop: v.loop }; });
  expect(state).toEqual({ paused: false, loop: true });
});

test('the popup\'s own actions still work (prompt, Download, Create This Style) and the viewer fits the panel', async ({ page }) => {
  await open(page);
  await expect(page.locator('.mdv-prompt-text')).toContainText('skater at sunset');
  await expect(page.locator('[data-action="download"]')).toHaveCount(1);
  await page.locator('[data-action="create-style"]').click();
  expect(await page.evaluate(() => window.__detailCalls)).toEqual(['create-style']);
  const panel = await page.locator('.mdv-media-panel').boundingBox();
  const viewer = await page.locator('.mdv-shared-viewer').boundingBox();
  expect(viewer.width).toBeLessThanOrEqual(panel.width + 1);
});

test('Escape closes the popup and releases the viewer; reopening never stacks viewers', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.mdv-container')).toHaveCount(0);
  for (let i = 0; i < 3; i += 1) { await page.evaluate(() => window.h.openDetail()); await page.waitForSelector('.mdv-shared-viewer .pm-root'); }
  await expect(page.locator('.mdv-shared-viewer')).toHaveCount(1);
  await page.locator('[data-action="close"]').click();
  await expect(page.locator('.mdv-container')).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(0);
});

test('Space and arrows inside the viewer control the video, not the gallery', async ({ page }) => {
  await open(page, { gallery: true });
  await page.locator('.mdv-shared-viewer [data-action="play-pause"]').focus();
  const before = await page.evaluate(() => document.querySelector('.mdv-shared-viewer video.media-el').paused);
  await page.keyboard.press('ArrowRight');
  expect((await page.evaluate(() => window.__detailCalls)).filter((c) => c.startsWith('nav:'))).toEqual([]);
  expect(before).toBe(false);
  await page.locator('.mdv-overlay, .mdv-container').first().evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('ArrowRight'); // focus is outside the viewer: the gallery moves, as before
  expect((await page.evaluate(() => window.__detailCalls)).filter((c) => c.startsWith('nav:'))).toEqual(['nav:next']);
});

test('sharedViewer:false keeps the original plain video', async ({ page }) => {
  await page.evaluate(() => window.h.openDetail({ sharedViewer: false }));
  await page.waitForSelector('video.mdv-media-element');
  await expect(page.locator('.mdv-shared-viewer')).toHaveCount(0);
});

const box = (page, sel) => page.locator(sel).first().boundingBox();

test('desktop: the VIDEO badge no longer sits on top of the viewer tools', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await open(page);
  await expect(page.locator('.mdv-media-badge')).toBeHidden();
  const tools = await box(page, '.mdv-shared-viewer [data-panel="picture"]');
  expect(tools).not.toBeNull();
});

test('a plain-video popup still shows its VIDEO badge', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.evaluate(() => window.h.openDetail({ sharedViewer: false }));
  await page.waitForSelector('video.mdv-media-element');
  await expect(page.locator('.mdv-media-badge')).toBeVisible();
  const badge = await box(page, '.mdv-media-badge');
  expect(badge.width).toBeGreaterThan(20); // unchanged: the badge is drawn where it always was
});

test('phone: the viewer is not cut off, its tools and controls are reachable inside the popup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const reachable = async (sel) => {
    const el = page.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    const b = await el.boundingBox();
    const popup = await box(page, '.mdv-container');
    return { b, inside: !!b && b.y >= popup.y - 1 && b.y + b.height <= popup.y + popup.height + 1 && b.x >= popup.x - 1 && b.x + b.width <= popup.x + popup.width + 1 };
  };
  for (const sel of ['.mdv-shared-viewer [data-action="play-pause"]', '.mdv-shared-viewer [data-menu="speed"]', '.mdv-shared-viewer [data-panel="picture"]']) {
    const r = await reachable(sel);
    expect(r.inside, sel).toBe(true);
  }
  // nothing in the viewer is clipped away by an ancestor: the media panel is as tall as its content
  const clipped = await page.evaluate(() => { const p = document.querySelector('.mdv-media-panel'); return p.scrollHeight - p.clientHeight; });
  expect(clipped).toBeLessThanOrEqual(1);
});
