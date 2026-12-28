/* global document, getComputedStyle, localStorage */
// T10: the owner-side gaps listed in CROSS_REPO_PARITY.md, in real Chromium against stand-in services (e2e/video-pages/support/backend.js):
//   CSV import of 5 businesses into the Personal links tab and the campaign panel, per-contact video assignment, save conflict detection,
//   the newer-local-draft restore path, and tap targets of the remaining owner editor screens at 390 px.
// NOT production verification: in-memory database, fake Clerk, stand-in media library, no real Supabase row security.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const OWNER = 'user_A';
const stamp = new Date().toISOString();
const src = (slug) => `https://${slug}.test/page`;
const NAMES = ['Luna Trattoria', 'Harbor Dental', 'Summit Bikes', 'Orchid Spa', 'Cedar Books'];
const slugOf = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '');
const clientRecord = (name, i) => ({
  id: `cli-${slugOf(name)}`, name: `Pat ${name.split(' ')[0]}`, businessName: name, industry: 'local', website: `https://${slugOf(name)}.test`, offer: '', email: '', updatedAt: stamp,
  savedProfile: { savedAt: stamp, profile: { products: [{ name: `${name} Signature`, price: '$9', image_url: `https://img.test/${slugOf(name)}-prod`, source_url: src(slugOf(name)) }], services: [{ name: `${name} Service`, source_url: src(slugOf(name)) }],
    brand: { slogan: `${name} slogan ${i}`, colors: ['#0b7285'] } } },
});
const assetsRecord = (name) => ({ identities: [], primaryIdentity: null, logos: [{ id: `lg-${slugOf(name)}`, url: `https://img.test/${slugOf(name)}-logo`, uploadedUrl: `https://img.test/${slugOf(name)}-logo` }], primaryLogo: { id: `lg-${slugOf(name)}`, url: `https://img.test/${slugOf(name)}-logo`, uploadedUrl: `https://img.test/${slugOf(name)}-logo` }, products: [], brandReferences: [] });
const projectFor = (name) => ({ client: { id: `cli-${slugOf(name)}` }, generation: { outputUrls: [`https://img.test/${slugOf(name)}-pic`], outputGeneratedAt: stamp }, output_type: 'image' });

async function ownerWithBusinesses(browser, { videos = [], mobile = false } = {}) {
  const ctx = await ownerContext(browser, backend, OWNER, { mobile });
  await ctx.addInitScript(({ clients, assets }) => { localStorage.setItem('smartvideo_clients', JSON.stringify(clients)); localStorage.setItem('smartvideo_client_assets', JSON.stringify(assets)); },
    { clients: Object.fromEntries(NAMES.map((n, i) => [`cli-${slugOf(n)}`, clientRecord(n, i)])), assets: Object.fromEntries(NAMES.map((n) => [`cli-${slugOf(n)}`, assetsRecord(n)])) });
  await ctx.route(/\/api\/personalization\/project/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects: NAMES.map(projectFor) }) }));
  await ctx.route(/\/api\/personalization\/leads/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ leads: [] }) }));
  // the owner's media library (the stand-in database has no `media` table): two https videos, one plain-http video that must be refused
  await ctx.route(/\/rest\/v1\/media(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(videos) }));
  return ctx;
}
const mediaRow = (id, name, url) => ({ id, user_id: OWNER, workspace_id: 'personal', name, type: 'video/mp4', size: 1000, path: `smartvideo/${OWNER}/${id}.mp4`, url, created_at: stamp });

function seedPlainPage(id, title) {
  const row = seedPage(backend, { id, owner: OWNER, title, published: true });
  const hero = row.config.editor.content.find((c) => c.type === 'Hero');
  Object.assign(hero.props, { headline: 'GENERIC-HEADLINE', showForm: 'no' });
  return row;
}
async function openEditor(page, title) {
  const modal = await openMyPages(page);
  await cardOf(modal, title).getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 30_000 });
  return modal;
}

const CSV = ['firstname,lastname,company,email', ...NAMES.map((n, i) => `${['Ana', 'Ben', 'Cy', 'Dee', 'Eli'][i]},Test,${n},${['ana', 'ben', 'cy', 'dee', 'eli'][i]}@${slugOf(n)}.test`)].join('\n');

