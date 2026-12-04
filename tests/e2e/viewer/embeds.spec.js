import { test, expect } from '@playwright/test';
import { collectErrors, openHarness, waitPlayable } from './helpers.js';

// The viewer mounted inside other components: React embeds (personalization results), the recorder's take review
// (with the browser's fake camera) and the template generator's stock-clip popup.

const marksKey = 'sv.playback.marks.v1:anon';
const stored = (page) => page.evaluate((k) => localStorage.getItem(k), marksKey);

let errors;
test.beforeEach(async ({ page }) => { errors = collectErrors(page); await openHarness(page); });
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

test.describe('React embeds (personalization results)', () => {
  test('two viewers side by side autoplay muted on a loop and fit without horizontal scroll', async ({ page }) => {
    await page.evaluate(() => window.h.mountEmbeds());
    await page.waitForFunction(() => document.querySelectorAll('video.media-el').length === 2 && [...document.querySelectorAll('video.media-el')].every((v) => v.readyState >= 2));
    await page.waitForTimeout(800);
    const states = await page.evaluate(() => [...document.querySelectorAll('video.media-el')].map((v) => ({ paused: v.paused, muted: v.muted, loop: v.loop, t: v.currentTime })));
    for (const s of states) { expect(s.paused).toBe(false); expect(s.muted).toBe(true); expect(s.loop).toBe(true); expect(s.t).toBeGreaterThan(0.2); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const heights = await page.evaluate(() => [...document.querySelectorAll('.pm-root .header-controls')].map((h) => h.getBoundingClientRect().height));
    for (const h of heights) expect(h).toBeLessThanOrEqual(80); // the compact header stays tidy in a half-width column
  });

  test('panels are independent between the two viewers', async ({ page }) => {
    await page.evaluate(() => window.h.mountEmbeds());
    await page.waitForSelector('[data-testid="left"] .pm-root');
    await page.locator('[data-testid="left"] [data-panel="picture"]').click();
    await expect(page.locator('[data-testid="left"] [data-panel-body="picture"]')).toBeVisible();
    await expect(page.locator('[data-testid="right"] [data-panel-body="picture"]')).toBeHidden();
  });

  test('unmounting removes both viewers and any floating mini player', async ({ page }) => {
    await page.evaluate(() => window.h.mountEmbeds());
    await page.waitForSelector('[data-testid="left"] .pm-root');
    await page.locator('[data-testid="left"] [data-action="mini"]').click();
    await expect(page.locator('.pm-mini')).toHaveCount(1);
    await page.evaluate(() => window.h.unmountReact());
    await expect(page.locator('video')).toHaveCount(0);
    await expect(page.locator('.pm-mini')).toHaveCount(0);
  });

  test('embeds remember nothing by default, and do when the host opts in (positive control)', async ({ page }) => {
    await page.evaluate(() => window.h.mountEmbeds());
    await page.waitForFunction(() => [...document.querySelectorAll('video.media-el')].every((v) => v.currentTime > 0.5));
    await page.evaluate(() => window.h.unmountReact());
    expect(await stored(page)).toBeNull();
    await page.evaluate(() => window.h.mountEmbeds({ remember: true }));
    await page.waitForFunction(() => [...document.querySelectorAll('video.media-el')].every((v) => v.currentTime > 0.5));
    await page.evaluate(() => window.h.unmountReact());
    expect(await stored(page)).not.toBeNull(); // proves the check above could have failed
  });
});

test.describe('recorder: reviewing a take', () => {
  async function recordATake(page) {
    await page.evaluate(() => window.h.openRecorder());
    await page.waitForSelector('[data-action="start"]');
    await page.click('[data-action="start"]');
    await page.waitForSelector('[data-action="stop"]', { timeout: 20_000 });
    await page.waitForTimeout(3500);
    await page.click('[data-action="stop"]');
    await page.waitForSelector('[data-review-host] video.media-el', { timeout: 30_000 });
  }

  test('a real recording plays in the shared viewer and the trim handles drive that same video', async ({ page }) => {
    await recordATake(page);
    const rv = await page.evaluate(() => { const v = document.querySelector('video.recorded-playback'); return { shared: v.classList.contains('media-el'), blob: v.src.startsWith('blob:'), trim: !!document.querySelector('[data-trim-start]'), tools: !!document.querySelector('[data-panel="picture"]') }; });
    expect(rv).toEqual({ shared: true, blob: true, trim: true, tools: true });
    await page.waitForFunction(() => document.querySelector('video.recorded-playback').readyState >= 1);
    const sought = await page.evaluate(async () => { const t = document.querySelector('[data-trim-start]'); t.value = '1'; t.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 300)); return document.querySelector('video.recorded-playback').currentTime; });
    expect(Math.abs(sought - 1)).toBeLessThan(0.3);
    await page.click('[data-action="play-pause"]');
    await page.waitForTimeout(900);
    const playing = await page.evaluate(() => { const v = document.querySelector('video.recorded-playback'); return { paused: v.paused, t: v.currentTime }; });
    expect(playing.paused).toBe(false);
    expect(playing.t).toBeGreaterThanOrEqual(1);
    for (const a of ['discard', 'save', 'use-recording']) await expect(page.locator(`[data-action="${a}"]`)).toBeVisible();
  });

  test('a throwaway recording stores nothing, and closing the recorder leaves no viewer behind', async ({ page }) => {
    await recordATake(page);
    await page.waitForTimeout(1500);
    expect(await stored(page)).toBeNull();
    await page.evaluate(() => window.rec.destroy());
    await page.waitForTimeout(300);
    await expect(page.locator('video.media-el')).toHaveCount(0);
    await expect(page.locator('.pm-mini')).toHaveCount(0);
  });
});

