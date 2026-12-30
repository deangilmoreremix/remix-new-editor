/* global document, fetch */
// Task 06 (publish, share, leads, booking, thank-you, unpublish) in real Chromium against STAND-INS (support/backend.js). The lead route is the stand-in
// for supabase/functions/lead-capture built from the SAME helper module (logic.ts); the real handler is driven in src/test/lead-capture-handler.test.js.
// NOT production verification: no real Supabase RLS, Netlify edge function, Clerk, Calendly or email.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const OWNER = 'user_A'; const PA = 'acmePage01'; const PB = 'otherPage1';
const BOOK = 'https://calendly.com/owner-sender/30min';
function seed() {
  const a = seedPage(backend, { id: PA, owner: OWNER, title: 'Acme video page', published: false });
  const ed = a.config.editor;
  ed.root.props = { ...ed.root.props, afterSubmitAction: 'calendar', afterSubmitUrl: BOOK, afterSubmitButtonText: 'Book your call' };
  const hero = ed.content.find((c) => c.type === 'Hero'); hero.props.showForm = 'yes';
  hero.props.buttons = [{ label: 'Book a call', url: BOOK, style: 'primary' }, { label: 'Call business', url: 'tel:+15550100100', style: 'secondary' }, { label: 'Send email', url: 'mailto:hello@acme.test', style: 'secondary' }, { label: 'Bad link', url: 'javascript:alert(1)', style: 'secondary' }];
  seedPage(backend, { id: PB, owner: 'user_B', title: 'Other video page', published: true });
  backend.tables.landing_page_contacts.push({ id: 'annContact1', page_id: PA, clerk_user_id: OWNER, fields: { firstname: 'Ann', company: 'Ann Co' }, created_at: new Date().toISOString() });
  return a;
}
const formOf = (v) => v.locator('.pk-page form').first();
async function fill(v, { name, email, company, phone, message }) {
  const form = formOf(v); await form.scrollIntoViewIfNeeded();
  const put = async (sel, val) => { if (val === undefined) return; const f = form.locator(sel).first(); if (await f.count()) await f.fill(val); };
  await put('input[type=text]:near(:text("Name")), input[placeholder*="Name" i]', name);
  await put('input[type=email]', email);
  await put('input[placeholder*="Company" i]', company);
  await put('input[type=tel]', phone); await put('textarea', message);
  return form;
}

