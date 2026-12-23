/* global fetch */
// T07 lead form -> stored for the right page and owner, invalid email rejected visibly, buttons point only at approved destinations, no cross-owner leakage.
// The lead route is the stand-in for supabase/functions/lead-capture (same helper module); this is NOT the deployed function.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { discoveryAnswer } from './support/site.js';
import { readWebsite, waitForEditor, cardOf } from './support/flow.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); backend.discovery.next = { body: discoveryAnswer() }; });
test.afterAll(async () => { await closeServerModules(); });

// the map link the page builds itself from the approved address
const MAP_LINK = 'https://www.google.com/maps/search/?api=1&query=Leeds';
const PA = 'acmePage01'; const PB = 'otherPage1'; const DRAFT = 'draftPage1';
const seed = () => {
  seedPage(backend, { id: PA, owner: 'user_A', title: 'Acme page', published: true });
  seedPage(backend, { id: PB, owner: 'user_B', title: 'Other page', published: true });
  seedPage(backend, { id: DRAFT, owner: 'user_A', title: 'Draft page', published: false });
};
async function fillForm(v, { name = 'Pat Visitor', email, company = 'Visitco' }) {
  const form = v.locator('.pk-page form').first();
  await form.scrollIntoViewIfNeeded();
  const fill = async (sel, value) => { const f = form.locator(sel).first(); if (await f.count()) await f.fill(value); };
  await fill('input[type=text]:near(:text("Name")), input[placeholder*="Name" i]', name);
  await fill('input[type=email]', email);
  await fill('input[placeholder*="Company" i]', company);
  return form;
}
const submit = (form) => form.locator('button[type=submit], button:not([type])').last().click();

test('T07 a valid submission is stored once, for the right page and owner (with the personal link attached)', async ({ browser }) => {
  seed();
  backend.tables.landing_page_contacts.push({ id: 'annContact1', page_id: PA, clerk_user_id: 'user_A', fields: { firstname: 'Ann' }, created_at: new Date().toISOString() });
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${PA}?c=annContact1`);
  await expect(v.locator('.pk-page form').first()).toBeAttached({ timeout: 30_000 });
  const form = await fillForm(v, { email: 'pat@visitco.test' });
  await submit(form);
  await expect(v.locator('.pk-page')).toContainText(/Thanks|Check your inbox/i, { timeout: 15_000 });
  expect(backend.tables.video_leads).toHaveLength(1);
  const lead = backend.tables.video_leads[0];
  expect(lead).toMatchObject({ project_id: PA, clerk_user_id: 'user_A', kind: expect.any(String) });
  expect(Object.entries(lead.data).find(([k]) => /e-?mail/i.test(k))?.[1]).toBe('pat@visitco.test');
  expect(lead.source).toMatchObject({ landingPage: true, published: true, contactId: 'annContact1' });
  await v.screenshot({ path: 'docs/video-pages/browser-results/t07-lead-stored.png' });

  // the same email on the same page again is stored once; the same email on another business's page is that page's own lead
  await v.goto(`${BASE}/p/${PA}`);
  await submit(await fillForm(v, { email: 'pat@visitco.test' }));
  await expect(v.locator('.pk-page')).toContainText(/Thanks|Check your inbox/i, { timeout: 15_000 });
  expect(backend.tables.video_leads.filter((l) => l.project_id === PA)).toHaveLength(1);
  await v.goto(`${BASE}/p/${PB}`);
  await submit(await fillForm(v, { email: 'pat@visitco.test' }));
  await expect.poll(() => backend.tables.video_leads.filter((l) => l.project_id === PB).length).toBe(1);
  expect(backend.tables.video_leads.find((l) => l.project_id === PB).clerk_user_id).toBe('user_B');

  // an owner sees only their own page's leads
  const ownerA = await ownerContext(browser, backend, 'user_A');
  const op = await ownerA.newPage();
  const modal = await openMyPages(op);
  await cardOf(modal, 'Acme page').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Leads', exact: true }).click();
  await expect(modal).toContainText('pat@visitco.test', { timeout: 15_000 });
  const visible = await modal.innerText();
  expect(visible.match(/pat@visitco\.test/g).length).toBeGreaterThanOrEqual(1);
  const ownerB = await ownerContext(browser, backend, 'user_B');
  const bp = await ownerB.newPage();
  const bm = await openMyPages(bp);
  await cardOf(bm, 'Acme page').getByRole('button', { name: 'Edit' }).click({ timeout: 3000 }).catch(() => {});
  await expect(bm).not.toContainText('Acme page');
  await ownerA.close(); await ownerB.close(); await visitor.close();
});

test('T07 an invalid email is refused with a visible message and nothing is stored; a draft page takes no leads', async ({ browser }) => {
  seed();
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${PA}`);
  await expect(v.locator('.pk-page form').first()).toBeAttached({ timeout: 30_000 });
  const form = await fillForm(v, { email: 'visitor@nowhere' });   // passes the browser's own type=email check, is not a usable address
  await submit(form);
  const msg = v.locator('.pk-page .pk-status[role=status]').filter({ hasText: /\S/ }).first();
  await expect(msg).toBeVisible({ timeout: 10_000 });
  await expect(msg).toContainText('Please enter a valid email address.');
  await v.screenshot({ path: 'docs/video-pages/browser-results/t07-invalid-email.png' });
  expect(backend.tables.video_leads).toHaveLength(0);

  // the edge function stand-in refuses it as well (not only the page), and refuses unknown, draft and other ids
  const post = (pageId, data) => v.evaluate(async ({ pageId, data }) => {
    const r = await fetch('https://fake-supabase.test/functions/v1/lead-capture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pageId, kind: 'lead-form', data }) });
    return { status: r.status, body: await r.json() };
  }, { pageId, data });
  expect((await post(PA, { email: 'x@y', name: 'N' })).status).toBe(400);
  expect((await post(PA, { email: 'not-an-email', name: 'N' })).status).toBe(400);
  expect((await post(DRAFT, { email: 'ok@valid-domain.test', name: 'N' })).status).toBe(404);
  expect((await post('nosuchpage1', { email: 'ok@valid-domain.test', name: 'N' })).status).toBe(404);
  expect(backend.tables.video_leads).toHaveLength(0);
  expect((await post(PA, { email: 'ok@valid-domain.test', name: 'N' })).status).toBe(200);
  expect(backend.tables.video_leads).toHaveLength(1);
  await visitor.close();
});

