/* global window, fetch, localStorage */
// Task 07 bulk port (tp34): workflows A and B. Based on the tp09 set-up. (bulk personalized pages from saved business profiles): the REAL Personal links tab + "Prepare a campaign" panel, the REAL server
// function (variant action) and the REAL public page in Chromium, with 5 businesses and then a controlled batch of 30.
// Stand-ins only (e2e/video-pages/support/backend.js): in-memory database, fake Clerk, SVG/PNG pictures, no discovery worker (any discovery
// request fails the run). The saved businesses are seeded in the browser's localStorage, which is where the owner's saved profiles live.
// NOT production verification: no real Clerk, Supabase RLS or database size limits.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';
import { readFileSync } from 'node:fs';

test.describe.configure({ mode: 'serial', retries: 1 });   // the first lazy open of the studio on a cold Vite server can miss its 30 s wait
test.setTimeout(900_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const OWNER = 'user_A'; const PAGE5 = 'bulkPage34';
const OWNER_BOOK = 'https://calendly.com/owner-sender/30min'; const OWNER_BUY = 'https://buy.stripe.com/owner_sender';
const COLORS = ['#0b7285', '#862e9c', '#b02a37', '#1c7c3b', '#8a4b08', '#364fc7', '#9c36b5', '#0c8599', '#a61e4d', '#2b8a3e'];
const stamp = new Date().toISOString();
const src = (slug) => `https://${slug}.test/page`;

const business = (name, i, first = 'Pat') => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, ''); const tag = String(i).padStart(2, '0');
  return { id: `cli-${slug}`, name, slug, first, person: `${first} ${name.split(' ')[0]}`, accent: COLORS[i % COLORS.length], logo: `https://img.test/${slug}-logo`, pic: `https://img.test/${slug}-pic`,
    product: `${name} Signature ${tag}`, service: `${name} Service ${tag}`, offer: `${name} Welcome Offer ${tag}`, slogan: `${name} slogan ${tag}`, booking: `https://calendly.com/${slug}/30min`, buy: `https://buy.stripe.com/${slug}` };
};
const FIVE = ['Luna Trattoria', 'Harbor Dental', 'Summit Bikes', 'Orchid Spa', 'Cedar Books'].map((n, i) => business(n, i, ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'][i]));
const DUPE = { ...business('Luna Trattoria Downtown', 9, 'Zed'), slug: 'lunatrattoria' };
const clientRecord = (b) => ({
  id: b.id, name: b.person, businessName: b.name, industry: 'local', website: `https://${b.slug}.test`, offer: '', email: '', updatedAt: stamp,
  savedProfile: { savedAt: stamp, profile: {
    products: [{ name: b.product, price: '$9', image_url: `https://img.test/${b.slug}-prod`, source_url: src(b.slug) }], services: [{ name: b.service, source_url: src(b.slug) }],
    offers: [{ text: b.offer, valid_until: '2999-12-31', source_url: src(b.slug) }, { text: `${b.name} ENDED-OFFER`, valid_until: '2001-01-01', source_url: src(b.slug) }],
    ctas: [{ url: b.booking, text: 'Book', intent: 'booking', source_url: src(b.slug) }, { url: b.buy, text: 'Buy', intent: 'buy', source_url: src(b.slug) }, { url: `https://evil.test/${b.slug}`, text: 'Pay', intent: 'buy', source_url: src(b.slug) }],
    brand: { slogan: b.slogan, colors: [b.accent] } } },
});
const assetsRecord = (b) => ({ identities: [], primaryIdentity: null, logos: [{ id: `lg-${b.slug}`, url: b.logo, uploadedUrl: b.logo }], primaryLogo: { id: `lg-${b.slug}`, url: b.logo, uploadedUrl: b.logo }, products: [], brandReferences: [] });
const projectFor = (b) => ({ client: { id: b.id }, generation: { outputUrls: [b.pic], outputGeneratedAt: stamp }, output_type: 'image' });

/** A published page whose generic words are easy to spot, with a calendar button, a checkout button and a plain "Learn more" button. */
function seedBulkPage(id) {
  const row = seedPage(backend, { id, owner: OWNER, title: `Bulk ${id}`, published: true });
  const old = row.config.editor;
  const nav = old.content.find((c) => c.type === 'NavBar'); const hero = old.content.find((c) => c.type === 'Hero');
  nav.props = { ...nav.props, brand: 'GENERIC-BRAND', logo: '' };
  Object.assign(hero.props, { headline: 'GENERIC-HEADLINE', subhead: 'generic subhead', showForm: 'no', chip: '', eyebrow: '', bullets: [],
    buttons: [{ label: 'Book a call', url: OWNER_BOOK, style: 'primary' }, { label: 'Buy now', url: OWNER_BUY, style: 'secondary' }, { label: 'Learn more', url: 'https://example.com/learn', style: 'secondary' }] });
  // light background so every business colour is readable on it (a colour that is too hard to read is deliberately not applied)
  row.config.editor = { ...old, root: { ...old.root, props: { ...old.root?.props, accent: '#2563eb', background: '#ffffff', text: '#0f172a', surface: '' } }, content: [nav, hero,
    { type: 'FeaturesCard', props: { id: 'f-serv', columns: 3, title: 'MANUAL-EDIT-TITLE', items: [{ icon: 'check', title: 'Generic service', text: 'generic description' }] } },
    { type: 'FeaturesCard', props: { id: 'f-prod', columns: 3, title: 'Our products', items: [{ icon: 'check', title: 'Generic product', text: 'generic product text' }] } },
    { type: 'CtaBar', props: { id: 'cta-t9', text: 'GENERIC-OFFER', label: 'Talk to us', url: '#lead' } }], zones: {} };
  return row;
}


const net = { discovery: [] };
async function owner(browser, businesses) {
  const ctx = await ownerContext(browser, backend, OWNER);
  await ctx.addInitScript(({ clients, assets }) => {
    localStorage.setItem('smartvideo_clients', JSON.stringify(clients)); localStorage.setItem('smartvideo_client_assets', JSON.stringify(assets));
    window.__copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true });
    window.confirm = () => true;
  }, { clients: Object.fromEntries(businesses.map((x) => [x.id, clientRecord(x)])), assets: Object.fromEntries(businesses.map((x) => [x.id, assetsRecord(x)])) });
  await ctx.route(/\/api\/personalization\/project/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects: businesses.map(projectFor) }) }));
  await ctx.route(/\/api\/personalization\/leads/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ leads: [] }) }));
  await ctx.route(/\/api\/.*(discover|scrapling|business-search|find-business)/i, (r) => { net.discovery.push(r.request().url()); return r.fulfill({ status: 404, body: '{}' }); });
  return ctx;
}
const status = (cp, re, timeout = 60_000) => expect(cp.locator('p[role=status]', { hasText: re }).first()).toBeVisible({ timeout });
const contactsOf = (pageId) => backend.tables.landing_page_contacts.filter((c) => c.page_id === pageId);
const byCompany = (pageId) => Object.fromEntries(contactsOf(pageId).map((c) => [c.fields.company, c]));
async function publicPage(browser, pageId, qs) {
  const ctx = await visitorContext(browser, backend);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  await p.goto(`${BASE}/p/${pageId}${qs}`);
  await expect(p.locator('.pk-page h1').first()).toBeVisible({ timeout: 90_000 });
  await p.waitForTimeout(800);
  p.text = await p.evaluate(() => document.body.innerText); p.raw = await p.content(); p.ctx = ctx;
  return p;
}