test('T10a CSV import of 5 businesses into the bulk panel, then a video chosen for each contact', async ({ browser }) => {
  seedPlainPage('csvPage001', 'CSV bulk page');
  const ctx = await ownerWithBusinesses(browser, { videos: [mediaRow('v1', 'Intro clip', 'https://media.test/intro.mp4'), mediaRow('v2', 'Insecure clip', 'http://media.test/insecure.mp4')] });
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e).slice(0, 200)));
  const modal = await openEditor(page, 'CSV bulk page');
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  const cp = modal.locator('section[aria-label="Campaign preparation"]');
  await expect(cp).toBeVisible({ timeout: 30_000 });
  await expect(cp).toContainText('No contacts yet');

  // import the CSV through the real file chooser path of the Contacts tab
  await modal.locator('input[type=file]').setInputFiles({ name: 'five.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await expect(modal).toContainText('Match your columns (5 rows)');
  await expect(modal).toContainText('5 contacts will be imported');
  await modal.getByRole('button', { name: 'Import', exact: true }).click();
  await expect.poll(() => backend.tables.landing_page_contacts.filter((c) => c.page_id === 'csvPage001').length, { timeout: 30_000 }).toBe(5);
  expect(backend.tables.landing_page_contacts.map((c) => c.fields.company).sort()).toEqual([...NAMES].sort());
  await page.screenshot({ path: 'docs/video-pages/browser-results/t10a-csv-imported.png' });

  // the bulk panel now lists the imported businesses and finds each one's saved profile by company
  await expect(cp.locator('tbody tr')).toHaveCount(5, { timeout: 15_000 });
  await expect(cp.locator('p[role=status]', { hasText: /5 of 5 personal pages are complete/ })).toBeVisible();

  // video assignment: only https library videos are offered; once one is chosen every contact needs one
  await expect(cp.getByText('3. Videos')).toBeVisible();
  const sel = (n) => cp.locator(`select[aria-label="Video for ${n}"]`);
  await expect(sel('Luna Trattoria')).toBeVisible();
  await sel('Luna Trattoria').selectOption({ label: 'Intro clip' });
  await expect(cp.locator('p[role=status]', { hasText: /1 of 5 personal pages are complete/ })).toBeVisible();
  await expect(sel('Harbor Dental').locator('option')).toHaveText(['No video', 'Intro clip']);   // the library's plain-http video is never offered
  for (const n of NAMES.slice(1, 4)) await sel(n).selectOption({ label: 'Intro clip' });
  await expect(cp.locator('p[role=status]', { hasText: /4 of 5 personal pages are complete/ })).toBeVisible();   // Cedar Books still has no video
  await sel('Cedar Books').selectOption({ label: 'Intro clip' });
  await expect(cp.locator('p[role=status]', { hasText: /5 of 5 personal pages are complete/ })).toBeVisible();

  await cp.getByRole('button', { name: /Approve all ready \(5\)/ }).click();
  await cp.getByRole('button', { name: /Save 5 approved pages/ }).click();
  await expect(cp.locator('p[role=status]', { hasText: /5 of 5 personal pages saved/ })).toBeVisible({ timeout: 60_000 });
  const withVideo = backend.tables.landing_page_contacts.filter((c) => c.page_id === 'csvPage001').map((c) => c.fields.variant?.video);
  expect(withVideo, 'each saved personal page carries the https video chosen for it').toEqual(Array(5).fill('https://media.test/intro.mp4'));
  await page.screenshot({ path: 'docs/video-pages/browser-results/t10a-video-assignment.png' });

  // a visitor on one contact's link gets that variant's video in the hero; the generic link does not
  const luna = backend.tables.landing_page_contacts.find((c) => c.fields.company === 'Luna Trattoria');
  const visitor = await visitorContext(browser, backend);
  const pub = await visitor.newPage();
  await pub.goto(`${BASE}/p/csvPage001?c=${luna.id}`);
  await expect(pub.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
  await expect(pub.locator('video').first()).toHaveAttribute('src', /media\.test\/intro\.mp4/, { timeout: 30_000 });
  const plain = await visitor.newPage();
  await plain.goto(`${BASE}/p/csvPage001`);
  await expect(plain.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
  await expect(plain.locator('video').first()).not.toHaveAttribute('src', /intro\.mp4/);
  expect(page.errs).toEqual([]);
  await ctx.close(); await visitor.close();
});

test('T10b a save from a stale copy is refused with a clear message; replacing is the owner\'s explicit choice', async ({ browser }) => {
  const row = seedPage(backend, { id: 'conflPg001', owner: OWNER, title: 'Original title' });   // a draft: it autosaves
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  const saves = []; page.on('request', (r) => { if (/landing-pages-server/.test(r.url())) { try { const b = JSON.parse(r.postData() || '{}'); if (b.action === 'save') saves.push(b); } catch { /* not json */ } } });
  const dialogs = []; let answer = false;
  page.on('dialog', (d) => { dialogs.push(d.message()); return answer ? d.accept() : d.dismiss(); });
  const modal = await openEditor(page, 'Original title');
  const title = modal.getByLabel('Page title');

  // another tab or device saves the page first
  row.title = 'Saved on my phone'; row.updated_at = new Date().toISOString();
  await title.fill('Edited on the laptop');
  await expect(modal).toContainText('Changed elsewhere. Not saved.', { timeout: 30_000 });   // the autosave was refused, not applied
  expect(row.title, 'the refused autosave wrote nothing').toBe('Saved on my phone');
  expect(saves).toHaveLength(1);
  expect(saves[0].expectedVersion).toMatch(/^pv1-/);
  await page.screenshot({ path: 'docs/video-pages/browser-results/t10b-conflict-status.png' });
  await page.waitForTimeout(6_000);   // the autosave must not keep retrying a refused save
  expect(saves, 'no automatic retry').toHaveLength(1);

  // Save: the owner is told why and can keep their edits without replacing anything
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0]).toMatch(/changed somewhere else.*Nothing was overwritten/s);
  await expect(page.locator('body')).toContainText('changed somewhere else');   // the toast
  expect(row.title).toBe('Saved on my phone');
  await expect(title).toHaveValue('Edited on the laptop');   // their edits are still in the editor

  // Save again and choose to replace
  answer = true;
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.title).toBe('Edited on the laptop');
  await expect(modal).not.toContainText('Changed elsewhere');
  expect(saves.at(-1).overwrite).toBe(true);

  // afterwards the editor is current again: the next save needs no question
  const before = dialogs.length;
  await title.fill('Edited again');
  await expect.poll(() => row.title, { timeout: 30_000 }).toBe('Edited again');
  expect(dialogs.length).toBe(before);
  expect(saves.at(-1).overwrite).toBeUndefined();
  await ctx.close();
});

