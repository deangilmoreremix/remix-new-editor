/* global window, fetch, localStorage, document */
// Task 04 (personalised messaging for a specific prospect): the REAL Personal links tab + "Prepare a campaign" panel, the REAL server
// function and the REAL public page in Chromium. Stand-ins only (e2e/video-pages/support/backend.js): in-memory database, fake Clerk,
// no discovery worker (any discovery request fails the run). The Netlify EDGE function (page-meta) does not run under Vite, so its head
// and cache rules are proven in src/lib/landingPages/__tests__/task04Personalise.test.jsx. NOT production verification.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const OWNER = 'user_A'; const PAGE = 'persoPage1';
const OWNER_BOOK = 'https://calendly.com/owner-sender/30min';
const stamp = new Date().toISOString();
const src = (slug) => `https://${slug}.test/page`;
const BIZ = [
  { id: 'cli-sunshine', name: 'Sunshine Dental', slug: 'sunshine', first: 'Sarah', accent: '#0b7285', service: 'Teeth whitening', booking: 'https://calendly.com/sunshine/30min' },
  { id: 'cli-dune', name: 'Dune Cafe', slug: 'dune', first: 'Omar', accent: '#8a4b08', slogan: 'Dune Cafe slogan', service: 'Cold brew', booking: 'https://calendly.com/dune/30min' },
];
const clientRecord = (b) => ({
  id: b.id, name: `${b.first} Owner`, businessName: b.name, industry: 'dentist', website: `https://${b.slug}.test`, offer: '', email: '', updatedAt: stamp,
  savedProfile: { savedAt: stamp, profile: { services: [{ name: b.service, source_url: src(b.slug) }], products: [], offers: [],
    ctas: [{ url: b.booking, text: 'Book', intent: 'booking', source_url: src(b.slug) }], brand: { slogan: b.slogan || '', colors: [b.accent] } } },
});
const assetsRecord = (b) => ({ identities: [], primaryIdentity: null, logos: [{ id: `lg-${b.slug}`, url: `https://img.test/${b.slug}-logo`, uploadedUrl: `https://img.test/${b.slug}-logo` }], primaryLogo: { id: `lg-${b.slug}`, url: `https://img.test/${b.slug}-logo`, uploadedUrl: `https://img.test/${b.slug}-logo` }, products: [], brandReferences: [] });

const discovery = [];
function seedBusinessPage() {
  const row = seedPage(backend, { id: PAGE, owner: OWNER, title: 'Video for {{company|you}}', published: true });
  const old = row.config.editor;
  const nav = old.content.find((c) => c.type === 'NavBar'); const hero = old.content.find((c) => c.type === 'Hero');
  nav.props = { ...nav.props, brand: 'GENERIC-BRAND', logo: '' };
  Object.assign(hero.props, { headline: 'GENERIC-HEADLINE', subhead: 'generic subhead', showForm: 'no', chip: '', eyebrow: '', bullets: [],
    buttons: [{ label: 'Book a call', url: OWNER_BOOK, style: 'primary' }, { label: 'Learn more', url: 'https://example.com/learn', style: 'secondary' }] });
  row.config.sender = { name: 'Bright Studio', title: '', avatarUrl: '' };
  row.config.editor = { ...old, root: { ...old.root, props: { ...old.root?.props, accent: '#2563eb', background: '#ffffff', text: '#0f172a', surface: '' } }, content: [nav, hero,
    { type: 'PageImage', props: { id: 'img-1', src: 'https://img.test/hero.png', alt: '{{company|our}} photo and {{missing}} extra' } },
    { type: 'FeaturesCard', props: { id: 'f-1', columns: 3, title: 'Made by {{sender|me}} for {{company|you}}', items: [{ icon: 'check', title: 'Item', text: 'Text' }] } }], zones: {} };
  return row;
}

