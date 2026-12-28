// Task 03 (VP-013, VP-014, VP-030, VP-032): website -> branded, editable Video Page, in real Chromium against the STAND-IN services
// (support/backend.js: a fake discovery worker, a fake Supabase REST server in front of the real data layer and the REAL publish gate,
// dummy Clerk). NOT production verification: no live Beam/Scrapling worker, Clerk, RLS or paid AI is used.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { discoveryAnswer } from './support/site.js';
import { readWebsite, waitForEditor, cardOf } from './support/flow.js';
import { closeServerModules } from './support/backend.js';

test.describe.configure({ mode: 'serial' });
let backend;
test.beforeEach(async () => { backend = await newBackend(); backend.discovery.next = { body: discoveryAnswer() }; });
test.afterAll(async () => { await closeServerModules(); });

const rowOf = () => backend.tables.landing_pages[0];
const S = 'https://acme.example/about';
const clients = (ownerId) => ({
  c1: { id: 'c1', name: 'Acme Dental', businessName: 'Acme Dental', website: 'https://acme.example', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    savedProfile: { schemaVersion: 1, savedAt: new Date().toISOString(), depth: 'deep', host: 'acme.example', ownerId,
      profile: { name: 'Acme Dental', category: 'Dentist', about_text: 'Family dentists.', about_source_url: S, phone: { value: '555-0100' }, brand: { slogan: 'Smiles for life' }, services: [{ name: 'Check-up', source_url: S }] } } },
  c2: { id: 'c2', name: 'Bluebird Bakery', businessName: 'Bluebird Bakery', website: 'https://bluebird.example', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    savedProfile: { schemaVersion: 1, savedAt: new Date().toISOString(), depth: 'deep', host: 'bluebird.example', ownerId,
      profile: { name: 'Bluebird Bakery', about_text: 'Fresh bread.', about_source_url: S, brand: { slogan: 'Fresh every morning' } } } },
});
const withClients = async (browser, userId = 'user_A') => {
  const ctx = await ownerContext(browser, backend, userId);
  await ctx.addInitScript((s) => { if (!localStorage.getItem('smartvideo_clients')) localStorage.setItem('smartvideo_clients', JSON.stringify(s)); }, clients(userId));
  await ctx.route('**/api/personalization/business-profiles**', (r) => r.fulfill({ status: 503, body: '{}' }));
  return ctx;
};
const openFull = async (page) => {
  const modal = await openMyPages(page);
  await modal.getByRole('button', { name: '+ From a website (full profile)' }).click();
  return { modal, dlg: page.getByRole('dialog', { name: /full profile/ }) };
};
const callApi = (page, payload) => page.evaluate(async (p) => {
  const token = await window.Clerk.session.getToken();
  const res = await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(p) });
  return { status: res.status, body: await res.json() };
}, payload);

test('TP25 saved business: zero discovery requests; every goal is selectable with three designs; any other design is choosable; page is made, saved with samplesOk false', async ({ browser }) => {
  const ctx = await withClients(browser);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('dialog', (d) => d.accept());
  const { modal, dlg } = await openFull(page);
  await dlg.locator('[data-saved-profile-picker]').getByRole('button', { name: 'Use saved profile' }).click();
  await expect(dlg).toContainText('Review what was found', { timeout: 20_000 });
  await dlg.getByLabel('Video link').fill('https://media.test/v.mp4');

  const goal = dlg.locator('[data-pick-objective]');
  const keys = await goal.locator('option').evaluateAll((o) => o.map((x) => x.value));
  const labels = await goal.locator('option').evaluateAll((o) => o.map((x) => x.textContent));
  for (const need of ['Personalized video outreach', 'Agency service presentation', 'Website audit', 'Product demonstration', 'Service promotion', 'Appointment booking', 'Business introduction']) expect(labels).toContain(need);
  const tops = new Set();
  for (const k of keys) {
    await goal.selectOption(k);
    const ids = await dlg.locator('[data-designs] label').evaluateAll((l) => l.map((x) => x.querySelector('span span').textContent));
    expect(ids, `goal ${k}`).toHaveLength(3);
    tops.add(ids.join('|'));
  }
  expect(tops.size, 'the goal changes the recommendation').toBeGreaterThanOrEqual(3);
  const editable = backend.templates.TEMPLATES.filter((t) => t.editable).length;
  expect(editable).toBeGreaterThanOrEqual(77);
  expect((await dlg.locator('[data-other-design] option').count()) - 1 + 3, 'all existing designs stay choosable').toBe(editable);

  await goal.selectOption('booking');
  const other = dlg.locator('[data-other-design]');
  const chosen = await other.locator('option').nth(5).getAttribute('value');
  await other.selectOption(chosen);
  await dlg.locator('[data-approve-all]').click();
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  expect(backend.discovery.calls, 'a saved business is reused without any discovery request').toHaveLength(0);
  expect(rowOf().config.template).toBe(chosen);
  expect(rowOf().published).toBe(false);
  expect(rowOf().config.publish.samplesOk).toBe(false);
  expect(JSON.stringify(rowOf().config.editor)).toContain('Acme Dental');
  await ctx.close();
});

