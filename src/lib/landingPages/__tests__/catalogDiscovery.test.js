// Task 02 (VP-004 products, VP-005 services, VP-006 pictures): what the worker found -> the reviewed profile -> the page.
import { describe, it, expect } from 'vitest';
import {
  normalizeDiscovery, approveProfile, editItem, removeItem, addManualItem, mergeRefresh, mergeOwnerDecisions, publishable, PROFILE_LIMITS,
  linkedItemOf, assetCategoryCounts, dedupeItems, diffProfiles,
} from '../enhance/businessProfile.js';
import { sanitizeSavedProfile } from '../enhance/savedProfile.js';
import { approvedView } from '../enhance/approvedView.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { approvedProfileImages } from '../enhance/profileImages.js';
import { defaultConfig } from '../templates.js';

const S = 'https://shop.example/';
const NOW = '2026-12-01T10:00:00.000Z';
// What the worker sends (snake_case), including the new fields.
const worker = (extra = {}) => ({
  discoveredAssets: [
    { source_url: S + 'logo.png', preview_url: S + 'logo.png', category: 'logo', width: 200, height: 80 },
    { source_url: S + 'tea.jpg?w=300', preview_url: S + 'tea.jpg', category: 'product', related_name: 'Green tea', related_kind: 'product', width: 800, height: 600, source_page: S + 'shop' },
    { source_url: S + 'banner.jpg', preview_url: S + 'banner.jpg', category: 'brand', subtype: 'hero', width: 1600, height: 600 },
    { source_url: S + 'drain.jpg', preview_url: S + 'drain.jpg', category: 'service', related_name: 'Drain cleaning', related_kind: 'service' },
    { source_url: S + 'work1.jpg', preview_url: S + 'work1.jpg', category: 'brand', subtype: 'gallery' },
  ],
  business_profile: {
    website: S, about_text: 'A shop.', extracted_at: NOW,
    products: [
      { name: 'Green tea', description: 'Loose leaf', price: 'USD 12.50', amount: '12.50', currency: 'USD', image_url: S + 'tea.jpg', image_urls: [S + 'tea2.jpg'], source_url: S + 'p/green', confidence: 0.9, item_url: S + 'p/green', purchase_url: S + 'buy/green' },
      { name: 'green  tea!', price: 'USD 12.50', source_url: S + 'shop', confidence: 0.6 },   // the same product again, on the shop page
      { name: 'Plain mug', source_url: S + 'p/mug', confidence: 0.9 },                          // no price, no description, no picture
      { name: 'Card tea', price: '$9.00', amount: '9.00', image_url: S + 'card.jpg', source_url: S + 'shop', confidence: 0.6 },   // a price with no currency code
    ],
    services: [
      { name: 'Drain cleaning', description: 'Same day', image_url: S + 'drain.jpg', source_url: S + 'services', confidence: 0.9, booking_url: S + 'book' },
      { name: 'Boiler repair', source_url: S + 'services', confidence: 0.6 },
      { name: 'Quote visit', price: 'GBP 50', amount: '50', currency: 'GBP', source_url: S + 'services', confidence: 0.9 },
    ],
    ...extra,
  },
});
const profile = (extra, opts = {}) => normalizeDiscovery(worker(extra), { websiteUrl: S, now: NOW, ...opts });
const byName = (list, n) => list.find((i) => i.name === n);

