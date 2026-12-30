/* global localStorage, document, Buffer, Image */
// Shared pieces for the Task 05/06 end-to-end workflows (tp32). Everything runs against the stand-ins in support/backend.js: NOT production.
import { expect } from '@playwright/test';
import { ownerContext, visitorContext, openMyPages, seedPage, BASE } from './fixtures.js';
import { cardOf } from './flow.js';

export const OWNER = 'user_A';
export const OWNER_BOOK = 'https://calendly.com/owner-sender/30min';
export const YT = 'abcDEF12345';
export const NOTICE = 'I agree to be contacted about my enquiry.';
const stamp = new Date().toISOString();
const src = (slug) => `https://${slug}.test/page`;
export const BIZ = [
  { id: 'cli-sunshine', name: 'Sunshine Dental', slug: 'sunshine', first: 'Sarah', accent: '#0b7285', service: 'Teeth whitening', offer: 'SUNSHINE-OFFER free check-up' },
  { id: 'cli-dune', name: 'Dune Cafe', slug: 'dune', first: 'Omar', accent: '#8a4b08', service: 'Cold brew', offer: 'DUNE-OFFER two for one' },
];
// A saved profile (what "Save to my clients" keeps): name, website, services, a product with a price, a live offer, the brand colour, a logo and a picture.
const clientRecord = (b) => ({
  id: b.id, name: `${b.first} Owner`, businessName: b.name, industry: 'dentist', website: `https://${b.slug}.test`, offer: '', email: '', updatedAt: stamp,
  savedProfile: { savedAt: stamp, profile: { services: [{ name: b.service, source_url: src(b.slug) }], products: [{ name: `${b.name} Special`, price: '$12', image_url: `https://img.test/${b.slug}-prod`, source_url: src(b.slug) }],
    offers: [{ text: b.offer, valid_until: '2999-12-31', source_url: src(b.slug) }], ctas: [], brand: { colors: [b.accent] } } },
});
const assetsRecord = (b) => ({ identities: [], primaryIdentity: null, logos: [{ id: `lg-${b.slug}`, url: `https://img.test/${b.slug}-logo`, uploadedUrl: `https://img.test/${b.slug}-logo` }], primaryLogo: { id: `lg-${b.slug}`, url: `https://img.test/${b.slug}-logo`, uploadedUrl: `https://img.test/${b.slug}-logo` }, products: [], brandReferences: [] });

/** A generic page (generic headline, sender's own booking button and offer text) the prospects' own words replace. */
export function seedBusinessPage(backend, { id, published = true, title = 'Video for {{company|you}}' } = {}) {
  const row = seedPage(backend, { id, owner: OWNER, title, published, posterUrl: 'https://img.test/page-poster.png' });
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

/** The owner's browser with the two saved clients in the account (localStorage, like "Save to my clients") and no real discovery. */
export async function saveProfileOwner(browser, backend, discovery = []) {
  const ctx = await ownerContext(browser, backend, OWNER);
  await ctx.addInitScript(({ clients, assets }) => { localStorage.setItem('smartvideo_clients', JSON.stringify(clients)); localStorage.setItem('smartvideo_client_assets', JSON.stringify(assets)); }, { clients: Object.fromEntries(BIZ.map((x) => [x.id, clientRecord(x)])), assets: Object.fromEntries(BIZ.map((x) => [x.id, assetsRecord(x)])) });
  await ctx.route(/\/api\/personalization\/project/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ projects: BIZ.map((b) => ({ client: { id: b.id }, generation: { outputUrls: [`https://img.test/${b.slug}-pic`], outputGeneratedAt: stamp }, output_type: 'image' })) }) }));
  await ctx.route(/\/api\/personalization\/leads/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ leads: [] }) }));
  await ctx.route(/\/api\/.*(discover|scrapling|business-search|find-business)/i, (r) => { discovery.push(r.request().url()); return r.fulfill({ status: 404, body: '{}' }); });
  return ctx;
}

export const contactsOf = (backend, page) => backend.tables.landing_page_contacts.filter((c) => c.page_id === page);
export const byCompany = (backend, page) => Object.fromEntries(contactsOf(backend, page).map((c) => [c.fields.company, c]));

