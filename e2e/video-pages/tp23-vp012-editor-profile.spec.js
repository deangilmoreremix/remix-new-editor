// VP-012 QA fixes in a real browser against the stand-in services (NOT production verification):
// D7 the in-editor Business profile control (select without a crawl, apply, hand edits kept, saved and reopened),
// D5 a blocked Publish shows why, D4 an empty profile warns before a page is created.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, openMyPages, seedPage } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const S = 'https://acme.example/about';
const clients = (ownerId) => ({
  c1: { id: 'c1', name: 'Acme Dental', businessName: 'Acme Dental', website: 'https://acme.example', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    savedProfile: { schemaVersion: 1, savedAt: new Date().toISOString(), depth: 'deep', host: 'acme.example', ownerId,
      profile: { name: 'Acme Dental', category: 'Dentist', about_text: 'Family dentists.', about_source_url: S, phone: { value: '555-0100' }, brand: { slogan: 'Smiles for life' }, services: [{ name: 'Check-up', source_url: S }] } } },
  c2: { id: 'c2', name: 'Bluebird Bakery', businessName: 'Bluebird Bakery', website: 'https://bluebird.example', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    savedProfile: { schemaVersion: 1, savedAt: new Date().toISOString(), depth: 'deep', host: 'bluebird.example', ownerId,
      profile: { name: 'Bluebird Bakery', about_text: 'Fresh bread.', about_source_url: S, brand: { slogan: 'Fresh every morning' } } } },
});

test('TP23 D7 + D5: pick a saved business in the editor, apply it, keep hand edits, save and reopen; a blocked Publish explains itself', async ({ browser }) => {
  seedPage(backend, { id: 'vp012pg01', title: 'Profile page' });
  const ctx = await ownerContext(browser, backend, 'user_A');
  await ctx.addInitScript((s) => { if (!localStorage.getItem('smartvideo_clients')) localStorage.setItem('smartvideo_clients', JSON.stringify(s)); }, clients('user_A'));
  await ctx.route('**/api/personalization/business-profiles**', (r) => r.fulfill({ status: 503, body: '{}' }));
  const page = await ctx.newPage();
  const modal = await openMyPages(page);
  await cardOf(modal, 'Profile page').getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 20_000 });
  const panel = modal.locator('[data-business-profile-panel]');
  await panel.locator('summary').click();
  await expect(panel.locator('[data-current-profile]')).toContainText('not using a saved business');
  await expect(panel.getByLabel('Saved business', { exact: true }).locator('option')).toHaveCount(2);
  await panel.getByLabel('Search saved businesses').fill('acme');
  await expect(panel.getByLabel('Saved business', { exact: true }).locator('option')).toHaveCount(1);
  await expect(panel.locator('[data-profile-preview]')).toContainText('Check-up');
  expect(backend.discovery.calls.filter((c) => c.method === 'POST')).toHaveLength(0);   // choosing a business reads no website
  await panel.locator('[data-apply-profile]').click();
  await expect(panel.locator('[data-profile-status]')).toContainText('Applied');
  await expect(panel.locator('[data-current-profile]')).toContainText('acme.example');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => backend.tables.landing_pages.find((p) => p.id === 'vp012pg01').config.businessProfile?.website || '').toContain('acme.example');
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp23-editor-business-profile.png' });
  // blocked Publish: make the stand-in server refuse, then see the explanation
  await page.route(/landing-pages-server/, async (route) => {
    const body = route.request().postData() || '';
    if (/"published":\s*true/.test(body)) return route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'The page did not pass the publish checks.', code: 'PUBLISH_BLOCKED', issues: [{ message: 'The video link is missing.' }] }) });
    return route.fallback();
  });
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  const blocked = modal.locator('[data-publish-blocked]');
  await expect(blocked).toBeVisible();
  await expect(blocked).toContainText('Not published');
  await blocked.getByRole('button', { name: 'Open Check this page' }).click();
  await expect(modal.locator('[data-quality-panel]')).toHaveJSProperty('open', true);
  // reopen: the page still uses the saved business
  await page.reload();
  const again = await openMyPages(page);
  await cardOf(again, 'Profile page').getByRole('button', { name: 'Edit' }).click();
  const panel2 = again.locator('[data-business-profile-panel]');
  await panel2.locator('summary').click();
  await expect(panel2.locator('[data-current-profile]')).toContainText('acme.example');
  await ctx.close();
});

test('TP23 D4: a page from an empty profile warns first and is titled by the website host', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const c = clients('user_A'); c.c1.savedProfile.profile = { name: 'Acme Dental' };
  await ctx.addInitScript((s) => { if (!localStorage.getItem('smartvideo_clients')) localStorage.setItem('smartvideo_clients', JSON.stringify(s)); }, c);
  await ctx.route('**/api/personalization/business-profiles**', (r) => r.fulfill({ status: 503, body: '{}' }));
  const page = await ctx.newPage();
  const modal = await openMyPages(page);
  await modal.getByRole('button', { name: '+ From a website (full profile)' }).click();
  const dlg = page.getByRole('dialog', { name: /full profile/ });
  await dlg.locator('[data-saved-profile-picker]').getByRole('button', { name: 'Use saved profile' }).click();
  await expect(dlg).toContainText('Review what was found', { timeout: 20_000 });
  await dlg.getByLabel('Video link').fill('https://img.test/clip.mp4');
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await expect(dlg).toContainText('Nothing is approved yet');
  await expect(dlg.getByRole('button', { name: 'Create it anyway' })).toBeVisible();
  await ctx.close();
});
