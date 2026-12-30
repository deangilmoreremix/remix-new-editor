/* global window, fetch, localStorage */
// Task 09 (bulk personalized pages from saved business profiles): the REAL Personal links tab + "Prepare a campaign" panel, the REAL server
// function (variant action) and the REAL public page in Chromium, with 5 businesses and then a controlled batch of 30.
// Stand-ins only (e2e/video-pages/support/backend.js): in-memory database, fake Clerk, SVG/PNG pictures, no discovery worker (any discovery
// request fails the run). The saved businesses are seeded in the browser's localStorage, which is where the owner's saved profiles live.
// NOT production verification: no real Clerk, Supabase RLS or database size limits.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(900_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const OWNER = 'user_A'; const PAGE5 = 'bulkPage05'; const PAGE30 = 'bulkPage30';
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
const THIRTY = Array.from({ length: 30 }, (_, i) => business(`Biz${String(i + 1).padStart(2, '0')} Co`, i + 1, 'Sam'));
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
    { type: 'FeaturesCard', props: { id: 'f-serv', columns: 3, title: 'What we do', items: [{ icon: 'check', title: 'Generic service', text: 'generic description' }] } },
    { type: 'FeaturesCard', props: { id: 'f-prod', columns: 3, title: 'Our products', items: [{ icon: 'check', title: 'Generic product', text: 'generic product text' }] } },
    { type: 'CtaBar', props: { id: 'cta-t9', text: 'GENERIC-OFFER', label: 'Talk to us', url: '#lead' } }], zones: {} };
  return row;
}

const net = { discovery: [], variantInflight: 0, variantMax: 0, variantCalls: [], delay: 0, failOnce: new Set(), storeThen500: false };
async function owner(browser, businesses) {
  const ctx = await ownerContext(browser, backend, OWNER);
  await ctx.addInitScript(({ clients, assets }) => { localStorage.setItem('smartvideo_clients', JSON.stringify(clients)); localStorage.setItem('smartvideo_client_assets', JSON.stringify(assets)); }, { clients: Object.fromEntries(businesses.map((x) => [x.id, clientRecord(x)])), assets: Object.fromEntries(businesses.map((x) => [x.id, assetsRecord(x)])) });
  await ctx.route(/\/api\/personalization\/project/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects: businesses.map(projectFor) }) }));
  await ctx.route(/\/api\/personalization\/leads/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ leads: [] }) }));
  await ctx.route(/\/api\/.*(discover|scrapling|business-search|find-business)/i, (r) => { net.discovery.push(r.request().url()); return r.fulfill({ status: 404, body: '{}' }); });
  // fault injection and concurrency measurement on the REAL save-a-personal-page request
  await ctx.route((u) => u.pathname.endsWith('/.netlify/functions/landing-pages-server'), async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.action !== 'variant' || body.variant === null) return route.fallback();
    net.variantCalls.push(body.contactId); net.variantInflight += 1; net.variantMax = Math.max(net.variantMax, net.variantInflight);
    try {
      if (net.delay) await new Promise((r) => setTimeout(r, net.delay));
      if (net.failOnce.has(body.contactId)) { net.failOnce.delete(body.contactId); return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'DB_ERROR', message: 'Server busy' } }) }); }
      return route.fallback();
    } finally { net.variantInflight -= 1; }
  });
  // the server stores the contacts but the answer is lost (a dropped connection): the browser is told it failed
  await ctx.route((u) => u.pathname.endsWith('/rest/v1/landing_page_contacts'), async (route) => {
    const req = route.request();
    if (req.method() === 'POST' && net.storeThen500) {
      net.storeThen500 = false;
      const done = backend.rest('POST', req.url(), req.headers(), req.postData());
      if (done.status < 300) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Connection reset after the contacts were stored' }) });
    }
    return route.fallback();
  });
  return ctx;
}
async function openCampaign(ctx, title) {
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  const modal = await openMyPages(p);
  await cardOf(modal, title).getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  const cp = modal.locator('section[aria-label="Campaign preparation"]');
  await expect(cp).toBeVisible({ timeout: 30_000 });
  await expect(cp.locator('button', { hasText: /Add \d+ as contacts|Resume|Dismiss/ }).first()).toBeVisible({ timeout: 30_000 });
  return { p, modal, cp };
}
const status = (cp, re, timeout = 60_000) => expect(cp.locator('p[role=status]', { hasText: re }).first()).toBeVisible({ timeout });
const contactsOf = (pageId) => backend.tables.landing_page_contacts.filter((c) => c.page_id === pageId);
const byCompany = (pageId) => Object.fromEntries(contactsOf(pageId).map((c) => [c.fields.company, c]));
const insertsOf = (pageId) => backend.log.filter((l) => l.method === 'POST' && l.path === 'landing_page_contacts').length && pageId;
void insertsOf;

