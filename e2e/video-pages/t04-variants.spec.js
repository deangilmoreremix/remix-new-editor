/* global window, fetch */
// T04 personalized variant vs generic, no leak between businesses, revoked link.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, img, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const PA = 'acmePage01'; const PB = 'otherPage1'; const ANN = 'annContact1'; const BEA = 'beaContact1';
const profileA = { revision: 1, website: 'https://acme.test', business: { name: { value: 'Acme' } },
  assets: [{ id: 'a1', url: img('product'), approved: true, rights: 'owned' }, { id: 'a2', url: img('hero'), approved: false, rights: 'unreviewed' }] };

function seed() {
  const a = seedPage(backend, { id: PA, owner: 'user_A', title: 'Acme page', published: true });
  a.config = { ...a.config, businessProfile: profileA, profileRevision: 1 };
  seedPage(backend, { id: PB, owner: 'user_B', title: 'Other business page', published: true });
  backend.tables.landing_page_contacts.push(
    { id: ANN, page_id: PA, clerk_user_id: 'user_A', created_at: new Date().toISOString(), external: null, fields: { firstname: 'Ann', company: 'Annco', email: 'ann-private@annco.test', notes: 'SECRET-NOTE-ANN', city: 'Leeds' } },
    { id: BEA, page_id: PB, clerk_user_id: 'user_B', created_at: new Date().toISOString(), external: null, fields: { firstname: 'Bea', company: 'Beaco', email: 'bea-private@beaco.test', notes: 'SECRET-NOTE-BEA' } },
  );
}
const VARIANT = { headline: 'A plan made for Annco', subhead: 'Three ideas for your Leeds site', heroImage: img('hero'), logo: img('hero'), approvedProfileRevision: 1 };
const callServer = (page, payload) => page.evaluate(async (p) => {
  const token = await window.Clerk.session.getToken();
  const r = await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(p) });
  return { status: r.status, body: await r.json() };
}, payload);
const pageHtml = (p) => p.locator('.pk-page').first().evaluate((e) => e.outerHTML);
const headline = (p) => p.locator('.pk-page h1').first();