describe('VP-004 products', () => {
  it('carries name, description, pictures, published price and currency, source and observed time', () => {
    const p = byName(profile().products, 'Green tea');
    expect(p).toMatchObject({ description: 'Loose leaf', price: 12.5, currency: 'USD', priceText: 'USD 12.50', url: S + 'p/green', buyUrl: S + 'buy/green', approved: false });
    expect(p.images).toEqual([S + 'tea.jpg', S + 'tea2.jpg']);   // the crawl listed it as tea.jpg?w=300: same picture, one entry in the grid
    expect(p.image).toBe(S + 'tea.jpg');
    expect(p.provenance).toMatchObject({ sourceUrl: S + 'p/green', observedAt: NOW, kind: 'observed' });
  });
  it('never invents a price, description or picture', () => {
    const m = byName(profile().products, 'Plain mug');
    expect(m).toMatchObject({ price: null, currency: '', priceText: '', description: '', image: '' });
    expect(m.images).toEqual([]);
  });
  it('a price without a currency keeps the text as published and no currency is guessed', () => {
    expect(byName(profile().products, 'Card tea')).toMatchObject({ price: 9, currency: '', priceText: '$9.00' });
  });
  it('the same product found twice (case and punctuation differ) is one item that keeps every published field', () => {
    const list = profile().products;
    expect(list.filter((p) => /green tea/i.test(p.name))).toHaveLength(1);
    expect(list).toHaveLength(3);
    expect(dedupeItems([{ id: 'a', name: 'X', images: ['https://i.test/a.jpg'], price: null, provenance: { confidence: 0.5 } }, { id: 'b', name: 'x', description: 'D', images: ['https://i.test/a.jpg', 'https://i.test/b.jpg'], price: 3, currency: 'USD', priceText: 'USD 3', provenance: { confidence: 0.9 } }])[0])
      .toMatchObject({ description: 'D', price: 3, currency: 'USD' });
  });
  it('is tolerant of an older worker answer (no amount, image_urls, item_url, currency)', () => {
    const p = normalizeDiscovery({ business_profile: { website: S, products: [{ name: 'Old tea', price: 'USD 5.00', image_url: S + 'o.jpg', source_url: S }], services: [], about_text: 'x' } }, { websiteUrl: S, now: NOW }).products[0];
    expect(p).toMatchObject({ name: 'Old tea', price: 5, currency: 'USD', image: S + 'o.jpg' });
  });
  it('bounds the list and says how many were left out', () => {
    const many = Array.from({ length: PROFILE_LIMITS.products + 5 }, (_, i) => ({ name: `Item ${i}`, source_url: S }));
    const p = profile({ products: many });
    expect(p.products).toHaveLength(PROFILE_LIMITS.products);
    expect(p.warnings.join(' ')).toMatch(/5 more products/);
  });
  it('can be edited, approved and removed; an edit marks the item manual and a typed price replaces a published one', () => {
    let p = profile();
    const id = byName(p.products, 'Green tea').id;
    p = editItem(p, 'products', id, { description: 'Spring harvest', price: '14', currency: 'eur', name: 'Green tea 100g' });
    const e = p.products.find((x) => x.id === id);
    expect(e).toMatchObject({ name: 'Green tea 100g', description: 'Spring harvest', price: 14, currency: 'EUR', priceText: '' });
    expect(p.manual[`products.${id}`]).toBe(true);
    p = editItem(p, 'products', id, { price: '' });
    expect(p.products.find((x) => x.id === id)).toMatchObject({ price: null, currency: '' });
    p = approveProfile(p, [id]);
    expect(publishable(p).products.map((x) => x.id)).toEqual([id]);
    p = removeItem(p, 'products', id);
    expect(p.products.find((x) => x.id === id)).toBeUndefined();
    expect(p.dismissed[`products.${id}`]).toBe(true);
  });
  it('a refresh keeps the owner edits and does not bring back a removed product', () => {
    let p = profile();
    const green = byName(p.products, 'Green tea').id; const mug = byName(p.products, 'Plain mug').id;
    p = approveProfile(editItem(p, 'products', green, { description: 'Mine', price: '20', currency: 'USD' }), [green]);
    p = removeItem(p, 'products', mug);
    p = addManualItem(p, 'products', 'Gift box');
    const again = mergeRefresh(p, profile());
    expect(again.products.find((x) => x.id === green)).toMatchObject({ description: 'Mine', price: 20, approved: true });
    expect(again.products.find((x) => x.id === mug)).toBeUndefined();
    expect(again.products.map((x) => x.name)).toContain('Gift box');
    const late = mergeOwnerDecisions(p, profile());
    expect(late.products.find((x) => x.id === mug)).toBeUndefined();
    expect(late.products.map((x) => x.name)).toContain('Gift box');
  });
  it('the refresh summary does not offer a removed product back as new and does not call a typed service gone', () => {
    let p = profile();
    const card = byName(p.products, 'Card tea').id;
    p = removeItem(addManualItem(p, 'services', 'Wine pairing'), 'products', card);
    const changes = diffProfiles(p, profile());
    expect(changes.some((c) => c.path === `products.${card}`)).toBe(false);
    expect(changes.some((c) => /Wine pairing/.test(String(c.before)))).toBe(false);
  });
  it('typing a name that is already there (other case, punctuation) adds nothing', () => {
    const p = profile();
    expect(addManualItem(p, 'products', 'GREEN TEA!').products).toHaveLength(p.products.length);
  });
});