async function publicPage(browser, pageId, qs) {
  const ctx = await visitorContext(browser, backend);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  await p.goto(`${BASE}/p/${pageId}${qs}`);
  await expect(p.locator('.pk-page h1').first()).toBeVisible({ timeout: 90_000 });
  await p.waitForTimeout(800);
  p.text = await p.evaluate(() => document.body.innerText); p.raw = await p.content(); p.ctx = ctx;
  return p;
}

test('Task 09: five businesses - right content per link, no leak between any two, retry makes no duplicates, links only when turned on', async ({ browser }) => {
  seedBulkPage(PAGE5);
  const ctx = await owner(browser, FIVE);
  let { p, modal, cp } = await openCampaign(ctx, `Bulk ${PAGE5}`);

  // ---- choosing businesses
  await expect(cp.getByRole('button', { name: 'Add 5 as contacts' })).toBeVisible();
  await expect(cp.locator('input[aria-label^="Include "]')).toHaveCount(5);
  await expect(cp.locator('input[aria-label^="Include "]:checked')).toHaveCount(5);
  await cp.locator('input[aria-label="Include Cedar Books"]').uncheck();
  await expect(cp.getByRole('button', { name: 'Add 4 as contacts' })).toBeVisible();
  await cp.getByRole('button', { name: 'Select none' }).click();
  await expect(cp.getByRole('button', { name: 'Add 0 as contacts' })).toBeDisabled();
  await cp.getByRole('button', { name: 'Select all' }).click();
  await cp.locator('input[aria-label="Include Cedar Books"]').uncheck();
  await expect(cp.getByRole('button', { name: 'Add 4 as contacts' })).toBeVisible();

  // ---- the server stores the chunk but the answer is lost: the batch says failed, Retry must not create duplicates
  net.storeThen500 = true;
  await cp.getByRole('button', { name: 'Add 4 as contacts' }).click();
  await status(cp, /0 of 4 added · 4 failed|4 of 4 added/);
  expect(contactsOf(PAGE5), 'the contacts really were stored, once').toHaveLength(4);
  const inserts = () => backend.log.filter((l) => l.method === 'POST' && l.path === 'landing_page_contacts').length;
  expect(inserts()).toBe(1);
  await cp.getByRole('button', { name: /Retry failed \(4\)/ }).click();
  await status(cp, /4 of 4 added · 0 failed/);
  expect(contactsOf(PAGE5), 'retry added nobody twice').toHaveLength(4);
  expect(inserts(), 'and sent nothing again').toBe(1);
  expect(contactsOf(PAGE5).map((c) => c.fields.company).sort()).toEqual(['Harbor Dental', 'Luna Trattoria', 'Orchid Spa', 'Summit Bikes']);
  expect(contactsOf(PAGE5).every((c) => !c.fields.email), 'no email stored').toBe(true);
  expect(byCompany(PAGE5)['Cedar Books'], 'the unticked business was not added').toBeUndefined();
  await status(cp, /4 of 4 personal pages are complete/);
  expect(net.discovery, 'no discovery request').toEqual([]);
  expect(backend.discovery.calls, 'no discovery request reached the discovery stand-in').toEqual([]);

  // ---- review: each business's own fields, nothing of the others
  const luna = FIVE[0];
  const lunaRow = cp.locator('tbody tr', { hasText: 'Luna' }).last();
  await lunaRow.locator('summary', { hasText: 'Review' }).click();
  const rv = await lunaRow.innerText();
  for (const w of [`video specifically for ${luna.name}`, 'Picture: included', 'Logo: included', luna.accent, `Subheading: ${luna.slogan}`, `Offer: ${luna.offer}`, luna.product, luna.service]) expect(rv, w).toContain(w);
  expect(rv).not.toMatch(/ENDED-OFFER|Harbor|Summit|Orchid|Booking link|Checkout link/);
  await ctx.pages()[0].screenshot({ path: 'docs/video-pages/browser-results/tp09-bulk-review.png' });

  // ---- save: one fails once, the others are kept, Retry sends only the failed one
  const harborId = byCompany(PAGE5)['Harbor Dental'].id;
  net.failOnce.add(harborId);
  await cp.getByRole('button', { name: 'Approve all ready (4)' }).click();
  await cp.getByRole('button', { name: 'Save 4 approved pages' }).click();
  await status(cp, /3 of 4 personal pages saved · 1 failed/);
  expect(await cp.innerText()).toMatch(/Harbor[^\n]*: Server busy \(attempt 1 of 3\)/);
  expect(net.variantCalls).toHaveLength(4);
  await cp.getByRole('button', { name: 'Retry failed pages (1)' }).click();
  await status(cp, /4 of 4 personal pages saved · 0 failed/);
  expect(net.variantCalls, 'retry sent exactly one more request').toHaveLength(5);
  expect(contactsOf(PAGE5).every((c) => c.fields.variant?.headline)).toBe(true);
  expect(contactsOf(PAGE5), 'no duplicate contacts').toHaveLength(4);

  // ---- every personal link shows its own business
  const by = byCompany(PAGE5); const four = FIVE.slice(0, 4);
  const pubs = {};
  for (const b of four) pubs[b.name] = await publicPage(browser, PAGE5, `?c=${by[b.name].id}`);
  for (const b of four) {
    const x = pubs[b.name];
    for (const w of [`video specifically for ${b.name}`, b.slogan, b.offer, b.product, b.service]) expect(x.text, `${b.name}: ${w}`).toContain(w);
    expect(x.raw, `${b.name}: logo`).toContain(b.logo);
    expect(x.raw.toLowerCase(), `${b.name}: colour`).toContain(b.accent);
    for (const w of ['GENERIC-HEADLINE', 'GENERIC-OFFER', 'Generic product', 'Generic service']) expect(x.text, `${b.name}: ${w} left`).not.toContain(w);
    expect(x.errs).toEqual([]);
  }
  // all 12 ordered pairs of the four saved pages: nothing of one business on another's page
  for (const a of four) for (const o of four) {
    if (a === o) continue;
    const x = pubs[a.name];
    for (const w of [o.name, o.slogan, o.offer, o.product, o.service, o.logo, o.pic, o.booking, o.buy]) expect(x.raw.includes(w) || x.text.includes(w), `${a.name}'s page holds ${o.name}'s "${w}"`).toBe(false);
    expect(x.raw.toLowerCase().includes(o.accent), `${a.name}'s page holds ${o.name}'s colour`).toBe(false);
  }
  // the sender's own booking and checkout buttons are untouched while the option is off; an unlisted host never appears
  for (const b of four) { const x = pubs[b.name]; expect(x.raw).toContain(OWNER_BOOK); expect(x.raw).toContain(OWNER_BUY); expect(x.raw.includes(b.booking) || x.raw.includes(b.buy)).toBe(false); expect(x.raw).not.toContain('evil.test'); }
  await pubs[luna.name].screenshot({ path: 'docs/video-pages/browser-results/tp09-luna-public.png' });
  for (const k of Object.keys(pubs)) await pubs[k].ctx.close();
  const gen = await publicPage(browser, PAGE5, ''); const unknown = await publicPage(browser, PAGE5, '?c=doesNotExist1');
  for (const x of [gen, unknown]) { expect(x.text).toContain('GENERIC-HEADLINE'); for (const b of FIVE) for (const w of [b.name, b.offer, b.product, b.logo]) expect(x.raw.includes(w), `generic page holds "${w}"`).toBe(false); }
  await gen.ctx.close(); await unknown.ctx.close();

  // ---- existing pages are never overwritten; the 5th business is added later and touches nobody else
  const lunaFields = by['Luna Trattoria'].fields;
  by['Luna Trattoria'].fields = { ...lunaFields, variant: { ...lunaFields.variant, headline: 'HAND-EDITED HEADLINE' } };   // the owner edited this page by hand
  const handBefore = JSON.stringify(by['Luna Trattoria'].fields.variant);
  const beforeOthers = Object.fromEntries(four.slice(1).map((b) => [b.name, JSON.stringify(by[b.name].fields.variant)]));
  await p.close();
  ({ p, modal, cp } = await openCampaign(ctx, `Bulk ${PAGE5}`));
  if (await cp.getByRole('button', { name: 'Dismiss' }).count()) await cp.getByRole('button', { name: 'Dismiss' }).first().click();
  await expect(cp.getByRole('button', { name: 'Add 1 as contacts' }), 'after a reload only the business not yet a contact is offered').toBeVisible();
  const callsBefore = net.variantCalls.length;
  await cp.getByRole('button', { name: 'Add 1 as contacts' }).click();
  await status(cp, /1 of 1 added/); await status(cp, /5 of 5 personal pages are complete/);
  await expect(cp.getByRole('button', { name: 'Approve all ready (1)' }), 'only the new page is offered').toBeVisible();
  await cp.getByRole('button', { name: 'Approve all ready (1)' }).click(); await cp.getByRole('button', { name: 'Save 1 approved page' }).click();
  await status(cp, /1 of 1 personal pages saved · 0 failed/);
  expect(net.variantCalls.length - callsBefore, 'one save for the new page').toBe(1);
  const now = byCompany(PAGE5);
  expect(JSON.stringify(now['Luna Trattoria'].fields.variant), 'the hand-edited page was not overwritten').toBe(handBefore);
  for (const b of four.slice(1)) expect(JSON.stringify(now[b.name].fields.variant), `${b.name} unchanged`).toBe(beforeOthers[b.name]);
  const hand = await publicPage(browser, PAGE5, `?c=${now['Luna Trattoria'].id}`);
  expect(hand.text).toContain('HAND-EDITED HEADLINE');
  const ced = await publicPage(browser, PAGE5, `?c=${now['Cedar Books'].id}`);
  expect(ced.text).toContain(FIVE[4].product); expect(ced.raw).toContain(FIVE[4].logo); expect(ced.raw.includes(FIVE[0].product)).toBe(false);
  await hand.ctx.close(); await ced.ctx.close();

  // ---- booking and purchase links of the business: only when turned on, only on the calendar / checkout buttons, only from the allow-list
  const harborRow = () => cp.locator('tbody tr', { hasText: 'Harbor' }).last();
  await harborRow().getByRole('button', { name: /Remove personal page for Ben Harbor/ }).click();
  await status(cp, /Removed\. That personal link now shows your standard page/);
  expect(now['Harbor Dental'].fields.variant, 'Harbor\'s page was removed').toBeUndefined();
  await cp.locator('label', { hasText: "Use each business's own booking and checkout link" }).locator('input').check();
  await harborRow().locator('summary', { hasText: 'Review' }).click();
  const hr = await harborRow().innerText();
  expect(hr).toContain(`Booking link: ${FIVE[1].booking}`); expect(hr).toContain(`Checkout link: ${FIVE[1].buy}`); expect(hr).not.toContain('evil.test');
  await harborRow().locator('input[type=checkbox]').check();
  await cp.getByRole('button', { name: 'Save 1 approved page' }).click();
  await status(cp, /1 of 1 personal pages saved · 0 failed/);
  const harbor = await publicPage(browser, PAGE5, `?c=${by['Harbor Dental'].id}`); const luna2 = await publicPage(browser, PAGE5, `?c=${by['Luna Trattoria'].id}`);
  expect(harbor.raw).toContain(FIVE[1].booking); expect(harbor.raw).toContain(FIVE[1].buy);
  expect(harbor.raw.includes(OWNER_BOOK) || harbor.raw.includes(OWNER_BUY), 'the sender\'s checkout and calendar links were replaced on Harbor\'s page').toBe(false);
  expect(luna2.raw).toContain(OWNER_BOOK); expect(luna2.raw).toContain(OWNER_BUY); expect(luna2.raw.includes(FIVE[1].booking)).toBe(false);
  expect(harbor.raw).toContain('https://example.com/learn'); expect(luna2.raw).toContain('https://example.com/learn');   // the plain button is unchanged
  await harbor.ctx.close(); await luna2.ctx.close();
  expect(p.errs, 'no page error in the owner screen').toEqual([]);
  await ctx.close();
});

