/* global getComputedStyle */
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, BASE } from './support/fixtures.js';
import { discoveryAnswer } from './support/site.js';
import { readWebsite, waitForEditor, canvas, cardOf } from './support/flow.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); backend.discovery.next = { body: discoveryAnswer() }; });
test.afterAll(async () => { await closeServerModules(); });


const rowOf = () => backend.tables.landing_pages[0];
const headingFont = (frameOrPage) => frameOrPage.locator('h1').first().evaluate((h) => getComputedStyle(h).fontFamily);

test('T02 approved brand colours and fonts are applied, saved, reopened and shown to visitors; a rejected colour is not', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const { modal, dlg } = await readWebsite(page);
  await dlg.locator('[data-approve-all]').click();
  await dlg.locator('[data-approve="brand.fonts"]').check();
  await dlg.locator('[data-colour="#facc15"]').uncheck();   // the owner turns one colour off
  await page.screenshot({ path: 'docs/video-pages/browser-results/t02-brand-review.png' });
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  const cfg = rowOf().config;
  expect(cfg.brandKit.colors).toEqual(expect.arrayContaining(['#1d4ed8', '#e11d48']));
  expect(cfg.brandKit.colors).not.toContain('#facc15');
  expect(cfg.brandKit.fonts).toEqual(['poppins', 'inter']);
  expect(cfg.editor.root.props).toMatchObject({ accent: '#1d4ed8', headingFont: 'poppins', bodyFont: 'inter' });
  expect(await headingFont(canvas(page))).toMatch(/poppins/i);
  await page.screenshot({ path: 'docs/video-pages/browser-results/t02-draft-branded.png' });

  // saved, then persisted through a full reload and reopened
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(modal).toContainText('Saved');
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => rowOf().published).toBe(true);
  await page.reload();
  const again = await openMyPages(page);
  await cardOf(again, 'Acme Plumbing').getByRole('button', { name: 'Edit' }).click();
  await waitForEditor(page, again);
  expect(rowOf().config.editor.root.props).toMatchObject({ accent: '#1d4ed8', headingFont: 'poppins', bodyFont: 'inter' });
  expect(rowOf().config.brandKit.colors).not.toContain('#facc15');
  expect(await headingFont(canvas(page))).toMatch(/poppins/i);

  const visitor = await visitorContext(browser, backend);
  const pub = await visitor.newPage();
  await pub.goto(`${BASE}/p/${rowOf().id}`);
  await expect(pub.locator('.pk-page h1').first()).toBeVisible({ timeout: 30_000 });
  expect(await headingFont(pub)).toMatch(/poppins/i);
  const html = (await pub.locator('.pk-page').first().evaluate((e) => e.outerHTML)).toLowerCase();
  expect(html).not.toContain('#facc15');
  await ctx.close(); await visitor.close();
});

test('T02 fonts left unticked are not applied', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  const { modal, dlg } = await readWebsite(page);
  await dlg.locator('[data-approve-all]').click();
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  const props = rowOf().config.editor.root.props;
  expect(JSON.stringify(props)).not.toMatch(/poppins/i);
  expect(await headingFont(canvas(page))).not.toMatch(/poppins/i);
  await ctx.close();
});
