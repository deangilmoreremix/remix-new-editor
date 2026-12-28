/* global localStorage, document, Buffer */
// Tasks 05/06 content UI (ported from OpenHiggsBolt): in real Chromium against STAND-INS (support/backend.js: in-memory database, fake Clerk, no
// discovery worker, hosts answered locally). The REAL Personal links tab + "Prepare a campaign" Videos and Thumbnails steps, the REAL saved
// personal pages, the REAL public page, the editor's "Show this prospect's own page", the eight-kind button picker and the consent tick.
// NOT production verification: no real YouTube/Vimeo/Wistia player, Supabase RLS, hosted storage or Netlify edge.
import { test, expect } from '@playwright/test';
import { newBackend, ownerContext, visitorContext, openMyPages, seedPage, BASE } from './support/fixtures.js';
import { closeServerModules } from './support/backend.js';
import { cardOf, canvas } from './support/flow.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);
let backend;
test.beforeEach(async () => { backend = await newBackend(); });
test.afterAll(async () => { await closeServerModules(); });

const OWNER = 'user_A'; const PAGE = 'contentUi01';
const OWNER_BOOK = 'https://calendly.com/owner-sender/30min';
const YT = 'abcDEF12345';
const NOTICE = 'I agree to be contacted about my enquiry.';
const stamp = new Date().toISOString();
const src = (slug) => `https://${slug}.test/page`;
const BIZ = [
  { id: 'cli-sunshine', name: 'Sunshine Dental', slug: 'sunshine', first: 'Sarah', accent: '#0b7285', service: 'Teeth whitening', offer: 'SUNSHINE-OFFER free check-up' },
  { id: 'cli-dune', name: 'Dune Cafe', slug: 'dune', first: 'Omar', accent: '#8a4b08', service: 'Cold brew', offer: 'DUNE-OFFER two for one' },
];
const clientRecord = (b) => ({
  id: b.id, name: `${b.first} Owner`, businessName: b.name, industry: 'dentist', website: `https://${b.slug}.test`, offer: '', email: '', updatedAt: stamp,
  savedProfile: { savedAt: stamp, profile: { services: [{ name: b.service, source_url: src(b.slug) }], products: [{ name: `${b.name} Special`, price: '$12', image_url: `https://img.test/${b.slug}-prod`, source_url: src(b.slug) }],
    offers: [{ text: b.offer, valid_until: '2999-12-31', source_url: src(b.slug) }], ctas: [], brand: { colors: [b.accent] } } },
});
const assetsRecord = (b) => ({ identities: [], primaryIdentity: null, logos: [{ id: `lg-${b.slug}`, url: `https://img.test/${b.slug}-logo`, uploadedUrl: `https://img.test/${b.slug}-logo` }], primaryLogo: { id: `lg-${b.slug}`, url: `https://img.test/${b.slug}-logo`, uploadedUrl: `https://img.test/${b.slug}-logo` }, products: [], brandReferences: [] });
const discovery = [];

