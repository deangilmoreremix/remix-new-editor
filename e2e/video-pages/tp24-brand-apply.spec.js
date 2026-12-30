// Task 02 in a real browser against the stand-in services (NOT production verification):
// saved business -> "Apply brand colours and fonts" in the editor's Business profile control, recorded in brandKit.applied,
// a colour changed by hand is kept when the confirm is declined, and save + reopen keep the brand.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, openMyPages, seedPage } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const clients = (ownerId) => ({
  c1: { id: 'c1', name: 'Acme Dental', businessName: 'Acme Dental', website: 'https://acme.example', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    savedProfile: { schemaVersion: 1, savedAt: new Date().toISOString(), depth: 'deep', host: 'acme.example', ownerId,
      profile: { name: 'Acme Dental', about_text: 'Family dentists.', about_source_url: 'https://acme.example/about', brand: { slogan: 'Smiles for life' }, video_pages: { brand: { colors: ['#b45309', '#0f766e'] } } } } },
});
const row = () => backend.tables.landing_pages.find((p) => p.id === 'tp24pg01');

test('TP24: apply a saved business brand, keep a hand-changed colour when declined, save and reopen', async ({ browser }) => {
  seedPage(backend, { id: 'tp24pg01', title: 'Brand page' });
  const ctx = await ownerContext(browser, backend, 'user_A');
  await ctx.addInitScript((s) => { if (!localStorage.getItem('smartvideo_clients')) localStorage.setItem('smartvideo_clients', JSON.stringify(s)); }, clients('user_A'));
  await ctx.route('**/api/personalization/business-profiles**', (r) => r.fulfill({ status: 503, body: '{}' }));
  const page = await ctx.newPage();
  const modal = await openMyPages(page);
  await cardOf(modal, 'Brand page').getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 20_000 });
  const panel = modal.locator('[data-business-profile-panel]');
  await panel.locator('summary').click();
  await panel.locator('[data-apply-brand]').click();
  await expect(panel.locator('[data-profile-status]')).toContainText('Brand colours and fonts applied');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row().config.brandKit?.applied?.accent || '').toMatch(/^#[0-9a-f]{6}$/);
  const accent = row().config.editor.root.props.accent;
  expect(accent).not.toBe('#2563eb');
  expect(row().config.editor.root.props.secondary).toMatch(/^#[0-9a-f]{6}$/);
  // the owner changes the accent by hand (stand-in row edit), reopens and applies again, declining to replace it
  row().config.editor.root.props.accent = '#123456';
  await page.reload();
  const again = await openMyPages(page);
  await cardOf(again, 'Brand page').getByRole('button', { name: 'Edit' }).click();
  const panel2 = again.locator('[data-business-profile-panel]');
  await panel2.locator('summary').click();
  let asked = '';
  page.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
  await panel2.locator('[data-apply-brand]').click();
  await expect(panel2.locator('[data-profile-status]')).toContainText('Kept your own accent colour');
  expect(asked).toContain('accent colour');
  await again.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row().config.editor.root.props.accent).toBe('#123456');   // declined: the hand colour survives
  await ctx.close();
});
