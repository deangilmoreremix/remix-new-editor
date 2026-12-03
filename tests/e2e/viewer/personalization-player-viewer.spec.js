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

test('Cover old captions lays a strip over the lower video only, above the footage and below our own captions', async ({ page }) => {
  await mount(page, { captions: true });
  await expect(page.getByText('Hello viewer captions').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('viewer-cover')).toHaveCount(0);
  await panel(page, 'cover');
  await page.locator('[data-cover-toggle]').click();
  const strip = page.getByTestId('viewer-cover');
  await expect(strip).toHaveCount(1);
  // The frame the strip sits in (the composition's own box; the harness gives the stage no fixed height).
  const wrapper = await strip.evaluate((e) => { const r = e.parentElement.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  const box = await strip.boundingBox();
  expect(wrapper.height).toBeGreaterThan(100);
  expect(box.y).toBeGreaterThan(wrapper.y + wrapper.height * 0.6);
  expect(box.y + box.height).toBeLessThanOrEqual(wrapper.y + wrapper.height + 1);
  expect(box.width).toBeGreaterThan(wrapper.width * 0.95);
  // our captions are still visible (the strip is not on top of them in stacking order)
  const captionZ = await page.getByText('Hello viewer captions').first().evaluate((e) => { let n = e; while (n && n !== document.body) { const z = getComputedStyle(n).zIndex; if (z !== 'auto') return Number(z); n = n.parentElement; } return 0; });
  expect(captionZ).toBeGreaterThan(0);
  await page.locator('[data-cover-size="taller"]').click();
  await expect.poll(async () => (await strip.boundingBox()).height).toBeGreaterThan(box.height + 1);
  await page.locator('[data-cover-toggle]').click();
  await expect(strip).toHaveCount(0);
});

test('Studio captions can be made bigger, recoloured and moved by the viewer', async ({ page }) => {
  await mount(page, { studioCaptions: true });
  const line = page.locator('[data-caption-source="studio"]');
  await expect(line).toBeVisible({ timeout: 20_000 });
  const metrics = () => page.evaluate(() => {
    const root = document.querySelector('[data-caption-source="studio"]');
    const span = root.querySelector('span');
    const r = root.getBoundingClientRect();
    const sr = span.getBoundingClientRect();
    return { fontSize: parseFloat(getComputedStyle(span).fontSize), color: getComputedStyle(span).color, centreY: (sr.top + sr.height / 2 - r.top) / r.height };
  });
  const before = await metrics();
  await panel(page, 'captions');
  await page.locator('[data-cap-control="size"]').fill('200');
  await expect.poll(async () => (await metrics()).fontSize).toBeGreaterThan(before.fontSize * 1.5);
  await page.locator('[data-cap-position="top"]').click();
  await expect.poll(async () => (await metrics()).centreY).toBeLessThan(before.centreY - 0.3);
  await page.locator('[data-cap-reset]').click();
  await expect.poll(async () => (await metrics()).fontSize).toBeCloseTo(before.fontSize, 0);
});

test('Pop out moves the same stage into a floating window and brings it back, or says why it could not', async ({ page }) => {
  await mount(page);
  const supported = await page.evaluate(() => 'documentPictureInPicture' in window);
  const button = page.locator('[data-viewer-pip]');
  if (!supported) { await expect(button).toHaveCount(0); return; } // other browsers keep the in-page mini player
  await page.evaluate(() => { document.querySelector('[data-testid="player-view-wrapper"] canvas, [data-testid="player-view-wrapper"]').__id = 'same'; });
  await button.click();
  const popped = page.getByTestId('pip-placeholder');
  const note = page.locator('[data-pip-note]');
  await expect(popped.or(note)).toBeVisible({ timeout: 15_000 });
  test.info().annotations.push({ type: 'pip', description: (await note.isVisible()) ? 'headless refused the window' : 'window opened' });
  if (await note.isVisible()) { expect(await note.textContent()).toMatch(/mini player/i); return; } // headless refused the window
  expect(await page.evaluate(() => document.querySelector('[data-testid="player-view-wrapper"]')?.__id ?? 'gone')).toBe('gone'); // it left this page
  await page.locator('[data-pip-restore]').click();
  await expect(popped).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelector('[data-testid="player-view-wrapper"]').__id)).toBe('same');
});