function seedBusinessPage() {
  const row = seedPage(backend, { id: PAGE, owner: OWNER, title: 'Video for {{company|you}}', published: true, posterUrl: 'https://img.test/page-poster.png' });
  const old = row.config.editor;
  const nav = old.content.find((c) => c.type === 'NavBar'); const hero = old.content.find((c) => c.type === 'Hero');
  nav.props = { ...nav.props, brand: 'GENERIC-BRAND', logo: '' };
  Object.assign(hero.props, { headline: 'GENERIC-HEADLINE', subhead: 'generic subhead', showForm: 'yes', chip: '', eyebrow: '', bullets: [], buttons: [{ label: 'Book a call', url: OWNER_BOOK, style: 'primary' }, { label: 'Learn more', url: 'https://example.com/learn', style: 'secondary' }] });
  row.config.sender = { name: 'Bright Studio', title: '', avatarUrl: '' };
  row.config.consent = { notice: NOTICE };
  row.config.editor = { ...old, root: { ...old.root, props: { ...old.root?.props, accent: '#2563eb', background: '#ffffff', text: '#0f172a', surface: '' } }, content: [nav, hero,
    { type: 'ProfileCards', props: { id: 'pc-prod', role: 'products', title: 'Our products', text: '', items: [{ title: 'Generic product', text: 'generic' }] } },
    { type: 'CtaBar', props: { id: 'cta-1', text: 'GENERIC-SENDER-OFFER', label: 'Talk to us', url: '#lead' } }], zones: {} };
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
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const contactsOf = () => backend.tables.landing_page_contacts.filter((c) => c.page_id === PAGE);
const byCompany = () => Object.fromEntries(contactsOf().map((c) => [c.fields.company, c]));

test('TP29a thumbnails and videos steps, own upload replaces a made one, saved pages, offer section, editor toggle equals the public page', async ({ browser }) => {
  seedBusinessPage();
  const ctx = await owner(browser);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  const modal = await openMyPages(p);
  await cardOf(modal, 'Video for').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  const cp = modal.locator('section[aria-label="Campaign preparation"]');
  await expect(cp).toBeVisible({ timeout: 30_000 });
  await cp.getByRole('button', { name: 'Add 2 as contacts' }).click();
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 added/ }).first()).toBeVisible({ timeout: 60_000 });
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 personal pages are complete/ }).first()).toBeVisible({ timeout: 60_000 });
  const ids = byCompany();
  const sun = ids['Sunshine Dental'].id; const dune = ids['Dune Cafe'].id;

  // ---- videos: a direct file for one prospect, a YouTube address for the other; nothing else is accepted
  await cp.locator(`[data-video-link="${sun}"]`).fill('https://media.test/sunshine.mp4'); await cp.locator(`[data-video-link="${sun}"]`).blur();
  await cp.locator(`[data-video-link="${dune}"]`).fill('https://example.com/not-a-video'); await cp.locator(`[data-video-link="${dune}"]`).blur();
  await expect(cp.getByRole('list', { name: 'Videos not assigned' })).toContainText('not a video file or a YouTube');
  await cp.locator(`[data-video-link="${dune}"]`).fill(`https://youtu.be/${YT}`); await cp.locator(`[data-video-link="${dune}"]`).blur();
  await expect(cp.getByRole('list', { name: 'Videos not assigned' })).toHaveCount(0);

  // ---- thumbnails: an existing style, a per-prospect preview (the two canvases differ), a frame only from a file video
  const styleSel = cp.locator('[data-thumb-style]');
  expect(await styleSel.locator('option').count()).toBe(31);   // all 30 existing personalised styles (the QR one too) plus the empty choice, not a new set
  // the QR style is drawn with the prospect's own personal link
  await styleSel.selectOption('qr-card');
  await expect(cp.locator('[data-thumb-canvas]')).toBeVisible({ timeout: 30_000 });
  // the local stand-in origin is http, which the shared QR maker refuses (it only encodes https links); on https hosts the QR is drawn
  await expect(cp.locator('[data-thumb-note]')).toContainText('QR code could not be made from a secure link', { timeout: 30_000 });
  await expect.poll(async () => (await cp.locator('[data-thumb-canvas]').evaluate((c) => c.toDataURL('image/png'))).length, { timeout: 30_000 }).toBeGreaterThan(5000);
  await styleSel.selectOption({ index: 1 });
  const canvasEl = cp.locator('[data-thumb-canvas]');
  await expect(canvasEl).toBeVisible({ timeout: 30_000 });
  const snap = () => canvasEl.evaluate((c) => c.toDataURL('image/png'));
  await expect.poll(async () => (await snap()).length, { timeout: 30_000 }).toBeGreaterThan(5000);
  await cp.locator('[data-thumb-preview-as]').selectOption(sun);
  const sunPic = await expect.poll(async () => (await snap()).length, { timeout: 30_000 }).toBeGreaterThan(5000).then(snap);
  await cp.locator('[data-thumb-preview-as]').selectOption(dune);
  await expect(cp.locator('[data-thumb-note]')).toContainText('a frame can only be taken from a video file', { timeout: 30_000 });   // YouTube: the provider's picture shows
  await expect.poll(async () => (await snap()) !== sunPic, { timeout: 30_000 }).toBe(true);
  await cp.locator('[data-thumb-make]').click();
  await expect(cp.locator(`[data-thumb-img="${sun}"]`)).toBeVisible({ timeout: 90_000 });
  await expect(cp.locator(`[data-thumb-img="${dune}"]`)).toBeVisible({ timeout: 90_000 });
  const madeSun = await cp.locator(`[data-thumb-img="${sun}"]`).getAttribute('src');
  expect(madeSun).toMatch(/^https:\/\/fake-supabase\.test\/storage\/v1\/object\/public\/uploads\//);
  // an own upload replaces the made one
  await cp.locator(`[data-thumb-own="${dune}"]`).setInputFiles({ name: 'dune-own.png', mimeType: 'image/png', buffer: png });
  await expect.poll(() => cp.locator(`[data-thumb-img="${dune}"]`).getAttribute('src'), { timeout: 30_000 }).toMatch(/dune-own/);
  const duneOwn = await cp.locator(`[data-thumb-img="${dune}"]`).getAttribute('src');
  await p.screenshot({ path: 'docs/video-pages/browser-results/tp29-thumbnails-step.png' });

  // ---- approve and save both
  await cp.getByRole('button', { name: 'Approve all ready (2)' }).click();
  await cp.getByRole('button', { name: 'Save 2 approved pages' }).click();
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 personal pages saved · 0 failed/ }).first()).toBeVisible({ timeout: 60_000 });
  const vs = byCompany()['Sunshine Dental'].fields.variant; const vd = byCompany()['Dune Cafe'].fields.variant;
  expect(vs).toMatchObject({ video: 'https://media.test/sunshine.mp4', poster: madeSun });
  expect(vd).toMatchObject({ video: `https://www.youtube.com/watch?v=${YT}`, poster: duneOwn });
  expect(vs.offer.by).toBe('Sunshine Dental'); expect(vs.products[0].price).toBe('$12');

  // ---- the real public pages: own video, own thumbnail, offer as its own section, sender text intact, no leak between the two
  const read = async (id) => {
    const vctx = await visitorContext(browser, backend); const v = await vctx.newPage();
    v.requested = []; v.on('request', (r) => v.requested.push(r.url()));
    await v.goto(`${BASE}/p/${PAGE}?c=${id}`);
    await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
    await v.waitForTimeout(600);
    v.html = await v.content(); v.text = await v.evaluate(() => document.body.innerText); v.vctx = vctx; return v;
  };
  const vsun = await read(sun);
  expect(vsun.text).toContain('Offer from Sunshine Dental'); expect(vsun.text).toContain('SUNSHINE-OFFER'); expect(vsun.text).toContain('GENERIC-SENDER-OFFER');
  expect(vsun.text).toContain('$12'); expect(vsun.html).toContain(madeSun); expect(vsun.html).toContain('sunshine.mp4');
  expect(vsun.html).not.toMatch(/page-poster\.png|DUNE-OFFER|Dune Cafe|dune-own/);
  const sunVideo = { src: await vsun.locator('.pk-page video').first().getAttribute('src'), poster: await vsun.locator('.pk-page video').first().getAttribute('poster') };
  const vdune = await read(dune);
  expect(vdune.text).toContain('Offer from Dune Cafe');
  // the YouTube facade asks for the prospect's own thumbnail, never the page's poster or the other prospect's (the stand-in stores uploads as raw form data, so the picture itself does not decode here)
  expect(vdune.requested).toContain(duneOwn); expect(vdune.requested.join(' ')).not.toMatch(/page-poster|sunshine/);
  await expect(vdune.locator('[data-embed="youtube"]')).toBeVisible({ timeout: 30_000 });
  expect(vdune.html).not.toMatch(/page-poster\.png|SUNSHINE|Sunshine Dental|sunshine\.mp4/);
  await vsun.vctx.close(); await vdune.vctx.close();

  // ---- the editor: read-only "Show this prospect's own page" equals the published one (video, thumbnail, offer)
  await modal.getByRole('button', { name: 'Design', exact: true }).click();
  await expect.poll(() => !!canvas(p), { timeout: 30_000 }).toBe(true);
  const as = modal.locator('select[data-preview-as]');
  await as.selectOption(sun);
  const toggle = modal.locator('[data-prospect-view-toggle] input');
  await expect(toggle).toBeEnabled({ timeout: 30_000 });
  await toggle.check();
  const view = modal.locator('[data-prospect-preview]');
  await expect(view.locator('video').first()).toBeVisible({ timeout: 30_000 });
  expect(await view.locator('video').first().getAttribute('src')).toBe(sunVideo.src);
  expect(await view.locator('video').first().getAttribute('poster')).toBe(sunVideo.poster);
  await expect(view).toContainText('Offer from Sunshine Dental');
  await expect(view).toContainText('GENERIC-SENDER-OFFER');
  await p.screenshot({ path: 'docs/video-pages/browser-results/tp29-own-page-toggle.png' });
  await toggle.uncheck();
  await expect(view).toBeHidden();
  expect(p.errs).toEqual([]); expect(discovery).toEqual([]);
  await ctx.close();
});