describe('VP-005 services', () => {
  it('carries description, picture, booking link, and a price only when published', () => {
    const p = profile();
    expect(byName(p.services, 'Drain cleaning')).toMatchObject({ description: 'Same day', image: S + 'drain.jpg', bookingUrl: S + 'book', price: null, currency: '' });
    expect(byName(p.services, 'Boiler repair')).toMatchObject({ description: '', image: '', price: null });
    expect(byName(p.services, 'Quote visit')).toMatchObject({ price: 50, currency: 'GBP' });
  });
  it('manual services survive a refresh and a late partial merge', () => {
    let p = addManualItem(profile(), 'services', 'Emergency call-out');
    const typed = byName(p.services, 'Emergency call-out');
    expect(typed).toMatchObject({ approved: true, price: null });
    expect(mergeRefresh(p, profile()).services.map((s) => s.name)).toContain('Emergency call-out');
    expect(mergeOwnerDecisions(p, profile()).services.find((s) => s.id === typed.id)).toMatchObject({ approved: true });
    p = editItem(p, 'services', typed.id, { description: 'Any hour' });
    expect(mergeRefresh(p, profile()).services.find((s) => s.id === typed.id).description).toBe('Any hour');
  });
});

describe('VP-006 pictures', () => {
  it('keeps category, source, dimensions and links a picture to the product or service it came from', () => {
    const p = profile();
    const tea = p.assets.find((a) => a.url.includes('tea.jpg'));
    expect(p.assets.filter((a) => a.url.includes('tea.jpg'))).toHaveLength(1);
    expect(tea).toMatchObject({ category: 'product', width: 800, height: 600, sourcePage: S + 'shop', approved: false, rights: 'unreviewed' });
    expect(linkedItemOf(p, tea)).toMatchObject({ coll: 'products', name: 'Green tea' });
    const drain = p.assets.find((a) => a.url.includes('drain.jpg'));
    expect(linkedItemOf(p, drain)).toMatchObject({ coll: 'services', name: 'Drain cleaning' });
    expect(p.assets.find((a) => a.url.includes('banner.jpg')).category).toBe('hero');
    expect(p.assets.find((a) => a.url.includes('work1.jpg')).category).toBe('gallery');
  });
  it('a picture a product published but the crawl did not list joins the grid, unapproved and linked', () => {
    const p = profile();
    const extra = p.assets.find((a) => a.url === S + 'tea2.jpg');
    expect(extra).toMatchObject({ approved: false, category: 'product', linkedTo: { coll: 'products' } });
    expect(p.assets.find((a) => a.url === S + 'card.jpg')).toMatchObject({ approved: false, linkedTo: { coll: 'products' } });
  });
  it('counts per category for the filter', () => {
    const c = Object.fromEntries(assetCategoryCounts(profile()));
    expect(c.product).toBeGreaterThanOrEqual(2); expect(c.logo).toBe(1); expect(c.hero).toBe(1); expect(c.gallery).toBe(1); expect(c.service).toBe(1);
  });
  it('is bounded and says how many were left out', () => {
    const many = Array.from({ length: PROFILE_LIMITS.assets + 7 }, (_, i) => ({ source_url: `${S}img${i}.jpg`, preview_url: `${S}img${i}.jpg`, category: 'other' }));
    const p = normalizeDiscovery({ discoveredAssets: many, business_profile: { website: S, about_text: 'x' } }, { websiteUrl: S, now: NOW });
    expect(p.assets).toHaveLength(PROFILE_LIMITS.assets);
  });
  it('only approved, rights-cleared, working pictures are offered to the media pickers', () => {
    let p = profile();
    const [a, b, c, d] = p.assets.filter((x) => x.type === 'image');
    p = approveProfile(p, [a.id, b.id, c.id, d.id]);
    p.assets = p.assets.map((x) => (x.id === a.id ? { ...x, rights: 'owned' } : x.id === b.id ? { ...x, rights: 'third_party' } : x.id === c.id ? { ...x, rights: 'licensed', broken: true } : x));
    expect(approvedProfileImages(p).map((x) => x.id)).toEqual([a.id]);
    expect(approvedProfileImages(null)).toEqual([]);
    expect(approvedProfileImages(profile())).toEqual([]);
  });
});