test('TP25 expired, unapproved and unlicensed content is absent from the saved page and the public HTML; the sample-content gate declines, accepts, and the API refuses then allows', async ({ browser }) => {
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  const asked = [];
  let answer = false;
  page.on('dialog', (d) => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });
  const { modal, dlg } = await readWebsite(page);
  await dlg.locator('[data-approve-all]').click();
  await dlg.getByRole('button', { name: 'Create draft page' }).click();
  await waitForEditor(page, modal);
  const body = JSON.stringify(rowOf().config.editor);
  for (const banned of ['Free CCTV drain survey', 'Drain unblock winter offer', 'hero.png', 'gallery.png', 'Win a prize', 'evil-unapproved', 'Brilliant service', 'tour.mp4']) expect(body, `"${banned}" must not be on the saved page`).not.toContain(banned);
  expect(rowOf().config.publish.samplesOk).toBe(false);

  // the owner declines "Publish anyway?": the page stays a draft
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  expect(asked[0]).toContain('Publish anyway?');
  expect(rowOf().published).toBe(false);
  // direct API: the server refuses for every caller
  const refused = await callApi(page, { action: 'save', pageId: rowOf().id, patch: { published: true } });
  expect(refused.status).toBe(422);
  expect(refused.body.error.code).toBe('PUBLISH_BLOCKED');
  expect(JSON.stringify(refused.body.error.issues)).toContain('sample');
  expect(rowOf().published).toBe(false);

  // the owner accepts: it publishes and records the choice
  answer = true;
  await modal.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => rowOf().published).toBe(true);
  expect(rowOf().config.publish.samplesOk).toBe(true);

  const visitor = await visitorContext(browser, backend);
  const pub = await visitor.newPage();
  await pub.goto(`${BASE}/p/${rowOf().id}`);
  await expect(pub.locator('body')).toContainText('Acme Plumbing', { timeout: 30_000 });
  const html = await pub.content();
  for (const banned of ['Free CCTV drain survey', 'hero.png', 'gallery.png', 'evil-unapproved', 'Brilliant service', 'tour.mp4', 'businessProfile']) expect(html, `"${banned}" must not reach the public page`).not.toContain(banned);
  await ctx.close(); await visitor.close();
});

test('TP25 direct API: a website-made page is refused (422) until samplesOk is saved, then publishes; a page with no setting keeps the old warning', async ({ browser }) => {
  const strict = seedPage(backend, { id: 'tp25strict', title: 'Strict' });
  strict.config = { ...strict.config, publish: { samplesOk: false } };
  seedPage(backend, { id: 'tp25plain', title: 'Plain' });
  const ctx = await ownerContext(browser, backend, 'user_A');
  const page = await ctx.newPage();
  await page.goto(`${BASE}/#/explore`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.Clerk?.session, null, { timeout: 30_000 });
  const no = await callApi(page, { action: 'save', pageId: 'tp25strict', patch: { published: true } });
  expect(no.status).toBe(422);
  expect(no.body.error.code).toBe('PUBLISH_BLOCKED');
  const yes = await callApi(page, { action: 'save', pageId: 'tp25strict', patch: { published: true, config: { ...strict.config, publish: { samplesOk: true } } } });
  expect(yes.status).toBe(200);
  expect(backend.tables.landing_pages.find((p) => p.id === 'tp25strict').published).toBe(true);
  const plain = await callApi(page, { action: 'save', pageId: 'tp25plain', patch: { published: true } });
  expect(plain.status, 'no samplesOk setting: sample content is still only a warning').toBe(200);
  await ctx.close();
});