/**
 * Personal links -> "Prepare a campaign": add both saved businesses, give each a video, make each a thumbnail in an existing style
 * (no own upload), approve and save. Returns what the owner saw.
 */
export async function prepareCampaign(page, backend, pageId, { videos }) {
  const modal = await openMyPages(page);
  await cardOf(modal, 'Video for').getByRole('button', { name: 'Edit' }).click();
  await modal.getByRole('button', { name: 'Contacts', exact: true }).click();
  const cp = modal.locator('section[aria-label="Campaign preparation"]');
  await expect(cp).toBeVisible({ timeout: 30_000 });
  await cp.getByRole('button', { name: 'Add 2 as contacts' }).click();
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 added/ }).first()).toBeVisible({ timeout: 60_000 });
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 personal pages are complete/ }).first()).toBeVisible({ timeout: 60_000 });
  const ids = byCompany(backend, pageId);
  const sun = ids['Sunshine Dental'].id; const dune = ids['Dune Cafe'].id;
  for (const [id, url] of [[sun, videos.sun], [dune, videos.dune]]) {
    await cp.locator(`[data-video-link="${id}"]`).fill(url); await cp.locator(`[data-video-link="${id}"]`).blur();
  }
  await expect(cp.getByRole('list', { name: 'Videos not assigned' })).toHaveCount(0);
  await cp.locator('[data-thumb-style]').selectOption({ index: 1 });
  await expect(cp.locator('[data-thumb-canvas]')).toBeVisible({ timeout: 90_000 });
  await expect.poll(() => cp.locator('[data-thumb-canvas]').evaluate((c) => c.toDataURL('image/png').length), { timeout: 120_000 }).toBeGreaterThan(5000);   // the preview is drawn: styles and fonts are loaded
  await cp.locator('[data-thumb-make]').click();
  // a YouTube prospect has no frame to take (their note says so); both still get a drawn picture with their name
  await expect(cp.locator(`[data-thumb-img="${sun}"]`)).toBeVisible({ timeout: 90_000 });
  await expect(cp.locator(`[data-thumb-img="${dune}"]`)).toBeVisible({ timeout: 90_000 });
  const madeSun = await cp.locator(`[data-thumb-img="${sun}"]`).getAttribute('src');
  const madeDune = await cp.locator(`[data-thumb-img="${dune}"]`).getAttribute('src');
  await cp.getByRole('button', { name: 'Approve all ready (2)' }).click();
  await cp.getByRole('button', { name: 'Save 2 approved pages' }).click();
  await expect(cp.locator('p[role=status]', { hasText: /2 of 2 personal pages saved · 0 failed/ }).first()).toBeVisible({ timeout: 60_000 });
  return { modal, cp, sun, dune, madeSun, madeDune };
}

/** A visitor tab on a public page; collects page errors and requests. */
export async function openPublic(browser, backend, url, { mobile = false, width } = {}) {
  const ctx = await visitorContext(browser, backend, { mobile });
  const v = await ctx.newPage(); v.errs = []; v.requested = [];
  v.on('pageerror', (e) => v.errs.push(String(e).slice(0, 200))); v.on('request', (r) => v.requested.push(r.url()));
  if (width) await v.setViewportSize({ width, height: 900 });
  await v.goto(`${BASE}${url}`);
  v.ctx = ctx;
  return v;
}
export const text = (v) => v.evaluate(() => document.body.innerText);

/** Decode the picture at `url` in the page: its natural size and the RGBA pixels at 64x36 (CORS: the stand-in storage allows it). */
export function decodePicture(page, url) {
  return page.evaluate((u) => new Promise((resolve, reject) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 36;
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 64, 36);
      resolve({ w: img.naturalWidth, h: img.naturalHeight, px: Array.from(ctx.getImageData(0, 0, 64, 36).data) });
    };
    img.onerror = () => reject(new Error(`did not decode: ${u}`));
    img.src = u;
  }), url);
}
/** Share of the 64x36 sample whose colour differs between two decoded pictures. */
export const pixelDiff = (a, b) => { let n = 0; for (let i = 0; i < a.px.length; i += 4) if (Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]) > 24) n++; return n / (a.px.length / 4); };
export const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