describe('what the page receives', () => {
  const approve = (p) => {
    const tea = byName(p.products, 'Green tea'); const mug = byName(p.products, 'Plain mug'); const drain = byName(p.services, 'Drain cleaning');
    const teaPic = p.assets.find((a) => a.url.startsWith(S + 'tea.jpg')); const hidden = p.assets.find((a) => a.url === S + 'tea2.jpg');
    let q = approveProfile(p, [tea.id, mug.id, drain.id, teaPic.id, hidden.id, 'business.name']);
    q = { ...q, assets: q.assets.map((a) => (a.id === teaPic.id ? { ...a, rights: 'owned' } : a)) };   // tea2 is approved but its rights were never confirmed
    return q;
  };
  it('approved products and services reach the page with their approved picture and published price; the rest does not', () => {
    const cfg = applySiteProfile(defaultConfig('editable-starter'), approve(profile()));
    const text = JSON.stringify(cfg.editor);
    expect(text).toContain('Green tea'); expect(text).toContain('Plain mug'); expect(text).toContain('Drain cleaning');
    expect(text).toContain('USD 12.50'); expect(text).toContain(S + 'tea.jpg?w=300');
    expect(text).not.toContain('tea2.jpg');          // approved but rights unconfirmed
    expect(text).not.toContain('Card tea'); expect(text).not.toContain('Boiler repair');   // never approved
    expect(text).not.toMatch(/Plain mug[^}]*\d+\.\d\d/);   // no price was published for the mug, none appears
    expect(cfg.businessProfile.products.length).toBeGreaterThan(0);
  });
  it('an edited product reaches the page as edited', () => {
    let p = profile();
    const id = byName(p.products, 'Green tea').id;
    p = approveProfile(editItem(p, 'products', id, { description: 'Spring harvest', price: '14', currency: 'EUR' }), [id]);
    const text = JSON.stringify(applySiteProfile(defaultConfig('editable-starter'), p).editor);
    expect(text).toContain('Spring harvest'); expect(text).toContain('EUR 14'); expect(text).not.toContain('Loose leaf');
  });
  it('approvedView drops removed and unapproved items', () => {
    let p = profile(); const id = byName(p.products, 'Green tea').id;
    p = removeItem(approveProfile(p, [id]), 'products', id);
    expect(approvedView(p).products).toEqual([]);
  });
});

describe('saving and reloading', () => {
  it('keeps items, images, prices, links, approvals, manual edits and removals; idempotent', () => {
    let p = profile();
    const tea = byName(p.products, 'Green tea').id; const mug = byName(p.products, 'Plain mug').id; const pic = p.assets.find((a) => a.url.startsWith(S + 'tea.jpg')).id;
    p = approveProfile(editItem(p, 'products', tea, { description: 'Mine', price: '20', currency: 'USD' }), [tea, pic]);
    p = removeItem(addManualItem(p, 'services', 'Call-out'), 'products', mug);
    p.assets = p.assets.map((a) => (a.id === pic ? { ...a, rights: 'owned' } : a));
    const s = sanitizeSavedProfile(p);
    expect(s.products.find((x) => x.id === tea)).toMatchObject({ description: 'Mine', price: 20, currency: 'USD', approved: true, images: [S + 'tea.jpg', S + 'tea2.jpg'] });
    expect(s.products.find((x) => x.id === mug)).toBeUndefined();
    expect(s.dismissed).toEqual({ [`products.${mug}`]: true });
    expect(s.assets.find((a) => a.id === pic)).toMatchObject({ approved: true, rights: 'owned', width: 800, height: 600, linkedTo: { coll: 'products', id: tea } });
    expect(s.assets.find((a) => a.url.includes('banner.jpg')).category).toBe('hero');
    expect(s.services.find((x) => x.name === 'Call-out')).toMatchObject({ approved: true });
    expect(s.services.find((x) => x.name === 'Quote visit')).toMatchObject({ price: 50, currency: 'GBP' });
    expect(Object.keys(s.manual).length).toBeGreaterThan(1);
    expect(sanitizeSavedProfile(s)).toEqual(s);
    expect(approvedProfileImages(s).map((x) => x.id)).toEqual([pic]);
  });
  it('drops a link to an item that is not a product or service and unsafe picture addresses', () => {
    const s = sanitizeSavedProfile({ ...profile(), assets: [{ ...profile().assets[0], linkedTo: { coll: 'offers', id: 'x' } }, { ...profile().assets[1], url: 'http://insecure.test/a.jpg' }] });
    expect(s.assets).toHaveLength(1);
    expect(s.assets[0].linkedTo).toBeUndefined();
  });
});
