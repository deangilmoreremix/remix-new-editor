import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, img, BASE } from './support/fixtures.js';
import { discoveryAnswer } from './support/site.js';
import { readWebsite, waitForEditor, approveAsset, canvas } from './support/flow.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); backend.discovery.next = { body: discoveryAnswer() }; });
test.afterAll(async () => { await closeServerModules(); });


const rowOf = () => backend.tables.landing_pages[0];
const heroOf = () => rowOf().config.editor.content.find((c) => c.type === 'Hero').props;

/** Review step: approve text, offers, the picture, the Boiler link and the discovered video, then feature `item` (+ the video). */
async function approveAndFeature(dlg, { item, video = true, boilerLink = true }) {
  await dlg.locator('[data-approve-all]').click();
  for (const id of await dlg.locator('[data-approve^="offers."]').evaluateAll((l) => l.map((e) => e.dataset.approve))) await dlg.locator(`[data-approve="${id}"]`).check();
  await approveAsset(dlg, 'product', 'owned');
  if (boilerLink) await dlg.getByText('Show its link').first().check();
  if (video) {
    const v = dlg.locator('[data-approve^="videos."]').first();
    await v.locator('xpath=ancestor::*[.//select[@aria-label="Rights"]][1]').getByLabel('Rights').selectOption('owned');
    await v.check();
  }
  await dlg.locator('[data-featured="item"]').selectOption({ label: `Product: ${item}` });
  if (video) await dlg.locator('[data-featured="video"]').selectOption({ label: 'Meet the team' });
}

test('T05 featured item and video drive the hero; the live offer shows, an expired one does not, on the public page too', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const { modal, dlg } = await readWebsite(page);
  await approveAndFeature(dlg, { item: 'Boiler service' });
  await page.screenshot({ path: 'docs/video-pages/browser-results/t05-pick-featured.png' });
  await dlg.locator('[data-section="featured"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'docs/video-pages/browser-results/t05-featured-section.png' });
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  let hero = heroOf();
  expect(hero.headline).toBe('Boiler service');
  expect(hero.subhead).toContain('Annual boiler service');
  expect(hero.chip).toMatch(/GBP 79/);
  expect(hero.chip).toMatch(/20/);                       // the live offer's badge
  expect(hero.slotImage).toBe(img('product'));           // approved, rights-cleared picture
  expect(hero.buttons[0]).toMatchObject({ url: 'https://shop.test/boiler-service', style: 'primary' });
  expect(hero.slotVideo).toBe('https://media.test/tour.mp4');
  expect(hero.featuredFilled).toMatchObject({ kind: 'products' });
  expect(hero.featuredFilled.offerUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(canvas(page).locator('body')).toContainText('Boiler service');
  await page.screenshot({ path: 'docs/video-pages/browser-results/t05-hero-draft.png' });

  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => rowOf().published).toBe(true);

  const visitor = await visitorContext(browser, backend);
  const pub = await visitor.newPage();
  await pub.goto(`${BASE}/p/${rowOf().id}`);
  const heroEl = pub.locator('.pk-page').first();
  await expect(heroEl).toContainText('Boiler service', { timeout: 30_000 });
  await expect(heroEl).toContainText(/GBP 79/);
  await expect(heroEl).toContainText(/20/);
  await expect(pub.locator(`a[href="https://shop.test/boiler-service"]`).first()).toBeVisible();
  expect(await heroEl.evaluate((e) => e.outerHTML), 'the approved picture is on the hero').toContain(img('product'));
  const video = pub.locator('video').first();
  await expect.poll(() => video.evaluate((v) => v.currentSrc || v.src), { timeout: 20_000 }).toContain('tour.mp4');
  await video.evaluate((v) => { v.muted = true; return v.play(); });
  await expect.poll(() => video.evaluate((v) => ({ err: !!v.error, t: v.currentTime > 0.1 })), { timeout: 20_000 }).toEqual({ err: false, t: true });
  await pub.screenshot({ path: 'docs/video-pages/browser-results/t05-public-live-offer.png' });

  // the offer's last day has passed: a visitor whose clock is past it sees no badge (the server still holds the same page)
  const late = await visitorContext(browser, backend);
  const lp = await late.newPage();
  await lp.clock.setFixedTime(new Date(Date.now() + 40 * 86_400_000));
  await lp.goto(`${BASE}/p/${rowOf().id}`);
  await expect(lp.locator('.pk-page').first()).toContainText('Boiler service', { timeout: 30_000 });
  await expect(lp.locator('.pk-page').first()).toContainText(/GBP 79/);
  await expect(lp.locator('.pk-page').first()).not.toContainText(/20\s?%|20% off/);
  await lp.screenshot({ path: 'docs/video-pages/browser-results/t05-public-expired-offer.png' });
  await ctx.close(); await visitor.close(); await late.close();
});

test('T05 an item whose only offer is already over gets no offer badge, and an unapproved link is never used', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  const { modal, dlg } = await readWebsite(page);
  await approveAndFeature(dlg, { item: 'Drain unblock', video: false, boilerLink: false });
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  const hero = heroOf();
  expect(hero.headline).toBe('Drain unblock');
  expect(hero.chip).toBe('GBP 59');
  expect(JSON.stringify(hero)).not.toMatch(/CCTV|winter|evil-unapproved|Win a prize/i);
  // the item's own link was not approved, so its purchase address is not on the button
  expect(JSON.stringify(hero.buttons)).not.toContain('shop.test/drain');
  expect(hero.slotVideo).toBeUndefined();
  await ctx.close();
});
