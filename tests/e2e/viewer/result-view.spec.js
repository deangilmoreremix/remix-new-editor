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

// --- host inputs: the video's captions as a transcript, and "Use this frame" saving to the library ---
const CAPTIONS = {
  enabled: true, style: {},
  cues: [{ id: '1', start: 0, end: 3, text: 'Welcome to Acme' }, { id: '2', start: 6, end: 9, text: 'Book now' }],
};

test('a video with captions gets a searchable transcript on the Personalized viewer only', async ({ page }) => {
  await mount(page, { captions: CAPTIONS });
  await page.waitForSelector('[aria-label="Personalized video"] .pm-root');
  await expect(page.locator('[aria-label="Original video"] [data-panel="contents"]')).toHaveCount(0);
  await page.locator('[aria-label="Personalized video"] [data-panel="contents"]').click();
  await expect(page.locator('[aria-label="Personalized video"] .pm-transcript li')).toHaveCount(2);
  await page.locator('[aria-label="Personalized video"] [data-transcript-q]').fill('book');
  await expect(page.locator('[aria-label="Personalized video"] .pm-transcript mark')).toHaveCount(1);
  await page.locator('[aria-label="Personalized video"] [data-transcript-jump]').click();
  await expect.poll(() => page.evaluate(() => document.querySelector('[aria-label="Personalized video"] video').currentTime)).toBeGreaterThan(5.5);
});

test('without captions there is no transcript tool (nothing is invented)', async ({ page }) => {
  await mount(page);
  await page.waitForSelector('[aria-label="Personalized video"] .pm-root');
  await expect(page.locator('[data-panel="contents"]')).toHaveCount(0);
  await mount(page, { captions: { ...CAPTIONS, enabled: false } });
  await page.waitForSelector('[aria-label="Personalized video"] .pm-root');
  await expect(page.locator('[data-panel="contents"]')).toHaveCount(0);
});

test('"Use this frame" is offered on both viewers; signed out, the real library save asks the user to sign in', async ({ page }) => {
  await mount(page);
  await page.waitForSelector('[aria-label="Personalized video"] .pm-root');
  await expect(page.locator('[data-capture="use"]')).toHaveCount(2);
  const viewer = page.locator('[aria-label="Personalized video"]');
  await viewer.locator('[data-action="ui-mode"]').click(); // Capture & Share lives in Advanced view
  await viewer.locator('[data-panel="capture"]').click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Personalized video"] video').readyState >= 2);
  await viewer.locator('[data-capture="use"]').click();
  await expect(viewer.locator('.pm-status')).toHaveText('Sign in to save this frame to your library.');
});

const RENDERED = { type: 'video', url: '/fixture.webm', metadata: { exportStatus: { render: 'ok' } } };
const SETTINGS = { fps: 30, durationInFrames: 300, layers: [{ id: 'end', kind: 'endCard', visible: true }] };

test('a rendered result lists its real parts as chapters; a plain clip has none', async ({ page }) => {
  await mount(page, { result: RENDERED, previewSettings: SETTINGS });
  const viewer = page.locator('[aria-label="Personalized video"]');
  await viewer.locator('.pm-root').waitFor();
  await viewer.locator('[data-panel="contents"]').click();
  await expect(viewer.locator('[data-chapter-jump]')).toHaveText([/Video/, /End card/]);
  await mount(page, { previewSettings: SETTINGS });
  await page.waitForSelector('[aria-label="Personalized video"] .pm-root');
  await expect(page.locator('[data-panel="contents"]')).toHaveCount(0);
});

test('Get share link: nothing happens until clicked, and a video that only lives in this browser is explained plainly', async ({ page }) => {
  await mount(page, { result: { type: 'video', url: '/fixture.webm', metadata: {} } }); // a local address, not a web one
  const viewer = page.locator('[aria-label="Personalized video"]');
  await viewer.locator('.pm-root').waitFor();
  await expect(page.getByTestId('share-link-status')).toHaveCount(0);
  await page.getByTestId('get-share-link').click();
  await expect(page.getByTestId('share-link-status')).toContainText(/only exists in this browser/i);
  await expect(page.getByTestId('get-share-link')).toBeEnabled();
});
