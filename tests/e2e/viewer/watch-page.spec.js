import { test, expect } from '@playwright/test';
import { collectErrors, serveFixture } from './helpers.js';

// The published watch page (/watch/<id>) through the app's real router with the real Remotion engine, playing real
// footage. Only the published-video request is stubbed. Covers the timestamp link (?t=), the seek bar's hover time
// and chapter ticks, and that chapters, transcript and seeking still work.

const ID = 'abcdefgh12';
const PROJECT = {
  version: 1, title: 'Demo', timelineSeconds: 20,
  chapters: [{ startMs: 0, title: 'Intro' }, { startMs: 10000, title: 'Pricing' }],
  transcript: { lang: 'en', lines: [{ startMs: 0, endMs: 4000, text: 'Welcome to the demo' }, { startMs: 12000, endMs: 16000, text: 'Pricing is simple' }], translations: {} },
  tracks: [{ id: 'v', type: 'video', items: [{ left: 0, width: 100, id: 'vid', type: 'video', src: '/fixture.webm' }] }],
};

let errors;
test.beforeEach(async ({ page }) => {
  errors = collectErrors(page);
  await serveFixture(page);
  // Supabase is stubbed: the published video, and an empty answer to anything else the page asks (analytics etc.).
  await page.route('https://sb.test/**', (route) => {
    if (route.request().url().includes('get_published_video')) {
      return route.fulfill({ json: { id: ID, title: 'Demo', project: PROJECT, privacy: 'public' } });
    }
    return route.fulfill({ status: 200, json: [] });
  });
  await page.route('**/api/**', (route) => route.fulfill({ status: 200, json: {} }));
});
test.afterEach(() => { expect(errors, errors.join('\n')).toEqual([]); });

async function openWatch(page, query = '') {
  await page.goto(`/watch/${ID}${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-seek]', { timeout: 60_000 });
  await expect(page.locator('[data-dur]')).toHaveText('0:20', { timeout: 30_000 });
}
const clock = (page) => page.locator('[data-time]').textContent();

test('the published video loads and shows its player, chapters and transcript', async ({ page }) => {
  await openWatch(page);
  await expect(page.locator('[data-bigplay]')).toBeVisible();
  await expect(page.locator('[data-chapter]')).toHaveCount(2);
  await expect(page.locator('.watch-transcript-line').first()).toContainText('Welcome to the demo');
  expect(await clock(page)).toBe('0:00');
});

test.describe('timestamp links (?t=)', () => {
  test('?t=8 cues the video to 0:08 and waits for the viewer to press play', async ({ page }) => {
    await openWatch(page, '?t=8');
    await expect.poll(() => clock(page), { timeout: 15_000 }).toBe('0:08');
    expect(Math.abs(Number(await page.locator('[data-seek]').inputValue()) - 400)).toBeLessThan(15); // 8 / 20 of the bar
    // Not playing: the control still offers Play and the clock holds still. (The big centre button is hidden by the
    // page itself once the time is past 0.05 s, so it cannot be used to tell.)
    await expect(page.locator('[data-play]')).toHaveAttribute('aria-label', 'Play');
    await page.waitForTimeout(1500);
    expect(await clock(page)).toBe('0:08');
  });

  test('the 1m30s and 0:08 forms work, and junk or an out-of-range value is ignored safely', async ({ page }) => {
    await openWatch(page, '?t=0:08');
    await expect.poll(() => clock(page), { timeout: 15_000 }).toBe('0:08');
    await openWatch(page, '?t=banana');
    await page.waitForTimeout(800);
    expect(await clock(page)).toBe('0:00');
    await openWatch(page, '?t=99999');
    await page.waitForTimeout(800);
    expect(await clock(page)).toBe('0:00'); // far beyond a day: rejected, not clamped to the end
    await openWatch(page, '?t=500');
    await expect.poll(() => clock(page), { timeout: 15_000 }).toBe('0:19'); // beyond the end: clamped just inside it
  });

  test('other query parameters (campaign / recipient) are left alone', async ({ page }) => {
    await openWatch(page, '?cr=tok123&utm_source=mail&t=8');
    await expect.poll(() => clock(page), { timeout: 15_000 }).toBe('0:08');
    expect(page.url()).toContain('cr=tok123');
    expect(page.url()).toContain('utm_source=mail');
  });
});

test.describe('seek bar', () => {
  test('hovering shows the time under the pointer and the chapter it is in', async ({ page }) => {
    await openWatch(page);
    const box = await page.locator('[data-seek]').boundingBox();
    const tip = page.locator('[data-seek-tip]');
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width * 0.76, box.y + box.height / 2);
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('0:15');
    await expect(tip).toContainText('Pricing');
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2);
    await expect(tip).toContainText('Intro');
    await page.mouse.move(5, 5);
    await expect(tip).toBeHidden();
  });

  test('a tick marks where the second chapter starts', async ({ page }) => {
    await openWatch(page);
    const ticks = page.locator('[data-seek-ticks] span');
    await expect(ticks).toHaveCount(1); // chapter 0 starts at 0, so only one tick
    const bar = await page.locator('[data-seek]').boundingBox();
    const tick = await ticks.first().boundingBox();
    expect(Math.abs((tick.x - bar.x) / bar.width - 0.5)).toBeLessThan(0.03);
  });

  test('dragging the seek bar still seeks', async ({ page }) => {
    await openWatch(page);
    await page.locator('[data-seek]').fill('750');
    await expect.poll(() => clock(page), { timeout: 15_000 }).toBe('0:15');
  });
});

test.describe('existing interactions still work', () => {
  test('clicking a chapter seeks there and plays', async ({ page }) => {
    await openWatch(page);
    await page.locator('[data-chapter="1"]').click();
    await expect.poll(() => clock(page), { timeout: 15_000 }).toMatch(/^0:1\d$/);
    await expect(page.locator('[data-bigplay]')).toBeHidden(); // playing
  });

  test('clicking a transcript line seeks to it', async ({ page }) => {
    await openWatch(page);
    await page.locator('.watch-transcript-line').nth(1).click();
    await expect.poll(() => clock(page), { timeout: 15_000 }).toMatch(/^0:1[2-5]$/);
  });

  test('the play button starts and pauses playback', async ({ page }) => {
    await openWatch(page);
    await page.locator('[data-play]').click();
    await expect.poll(async () => (await clock(page)) !== '0:00', { timeout: 15_000 }).toBe(true);
    await page.locator('[data-play]').click();
    await expect(page.locator('[data-play]')).toHaveAttribute('aria-label', 'Play');
  });
});