test('TP25 refresh is explicit only (no polling), hand edits are kept, and a late answer for another business never replaces the chosen one', async ({ browser }) => {
  // seed a page whose hero headline the owner already changed
  const cfg = backend.templates.defaultConfig('editable-leadiq', { title: 'Mine' });
  const hero = cfg.editor.content.find((c) => c.type === 'Hero');
  hero.props.headline = 'Our own words';
  seedPage(backend, { id: 'tp25hand', title: 'Mine', config: cfg });
  const ctx = await withClients(browser);
  const page = await ctx.newPage();
  const modal = await openMyPages(page);
  await cardOf(modal, 'Mine').getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 20_000 });
  const panel = modal.locator('[data-business-profile-panel]');
  await panel.locator('summary').click();
  await panel.getByLabel('Search saved businesses').fill('acme');
  const before = backend.discovery.calls.length;
  let serverCalls = 0;
  page.on('request', (r) => { if (/landing-pages-server|discover-assets|business-profiles/.test(r.url())) serverCalls += 1; });
  await page.waitForTimeout(6_000);
  expect(serverCalls, 'no polling while the profile box is open').toBe(0);
  expect(backend.discovery.calls.length).toBe(before);
  // the diff is shown before applying, and the owner's headline is kept
  await expect(panel.locator('[data-profile-changes]')).toContainText('kept, you edited it');
  await panel.locator('[data-apply-profile]').click();
  await expect(panel.locator('[data-profile-status]')).toContainText('kept');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => JSON.stringify(backend.tables.landing_pages.find((p) => p.id === 'tp25hand').config.editor)).toContain('Our own words');
  expect(backend.discovery.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  await ctx.close();

  // stale-response protection: a read of site A is still in flight when the owner picks a saved business; the late answer must not replace it
  const ctx2 = await withClients(browser);
  let release;
  const gate = new Promise((r) => { release = r; });
  await ctx2.route(/\/api\/personalization\/discover-assets/, async (route) => {
    if (route.request().url().endsWith('/cancel')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    await gate;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(discoveryAnswer({ name: 'Late Plumbing', site: 'https://late-plumbing.test' })) });
  });
  const page2 = await ctx2.newPage();
  const { dlg } = await openFull(page2);
  await dlg.getByLabel('Business website').fill('https://late-plumbing.test');
  await dlg.getByRole('button', { name: 'Read the website' }).click();
  await dlg.locator('[data-saved-profile-picker]').getByRole('button', { name: 'Use saved profile' }).click();
  await expect(dlg).toContainText('Review what was found', { timeout: 20_000 });
  await expect(dlg).toContainText('Acme Dental');
  release();
  await page2.waitForTimeout(2_500);
  await expect(dlg).toContainText('Acme Dental');
  await expect(dlg).not.toContainText('Late Plumbing');
  await ctx2.close();
});

for (const [name, width, height] of [['390', 390, 844], ['1280', 1280, 800]]) {
  test(`TP25 no sideways scroll at ${name}px in the website flow`, async ({ browser }) => {
    const c = await withClients(browser);
    const page = await c.newPage();
    await page.setViewportSize({ width, height });
    const { dlg } = await openFull(page);
    await dlg.locator('[data-saved-profile-picker]').getByRole('button', { name: 'Use saved profile' }).click();
    await expect(dlg).toContainText('Review what was found', { timeout: 20_000 });
    const overflow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, dlg: [...document.querySelectorAll('[role=dialog]')].map((d) => d.scrollWidth - d.clientWidth) }));
    expect(overflow.doc).toBeLessThanOrEqual(0);
    overflow.dlg.forEach((x) => expect(x).toBeLessThanOrEqual(0));
    await c.close();
  });
}