test('TP29b button kinds picker in the editor: kind fills the text, bad destination shows an inline error, saved buttons stay Custom', async ({ browser }) => {
  const row = seedBusinessPage();
  const ctx = await owner(browser);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  const modal = await openMyPages(p);
  await cardOf(modal, 'Video for').getByRole('button', { name: 'Edit' }).click();
  await expect(modal.getByLabel('Page title')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => !!canvas(p), { timeout: 30_000 }).toBe(true);
  await canvas(p).locator('h1').first().click();
  const kinds = p.locator('select[data-cta-kind]:visible');
  await expect(kinds.first()).toBeVisible({ timeout: 30_000 });
  expect(await kinds.first().inputValue()).toBe('');   // existing buttons are Custom
  expect(await kinds.first().locator('option').allTextContents()).toEqual(['Custom', 'Book a call', 'Request a consultation', 'Get a quote', 'Contact us', 'Visit website', 'View offer', 'Call business', 'Send email']);
  // the owner's own text is kept when a kind is picked
  await kinds.nth(1).selectOption('call');
  await expect(p.locator('input[id$="-1-label"]:visible').first()).toHaveValue('Learn more');
  // a new button takes the kind's own text
  await p.getByRole('button', { name: '+ Add a button' }).filter({ visible: true }).first().click();
  await expect(kinds).toHaveCount(3);
  await kinds.nth(2).selectOption('call');
  const label = p.locator('input[id$="-2-label"]:visible').first();
  await expect(label).toHaveValue('Call business');
  const url = p.locator('input[id$="-2-url"]:visible').first();
  await url.fill('abc');
  await expect(p.locator('[data-cta-error]').first()).toContainText('phone number');
  await url.fill('+1 555 123 4567');
  await expect(url).toHaveValue('+1 555 123 4567');   // kept as typed until the box is left
  await url.blur();
  await expect(p.locator('[data-cta-error]')).toHaveCount(0);
  await expect(url).toHaveValue(/^tel:\+?1555/);
  await kinds.nth(2).selectOption('email');
  await expect(label).toHaveValue('Send email');   // a kind's own standard text follows the kind
  await url.fill('nobody');
  await expect(p.locator('[data-cta-error]').first()).toContainText('email address');
  await url.fill('hello@brightstudio.test');
  await url.blur();
  await expect(url).toHaveValue('mailto:hello@brightstudio.test');
  await p.screenshot({ path: 'docs/video-pages/browser-results/tp29-button-kinds.png' });
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.config.editor.content.find((c) => c.type === 'Hero').props.buttons[2]?.url, { timeout: 30_000 }).toBe('mailto:hello@brightstudio.test');
  const saved = row.config.editor.content.find((c) => c.type === 'Hero').props.buttons;
  expect(saved[0]).toMatchObject({ label: 'Book a call', url: OWNER_BOOK }); expect(saved[0].ctaKind).toBeUndefined();
  expect(saved[1]).toMatchObject({ label: 'Learn more', url: '', ctaKind: 'call' });   // the web link does not fit a phone button, so it is cleared, the owner's text kept
  expect(saved[2]).toMatchObject({ ctaKind: 'email', label: 'Send email' });
  expect(p.errs).toEqual([]);
  await ctx.close();
});

