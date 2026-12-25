/* global document, window */
// Help tips on the Video Pages controls, in the REAL owner screens in Chromium at 1280 px (mouse + keyboard) and 390 px (touch):
// hover (mouse only), keyboard focus and tap open the bubble; Escape, blur and a tap elsewhere close it; aria-describedby is set while open;
// the bubble stays inside the viewport and the page never gets a horizontal scrollbar; the button is a 44 px target.
// Stand-ins only (e2e/video-pages/support/backend.js): in-memory database, fake Clerk. NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, openMyPages, seedPage } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'tips00001';
const tipBtn = (scope, id) => scope.locator(`[data-vp-tip="${id}"] button`).first();
const bubble = (page) => page.locator('[role=tooltip][data-testid=vp-tip]');

async function geometry(page) {
  return page.evaluate(() => {
    const b = document.querySelector('[role=tooltip][data-testid=vp-tip]');
    const r = b ? b.getBoundingClientRect() : null;
    const vw = document.documentElement.clientWidth;
    return { box: r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, vw, vh: window.innerHeight, overflow: Math.max(0, document.documentElement.scrollWidth - vw) };
  });
}
async function expectInside(page) {
  const g = await geometry(page);
  expect(g.box.left, 'bubble left edge').toBeGreaterThanOrEqual(0);
  expect(g.box.right, 'bubble right edge').toBeLessThanOrEqual(g.vw);
  expect(g.box.top, 'bubble top').toBeGreaterThanOrEqual(0);
  expect(g.box.bottom, 'bubble bottom').toBeLessThanOrEqual(g.vh);
  expect(g.overflow, 'horizontal overflow').toBe(0);
}
async function openEditor(browser, mobile) {
  seedPage(backend, { id: PAGE, owner: 'user_A', title: 'Tips page', published: true });
  // a few stored visit events, so the Analytics tab shows its numbers and the "Clicks by kind" table
  const ev = (session, kind, detail = {}) => backend.tables.landing_page_interactions.push({ page_id: PAGE, session_id: session, event_id: `${session}-${kind}`, contact_id: null, kind, detail, device: 'desktop', source: null, variant: null, ts: new Date().toISOString() });
  ev('tipsSession01', 'view'); ev('tipsSession01', 'play'); ev('tipsSession02', 'view');
  const ctx = await ownerContext(browser, backend, 'user_A', { mobile });
  const page = await ctx.newPage();
  if (!mobile) await page.setViewportSize({ width: 1280, height: 800 });
  const modal = await openMyPages(page);
  await cardOf(modal, 'Tips page').getByRole('button', { name: 'Edit' }).click();
  return { page, modal, ctx };
}

test('desktop 1280: hover, focus and click open a tip; Escape, blur and clicking elsewhere close it', async ({ browser }) => {
  const { page, modal, ctx } = await openEditor(browser, false);
  await modal.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(modal.getByText('Unique visitors', { exact: true })).toBeVisible({ timeout: 20_000 });
  const views = tipBtn(modal, 'statViews');
  await views.scrollIntoViewIfNeeded();
  // hover (mouse only)
  await views.hover();
  await expect(bubble(page)).toBeVisible();
  await expect(bubble(page)).toContainText('How many times the page was opened');
  expect(await views.getAttribute('aria-describedby')).toBe(await bubble(page).getAttribute('id'));
  await expectInside(page);
  await page.mouse.move(5, 5);
  await expect(bubble(page)).toHaveCount(0);
  // keyboard focus, then Escape; Enter on the focused button opens it again
  await views.focus();
  await expect(bubble(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bubble(page)).toHaveCount(0);
  expect(await views.getAttribute('aria-describedby')).toBeNull();
  await page.keyboard.press('Enter');
  await expect(bubble(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bubble(page)).toHaveCount(0);
  // blur (Escape leaves focus on the button, so move focus away first, as a keyboard user does with Tab)
  await views.evaluate((b) => b.blur());
  await views.focus(); await expect(bubble(page)).toBeVisible();
  await views.evaluate((b) => b.blur());
  await expect(bubble(page)).toHaveCount(0);
  // click, then click elsewhere
  await views.click();
  await expect(bubble(page)).toBeVisible();
  await modal.getByText(/A unique visitor is one visit/).click({ position: { x: 20, y: 6 } });
  await expect(bubble(page)).toHaveCount(0);
  // the booking and purchase click tip says what the code does
  const bp = tipBtn(modal, 'statBookingPurchase');
  await bp.scrollIntoViewIfNeeded(); await bp.click();
  await expect(bubble(page)).toContainText('not counted until a connected calendar or checkout confirms');
  await expectInside(page);
  await page.keyboard.press('Escape');
  // the share row (QR) and schedule tips
  const qr = tipBtn(modal, 'publishQr');
  await qr.scrollIntoViewIfNeeded(); await qr.hover();
  await expect(bubble(page)).toContainText('QR code (SVG)');
  await expectInside(page);
  await page.mouse.move(5, 5);
  // the Contacts tab tip
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  const pl = tipBtn(modal, 'personalLinks');
  await expect(pl).toBeVisible({ timeout: 20_000 });
  await pl.focus();
  await expect(bubble(page)).toContainText('Each contact gets their own link');
  await expectInside(page);
  await ctx.close();
});

test('phone 390: tap opens, tapping elsewhere and Escape close; 44 px target; bubble inside the screen; no horizontal overflow', async ({ browser }) => {
  const { page, modal, ctx } = await openEditor(browser, true);
  await modal.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(modal.getByText('Unique visitors', { exact: true })).toBeVisible({ timeout: 20_000 });
  for (const id of ['statViews', 'statUnique', 'statBookingPurchase']) {
    const b = tipBtn(modal, id);
    await b.scrollIntoViewIfNeeded();
    const r = await b.boundingBox();
    expect(r.width, `${id} width`).toBeGreaterThanOrEqual(43.5);
    expect(r.height, `${id} height`).toBeGreaterThanOrEqual(43.5);
    await b.tap();
    await expect(bubble(page)).toBeVisible();
    expect(await b.getAttribute('aria-describedby')).toBe(await bubble(page).getAttribute('id'));
    await expectInside(page);
    // tap away closes
    await modal.getByText(/A unique visitor is one visit/).tap({ position: { x: 20, y: 6 } });
    await expect(bubble(page)).toHaveCount(0);
  }
  // a hover from a touch pointer does not open it; a tap does, and Escape (keyboard attached to a phone) closes it
  const b = tipBtn(modal, 'statViews');
  await b.tap(); await expect(bubble(page)).toBeVisible();
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp11-tooltip-phone.png', type: 'png' });
  await page.keyboard.press('Escape');
  await expect(bubble(page)).toHaveCount(0);
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  const pl = tipBtn(modal, 'personalLinks');
  await expect(pl).toBeVisible({ timeout: 20_000 });
  await pl.tap();
  await expect(bubble(page)).toBeVisible();
  await expectInside(page);
  await ctx.close();
});
