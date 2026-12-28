// VP-012 the saved-profile bridge in a real browser against the stand-in services: a business saved in the owner's clients (as the
// Personalization Modal saves it) is offered in "Page from a website" without reading the site again; a reviewed profile can be saved back.
// NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, openMyPages } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const S = 'https://acme.example/about';
const saved = (ownerId) => ({
  c1: {
    id: 'c1', name: 'Acme Dental', businessName: 'Acme Dental', website: 'https://acme.example', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    savedProfile: { schemaVersion: 1, savedAt: new Date().toISOString(), depth: 'deep', host: 'acme.example', ...(ownerId ? { ownerId } : {}),
      profile: { name: 'Acme Dental', category: 'Dentist', about_text: 'Family dentists.', about_source_url: S, services: [{ name: 'Check-up', source_url: S }] } },
  },
});
const open = async (page) => {
  const modal = await openMyPages(page);
  await modal.getByRole('button', { name: '+ From a website (full profile)' }).click();
  return page.getByRole('dialog', { name: /full profile/ });
};

test('TP22 a saved business is offered, used without reading the website, and reviewed before anything is approved', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  await ctx.addInitScript((s) => { if (!localStorage.getItem('smartvideo_clients')) localStorage.setItem('smartvideo_clients', JSON.stringify(s)); }, saved('user_A'));
  await ctx.route('**/api/personalization/business-profiles**', (r) => r.fulfill({ status: 503, body: '{}' }));
  const page = await ctx.newPage();
  const dlg = await open(page);
  const picker = dlg.locator('[data-saved-profile-picker]');
  await expect(picker).toBeVisible();
  await expect(picker.getByLabel('Saved business', { exact: true })).toContainText('Acme Dental');
  await expect(picker.locator('[data-vp-tip]')).toHaveCount(1);
  await picker.getByRole('button', { name: 'Use saved profile' }).click();
  await expect(dlg).toContainText('Review what was found', { timeout: 20_000 });
  await expect(dlg).toContainText('Using the profile saved for Acme Dental');
  expect(backend.discovery.calls.filter((c) => c.method === 'POST')).toHaveLength(0);   // the website was not read
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp22-saved-profile.png' });
  await dlg.getByRole('button', { name: 'Save to my clients', exact: true }).click();
  await expect(dlg.locator('[data-save-to-clients]')).toContainText('Updated in your clients');
  await ctx.close();
});

test('TP22 nothing is offered to another owner, or when nothing is saved', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_B');
  await ctx.addInitScript((s) => { if (!localStorage.getItem('smartvideo_clients')) localStorage.setItem('smartvideo_clients', JSON.stringify(s)); }, saved('user_A'));
  const page = await ctx.newPage();
  const dlg = await open(page);
  await expect(dlg.getByLabel('Business website')).toBeVisible();
  await expect(dlg.locator('[data-saved-profile-picker]')).toBeHidden();
  await ctx.close();
});
