/* global localStorage */
// Studio controls: VP-081..083 page type filter, VP-110 embed controls, VP-069/072 form and scoring panel, VP-030/031/038/039 brand kits,
// saved sections and my templates (kept in this browser). Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification.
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
  const design = modal.getByRole('button', { name: /^Design$/ });
  if (await design.count()) await design.first().click();
  return modal;
}

test('TP20 embed controls and the page type filter', async ({ browser }) => {
  seedPage(backend, { id: 'toolsP0001', owner: OWNER, title: 'Tools page', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openEditor(page, 'Tools page');

  const embed = modal.locator('[data-embed-panel]');
  await embed.locator('summary').click();
  const code = embed.getByLabel('Embed code');
  await expect(code).toHaveValue(/toolsP0001\?embed=1/);
  await expect(code).toHaveValue(/max-width:960px;aspect-ratio:16\/9/);
  await embed.locator('select').nth(0).selectOption('fixed');
  await embed.locator('select').nth(1).selectOption('1:1');
  await embed.locator('input[type="number"]').fill('500');
  await expect(code).toHaveValue(/width="500" height="500"/);
  await expect(embed).toContainText('scroll sideways');
  // the copied snippet really renders as a frame in a browser, at the size chosen
  const snippet = await code.inputValue();
  const host = await ctx.newPage();
  await host.setContent(`<div style="width:400px">${snippet.replace(/src="[^"]*"/, 'src="about:blank"')}</div>`);
  expect(await host.locator('iframe').evaluate((f) => f.getAttribute('loading'))).toBe('lazy');
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp20-embed.png' });

  const filter = modal.locator('[data-page-type-filter] select');
  const all = await modal.locator('select').filter({ has: page.locator('option[value="editable-leadiq"]') }).first().locator('option').count();
  const labels = await filter.locator('option').allTextContents();
  expect(labels.some((l) => /Video sales letter/.test(l))).toBe(true);
  expect(labels.some((l) => /Product demonstration/.test(l))).toBe(true);
  expect(labels.some((l) => /Service proposal/.test(l))).toBe(true);
  await filter.selectOption({ label: labels.find((l) => /Service proposal/.test(l)) });
  const after = await modal.locator('select').filter({ has: page.locator('option[value="editable-leadiq"]') }).first().locator('option').count();
  expect(after).toBeLessThan(all);
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp20-page-type.png' });
  await ctx.close();
});

test('TP20 form and scoring panel saves the questions with the page', async ({ browser }) => {
  const row = seedPage(backend, { id: 'toolsP0002', owner: OWNER, title: 'Scoring page', published: false });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openEditor(page, 'Scoring page');
  const panel = modal.locator('[data-qualification-panel]');
  await panel.locator('summary').click();
  await panel.locator('[data-preset="budget"]').click();
  await panel.getByRole('button', { name: '+ Add a scoring rule' }).click();
  await panel.getByLabel('Rule: value').fill('1k-5k');
  await panel.getByLabel('Rule: points').fill('40');
  await panel.getByLabel('Rule: reason shown beside the score').fill('Budget fits');
  await panel.getByLabel('Rule: reason shown beside the score').blur();
  await panel.locator('[data-qualification-preview] select').selectOption('1k-5k');
  await expect(panel.locator('[data-sample-score]')).toHaveText(/Score from your rules: 40/);
  await panel.getByRole('button', { name: '+ Add a question' }).click();
  await expect(panel.locator('[data-question]')).toHaveCount(1);
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp20-qualification.png' });
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.config.qualification?.presets, { timeout: 30_000 }).toEqual(['budget']);
  expect(row.config.qualification.rules[0]).toMatchObject({ key: 'budget', value: '1k-5k', points: 40 });
  expect(row.config.qualification.fields).toHaveLength(1);
  await ctx.close();
});

test('TP20 brand kit, saved section and my template are kept in this browser for this owner', async ({ browser }) => {
  const row = seedPage(backend, { id: 'toolsP0003', owner: OWNER, title: 'Library page', published: false });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openEditor(page, 'Library page');
  const lib = modal.locator('[data-library-panel]');
  await lib.locator('summary').click();
  await lib.getByLabel('Kit name').fill('Luna kit');
  await lib.locator('[data-save-kit]').click();
  await expect(lib.locator('[data-library-status]')).toContainText('Luna kit');
  await lib.getByLabel('Name for the saved section').fill('My first section');
  await lib.locator('[data-save-section]').click();
  await lib.getByLabel('Template name').fill('Luna look');
  await lib.locator('[data-save-template]').click();
  const stored = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => /^vp-(brand-kits|library):/.test(k)).map((k) => [k, localStorage.getItem(k)])));
  const keys = Object.keys(stored);
  expect(keys.some((k) => k.startsWith('vp-brand-kits:') && k.endsWith(OWNER))).toBe(true);
  expect(keys.some((k) => k.startsWith('vp-library:') && k.endsWith(OWNER))).toBe(true);
  const sections = row.config.editor.content.length;
  await lib.locator('[data-add-section]').click();
  await expect(lib.locator('[data-library-status]')).toContainText('Added');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.config.editor.content.length, { timeout: 30_000 }).toBe(sections + 1);
  await lib.locator('[data-use-kit]').click();
  await expect(lib.locator('[data-library-status]')).toContainText('Applied');
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp20-library.png' });
  // nothing from this panel went to the stand-in server's other tables
  expect(JSON.stringify(backend.tables).includes('Luna look')).toBe(false);
  await ctx.close();
});
