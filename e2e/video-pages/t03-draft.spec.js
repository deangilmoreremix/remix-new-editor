// T03 a draft from the approved profile in a chosen design: editable, saved, reopened, published.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, BASE } from './support/fixtures.js';
import { discoveryAnswer } from './support/site.js';
import { readWebsite, waitForEditor, canvas, cardOf, fieldWith } from './support/flow.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); backend.discovery.next = { body: discoveryAnswer() }; });
test.afterAll(async () => { await closeServerModules(); });
const rowOf = () => backend.tables.landing_pages[0];
const NEW_HEADLINE = 'Leeds plumbers you can trust';

test('T03 choose a design, create the draft, edit, save, reopen and publish', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const { modal, dlg } = await readWebsite(page);
  await dlg.locator('[data-approve-all]').click();
  const radios = dlg.locator('input[name="vp-design"]');
  const n = await radios.count();
  expect(n).toBeGreaterThanOrEqual(2);
  const names = await dlg.locator('[data-designs] label').evaluateAll((l) => l.map((x) => x.querySelector('span span').textContent));
  expect(await radios.nth(0).isChecked()).toBe(true);   // the best match is preselected
  await radios.nth(1).check();
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  const tpl = backend.templates.TEMPLATES.find((t) => t.name === names[1]);
  expect(tpl, `design ${names[1]}`).toBeTruthy();
  expect(rowOf().config.template).toBe(tpl.id);
  expect(rowOf().published).toBe(false);
  expect(rowOf().source).toMatchObject({ from: 'website' });

  // edit the hero headline in the real editor
  const hero = rowOf().config.editor.content.find((c) => c.type === 'Hero').props;
  await canvas(page).locator('h1').first().click();
  const field = await fieldWith(page, hero.headline, '[data-my-video-pages]');
  expect(field, 'the hero headline field').not.toBeNull();
  await field.fill(NEW_HEADLINE);
  await expect(canvas(page).locator('h1').first()).toContainText(NEW_HEADLINE);
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => JSON.stringify(rowOf().config.editor)).toContain(NEW_HEADLINE);
  await page.screenshot({ path: 'docs/video-pages/browser-results/t03-edited-draft.png' });

  // reload, reopen: the edit and the chosen design are still there
  await page.reload();
  const again = await openMyPages(page);
  await expect(again).toContainText('Draft');
  await cardOf(again, 'Acme Plumbing').getByRole('button', { name: 'Edit' }).click();
  await waitForEditor(page, again);
  await expect(canvas(page).locator('h1').first()).toContainText(NEW_HEADLINE);
  expect(rowOf().config.template).toBe(tpl.id);

  // a visitor cannot see the draft; after Publish they see the edit
  const visitor = await visitorContext(browser, backend);
  const pub = await visitor.newPage();
  await pub.goto(`${BASE}/p/${rowOf().id}`);
  await expect(pub.locator('body')).not.toContainText(NEW_HEADLINE);
  await again.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => rowOf().published).toBe(true);
  await pub.reload();
  await expect(pub.locator('.pk-page h1').first()).toContainText(NEW_HEADLINE, { timeout: 30_000 });
  await pub.screenshot({ path: 'docs/video-pages/browser-results/t03-public.png' });
  await ctx.close(); await visitor.close();
});
