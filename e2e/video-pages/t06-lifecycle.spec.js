// T06: create / edit / save / reopen / publish / unpublish, undo/redo, stale-update protection, the Video Pages window from navigation, existing templates.
// Stand-in services only (e2e/video-pages/support/backend.js): this is NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openPickerFromStudio, openMyPages, seedPage, CLIP, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

async function chooseLinkAndDesign(page, picker, design) {
  const chooser = page.locator('[data-video-chooser]');
  if (!(await chooser.count())) await picker.getByRole('button', { name: /^(Choose|Change) video$|^Choose a video$/ }).first().click();
  await chooser.getByLabel('Video link').fill(CLIP);
  await chooser.getByRole('button', { name: 'Use link' }).click();
  await expect(picker.locator('[data-picker-video]')).toBeVisible();
  await picker.getByText(design, { exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Save as my page' })).toBeVisible({ timeout: 30_000 });
}
const canvas = (page) => page.frames().find((f) => f.url() === 'about:srcdoc');

test('T06a the Video Pages window opens from navigation and the existing templates load', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  const picker = await openPickerFromStudio(page, 'explore');
  await expect(picker).toContainText('Choose a landing page');
  for (const name of ['Editable landing page', 'Neon lead-gen', 'Clean SaaS', 'Bold red outreach', 'Luxury concierge']) await expect(picker.getByText(name, { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: 'docs/video-pages/browser-results/t06a-picker.png' });
  await ctx.close();
});

const cardOf = (modal, text) => modal.locator('div.rounded-2xl').filter({ hasText: text }).filter({ hasText: /Edit/ }).last();
const HEADLINE = 'Spring plumbing offer for Acme';

/** The visible field (inside the picker) holding `current`; the Puck side panel keeps hidden copies. */
async function fieldWith(page, current, root = '[data-landing-picker]') {
  const all = page.locator(`${root} textarea, ${root} input:not([type=radio]):not([type=checkbox])`);
  for (let i = 0; i < await all.count(); i++) { const f = all.nth(i); if (await f.isVisible() && (typeof current === 'string' ? (await f.inputValue()) === current : current.test(await f.inputValue()))) return f; }
  return null;
}

test('T06b create, edit, undo/redo, save, publish, reopen, unpublish', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const picker = await openPickerFromStudio(page, 'explore');
  await chooseLinkAndDesign(page, picker, 'Editable landing page');
  await expect.poll(() => !!canvas(page), { timeout: 20_000 }).toBe(true);
  await canvas(page).locator('h1').first().click();
  const original = await canvas(page).locator('h1').first().innerText();
  const field = await fieldWith(page, /smarter way/i);
  expect(field, 'hero headline field').not.toBeNull();
  await field.fill(HEADLINE);
  await expect(canvas(page).locator('h1').first()).toContainText(HEADLINE);
  // undo / redo (the editor's own buttons)
  await page.locator('[data-landing-picker] button[title="undo"], [data-landing-picker] button[aria-label="undo"]').first().click();
  await expect(canvas(page).locator('h1').first()).not.toContainText(HEADLINE);
  await page.locator('[data-landing-picker] button[title="redo"], [data-landing-picker] button[aria-label="redo"]').first().click();
  await expect(canvas(page).locator('h1').first()).toContainText(HEADLINE);
  void original;

  await page.getByRole('button', { name: 'Save as my page' }).click();
  await expect(picker).toContainText('Saved to Video Pages', { timeout: 60_000 });
  let row = backend.tables.landing_pages[0];
  expect(row.published).toBe(false);
  expect(row.clerk_user_id).toBe('user_A');
  expect(JSON.stringify(row.config.editor)).toContain(HEADLINE);
  // a draft is invisible to visitors
  const visitor = await visitorContext(browser, backend);
  const pub = await visitor.newPage();
  await pub.goto(`${BASE}/p/${row.id}`);
  await expect(pub.locator('h1').first()).not.toContainText(HEADLINE);
  await expect(pub.locator('body')).toContainText(/not found|no longer|unavailable|doesn.t exist/i);
  await picker.getByRole('button', { name: /Publish and copy link/i }).click();
  await expect(picker).toContainText('and published.', { timeout: 30_000 });
  row = backend.tables.landing_pages[0];
  expect(row.published).toBe(true);
  await pub.reload();
  await expect(pub.locator('h1').first()).toContainText(HEADLINE, { timeout: 30_000 });
  const video = pub.locator('video').first();
  await expect.poll(() => video.evaluate((v) => ({ err: !!v.error, ready: v.readyState > 0 })), { timeout: 30_000 }).toEqual({ err: false, ready: true });
  await pub.screenshot({ path: 'docs/video-pages/browser-results/t06b-public-published.png' });

  // reopen from My pages (a fresh page load), edit, unpublish
  await page.reload();
  const modal = await openMyPages(page, 'explore');
  await expect(modal).toContainText('Live');
  await modal.getByRole('button', { name: 'Edit' }).first().click();
  await expect(modal.getByRole('button', { name: 'Unpublish' })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => !!canvas(page), { timeout: 20_000 }).toBe(true);
  await expect(canvas(page).locator('h1').first()).toContainText(HEADLINE);
  await page.screenshot({ path: 'docs/video-pages/browser-results/t06b-reopened-editor.png' });
  await modal.getByRole('button', { name: 'Unpublish' }).click();
  await expect.poll(() => backend.tables.landing_pages[0].published).toBe(false);
  await pub.reload();
  await expect(pub.locator('body')).toContainText(/not found|no longer|unavailable|doesn.t exist/i);
  await expect(pub.locator('h1').first()).not.toContainText(HEADLINE);
  await ctx.close(); await visitor.close();
});

test('T06c studio editor: an edit made while a save is in flight stays unsaved; an empty page cannot be published', async ({ browser }) => {
  const row = seedPage(backend, { id: 'stalePg01', title: 'First title' });
  const empty = seedPage(backend, { id: 'emptyPg01', title: 'Empty page' });
  empty.config = { ...empty.config, editor: { content: [], root: { props: {} } } };
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  const modal = await openMyPages(page);
  await expect(modal).toContainText('First title');
  await cardOf(modal, 'First title').getByRole('button', { name: 'Edit' }).click();
  const title = modal.getByLabel('Page title');
  await expect(title).toBeVisible({ timeout: 20_000 });
  // hold the server save so a second edit lands while it is in flight
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route(/landing-pages-server/, async (route) => { await gate; await route.fallback(); });
  await title.fill('Second title');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await title.fill('Third title');
  release();
  await expect.poll(() => backend.tables.landing_pages.find((p) => p.id === row.id).title).toBe('Second title');
  await expect(modal).toContainText('Unsaved changes');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => backend.tables.landing_pages.find((p) => p.id === row.id).title).toBe('Third title');
  await expect(modal).not.toContainText('Unsaved changes');

  // the quality gate refuses an empty page, says why, and the page stays a draft
  await modal.getByRole('button', { name: /All pages/ }).click();
  page.on('dialog', (d) => d.accept());
  await cardOf(modal, 'Empty page').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('body')).toContainText(/no sections/i, { timeout: 15_000 });
  expect(backend.tables.landing_pages.find((p) => p.id === empty.id).published).toBe(false);
  await page.screenshot({ path: 'docs/video-pages/browser-results/t06c-publish-blocked.png' });
  await ctx.close();
});