test('TP29c consent tick: required when the page has a consent notice, sent with the lead; a blocked server answer shows a safe message', async ({ browser }) => {
  seedBusinessPage();
  const vctx = await visitorContext(browser, backend); const v = await vctx.newPage(); v.errs = []; v.on('pageerror', (e) => v.errs.push(String(e).slice(0, 200)));
  const sent = []; v.on('request', (r) => { if (r.url().includes('lead-capture') && r.method() === 'POST') sent.push(JSON.parse(r.postData() || '{}')); });
  await v.goto(`${BASE}/p/${PAGE}`);
  const form = v.locator('.pk-page form.pk-form').first();
  await expect(form).toBeVisible({ timeout: 60_000 });
  await expect(form).toContainText(NOTICE);
  const boxes = form.locator('input:not([type=checkbox]):not([data-pk-hp])');
  for (let i = 0; i < await boxes.count(); i++) { const b = boxes.nth(i); const t = await b.getAttribute('type'); await b.fill(t === 'email' ? 'pat@visitco.test' : t === 'tel' ? '555-0100' : 'Pat Visitor'); }
  const send = form.locator('button[type=submit]').first();
  await send.click();
  await expect(form.locator('.pk-status')).toHaveText('Please accept the consent notice to continue.');
  expect(sent).toHaveLength(0);
  await form.locator('[data-pk-consent]').check();
  await send.click();
  await expect.poll(() => backend.tables.video_leads.length, { timeout: 20_000 }).toBe(1);
  expect(sent).toHaveLength(1); expect(sent[0].consent).toBe(true);
  expect(sent[0].source.submissionId).toMatch(/^[0-9a-f]{24}$/);
  await vctx.close();

  // rate limit / offline: a safe message, nothing technical, and the form stays usable
  const c2 = await visitorContext(browser, backend); const w = await c2.newPage();
  await w.route(/functions\/v1\/lead-capture/, (r) => r.fulfill({ status: 429, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: false, error: 'Too many submissions — try again shortly' }) }));
  await w.goto(`${BASE}/p/${PAGE}`);
  const f2 = w.locator('.pk-page form.pk-form').first();
  await expect(f2).toBeVisible({ timeout: 60_000 });
  const b2 = f2.locator('input:not([type=checkbox]):not([data-pk-hp])');
  for (let i = 0; i < await b2.count(); i++) { const b = b2.nth(i); const t = await b.getAttribute('type'); await b.fill(t === 'email' ? 'pat@visitco.test' : t === 'tel' ? '555-0100' : 'Pat Visitor'); }
  await f2.locator('[data-pk-consent]').check();
  await f2.locator('button[type=submit]').first().click();
  await expect(f2.locator('.pk-status')).toContainText('Too many attempts');
  await expect(f2.locator('button[type=submit]').first()).toBeEnabled();
  await c2.close();
});

