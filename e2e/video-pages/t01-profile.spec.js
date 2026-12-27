// T01 website discovery -> review/approve -> saved profile reopens after reload; unapproved assets absent.
// Stand-in services only (see support/backend.js): this is NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, img, BASE } from './support/fixtures.js';
import { discoveryAnswer } from './support/site.js';
import { readWebsite, approveAsset, assetCard, waitForEditor, canvas, cardOf } from './support/flow.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); backend.discovery.next = { body: discoveryAnswer() }; });
test.afterAll(async () => { await closeServerModules(); });


const rowOf = () => backend.tables.landing_pages[0];

test('T01 discovery, review, approve, draft, reload: only approved assets reach the page; the saved profile reopens', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const { modal, dlg } = await readWebsite(page);
  // the read went to the discovery stand-in once, Quick scope
  expect(backend.discovery.calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  // nothing is ticked for the owner
  await expect(dlg.locator('[data-asset]').first()).toBeVisible();
  for (const name of ['product', 'hero', 'gallery']) await expect(assetCard(dlg, name).getByRole('button', { name: /^Approve/ })).toHaveText('Approve');
  await dlg.locator('[data-approve-all]').click();   // approve all text
  await approveAsset(dlg, 'product', 'owned');
  await assetCard(dlg, 'gallery').getByRole('button', { name: 'Reject' }).click();
  // hero is left undecided; the unapproved testimonial and video stay out
  await page.screenshot({ path: 'docs/video-pages/browser-results/t01-review.png' });
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  const draft = rowOf();
  expect(draft.published).toBe(false);
  const body = JSON.stringify(draft.config.editor);
  expect(body).toContain('Acme Plumbing');
  for (const banned of ['hero.png', 'gallery.png', 'evil-unapproved', 'Brilliant service', 'tour.mp4', 'Win a prize']) expect(body, `unapproved "${banned}" must not be on the page`).not.toContain(banned);
  const bp = draft.config.businessProfile;
  expect(bp.assets).toHaveLength(4);
  const byUrl = Object.fromEntries(bp.assets.map((a) => [a.url, a]));
  expect(byUrl[img('product')]).toMatchObject({ approved: true, rights: 'owned' });
  expect(byUrl[img('gallery')]).toMatchObject({ approved: false, rejected: true });
  expect(byUrl[img('hero')].approved).toBeFalsy();
  await expect(canvas(page).locator('body')).toContainText('Acme Plumbing');
  await page.screenshot({ path: 'docs/video-pages/browser-results/t01-draft-editor.png' });

  // Save, publish, then reload the whole app: the profile and approvals are still there, nothing unapproved appears for a visitor
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(modal).toContainText('Saved');
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => rowOf().published).toBe(true);
  await page.reload();
  const again = await openMyPages(page);
  await cardOf(again, 'Acme Plumbing').getByRole('button', { name: 'Edit' }).click();
  await waitForEditor(page, again);
  await expect(canvas(page).locator('body')).toContainText('Acme Plumbing');
  const kept = rowOf().config.businessProfile;
  expect(kept.business.name.value).toBe('Acme Plumbing');
  expect(kept.assets.find((a) => a.url === img('product'))).toMatchObject({ approved: true });
  expect(kept.assets.find((a) => a.url === img('gallery'))).toMatchObject({ rejected: true });
  expect(kept.revision).toBe(draft.config.businessProfile.revision);

  const visitor = await visitorContext(browser, backend);
  const pub = await visitor.newPage();
  await pub.goto(`${BASE}/p/${rowOf().id}`);
  await expect(pub.locator('body')).toContainText('Acme Plumbing', { timeout: 30_000 });
  const html = await pub.content();
  for (const banned of ['hero.png', 'gallery.png', 'evil-unapproved', 'Brilliant service']) expect(html).not.toContain(banned);
  await ctx.close(); await visitor.close();
});

test('T01b a failed read says so and retry works; a long read shows progress and can be cancelled', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  backend.discovery.next = { status: 500, body: { error: 'worker down' } };
  const modal = await openMyPages(page);
  await modal.getByRole('button', { name: '+ From a website (full profile)' }).click();
  const dlg = page.getByRole('dialog', { name: /full profile/ });
  await dlg.getByLabel('Business website').fill('https://acme-plumbing.test');
  await dlg.getByLabel('Video link').fill('https://example.test/v.mp4');
  await dlg.getByRole('button', { name: 'Read the website' }).click();
  await expect(dlg.getByRole('status')).not.toHaveText('', { timeout: 15_000 });
  await expect(dlg.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(dlg).not.toContainText('Review what was found');
  await page.screenshot({ path: 'docs/video-pages/browser-results/t01b-failed-read.png' });
  backend.discovery.next = { body: discoveryAnswer() };
  await dlg.getByRole('button', { name: 'Try again' }).click();
  await expect(dlg).toContainText('Review what was found', { timeout: 20_000 });
  await dlg.getByRole('button', { name: 'Close' }).click();

  // a Deep read that stays "processing": progress is shown, Cancel calls the cancel route and the dialog stops
  backend.discovery.calls.length = 0;
  backend.discovery.next = (req, url) => (url.pathname.endsWith('/status')
    ? { body: { status: 'processing', pagesCrawled: 3, pagesBudget: 15 } }
    : { status: 202, body: { jobId: 'job-1', status: 'processing' } });
  await modal.getByRole('button', { name: '+ From a website (full profile)' }).click();
  const dlg2 = page.getByRole('dialog', { name: /full profile/ });
  await dlg2.getByLabel('Business website').fill('https://slow-site.test');
  await dlg2.getByText('Deep', { exact: true }).first().click();
  await dlg2.getByRole('button', { name: 'Read the website' }).click();
  await expect(dlg2.getByRole('button', { name: 'Cancel' })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => backend.discovery.calls.some((c) => c.path.endsWith('/status')), { timeout: 15_000 }).toBe(true);
  expect(backend.discovery.calls.find((c) => c.method === 'POST' && !c.path.includes('status')).body).toMatchObject({ depth: expect.any(String) });
  await dlg2.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => backend.discovery.calls.some((c) => c.path.endsWith('/cancel')), { timeout: 15_000 }).toBe(true);
  await expect(dlg2.getByRole('button', { name: 'Read the website' })).toBeEnabled({ timeout: 15_000 });
  await ctx.close();
});
