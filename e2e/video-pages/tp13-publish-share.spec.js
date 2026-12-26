/* global document, createImageBitmap */
// Search and sharing box + branded sharing pictures (VP-106/107/108/111/114) in the owner's studio.
// Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification. The link-preview tags are written by an edge
// function that does not run under Vite, so this spec checks what the owner SAVES (config.publish) and the pictures they download.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, openMyPages, seedPage } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
const OWNER = 'user_A';
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

async function openEditor(page, title) {
  const modal = await openMyPages(page, 'explore');
  await modal.locator('div.rounded-2xl').filter({ hasText: title }).filter({ hasText: /Edit/ }).last().getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 30_000 });
  return modal;
}

test('TP13 search and social settings are saved with the page; unlisted is kept; sharing pictures render in a real browser', async ({ browser }) => {
  const row = seedPage(backend, { id: 'shareP0001', owner: OWNER, title: 'Winter menu', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openEditor(page, 'Winter menu');
  const box = modal.locator('[data-publish-panel]');
  await box.locator('summary').click();
  await box.locator('[data-publish-field="seoTitle"]').fill('Winter menu | Luna Trattoria');
  await box.locator('[data-publish-field="metaDescription"]').fill('Seasonal dishes, booked in two minutes.');
  await box.locator('[data-publish-field="ogTitle"]').fill('Luna winter menu');
  await box.locator('[data-publish-field="visibility"]').selectOption('unlisted');
  await expect(box.locator('[data-meta-title]')).toHaveText('Winter menu | Luna Trattoria');
  await expect(box).toContainText('Search engines are asked to skip this page.');
  // private is not offered, and a non-https picture is refused with a message and not stored
  expect(await box.locator('[data-publish-field="visibility"] option').allTextContents()).toHaveLength(2);
  await box.locator('[data-publish-field="ogImage"]').fill('http://insecure.test/a.png');
  await box.locator('[data-publish-field="ogImage"]').blur();
  await expect(box.locator('[role="alert"]')).toContainText('https');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.config.publish?.seoTitle, { timeout: 30_000 }).toBe('Winter menu | Luna Trattoria');
  expect(row.config.publish).toMatchObject({ metaDescription: 'Seasonal dishes, booked in two minutes.', ogTitle: 'Luna winter menu', visibility: 'unlisted', ogImage: '' });
  expect(row.config.publish.slug, 'no custom link name is claimed from this box').toBe('');

  // The stand-in site is http, so the pictures are not offered here (they carry the page's https link): the box says so and disables them.
  await expect(box.locator('[data-share-assets]')).toContainText('Needs a secure (https) link');
  await expect(box.getByRole('button', { name: 'Social card (PNG)' })).toBeDisabled();
  // The real browser path for an https page: build the card and QR with the app's own modules, rasterise through a canvas, read the pixels back.
  const out = await page.evaluate(async () => {
    const { sharingPictures, svgToPngBlob } = await import('/src/components/landingPages/publishPanel.js');
    const { qrSvg: makeQr } = await import('/src/lib/outreach/qrPack.js');
    const qrSvg = await makeQr('https://smartvid.app/p/shareP0001');
    const pics = sharingPictures({ title: 'Winter menu', published: true, poster_url: '', config: { editor: { root: { props: { accent: '#b02a37', background: '#fff8f0', text: '#222222' } } }, brandKit: { name: 'Luna Trattoria' } } }, 'https://smartvid.app/p/shareP0001', qrSvg);
    const blob = await svgToPngBlob(pics.card, 1200, 630);
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
    const px = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    return { w: bmp.width, h: bmp.height, type: blob.type, bar: px(8, 300), bg: px(600, 20), qrDrawn: qrSvg.includes('<path') && (pics.card.match(/<svg/g) || []).length === 2 };
  });
  expect(out).toMatchObject({ w: 1200, h: 630, type: 'image/png' });
  expect(out.bar.slice(0, 3)).toEqual([0xb0, 0x2a, 0x37]);   // the accent bar down the left edge
  expect(out.bg.slice(0, 3)).toEqual([0xff, 0xf8, 0xf0]);    // the page background
  expect(out.qrDrawn, 'the QR is drawn inside the card').toBe(true);
  await box.screenshot({ path: 'docs/video-pages/browser-results/tp13-search-sharing.png' });

  // reload: the saved settings come back
  await page.reload();
  const again = await openEditor(page, 'Winter menu');
  await again.locator('[data-publish-panel] summary').click();
  await expect(again.locator('[data-publish-field="seoTitle"]')).toHaveValue('Winter menu | Luna Trattoria');
  await expect(again.locator('[data-publish-field="visibility"]')).toHaveValue('unlisted');
  await ctx.close();
});

test('TP13 a draft page says to publish first and offers no downloads', async ({ browser }) => {
  seedPage(backend, { id: 'shareP0002', owner: OWNER, title: 'Draft menu', published: false });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  const modal = await openEditor(page, 'Draft menu');
  const box = modal.locator('[data-publish-panel]');
  await box.locator('summary').click();
  await expect(box.locator('[data-share-assets]')).toContainText('Publish the page first');
  await expect(box.getByRole('button', { name: 'Social card (PNG)' })).toBeDisabled();
  await ctx.close();
});