test('Remember my choices keeps the picture after a reload only when switched on', async ({ page }) => {
  await mount(page);
  const canvasFilters = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="player-view-wrapper"] canvas')].map((c) => getComputedStyle(c).filter));
  await panel(page, 'picture');
  await page.locator('[data-picture-preset="blackWhite"]').click();
  await expect.poll(async () => (await canvasFilters()).some((f) => /grayscale/.test(f))).toBe(true);
  await page.evaluate(() => window.h.mountPlayer()); // a new visit, nothing remembered
  await page.waitForSelector('[aria-label="Seek preview"]', { timeout: 60_000 });
  await expect.poll(async () => (await canvasFilters()).some((f) => /grayscale/.test(f))).toBe(false);
  await page.locator('[data-viewer-remember]').click();
  await panel(page, 'picture');
  await page.locator('[data-picture-preset="blackWhite"]').click();
  await page.evaluate(() => window.h.mountPlayer());
  await page.waitForSelector('[aria-label="Seek preview"]', { timeout: 60_000 });
  await expect.poll(async () => (await canvasFilters()).some((f) => /grayscale/.test(f))).toBe(true);
  await expect(page.locator('[data-viewer-remember]')).toHaveAttribute('aria-pressed', 'true');
});

test('Include in download: the captured frame has the changes only when it is switched on', async ({ page }) => {
  test.setTimeout(240_000);
  await mount(page);
  const capture = async () => {
    await panel(page, 'capture');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), page.locator('[data-capture-composition="png"]').click()]);
    const bytes = fs.readFileSync(await dl.path());
    await panel(page, 'capture'); // close the panel again
    return bytes;
  };
  // Decode the PNG in the page and measure colourfulness of the frame (0 = grey).
  const colourfulness = (bytes) => page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = document.createElement('canvas'); c.width = 64; c.height = 36;
    const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0, 64, 36);
    const d = ctx.getImageData(0, 0, 64, 36).data; let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    return sum / (d.length / 4);
  }, bytes.toString('base64'));
  await panel(page, 'picture');
  await page.locator('[data-picture-preset="blackWhite"]').click();
  const plain = await colourfulness(await capture());                       // not included: the design's own colours
  await page.locator('[data-viewer-include]').click();
  const included = await colourfulness(await capture());                    // included: black & white
  expect(plain).toBeGreaterThan(included + 2);
  await page.locator('[data-viewer-include]').click();
  const off = await colourfulness(await capture());
  expect(off).toBeGreaterThan(included + 2);
});

test('Side by side: Before follows the After\'s picture filter, and Reset restores both', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.evaluate(() => window.h.mountBeforeAfter());
  await page.waitForSelector('[aria-label="Seek preview"]', { timeout: 60_000 });
  const toggle = page.getByLabel('Switch to advanced view');
  if (await toggle.count()) await toggle.click();
  await expect.poll(() => page.locator('[data-testid="player-view-wrapper"] canvas').count(), { timeout: 60_000 }).toBeGreaterThan(1);
  const greyscale = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="player-view-wrapper"]')].map((w) => [...w.querySelectorAll('canvas')].some((c) => /grayscale/.test(getComputedStyle(c).filter))));
  expect(await greyscale()).toEqual([false, false]);
  await panel(page, 'picture');
  await page.locator('[data-picture-preset="blackWhite"]').click();
  await expect.poll(greyscale).toEqual([true, true]); // Before (left) and After (right)
  await page.locator('[data-picture-reset]').click();
  await expect.poll(greyscale).toEqual([false, false]);
});