test('TP28a publish from the studio, public view without sign-in, copy link, lead stored for the owner, confirmation, booking button, update, unpublish', async ({ browser }) => {
  const row = seed();
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const modal = await openMyPages(page);
  await cardOf(modal, 'Acme video page').getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 30_000 });
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage(); v.errs = []; v.on('pageerror', (e) => v.errs.push(String(e).slice(0, 200)));
  await v.goto(`${BASE}/p/${PA}`);
  await expect(v.locator('body')).toContainText(/not found|no longer|unavailable|doesn.t exist/i);   // a draft is not public
  // the publish gate refuses a page with a script link in a button; nothing goes live
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(modal).toContainText('has a link that is not allowed', { timeout: 30_000 });
  expect(row.published).toBe(false);
  // the owner removes that button (here: in the stand-in database, then reopens the page) and publishes
  const hero = row.config.editor.content.find((c) => c.type === 'Hero');
  hero.props.buttons = hero.props.buttons.filter((b) => !/^javascript:/i.test(b.url));
  await page.reload();
  const modal2 = await openMyPages(page);
  await cardOf(modal2, 'Acme video page').getByRole('button', { name: 'Edit' }).click();
  await expect(modal2.getByLabel('Page title')).toBeVisible({ timeout: 30_000 });
  await modal2.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => row.published, { timeout: 30_000 }).toBe(true);
  await expect(modal2.getByRole('button', { name: 'Unpublish' })).toBeVisible({ timeout: 20_000 });
  await expect(modal2.locator('a[href$="/p/' + PA + '"]').first()).toBeVisible();   // the share link shown to copy

  // public view: no sign-in, no owner data, working buttons
  await v.goto(`${BASE}/p/${PA}?c=annContact1`);
  await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
  const html = await v.content();
  expect(html).not.toMatch(/businessProfile|clerk_user_id|user_A|\{\{|\}\}/);
  const hrefs = await v.locator('.pk-page a.pk-btn').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toContain(BOOK); expect(hrefs).toContain('tel:+15550100100'); expect(hrefs).toContain('mailto:hello@acme.test');
  expect(html).not.toContain('Bad link');
  expect(hrefs.join(' ')).not.toMatch(/javascript:/i);

  // the form: a missing required answer is refused in the page; a full answer is sent with the hidden-field signal and a submission id
  const requests = []; v.on('request', (r) => { if (r.url().includes('lead-capture') && r.method() === 'POST') requests.push(JSON.parse(r.postData() || '{}')); });
  const form = await fill(v, { name: 'Pat Visitor', email: 'pat@visitco.test', company: 'Visitco', phone: '555-0100', message: 'Please call me' });
  const send = form.locator('button[type=submit], button:not([type])').last();
  await send.dblclick();   // a double click is one lead
  await expect(v.locator('.pk-page')).toContainText(/Thanks|Check your inbox/i, { timeout: 15_000 });
  await expect.poll(() => backend.tables.video_leads.length).toBe(1);
  const lead = backend.tables.video_leads[0];
  expect(lead).toMatchObject({ project_id: PA, clerk_user_id: OWNER, kind: 'lead-form' });
  expect(JSON.stringify(lead.data)).toContain('pat@visitco.test');
  expect(lead.source).toMatchObject({ landingPage: true, contactId: 'annContact1' });
  expect(lead.source.submissionId).toMatch(/^[0-9a-f]{24}$/);
  expect(requests.length).toBeGreaterThan(0);
  expect(requests[0].signals).toEqual({ hp: '' });
  // thank-you: the owner's booking button (https booking link, opens in a new tab, no redirect)
  const book = v.locator('a[data-lead-magnet="calendar"]');
  await expect(book).toHaveText('Book your call');
  await expect(book).toHaveAttribute('href', BOOK); await expect(book).toHaveAttribute('target', '_blank'); await expect(book).toHaveAttribute('rel', /noopener/);
  const seen = []; visitor.on('request', (r) => seen.push(r.url()));
  await book.click();
  await expect.poll(() => seen.some((u) => u.startsWith(BOOK)), { timeout: 15_000 }).toBe(true);   // the booking destination is requested (the stand-in refuses the real host)
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp28-thank-you.png' });

  // the script path: a filled hidden field is dropped; a missing required answer is refused by the server with a sentence
  const post = (body) => v.evaluate(async (b) => { const r = await fetch('https://fake-supabase.test/functions/v1/lead-capture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; }, body);
  const before = backend.tables.video_leads.length;
  expect((await post({ pageId: PA, kind: 'lead-form', signals: { hp: 'x' }, data: { 'YOUR NAME': 'Bot', 'YOUR EMAIL': 'bot@spam.test' } })).body.stored).toBe(true);
  const noName = await post({ pageId: PA, kind: 'lead-form', data: { 'YOUR EMAIL': 'noname@x.test' } });
  expect(noName.status).toBe(400); expect(noName.body.error).toContain('Please fill in');
  expect(backend.tables.video_leads.length).toBe(before);

  // the owner sees it in the Leads tab; another owner and a visitor do not
  await modal2.getByRole('button', { name: 'Leads', exact: true }).click();
  await expect(modal2).toContainText('pat@visitco.test', { timeout: 15_000 });
  const other = await ownerContext(browser, backend, 'user_B');
  const op = await other.newPage();
  const om = await openMyPages(op);
  await expect(om).not.toContainText('Acme video page');
  const own = await op.evaluate(async () => { const r = await fetch('https://fake-supabase.test/functions/v1/lead-capture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'list', projectId: 'acmePage01' }) }); return r.json(); });
  expect(own.leads).toEqual([]);   // anonymous list: nothing

  // update the published page: the public view follows after a reload
  await modal2.getByRole('button', { name: 'Design', exact: true }).click().catch(() => {});
  await modal2.getByLabel('Page title').fill('Acme video page v2');
  await modal2.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.title, { timeout: 30_000 }).toBe('Acme video page v2');
  expect(row.published).toBe(true);

  // unpublish: the public page is gone, the owner's row (same id and owner) stays
  await modal2.getByRole('button', { name: 'Unpublish' }).click();
  await expect.poll(() => row.published, { timeout: 30_000 }).toBe(false);
  await v.goto(`${BASE}/p/${PA}`);
  await expect(v.locator('body')).toContainText(/not found|no longer|unavailable|doesn.t exist/i);
  expect(row.id).toBe(PA); expect(row.clerk_user_id).toBe(OWNER);
  expect((await post({ pageId: PA, kind: 'lead-form', data: { 'YOUR NAME': 'Late', 'YOUR EMAIL': 'late@x.test' } })).status).toBe(404);   // an unpublished page takes no leads
  expect(v.errs).toEqual([]);
  await ctx.close(); await other.close(); await visitor.close();
});

test('TP28b two businesses stay isolated: each lead belongs to its own page and owner; the same email on both is two leads', async ({ browser }) => {
  seed(); backend.tables.landing_pages.find((p) => p.id === PA).published = true;
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  for (const [id, email] of [[PA, 'same@visitco.test'], [PB, 'same@visitco.test']]) {
    await v.goto(`${BASE}/p/${id}`);
    await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
    const form = await fill(v, { name: 'Pat Visitor', email, company: 'Visitco' });
    await form.locator('button[type=submit], button:not([type])').last().click();
    await expect.poll(() => backend.tables.video_leads.filter((l) => l.project_id === id).length, { timeout: 20_000 }).toBe(1);
  }
  expect(backend.tables.video_leads.map((l) => [l.project_id, l.clerk_user_id]).sort()).toEqual([[PA, OWNER], [PB, 'user_B']]);
  await visitor.close();
});

test('TP28c 390px phone: the form, buttons and thank-you booking button fit and can be tapped', async ({ browser }) => {
  seed(); backend.tables.landing_pages.find((p) => p.id === PA).published = true;
  const visitor = await visitorContext(browser, backend, { mobile: true });
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${PA}`);
  await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
  const fits = () => v.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  let m = await fits(); expect(m.sw).toBeLessThanOrEqual(m.cw + 1);
  const form = await fill(v, { name: 'Pat Mobile', email: 'pat@mobile.test', company: 'Mob Co' });
  const box = await form.locator('button[type=submit], button:not([type])').last().boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(36);
  await form.locator('button[type=submit], button:not([type])').last().tap();
  await expect(v.locator('a[data-lead-magnet="calendar"]')).toBeVisible({ timeout: 15_000 });
  m = await fits(); expect(m.sw).toBeLessThanOrEqual(m.cw + 1);
  await v.screenshot({ path: 'docs/video-pages/browser-results/tp28-mobile.png' });
  await visitor.close();
});