test('Task 07 bulk: workflows A and B - five saved businesses, one page, five own links; preview, copy, export, turn one off, new link', async ({ browser }) => {
  const row = seedBulkPage(PAGE5);
  const pagesBefore = backend.tables.landing_pages.length;
  const ctx = await owner(browser, [...FIVE, DUPE]);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  const modal = await openMyPages(p);
  await cardOf(modal, `Bulk ${PAGE5}`).getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  const cp = modal.locator('section[aria-label="Campaign preparation"]');
  await expect(cp.getByRole('button', { name: /Add \d+ as contacts/ })).toBeVisible({ timeout: 30_000 });

  // ---- WORKFLOW A. selection: the duplicate website is left out with its reason; everything else is ready; nothing is scraped
  await expect(cp.getByRole('button', { name: 'Add 5 as contacts' })).toBeVisible();
  await expect(cp.locator('ul[aria-label="Left out"] li')).toHaveCount(1);
  await expect(cp.locator('ul[aria-label="Left out"]')).toContainText(/Same website as/);
  await expect(cp.locator('[data-prospect]')).toHaveCount(5);
  await expect(cp.locator('[data-prospect]', { hasText: 'Ready' })).toHaveCount(5);
  await cp.getByRole('button', { name: 'Add 5 as contacts' }).click();
  await status(cp, /5 of 5 added · 0 failed/);
  await status(cp, /5 of 5 personal pages are complete/);
  await expect(cp.locator('[data-bulk-counts]')).toHaveText('5 selected · 5 ready · 0 completed · 0 need attention · 0 failed');
  await cp.getByRole('button', { name: 'Approve all ready (5)' }).click();
  await cp.getByRole('button', { name: 'Save 5 approved pages' }).click();
  await status(cp, /5 of 5 personal pages saved · 0 failed/);
  await expect(cp.locator('[data-bulk-counts]')).toHaveText('5 selected · 5 ready · 5 completed · 0 need attention · 0 failed');
  expect(contactsOf(PAGE5)).toHaveLength(5);
  expect(backend.tables.landing_pages.length, 'no duplicate page records').toBe(pagesBefore);
  expect(net.discovery).toEqual([]); expect(backend.discovery.calls).toEqual([]);

  const links = () => Object.fromEntries(FIVE.map((b) => [b.name, byCompany(PAGE5)[b.name].id]));
  const check = async (ids, label) => {
    for (const b of FIVE) {
      const x = await publicPage(browser, PAGE5, `?c=${ids[b.name]}`);
      for (const w of [`video specifically for ${b.name}`, b.offer, b.product, 'MANUAL-EDIT-TITLE']) expect(x.text, `${label} ${b.name}: ${w}`).toContain(w);
      expect(x.raw, `${label} ${b.name}: logo`).toContain(b.logo);
      expect(x.raw).toContain(OWNER_BOOK); expect(x.raw).toContain(OWNER_BUY); expect(x.raw).toContain('https://example.com/learn');   // the sender's own CTA and booking
      for (const o of FIVE) if (o !== b) for (const w of [o.name, o.offer, o.product, o.logo]) expect(x.raw.includes(w) || x.text.includes(w), `${b.name}'s page holds ${o.name}'s "${w}"`).toBe(false);
      expect(x.errs).toEqual([]); await x.ctx.close();
    }
  };
  await check(links(), 'A');
  await p.screenshot({ path: 'docs/video-pages/browser-results/tp34-bulk-a.png' });

  // ---- WORKFLOW B. the Personal links list: status, preview, copy all, export (no e-mail)
  const rowOf = (name) => modal.locator('tbody tr', { has: p.locator('[data-link-status]') }).filter({ hasText: name }).first();
  await expect(modal.locator('[data-link-status]', { hasText: 'Link: Personal page' })).toHaveCount(5);
  await expect(rowOf('Harbor Dental').getByRole('link', { name: /Preview link for/ })).toHaveAttribute('href', new RegExp(`/p/${PAGE5}\\?c=${links()['Harbor Dental']}$`));
  await modal.getByRole('button', { name: 'Copy all links' }).click();
  const copied = await p.evaluate(() => window.__copied.at(-1));
  expect(copied.split('\n')).toHaveLength(5);
  for (const b of FIVE) expect(copied).toContain(`?c=${links()[b.name]}`);
  expect(copied).not.toMatch(/@/);
  const dl = p.waitForEvent('download');
  await modal.getByRole('button', { name: 'Export link status (CSV)' }).click();
  const csv = readFileSync(await (await dl).path(), 'utf8');
  expect(csv.split('\r\n')[0]).toBe('name,business,link,status'); expect(csv.split('\r\n')).toHaveLength(6); expect(csv).not.toMatch(/@/);

  // turn one off: that link shows the generic page, no business, no leak; the others and the old ids still work
  const harborId = links()['Harbor Dental'];
  await rowOf('Harbor Dental').getByRole('button', { name: 'Turn link off' }).click();
  await expect(rowOf('Harbor Dental')).toContainText('Link: Link off', { timeout: 20_000 });
  const off = await publicPage(browser, PAGE5, `?c=${harborId}`);
  expect(off.text).toContain('GENERIC-HEADLINE');
  for (const w of ['Harbor', FIVE[1].offer, FIVE[1].product, FIVE[1].logo]) expect(off.raw.includes(w) || off.text.includes(w), `turned-off link holds "${w}"`).toBe(false);
  await off.ctx.close();
  await modal.getByRole('button', { name: 'Copy all links' }).click();
  expect((await p.evaluate(() => window.__copied.at(-1))).split('\n')).toHaveLength(4);
  const sevenOthers = links(); delete sevenOthers['Harbor Dental'];
  for (const b of FIVE.filter((x) => x.name !== 'Harbor Dental')) { const x = await publicPage(browser, PAGE5, `?c=${sevenOthers[b.name]}`); expect(x.text).toContain(`video specifically for ${b.name}`); await x.ctx.close(); }
  await rowOf('Harbor Dental').getByRole('button', { name: 'Turn link on' }).click();
  await expect(rowOf('Harbor Dental')).toContainText('Link: Personal page', { timeout: 20_000 });
  const on = await publicPage(browser, PAGE5, `?c=${harborId}`); expect(on.text).toContain('video specifically for Harbor Dental'); await on.ctx.close();

  // new link for Luna: the old id shows the standard page, the new one shows Luna, the other four are untouched
  const before = links(); const lunaOld = before['Luna Trattoria'];
  await rowOf('Luna Trattoria').getByRole('button', { name: /New link for/ }).click();
  await expect.poll(() => byCompany(PAGE5)['Luna Trattoria']?.id, { timeout: 20_000 }).not.toBe(lunaOld);
  const after = links();
  for (const b of FIVE.slice(1)) expect(after[b.name], `${b.name} link kept`).toBe(before[b.name]);
  expect(contactsOf(PAGE5)).toHaveLength(5);
  const old = await publicPage(browser, PAGE5, `?c=${lunaOld}`);
  expect(old.text).toContain('GENERIC-HEADLINE'); expect(old.raw.includes('Luna Trattoria') || old.raw.includes(FIVE[0].offer)).toBe(false); await old.ctx.close();
  await check(after, 'B');

  // unpublished: the link resolves to nothing
  row.published = false;
  const r = await p.evaluate(async ({ id, c }) => (await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', body: JSON.stringify({ action: 'contact', pageId: id, contactId: c }) })).json(), { id: PAGE5, c: after['Cedar Books'] });
  expect(r.tokens || {}).toEqual({}); expect(r.variant ?? null).toBeNull();
  expect(p.errs).toEqual([]);
  await ctx.close();
});
