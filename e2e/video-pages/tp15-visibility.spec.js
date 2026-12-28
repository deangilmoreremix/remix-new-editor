// Section visibility controls and conditional content (VP-040/054): public page by device, generic link and personal link; badge in the editor.
// Stand-in services only (e2e/video-pages/support/backend.js): NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PAGE = 'visPage001'; const ANN = 'annContact1'; const OWNER = 'user_A';
const block = (id, title, showWhen) => ({ type: 'TextBlock', props: { id, eyebrow: '', title, text: `${title} body`, align: 'center', anchor: '', ...(showWhen ? { showWhen } : {}) } });

function seed() {
  const row = seedPage(backend, { id: PAGE, owner: OWNER, title: 'Visibility page', published: true });
  const hero = row.config.editor.content.find((c) => c.type === 'Hero');
  hero.props.showForm = 'no';
  row.config.editor.content = [hero,
    block('t-plain', 'PLAIN-SECTION'),
    block('t-personal', 'ONLY-PERSONAL', { personal: 'yes' }),
    block('t-generic', 'ONLY-GENERIC', { personal: 'no' }),
    block('t-phone', 'NOT-ON-PHONE', { mobile: false }),
    block('t-annco', 'ONLY-ANNCO', { key: 'company', op: 'equals', value: 'annco' }),
    block('t-ended', 'ENDED-WINDOW', { before: '2020-01-01' }),
    block('t-future', 'NOT-YET', { after: '2999-01-01' }),
  ];
  backend.tables.landing_page_contacts.push({ id: ANN, page_id: PAGE, clerk_user_id: OWNER, created_at: new Date().toISOString(), external: null, fields: { firstname: 'Ann', company: 'Annco', email: 'ann-private@annco.test' } });
}
const text = (p) => p.locator('.pk-page').first().innerText();

test('TP15 generic link, personal link, phone and desktop each see only the sections their rules allow', async ({ browser }) => {
  seed();
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.setViewportSize({ width: 1280, height: 900 });
  await v.goto(`${BASE}/p/${PAGE}`);
  await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 30_000 });
  await expect(v.locator('body')).toContainText('PLAIN-SECTION');
  let t = await text(v);
  expect(t).toContain('ONLY-GENERIC'); expect(t).toContain('NOT-ON-PHONE');
  for (const hidden of ['ONLY-PERSONAL', 'ONLY-ANNCO', 'ENDED-WINDOW', 'NOT-YET']) expect(t, `${hidden} on the generic link`).not.toContain(hidden);
  // a section taken out by a rule is not in the page's markup either (not merely styled away)
  const html = await v.locator('.pk-page').first().evaluate((e) => e.outerHTML);
  for (const hidden of ['ONLY-PERSONAL', 'ONLY-ANNCO', 'ENDED-WINDOW', 'NOT-YET']) expect(html, `${hidden} markup`).not.toContain(hidden);
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp15-generic-desktop.png' });

  // the same link on a phone: the device rule hides the section with CSS
  await v.setViewportSize({ width: 390, height: 800 });
  await expect(v.getByText('NOT-ON-PHONE', { exact: true })).toBeHidden();
  await expect(v.getByText('ONLY-GENERIC', { exact: true })).toBeVisible();
  await v.setViewportSize({ width: 1280, height: 900 });
  await expect(v.getByText('NOT-ON-PHONE', { exact: true })).toBeVisible();

  // Ann's personal link: personal-only and company-matched sections appear, generic-only goes
  await v.goto(`${BASE}/p/${PAGE}?c=${ANN}`);
  await expect(v.locator('body')).toContainText('ONLY-PERSONAL', { timeout: 30_000 });
  t = await text(v);
  expect(t).toContain('ONLY-ANNCO'); expect(t).toContain('PLAIN-SECTION'); expect(t).not.toContain('ONLY-GENERIC');
  for (const hidden of ['ENDED-WINDOW', 'NOT-YET']) expect(t).not.toContain(hidden);
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp15-personal-desktop.png' });
  await visitor.close();
});

test('TP15 in the editor a hidden section is still drawn, with a badge that says when it is hidden', async ({ browser }) => {
  seed();
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openMyPages(page, 'explore');
  await modal.locator('div.rounded-2xl').filter({ hasText: 'Visibility page' }).filter({ hasText: /Edit/ }).last().getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => !!page.frames().find((f) => f.url() === 'about:srcdoc'), { timeout: 30_000 }).toBe(true);
  const canvas = page.frames().find((f) => f.url() === 'about:srcdoc');
  await expect(canvas.getByText('ONLY-PERSONAL', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(canvas.locator('.pk-vis-badge').filter({ hasText: 'it is not a personal link' })).toHaveCount(1);
  await expect(canvas.locator('.pk-vis-badge').filter({ hasText: 'viewed on a phone' })).toHaveCount(1);
  await expect(canvas.locator('.pk-vis-badge').filter({ hasText: 'before 2999-01-01' })).toHaveCount(1);
  await page.screenshot({ path: 'docs/video-pages/browser-results/tp15-editor-badges.png' });
  await ctx.close();
});