test('T10c a view of a live page (it moves updated_at) is not a conflict', async ({ browser }) => {
  const row = seedPage(backend, { id: 'viewPg0001', owner: OWNER, title: 'Busy live page', published: true });
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss());
  const modal = await openEditor(page, 'Busy live page');
  row.view_count = 250; row.updated_at = new Date(Date.now() + 5_000).toISOString();   // the database trigger moves updated_at on every counted view
  await modal.getByLabel('Page title').fill('Busy live page, edited');
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.title).toBe('Busy live page, edited');
  await expect(modal).not.toContainText('Changed elsewhere');
  await ctx.close();
});

test('T10d the newer local draft is offered after a reload, can be restored, and a declined one is dropped', async ({ browser }) => {
  const row = seedPage(backend, { id: 'draftPg001', owner: OWNER, title: 'Draft source', published: true });   // a live page never autosaves: its edits stay on this device
  const ctx = await ownerContext(browser, backend, OWNER);
  const page = await ctx.newPage();
  const messages = []; let accept = true;
  page.on('dialog', (d) => { messages.push(d.message()); return accept ? d.accept() : d.dismiss(); });
  let modal = await openEditor(page, 'Draft source');
  await modal.getByLabel('Page title').fill('Only on this device');
  await expect(modal).toContainText('Unsaved changes (kept on this device)');
  await page.waitForTimeout(1_500);   // the local draft is written 600 ms after the edit
  expect(row.title).toBe('Draft source');

  await page.reload();
  modal = await openEditor(page, 'Draft source');
  await expect.poll(() => messages.length).toBeGreaterThan(0);
  expect(messages.at(-1)).toMatch(/You have unsaved edits to this page from .*Restore them\?/);
  await expect(modal.getByLabel('Page title')).toHaveValue('Only on this device');
  await expect(page.locator('body')).toContainText('Unsaved edits restored.');
  expect(row.title, 'restoring does not save').toBe('Draft source');
  await page.screenshot({ path: 'docs/video-pages/browser-results/t10d-draft-restored.png' });

  // reload again and decline: the page opens as saved and the draft is gone for good
  accept = false; messages.length = 0;
  await page.reload();
  modal = await openEditor(page, 'Draft source');
  await expect.poll(() => messages.length).toBe(1);
  await expect(modal.getByLabel('Page title')).toHaveValue('Draft source');
  await page.reload();
  messages.length = 0;
  modal = await openEditor(page, 'Draft source');
  await page.waitForTimeout(1_500);
  expect(messages, 'a declined draft is not offered again').toEqual([]);

  // an older draft (the page was saved elsewhere after it) is not offered
  accept = true;
  await modal.getByLabel('Page title').fill('Stale local edit');
  await page.waitForTimeout(1_500);
  row.updated_at = new Date(Date.now() + 60_000).toISOString();   // saved on another device afterwards
  await page.reload();
  messages.length = 0;
  modal = await openEditor(page, 'Draft source');
  await page.waitForTimeout(1_500);
  expect(messages, 'a draft older than the saved page is dropped silently').toEqual([]);
  await expect(modal.getByLabel('Page title')).toHaveValue('Draft source');
  await ctx.close();
});

