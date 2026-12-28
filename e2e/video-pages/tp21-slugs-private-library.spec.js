/* global localStorage, location */
// VP-105 custom link names, VP-111 private pages, VP-031/038/039 account sync of the library, each in a real browser against the stand-in
// services (e2e/video-pages/support/backend.js). The three database updates are OFF by default in the stand-in (as before they are applied)
// and switched on per test with backend.features. NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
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
  const design = modal.getByRole('button', { name: /^Design$/ });
  if (await design.count()) await design.first().click();
  return modal;
}
const shown = async (browser, path) => {
  const ctx = await visitorContext(browser, backend);
  const v = await ctx.newPage();
  await v.goto(`${BASE}${path}`);
  return { ctx, v };
};

test('TP21 custom link name: claimed on save, opens at /p/<name>, a taken or reserved name is refused beside the field', async ({ browser }) => {
  backend.features.slugs = true;
  const a = seedPage(backend, { id: 'slugPage001', owner: OWNER, title: 'Joe pizza page', published: true });
  const b = seedPage(backend, { id: 'slugPage002', owner: OWNER, title: 'Second page', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  let modal = await openEditor(page, 'Joe pizza page');
  let box = modal.locator('[data-publish-panel]');
  await box.locator('summary').click();
  const slug = box.locator('[data-publish-field="slug"]');
  await slug.fill('Joes Pizza!');
  await expect(box.locator('[data-publish-error="slug"]')).toContainText('letters, numbers');
  await slug.fill('admin');
  await expect(box.locator('[data-publish-error="slug"]')).toContainText('reserved');
  await slug.fill('Joes-Pizza');
  await expect(box.locator('[data-slug-status]')).toContainText('Save the page to claim');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => a.slug, { timeout: 30_000 }).toBe('joes-pizza');
  await expect(box.locator('[data-slug-status]')).toContainText('/p/joes-pizza');
  await expect(modal.locator('a[href$="/p/joes-pizza"]').first()).toBeVisible();
  await box.screenshot({ path: 'docs/video-pages/browser-results/tp21-link-name.png' });

  // a visitor: the name opens the page, in any letter case, and the page id keeps working and is shown at the name
  const byName = await shown(browser, '/p/Joes-Pizza');
  await expect(byName.v.locator('.pk-page h1').first()).toBeVisible({ timeout: 30_000 });
  expect(new URL(byName.v.url()).pathname).toBe('/p/joes-pizza');
  await byName.ctx.close();
  const byId = await shown(browser, '/p/slugPage001?c=abcdef12');
  await expect(byId.v.locator('.pk-page h1').first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => byId.v.evaluate(() => location.pathname + location.search)).toBe('/p/joes-pizza?c=abcdef12');
  await byId.ctx.close();
  const unknown = await shown(browser, '/p/nobody-here');
  await expect(unknown.v.locator('body')).toContainText('Page not found', { timeout: 30_000 });
  await unknown.ctx.close();

  // a second page asking for the same name (other letter case) is refused beside the field and keeps its own link
  await page.reload();
  modal = await openEditor(page, 'Second page');
  box = modal.locator('[data-publish-panel]');
  await box.locator('summary').click();
  await box.locator('[data-publish-field="slug"]').fill('JOES-pizza');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(box.locator('[data-publish-error="slug"]')).toContainText('already taken', { timeout: 30_000 });
  expect(b.slug).toBeUndefined();
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp21-link-name-taken.png' });
  await ctx.close();
});

test('TP21 before the slug migration is applied: the name is saved in the page settings, says so, and nothing breaks', async ({ browser }) => {
  const a = seedPage(backend, { id: 'slugPage003', owner: OWNER, title: 'Pending name page', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openEditor(page, 'Pending name page');
  const box = modal.locator('[data-publish-panel]');
  await box.locator('summary').click();
  await box.locator('[data-publish-field="slug"]').fill('pending-name');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => a.config.publish?.slug, { timeout: 30_000 }).toBe('pending-name');
  expect(a.slug).toBeUndefined();
  await expect(box.locator('[data-slug-status]')).toContainText('goes live when custom links are switched on');
  await expect(modal.getByText('Could not save')).toHaveCount(0);
  const byName = await shown(browser, '/p/pending-name');
  await expect(byName.v.locator('body')).toContainText('Page not found', { timeout: 30_000 });
  await byName.ctx.close();
  const byId = await shown(browser, '/p/slugPage003');
  await expect(byId.v.locator('.pk-page h1').first()).toBeVisible({ timeout: 30_000 });
  await byId.ctx.close();
  await ctx.close();
});

test('TP21 private page: not offered until the database hides it; then visitors get "not found" and the owner keeps editing', async ({ browser }) => {
  const a = seedPage(backend, { id: 'privPage001', owner: OWNER, title: 'Secret page', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  let modal = await openEditor(page, 'Secret page');
  let box = modal.locator('[data-publish-panel]');
  await box.locator('summary').click();
  expect(await box.locator('[data-publish-field="visibility"] option').allTextContents()).toHaveLength(2);
  await expect(box).toContainText('Hiding a page from people who have its link is not available yet');

  // the database update is applied: the choice appears
  backend.features.privateOn = true;
  await page.reload();
  modal = await openEditor(page, 'Secret page');
  box = modal.locator('[data-publish-panel]');
  await box.locator('summary').click();
  await expect(box.locator('[data-publish-field="visibility"] option')).toHaveCount(3);
  await box.locator('[data-publish-field="visibility"]').selectOption('private');
  await expect(box).toContainText('Only you can see this page');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => a.config.publish?.visibility, { timeout: 30_000 }).toBe('private');
  await box.screenshot({ path: 'docs/video-pages/browser-results/tp21-private.png' });
  const hidden = await shown(browser, '/p/privPage001');
  await expect(hidden.v.locator('body')).toContainText('Page not found', { timeout: 30_000 });
  await expect(hidden.v.locator('.pk-page')).toHaveCount(0);
  await hidden.ctx.close();
  await expect(modal.getByLabel('Page title')).toBeVisible(); // the owner is still in the editor with the page

  // back to "anyone with the link": opens again
  await box.locator('[data-publish-field="visibility"]').selectOption('unlisted');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => a.config.publish?.visibility, { timeout: 30_000 }).toBe('unlisted');
  const open = await shown(browser, '/p/privPage001');
  await expect(open.v.locator('.pk-page h1').first()).toBeVisible({ timeout: 30_000 });
  await open.ctx.close();
  await ctx.close();
});

test('TP21 private page refused by the server while the database cannot hide it (a hand-made request)', async ({ browser }) => {
  const a = seedPage(backend, { id: 'privPage002', owner: OWNER, title: 'Direct call page', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`);
  const out = await page.evaluate(async () => {
    const r = await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer clerk-session:user_A' }, body: JSON.stringify({ action: 'save', pageId: 'privPage002', patch: { config: { publish: { visibility: 'private' } } } }) });
    return { status: r.status, body: await r.json() };
  });
  expect(out.status).toBe(409);
  expect(out.body.error.code).toBe('PRIVATE_UNAVAILABLE');
  expect(a.config.publish?.visibility).not.toBe('private');
  await ctx.close();
});

test('TP21 library follows the owner to another browser when the account table exists, and stays in this browser when it does not', async ({ browser }) => {
  backend.features.library = true;
  seedPage(backend, { id: 'libPage0001', owner: OWNER, title: 'Library sync page', published: true });
  const first = await ownerContext(browser, backend, OWNER);
  const p1 = await first.newPage();
  p1.on('dialog', (d) => d.accept());
  const m1 = await openEditor(p1, 'Library sync page');
  const lib1 = m1.locator('[data-library-panel]');
  await lib1.locator('summary').click();
  await lib1.getByLabel('Kit name').fill('Luna kit');
  await lib1.locator('[data-save-kit]').click();
  await lib1.getByLabel('Name for the saved section').fill('Pricing band');
  await lib1.locator('[data-save-section]').click();
  await lib1.getByLabel('Template name').fill('Luna look');
  await lib1.locator('[data-save-template]').click();
  await expect.poll(() => backend.tables.landing_page_library_items.map((r) => `${r.kind}:${r.name}`).sort(), { timeout: 30_000 }).toEqual(['brand_kit:Luna kit', 'section:Pricing band', 'template:Luna look']);
  expect(backend.tables.landing_page_library_items.every((r) => r.clerk_user_id === OWNER)).toBe(true);
  await expect(lib1.locator('[data-library-sync-note]')).toContainText('Saved to your account too');
  await lib1.screenshot({ path: 'docs/video-pages/browser-results/tp21-library-synced.png' });
  await first.close();

  // another computer: a fresh browser (empty localStorage), same account
  const second = await ownerContext(browser, backend, OWNER);
  const p2 = await second.newPage();
  p2.on('dialog', (d) => d.accept());
  const m2 = await openEditor(p2, 'Library sync page');
  const lib2 = m2.locator('[data-library-panel]');
  await lib2.locator('summary').click();
  await expect(lib2).toContainText('Luna kit', { timeout: 30_000 });
  await expect(lib2).toContainText('Pricing band');
  await expect(lib2).toContainText('Luna look');
  // deleting here removes it from the account too
  await lib2.locator('[data-delete-kit]').click();
  await expect.poll(() => backend.tables.landing_page_library_items.some((r) => r.kind === 'brand_kit'), { timeout: 30_000 }).toBe(false);
  // another owner never sees it
  const other = await ownerContext(browser, backend, 'user_B');
  const p3 = await other.newPage();
  await p3.goto(`${BASE}/`);
  const leaked = await p3.evaluate(async () => {
    const r = await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer clerk-session:user_B' }, body: JSON.stringify({ action: 'library', op: 'list' }) });
    return r.json();
  });
  expect(leaked).toMatchObject({ ok: true, sections: [], templates: [], kits: [] });
  await second.close(); await other.close();
});

test('TP21 library without the account table: still saved in this browser, and the panel says it is only here for now', async ({ browser }) => {
  seedPage(backend, { id: 'libPage0002', owner: OWNER, title: 'Local library page', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openEditor(page, 'Local library page');
  const lib = modal.locator('[data-library-panel]');
  await lib.locator('summary').click();
  await lib.getByLabel('Kit name').fill('Only here');
  await lib.locator('[data-save-kit]').click();
  await expect(lib.locator('[data-library-status]')).toContainText('Only here');
  await expect(lib.locator('[data-library-sync-note]')).toContainText('Kept in this browser for now');
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('vp-brand-kits:')))).toBe(true);
  expect(backend.tables.landing_page_library_items).toHaveLength(0);
  await ctx.close();
});