test('T07 buttons on a generated page point only at approved destinations; unsafe links never become hrefs', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const { modal, dlg } = await readWebsite(page);
  await dlg.locator('[data-approve-all]').click();
  for (const id of await dlg.locator('[data-approve^="contacts."]').evaluateAll((l) => l.map((e) => e.dataset.approve))) await dlg.locator(`[data-approve="${id}"]`).check();
  await dlg.getByText('Show its link').first().check();
  await dlg.locator('[data-featured="item"]').selectOption({ label: 'Product: Boiler service' });
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  const row = backend.tables.landing_pages[0];
  await expect.poll(() => row.published).toBe(true);
  // hostile values written straight into a published page's buttons (as an API caller or older row could)
  row.config.editor.content.find((c) => c.type === 'Hero').props.buttons.push({ label: 'Click', url: 'javascript:alert(1)', style: 'secondary' }, { label: 'Data', url: 'data:text/html,<b>x</b>', style: 'secondary' });
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${row.id}`);
  await expect(v.locator('.pk-page')).toContainText('Acme Plumbing', { timeout: 30_000 });
  const hrefs = await v.locator('.pk-page a[href]').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
  const approved = new Set(['https://shop.test/boiler-service', 'https://book.test/acme']);
  expect(hrefs).toContain('https://shop.test/boiler-service');
  for (const h of hrefs) {
    expect(h, `unsafe href ${h}`).not.toMatch(/^\s*(javascript|data|vbscript):/i);
    if (/^https?:/i.test(h)) expect(approved.has(h) || /\/\/(127\.0\.0\.1|localhost)/.test(h) || /^https:\/\/(img|media)\.test\//.test(h) || h === MAP_LINK, `destination ${h} must be approved`).toBe(true);
  }
  expect(hrefs.join(' ')).not.toContain('evil-unapproved');
  await ctx.close(); await visitor.close();
});