test('Task 09: a batch of 30 saved businesses - at most 5 requests at once, cancel and resume, nobody saved twice', async ({ browser }) => {
  seedBulkPage(PAGE30);
  const ctx = await owner(browser, THIRTY);
  net.delay = 400; net.variantMax = 0; net.variantCalls = [];
  const { p, cp } = await openCampaign(ctx, `Bulk ${PAGE30}`);
  const t0 = Date.now();
  await cp.getByRole('button', { name: 'Add 30 as contacts' }).click();
  await status(cp, /30 of 30 added · 0 failed/, 120_000);
  const inserts = backend.log.filter((l) => l.method === 'POST' && l.path === 'landing_page_contacts').length;
  expect(inserts, '6 requests of 5').toBe(6);
  expect(contactsOf(PAGE30)).toHaveLength(30);
  expect(new Set(contactsOf(PAGE30).map((c) => c.fields.company)).size).toBe(30);
  expect(net.discovery).toEqual([]);
  await status(cp, /30 of 30 personal pages are complete/);
  await cp.getByRole('button', { name: 'Approve all ready (30)' }).click();
  await cp.getByRole('button', { name: 'Save 30 approved pages' }).click();
  await status(cp, /(?:[1-9]|1\d) of 30 personal pages saved/, 60_000);
  await cp.getByRole('button', { name: 'Cancel saving' }).click();
  await status(cp, /cancelled \(saved pages are kept\)/, 30_000);
  await expect.poll(() => net.variantInflight, { message: 'the running chunk finishes after Cancel' }).toBe(0);
  await expect(cp.getByRole('button', { name: 'Resume saving' })).toBeVisible();
  await p.waitForTimeout(800);
  const text = await cp.locator('p[role=status]', { hasText: /personal pages saved/ }).first().innerText();
  const savedAtCancel = Number(/(\d+) of 30 personal pages saved/.exec(text)[1]);
  expect(savedAtCancel).toBeGreaterThanOrEqual(5); expect(savedAtCancel).toBeLessThan(30);
  expect(contactsOf(PAGE30).filter((c) => c.fields.variant), 'stored = reported').toHaveLength(savedAtCancel);
  expect(net.variantCalls, 'requests = saved').toHaveLength(savedAtCancel);
  await cp.getByRole('button', { name: 'Resume saving' }).click();
  await status(cp, /30 of 30 personal pages saved · 0 failed/, 120_000);
  expect(net.variantCalls, 'exactly 30 saves in all: nobody saved twice').toHaveLength(30);
  expect(new Set(net.variantCalls).size).toBe(30);
  expect(contactsOf(PAGE30).filter((c) => c.fields.variant)).toHaveLength(30);
  expect(net.variantMax, `at most 5 saves in flight (saw ${net.variantMax}; the batch took ${Math.round((Date.now() - t0) / 1000)}s)`).toBeLessThanOrEqual(5);
  expect(net.variantMax).toBeGreaterThanOrEqual(2);
  await p.screenshot({ path: 'docs/video-pages/browser-results/tp09-bulk-30.png' });
  const by30 = byCompany(PAGE30);
  for (const b of [THIRTY[0], THIRTY[14], THIRTY[29]]) {
    const x = await publicPage(browser, PAGE30, `?c=${by30[b.name].id}`);
    expect(x.text).toContain(`video specifically for ${b.name}`); expect(x.raw).toContain(b.logo); expect(x.text).toContain(b.product); expect(x.text).toContain(b.offer);
    for (const o of THIRTY) { if (o === b) continue; expect(x.raw.includes(o.logo) || x.text.includes(o.product) || x.text.includes(o.offer), `${b.name} page holds ${o.name}`).toBe(false); }
    await x.ctx.close();
  }
  expect(p.errs).toEqual([]);

  // the real owner routes refuse a signed-out browser, and another owner cannot save a page for this contact
  const visitor = await visitorContext(browser, backend); const vp = await visitor.newPage(); await vp.goto(`${BASE}/#/explore`);
  const call = (page, payload, token) => page.evaluate(async ([pl, t]) => { const r = await fetch('/.netlify/functions/landing-pages-server', { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(pl) }); return r.status; }, [payload, token]);
  const cid = by30[THIRTY[0].name].id; const before = JSON.stringify(contactsOf(PAGE30));
  expect(await call(vp, { action: 'variant', pageId: PAGE30, contactId: cid, variant: { headline: 'x' } }, null)).toBe(401);
  expect(await call(vp, { action: 'variant', pageId: PAGE30, contactId: cid, variant: { headline: 'hijack' } }, 'clerk-session:user_other')).toBe(404);
  expect(JSON.stringify(contactsOf(PAGE30))).toBe(before);
  await visitor.close(); await ctx.close();
});