test('T04 a personal link shows its contact and approved variant, the generic link does not, and nothing leaks between businesses', async ({ browser }) => {
  seed();
  const owner = await ownerContext(browser, backend, 'user_A');
  const op = await owner.newPage();
  await op.goto(`${BASE}/#/explore`);
  const set = await callServer(op, { action: 'variant', pageId: PA, contactId: ANN, variant: VARIANT });
  expect(set.status).toBe(200);
  const stored = backend.tables.landing_page_contacts.find((c) => c.id === ANN).fields;
  expect(stored.variant.headline).toBe(VARIANT.headline);
  expect(stored.email).toBe('ann-private@annco.test');   // the contact's other fields are kept

  const visitor = await visitorContext(browser, backend);
  const contactCalls = [];
  const v = await visitor.newPage();
  v.on('response', async (r) => { if (r.url().includes('landing-pages-server') && r.request().postData()?.includes('"contact"')) contactCalls.push(await r.json().catch(() => null)); });
  // generic page
  await v.goto(`${BASE}/p/${PA}`);
  await expect(headline(v)).toBeVisible({ timeout: 30_000 });
  const generic = await headline(v).innerText();
  expect(generic).not.toContain('Annco');
  expect(await v.locator('body').innerText()).not.toContain('Ann');
  // Ann's personal link: variant + her public tokens, nothing private
  await v.goto(`${BASE}/p/${PA}?c=${ANN}`);
  await expect(headline(v)).toContainText('A plan made for Annco', { timeout: 30_000 });
  await expect(v.locator('body')).toContainText('Three ideas for your Leeds site');
  const html = await pageHtml(v);
  for (const secret of ['ann-private@annco.test', 'SECRET-NOTE-ANN']) { expect(html, secret).not.toContain(secret); expect(await v.content(), secret).not.toContain(secret); }
  expect(html, 'an unapproved picture never reaches a variant').not.toContain(img('hero'));
  const last = contactCalls.at(-1);
  expect(Object.keys(last.tokens).sort()).toEqual(['city', 'company', 'firstname']);
  expect(last.variant.headline).toBe('A plan made for Annco');
  expect(last.variant.heroImage).toBeUndefined();
  await v.screenshot({ path: 'docs/video-pages/browser-results/t04-personal-variant.png' });
  await v.goto(`${BASE}/p/${PA}`);
  await expect(headline(v)).toHaveText(generic);

  // another business: its contact id on this page and this contact on its page give the generic page, with nothing of the other
  await v.goto(`${BASE}/p/${PA}?c=${BEA}`);
  await expect(headline(v)).toHaveText(generic, { timeout: 30_000 });
  expect(await pageHtml(v)).not.toMatch(/\bBea\b|Beaco|bea-private|SECRET-NOTE-BEA/);
  await v.goto(`${BASE}/p/${PB}?c=${ANN}`);
  await expect(headline(v)).toBeVisible({ timeout: 30_000 });
  expect(await pageHtml(v)).not.toMatch(/Annco|ann-private|SECRET-NOTE-ANN|A plan made for|\bAnn\b/);
  // a hand-made URL: only text the visitor typed in, never HTML
  await v.goto(`${BASE}/p/${PA}?firstname=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
  await expect(headline(v)).toBeVisible({ timeout: 30_000 });
  expect(await v.locator('.pk-page img[src="x"]').count()).toBe(0);

  // owner B cannot write to or revoke owner A's contact
  const ownerB = await ownerContext(browser, backend, 'user_B');
  const bp = await ownerB.newPage();
  await bp.goto(`${BASE}/#/explore`);
  expect((await callServer(bp, { action: 'revoke', pageId: PA, contactId: ANN })).status).toBe(404);
  expect((await callServer(bp, { action: 'variant', pageId: PA, contactId: ANN, variant: { headline: 'HIJACK' } })).status).toBe(404);
  expect(backend.tables.landing_page_contacts.find((c) => c.id === ANN).fields.linkRevoked).toBeUndefined();
  await owner.close(); await ownerB.close(); await visitor.close();
});

test('T04 turning a personal link off sends visitors to the generic page; turning it on restores it', async ({ browser }) => {
  seed();
  backend.tables.landing_page_contacts.find((c) => c.id === ANN).fields.variant = { ...VARIANT, heroImage: undefined, logo: undefined };
  const owner = await ownerContext(browser, backend, 'user_A');
  const op = await owner.newPage();
  const modal = await openMyPages(op);
  await cardOf(modal, 'Acme page').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  await expect(modal).toContainText('Ann');
  const visitor = await visitorContext(browser, backend);
  const v = await visitor.newPage();
  await v.goto(`${BASE}/p/${PA}?c=${ANN}`);
  await expect(headline(v)).toContainText('A plan made for Annco', { timeout: 30_000 });

  await modal.getByRole('button', { name: 'Turn link off' }).click();
  await expect(modal).toContainText('Personal link is off');
  expect(backend.tables.landing_page_contacts.find((c) => c.id === ANN).fields.linkRevoked).toBe(true);
  await op.screenshot({ path: 'docs/video-pages/browser-results/t04-link-off-owner.png' });
  await v.reload();
  await expect(headline(v)).toBeVisible({ timeout: 30_000 });
  expect(await pageHtml(v)).not.toMatch(/Annco|\bAnn\b|A plan made for/);
  await modal.getByRole('button', { name: 'Turn link on' }).click();
  await expect(modal.getByRole('button', { name: 'Turn link off' })).toBeVisible();
  await v.reload();
  await expect(headline(v)).toContainText('A plan made for Annco', { timeout: 30_000 });
  await owner.close(); await visitor.close();
});