async function owner(browser) {
  const ctx = await ownerContext(browser, backend, OWNER);
  await ctx.addInitScript(({ clients, assets }) => { localStorage.setItem('smartvideo_clients', JSON.stringify(clients)); localStorage.setItem('smartvideo_client_assets', JSON.stringify(assets)); }, { clients: Object.fromEntries(BIZ.map((x) => [x.id, clientRecord(x)])), assets: Object.fromEntries(BIZ.map((x) => [x.id, assetsRecord(x)])) });
  await ctx.route(/\/api\/personalization\/project/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects: BIZ.map((b) => ({ client: { id: b.id }, generation: { outputUrls: [`https://img.test/${b.slug}-pic`], outputGeneratedAt: stamp }, output_type: 'image' })) }) }));
  await ctx.route(/\/api\/personalization\/leads/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ leads: [] }) }));
  await ctx.route(/\/api\/.*(discover|scrapling|business-search|find-business)/i, (r) => { discovery.push(r.request().url()); return r.fulfill({ status: 404, body: '{}' }); });
  return ctx;
}
async function openCampaign(ctx) {
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  const modal = await openMyPages(p);
  await cardOf(modal, 'Video for').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  const cp = modal.locator('section[aria-label="Campaign preparation"]');
  await expect(cp).toBeVisible({ timeout: 30_000 });
  await expect(cp.locator('button', { hasText: /Add \d+ as contacts|Resume|Dismiss/ }).first()).toBeVisible({ timeout: 30_000 });
  return { p, modal, cp };
}
async function publicPage(browser, qs, { hold } = {}) {
  const ctx = await visitorContext(browser, backend);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  p.contactReplies = []; p.requests = [];
  p.on('request', (r) => p.requests.push(r.url()));
  p.on('response', async (r) => { if (r.url().includes('landing-pages-server') && r.request().postData()?.includes('"contact"')) p.contactReplies.push({ cache: r.headers()['cache-control'], text: await r.text().catch(() => '') }); });
  await p.goto(`${BASE}/p/${PAGE}${qs}`);
  await expect(p.locator('.pk-page h1').first()).toBeVisible({ timeout: 90_000 });
  if (hold) await expect(p.locator('.pk-page h1').first()).toContainText(hold, { timeout: 30_000 });
  await p.waitForTimeout(500);
  p.text = await p.evaluate(() => document.body.innerText); p.raw = await p.content(); p.ctx = ctx;
  // every attribute a person or a screen reader can read
  p.readable = await p.evaluate(() => [document.title, ...[...document.querySelectorAll('[alt],[aria-label],[title],[placeholder],button,a')].flatMap((e) => [e.getAttribute('alt'), e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('placeholder'), e.textContent])].filter(Boolean).join(' | '));
  return p;
}
const contactsOf = () => backend.tables.landing_page_contacts.filter((c) => c.page_id === PAGE);
const byCompany = () => Object.fromEntries(contactsOf().map((c) => [c.fields.company, c]));