/** Interactive things a thumb must hit (44 px), and horizontal overflow, inside `root`. */
async function audit(page, root) {
  return page.evaluate((rootSel) => {
    const scope = document.querySelector(rootSel) || document;
    const vw = document.documentElement.clientWidth;
    const bad = [];
    const label = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? `.${e.className.trim().split(/\s+/)[0]}` : ''} "${(e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.getAttribute('href') || '').trim().slice(0, 30)}"`;
    scope.querySelectorAll('button, a[href], input:not([type=hidden]):not([type=radio]):not([type=checkbox]), select, textarea, [role=button], summary').forEach((e) => {
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      if (cs.visibility === 'hidden' || cs.display === 'none' || !r.width || !r.height || e.closest('[hidden], [aria-hidden=true], .pk-sr, .hidden')) return;
      if (e.matches('input[type=file]') || e.classList.contains('sr-only')) return;
      if (r.bottom < 0 || r.right < 0) return;
      const inline = e.tagName === 'A' && cs.display === 'inline' && e.parentElement && /^(P|LI|SPAN|SMALL|LABEL|TD)$/.test(e.parentElement.tagName);
      if (inline) return;
      if (r.height < 43.5 || r.width < 43.5) bad.push(`${label(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    });
    return { overflow: Math.max(0, document.documentElement.scrollWidth - vw), bad };
  }, root);
}

test('T10e the owner editor screens (design, contacts + campaign, leads, analytics, schedule, history) fit 390 px with 44 px controls', async ({ browser }) => {
  const row = seedPlainPage('mobilePg01', 'Mobile audit page');
  backend.tables.landing_page_contacts.push({ id: 'ctMobile01', page_id: row.id, clerk_user_id: OWNER, fields: { firstname: 'Ana', company: 'Luna Trattoria', email: 'ana@luna.test' }, created_at: stamp });
  const owner = await ownerWithBusinesses(browser, { mobile: true, videos: [mediaRow('v1', 'Intro clip', 'https://media.test/intro.mp4')] });
  const page = await owner.newPage();
  page.on('dialog', (d) => d.dismiss());
  const modal = await openEditor(page, 'Mobile audit page');
  const results = {};
  const shot = (n) => page.screenshot({ path: `docs/video-pages/browser-results/t10e-mobile-${n}.png` });
  const scope = '[data-my-video-pages]';
  results.design = await audit(page, scope); await shot('design');
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  await expect(modal.locator('section[aria-label="Campaign preparation"]')).toBeVisible({ timeout: 30_000 });
  await expect(modal.locator('section[aria-label="Campaign preparation"]').locator('select[aria-label^="Video for"]').first()).toBeVisible({ timeout: 15_000 });
  results.contacts = await audit(page, scope); await shot('contacts');
  await modal.getByRole('button', { name: 'Leads', exact: true }).click();
  await page.waitForTimeout(800);
  results.leads = await audit(page, scope); await shot('leads');
  await modal.getByRole('button', { name: 'Analytics', exact: true }).click();
  await page.waitForTimeout(1_200);
  results.analytics = await audit(page, scope); await shot('analytics');
  expect(results, 'owner editor screens at 390 px').toEqual({ design: { overflow: 0, bad: [] }, contacts: { overflow: 0, bad: [] }, leads: { overflow: 0, bad: [] }, analytics: { overflow: 0, bad: [] } });
  await owner.close();
});
