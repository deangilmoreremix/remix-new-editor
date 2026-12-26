// "Check this page" box (VP-042/043/044/132/134) and the publish gate for classic pages, in the owner's studio.
// Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification.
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

test('TP14 the check lists a must-fix problem, the server refuses the same publish, and a fixed page publishes', async ({ browser }) => {
  const row = seedPage(backend, { id: 'checkPg001', owner: OWNER, title: 'Check me' });
  const hero = row.config.editor.content.find((c) => c.type === 'Hero');
  hero.props.headline = 'Hello {{firstname there';
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openEditor(page, 'Check me');
  const box = modal.locator('[data-quality-panel]');
  await box.locator('summary').click();
  await expect(box.locator('[data-quality-summary]')).toContainText('problem to fix before publishing', { timeout: 30_000 });
  await expect(box.locator('[data-severity="critical"]')).toContainText('broken {{token}}');
  await expect(box.locator('[data-severity="critical"]')).toContainText('How to fix');
  await expect(box.locator('[data-quality-assets]')).toContainText('Pictures and videos');
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp14-quality-blocked.png' });
  // the server refuses the same publish with the same reason
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('body')).toContainText('cannot be published yet', { timeout: 20_000 });
  expect(row.published).toBe(false);
  // fix the headline in the saved page and reopen: the check passes the data rules and the page publishes
  hero.props.headline = 'Hello there';
  await page.reload();
  const again = await openEditor(page, 'Check me');
  const box2 = again.locator('[data-quality-panel]');
  await box2.locator('summary').click();
  await expect(box2.locator('[data-quality-summary]')).not.toContainText('to fix before publishing', { timeout: 30_000 });
  await expect(box2.locator('[data-quality-summary]')).toContainText(/Ready to publish|All checks passed/);
  // the browser's own timings, only the measured ones
  await box2.getByRole('button', { name: 'Measure' }).click();
  await expect(box2.locator('[data-diagnostics]')).toContainText('not what every visitor will see');
  await again.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => row.published, { timeout: 30_000 }).toBe(true);
  await ctx.close();
});

test('TP14 a classic template page (no editor sections) is not called empty and can be published', async ({ browser }) => {
  const row = seedPage(backend, { id: 'classicPg01', owner: OWNER, title: 'Classic page', config: backend.templates.sanitizeConfig(backend.templates.defaultConfig('clean', { title: 'Classic page' })) });
  expect(row.config.editor).toBeFalsy();
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openEditor(page, 'Classic page');
  const box = modal.locator('[data-quality-panel]');
  await box.locator('summary').click();
  await expect(box.locator('[data-quality-summary]')).toContainText('All checks passed', { timeout: 30_000 });
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => row.published, { timeout: 30_000 }).toBe(true);
  await ctx.close();
});