test('Task 04: select, preview as the prospect, save, reopen, public route; sender button intact; nothing leaks; no discovery', async ({ browser }) => {
  const row = seedBusinessPage();
  const savedBefore = JSON.stringify(row.config.editor);
  const ctx = await owner(browser);
  let { p, cp } = await openCampaign(ctx);

  // 1. select the businesses and add them as prospects; ask for button text
  await cp.getByRole('button', { name: 'Add 2 as contacts' }).click();
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 added/ }).first()).toBeVisible({ timeout: 60_000 });
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 personal pages are complete/ }).first()).toBeVisible({ timeout: 60_000 });
  await cp.getByLabel('Add button text for each business').check();
  const sarahRow = cp.locator('tbody tr', { hasText: 'Sarah' }).last();
  await sarahRow.locator('summary', { hasText: 'Review' }).click();
  const review = await sarahRow.innerText();
  expect(review).toContain('Headline: Hey Sarah, we created this video specifically for Sunshine Dental.');
  expect(review).toContain('Subheading: Here is how Bright Studio can help Sunshine Dental with Teeth whitening.');
  expect(review).toContain('Button text: Book a call about Sunshine Dental');
  expect(review).not.toMatch(/\{\{|Dune|Omar/);

  // 2. preview as this prospect BEFORE saving: nothing is stored yet
  expect(contactsOf().every((c) => !c.fields.variant), 'nothing saved yet').toBe(true);
  await sarahRow.getByRole('button', { name: 'Preview as Sarah Sunshine' }).or(sarahRow.locator('[data-prospect-preview]')).first().click();
  const pv = cp.locator('[data-prospect-preview-host]');
  await expect(pv.locator('.pk-page h1').first()).toContainText('Sunshine Dental', { timeout: 30_000 });
  const pvText = await pv.innerText(); const pvHtml = await pv.innerHTML();
  expect(pvText).toContain('Hey Sarah, we created this video specifically for Sunshine Dental.');
  expect(pvText).toContain('Made by Bright Studio for Sunshine Dental');
  expect(pvText).toContain('Book a call about Sunshine Dental');
  expect(pvHtml).toContain(OWNER_BOOK);                                      // the sender's destination, unchanged
  expect(pvHtml).not.toMatch(/calendly\.com\/sunshine|\{\{|Dune|Omar/);     // not the prospect's own link, no token, nobody else
  await expect(cp.locator('[data-prospect-preview-note]')).toContainText('Nothing is saved or sent');
  await p.screenshot({ path: 'docs/video-pages/browser-results/tp26-preview-as-prospect.png' });
  await cp.getByRole('button', { name: 'Close preview' }).click();

  // 3. approve and save both; reopen keeps the personalisation
  await cp.getByRole('button', { name: 'Approve all ready (2)' }).click();
  await cp.getByRole('button', { name: 'Save 2 approved pages' }).click();
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 personal pages saved · 0 failed/ }).first()).toBeVisible({ timeout: 60_000 });
  const stored = byCompany()['Sunshine Dental'].fields.variant;
  expect(stored.headline).toBe('Hey Sarah, we created this video specifically for Sunshine Dental.');
  expect(stored.ctaLabel).toBe('Book a call about Sunshine Dental');
  expect(JSON.stringify(backend.tables.landing_pages.find((x) => x.id === PAGE).config.editor), 'the owner\'s own page and manual edits are not rewritten').toBe(savedBefore);
  await p.close();
  ({ p, cp } = await openCampaign(ctx));
  await expect(cp.getByText('Approved and saved').first()).toBeVisible({ timeout: 30_000 });
  expect(discovery, 'no discovery request').toEqual([]);
  expect(backend.discovery.calls, 'none reached the discovery stand-in').toEqual([]);

  // 4. public route: each prospect sees their own words; the sender's button link is intact; no token anywhere
  const a = await publicPage(browser, `?c=${byCompany()['Sunshine Dental'].id}`, { hold: 'Sunshine Dental' });
  const b = await publicPage(browser, `?c=${byCompany()['Dune Cafe'].id}`, { hold: 'Dune Cafe' });
  const generic = await publicPage(browser, '');
  expect(a.text).toContain('Hey Sarah, we created this video specifically for Sunshine Dental.');
  expect(a.text).toContain('Here is how Bright Studio can help Sunshine Dental with Teeth whitening.');
  expect(a.text).toContain('Book a call about Sunshine Dental');
  expect(await a.locator('a', { hasText: 'Book a call about Sunshine Dental' }).first().getAttribute('href')).toBe(OWNER_BOOK);
  expect(await a.locator('a', { hasText: 'Learn more' }).first().getAttribute('href')).toBe('https://example.com/learn');
  expect(a.raw).not.toContain('calendly.com/sunshine');
  expect(a.readable).toContain('Video for Sunshine Dental');     // the tab title
  expect(await a.locator('img[alt]').evaluateAll((l) => l.map((i) => i.alt))).toContain('Sunshine Dental photo and extra');
  expect(a.raw.toLowerCase()).toContain('sunshine-logo');
  expect(a.raw.toLowerCase(), 'their brand colour').toContain('--pk-accent: #0b7285');
  expect(a.raw, 'their hero picture').toContain('sunshine-pic');
  expect(await a.locator('video, [class*=pk-video]').count(), 'the page\'s video is still there').toBeGreaterThan(0);
  for (const x of [a, b, generic]) { expect(x.raw, 'no raw token in the page').not.toMatch(/\{\{|\}\}/); expect(x.readable, 'no raw token in any label').not.toMatch(/\{\{|\}\}/); expect(x.errs).toEqual([]); }
  expect(generic.readable).toContain('Video for you');            // sensible fallback
  expect(generic.text).toContain('GENERIC-HEADLINE');
  // prospect A is never in B's page, JSON answers, or requests
  const around = (t, re) => { const m = re.exec(t); return m ? t.slice(Math.max(0, m.index - 60), m.index + 60) : ''; };
  const mine = (x) => x.raw.replace(/<style[\s\S]*?<\/style>/gi, '') + x.text + x.contactReplies.map((r) => r.text).join('');
  expect(around(mine(b), /Sunshine|Sarah|calendly\.com\/sunshine|sunshine-logo/)).toBe('');
  expect(around(mine(a), /Dune|Omar|dune-logo/)).toBe('');
  expect(around(mine(generic), /Sunshine|Sarah|Dune|Omar/)).toBe('');
  for (const x of [a, b]) expect(x.contactReplies.every((r) => r.cache === 'no-store'), 'the personalised answer is never cached').toBe(true);
  await a.screenshot({ path: 'docs/video-pages/browser-results/tp26-public-sunshine.png' });
  await b.screenshot({ path: 'docs/video-pages/browser-results/tp26-public-dune.png' });
  // zero discovery from any public view either
  for (const x of [a, b, generic]) expect(x.requests.filter((u) => /discover|scrapling|business-search/i.test(u))).toEqual([]);
  for (const x of [a, b, generic]) await x.ctx.close();

  // 5. hostile prospect values: HTML, script, braces, quotes, very long text, emoji, right-to-left
  const hostile = '<script>window.__pwned=1</script><img src=x onerror=window.__pwned=1> {{secret}} [[x]] "q" \' مطعم الشمس 🌞 ' + 'L'.repeat(400);
  byCompany()['Sunshine Dental'].fields.company = hostile; byCompany()[hostile].fields.firstname = '"><svg onload=window.__pwned=1>';
  const h = await publicPage(browser, `?c=${byCompany()[hostile].id}`);
  expect(await h.evaluate(() => window.__pwned)).toBeUndefined();
  expect(await h.locator('.pk-page script, .pk-page img[src="x"], .pk-page svg[onload]').count()).toBe(0);
  const pageHtml = await h.locator('.pk-page').first().evaluate((e) => e.outerHTML);
  expect(pageHtml, 'no token left; the hostile words are only escaped text').not.toMatch(/\{\{|<script|<img src="?x/i);
  expect(h.text).toContain('مطعم الشمس 🌞');
  expect(h.readable).not.toMatch(/\{\{|\}\}/);
  expect(h.text.length, 'long text is clamped').toBeLessThan(6000);
  await h.ctx.close();

  // 6. the stored button link can never become a javascript: or data: link (owner API)
  const op = await ctx.newPage(); await op.goto(`${BASE}/#/explore`);
  const call = (payload) => op.evaluate(async (pl) => { const t = await window.Clerk.session.getToken(); const r = await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify(pl) }); return { status: r.status, body: await r.json() }; }, payload);
  const id = byCompany()[hostile].id;
  expect((await call({ action: 'variant', pageId: PAGE, contactId: id, variant: { headline: 'Hey', bookingUrl: 'javascript:alert(1)', purchaseUrl: 'data:text/html,x', ctaLabel: '{{firstname}} <b>go</b>' } })).status).toBe(200);
  const v = byCompany()[hostile].fields.variant;
  expect(v.bookingUrl).toBeUndefined(); expect(v.purchaseUrl).toBeUndefined();
  await ctx.close();
});