test.describe('recorder: on-device Transcribe', () => {
  test('asks before downloading the speech model; declining changes nothing and uses no network', async ({ page }) => {
    const requests = [];
    page.on('request', (r) => { if (/huggingface|hf\.co|whisper/i.test(r.url())) requests.push(r.url()); });
    const dialogs = [];
    page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
    await page.evaluate(() => window.h.openRecorder());
    await page.waitForSelector('[data-action="start"]');
    await page.click('[data-action="start"]');
    await page.waitForSelector('[data-action="stop"]', { timeout: 20_000 });
    await page.waitForTimeout(3000);
    await page.click('[data-action="stop"]');
    await page.waitForSelector('[data-review-host] video.media-el', { timeout: 30_000 });
    await expect(page.locator('[data-action="transcribe"]')).toHaveText('Transcribe on this device');
    await page.click('[data-action="transcribe"]');
    await expect(page.locator('[data-transcribe-status]')).toContainText('speech model was not downloaded', { timeout: 30_000 });
    expect(dialogs.length).toBe(1);
    expect(dialogs[0]).toMatch(/download a speech model/i);
    expect(requests).toEqual([]); // nothing was fetched
    await expect(page.locator('[data-action="transcribe"]')).toBeEnabled();
    await expect(page.locator('.rec-review-host [data-panel="contents"]')).toHaveCount(0);
    // the review still works: Retake / Download / Use this take, and the trim handles
    for (const a of ['discard', 'save', 'use-recording']) await expect(page.locator(`[data-action="${a}"]`)).toBeVisible();
    await expect(page.locator('[data-trim-start]')).toBeVisible();
    expect(await stored(page)).toBeNull();
  });
});

test.describe('template generator: stock-clip preview popup', () => {
  test('the popup previews in the shared viewer, survives repaints, and is released on close', async ({ page }) => {
    await page.evaluate(() => window.h.openTemplatePopup());
    const video = page.locator('.tg-popup .tg-popup__viewer video.media-el');
    await expect(video).toHaveCount(1);
    await waitPlayable(page);
    const v = await page.evaluate(() => { const e = document.querySelector('.tg-popup__viewer video'); return { muted: e.muted, playing: !e.paused || e.currentTime > 0 }; });
    expect(v.muted).toBe(true);
    await page.waitForFunction(() => document.querySelector('.tg-popup__viewer video').currentTime > 0.3);
    await page.evaluate(() => { window.tg.paint(); window.tg.paint(); });
    await expect(page.locator('.tg-popup__viewer video.media-el')).toHaveCount(1); // rebuilt once, never stacked or empty
    expect(await stored(page)).toBeNull(); // a quick look at a stock clip is not remembered
    await page.locator('[data-act="popup-use"]').click();
    expect(await page.evaluate(() => window.tg.s.selectedVideos.length)).toBe(1); // the popup's own action still works
    await page.evaluate(() => window.tg.setPopup(null));
    await expect(page.locator('video.media-el')).toHaveCount(0);
  });
});