test('TP29d owner switches the price off on a products section, saves, reopens: the editor shows no price and the public page has none', async ({ browser }) => {
  const row = seedBusinessPage();
  row.config.editor.content.find((c) => c.type === 'ProfileCards').props.items = [{ title: 'Generic product', text: 'generic text', meta: '$77.00' }];
  const ctx = await owner(browser);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  const modal = await openMyPages(p);
  await cardOf(modal, 'Video for').getByRole('button', { name: 'Edit' }).click();
  await expect.poll(() => !!canvas(p), { timeout: 30_000 }).toBe(true);
  await expect(canvas(p).locator('body')).toContainText('$77.00');
  await canvas(p).getByText('Our products').first().click();
  const hide = p.getByRole('radio', { name: 'Hide' });
  const priceGroup = p.locator('[class*="Field"], div').filter({ hasText: /^Show the price or short fact/ }).last();
  await priceGroup.getByText('Hide', { exact: true }).first().click();
  await expect(canvas(p).locator('body')).not.toContainText('$77.00');
  await expect(canvas(p).locator('body')).toContainText('generic text');
  void hide;
  await modal.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => row.config.editor.content.find((c) => c.type === 'ProfileCards').props.showPrice, { timeout: 30_000 }).toBe('no');
  const cards = row.config.editor.content.find((c) => c.type === 'ProfileCards').props;
  expect(cards.showImage).not.toBe('no'); expect(cards.showDescription).not.toBe('no');
  await ctx.close();
  // reopen: still off in the editor; the public page has no price but keeps the rest
  const ctx2 = await owner(browser); const p2 = await ctx2.newPage();
  const modal2 = await openMyPages(p2);
  await cardOf(modal2, 'Video for').getByRole('button', { name: 'Edit' }).click();
  await expect.poll(() => !!canvas(p2), { timeout: 30_000 }).toBe(true);
  await expect(canvas(p2).locator('body')).toContainText('generic text'); await expect(canvas(p2).locator('body')).not.toContainText('$77.00');
  await ctx2.close();
  const vctx = await visitorContext(browser, backend); const v = await vctx.newPage();
  await v.goto(`${BASE}/p/${PAGE}`);
  await expect(v.locator('.pk-page h1').first()).toBeVisible({ timeout: 60_000 });
  await expect(v.locator('.pk-pcards')).toContainText('Generic product');
  expect(await v.evaluate(() => document.body.innerText)).not.toContain('$77.00');
  await vctx.close();
  expect(p.errs).toEqual([]);
});
