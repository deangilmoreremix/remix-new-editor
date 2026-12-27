// Task 05: the customer chooses which approved product / service (and video) the page promotes.
import { describe, it, expect } from 'vitest';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { applyFeatured, applyFeaturedVideo, resolveFeatured, featuredCandidates, sanitizeFeatured, FEATURED_KEY } from '../enhance/featuredItem.js';
import { approvedView } from '../enhance/approvedView.js';
import { applyOfferWindows } from '../enhance/offerWindow.js';
import { refreshFromProfile } from '../enhance/catalogSections.js';
import { sanitizeSavedProfile } from '../enhance/savedProfile.js';
import { sanitizePuck } from './helpers/ohbShape.js';

const NOW = Date.parse('2026-12-02T00:00:00Z');
const fact = (value) => ({ value, sourceUrl: 'https://biz.example/', method: 'html', kind: 'observed', observedAt: '2026-12-01T00:00:00Z' });
const prod = (id, name, price, extra = {}) => ({ id, name, description: `${name} is great. Really.`, price, currency: 'USD', priceText: `$${price}`, image: `https://biz.example/img/${id}.jpg`, buyUrl: `https://shop.example/buy/${id}`, linkApproved: true, approved: true, ...extra });
const asset = (id) => ({ id: `a-${id}`, type: 'image', url: `https://biz.example/img/${id}.jpg`, approved: true, rights: 'owned', alt: id });
const profile = (over = {}) => ({
  id: 'bp1', website: 'https://biz.example/', approvedFields: ['business.name', 'business.tagline'],
  business: { name: fact('Acme'), tagline: fact('Acme tagline'), description: fact(''), industry: fact(''), phone: fact(''), email: fact(''), address: fact(''), hours: fact('') },
  products: [prod('A', 'Alpha', 10), prod('B', 'Beta', 25), prod('C', 'Gamma', 40)],
  services: [{ id: 'S1', name: 'Cleaning', description: 'We clean.', price: 80, currency: 'USD', priceText: 'from $80', bookingUrl: 'https://cal.example/clean', linkApproved: true, approved: true }],
  offers: [], assets: [asset('A'), asset('B'), asset('C')], ctas: [{ id: 'cta1', url: 'https://cal.example/book', text: 'Book a call', intent: 'booking', approved: true }],
  videos: [], ...over,
});
const puck = (hero = {}) => ({ root: { props: {} }, content: [{ type: 'Hero', props: { id: 'h1', headline: 'Design words', subhead: 'Design sub', buttons: [], ...hero } }] });
const heroOf = (d) => d.content.find((c) => c.type === 'Hero').props;

describe('featured item', () => {
  it('choosing item B of 3 uses B price, picture and link', () => {
    const r = applyFeatured(puck(), profile(), { kind: 'products', id: 'B' }, { now: NOW });
    const h = heroOf(r.puck);
    expect(h.headline).toBe('Beta'); expect(h.chip).toBe('$25');
    expect(h.slotImage).toBe('https://biz.example/img/B.jpg');
    expect(h.buttons[0]).toMatchObject({ url: 'https://shop.example/buy/B', style: 'primary' });
    expect(h[FEATURED_KEY].id).toBe('B');
  });
  it('a service uses its booking link; an item with no link falls back to the approved booking link', () => {
    expect(heroOf(applyFeatured(puck(), profile(), { kind: 'services', id: 'S1' }).puck).buttons[0].url).toBe('https://cal.example/clean');
    const p = profile({ products: [prod('A', 'Alpha', 10, { buyUrl: '', linkApproved: false })] });
    expect(heroOf(applyFeatured(puck(), p, { kind: 'products', id: 'A' }).puck).buttons[0].url).toBe('https://cal.example/book');
  });
  it('never invents a link or a price', () => {
    const p = profile({ products: [prod('A', 'Alpha', null, { buyUrl: '', linkApproved: false, price: undefined, priceText: '' })], ctas: [] });
    const h = heroOf(applyFeatured(puck(), p, { kind: 'products', id: 'A' }).puck);
    expect(h.chip || '').toBe(''); expect(h.buttons || []).toEqual([]);
  });
  it('an unsafe link is dropped', () => {
    const p = profile({ products: [prod('A', 'Alpha', 10, { buyUrl: 'https://shop.example/x?token=abc' })], ctas: [] });
    expect(heroOf(applyFeatured(puck(), p, { kind: 'products', id: 'A' }).puck).buttons || []).toEqual([]);
  });
  it('no choice: the page is unchanged by applyFeatured and by applySiteProfile', () => {
    const d = puck();
    expect(applyFeatured(d, profile(), undefined).puck).toBe(d);
    const base = applySiteProfile({ puck: d }, profile());
    expect(JSON.stringify(base.puck)).not.toContain(FEATURED_KEY);
  });
  it('applySiteProfile applies site.featured', () => {
    const cfg = applySiteProfile({ puck: puck() }, profile({ featured: { kind: 'products', id: 'C' } }));
    expect(heroOf(cfg.puck).headline).toBe('Gamma');
    expect(heroOf(cfg.puck).buttons[0].url).toBe('https://shop.example/buy/C');
  });
  it('unapproved, rejected and unknown items cannot be chosen or emitted', () => {
    const p = profile({ products: [prod('A', 'Alpha', 10), prod('B', 'Beta', 25, { approved: false }), prod('C', 'Gamma', 40, { rejected: true })] });
    expect(featuredCandidates(p).products.map((x) => x.id)).toEqual(['A']);
    for (const id of ['B', 'C', 'ZZ']) {
      const r = applyFeatured(puck(), p, { kind: 'products', id }, { now: NOW });
      expect(JSON.stringify(r.puck)).not.toMatch(/Beta|Gamma|shop\.example\/buy\/[BC]/);
      expect(r.applied).toBe(false);
    }
    expect(resolveFeatured(approvedView(p), { kind: 'products', id: 'B' })).toBeNull();
  });
  it('an expired related offer is not shown; a live one is', () => {
    const offer = (endsAt) => ({ id: 'o1', name: 'Beta', discount: '20% off', endsAt, approved: true });
    expect(heroOf(applyFeatured(puck(), profile({ offers: [offer('2026-11-01')] }), { kind: 'products', id: 'B' }, { now: NOW }).puck).chip).toBe('$25');
    expect(heroOf(applyFeatured(puck(), profile({ offers: [offer('2026-12-31')] }), { kind: 'products', id: 'B' }, { now: NOW }).puck).chip).toBe('$25 · 20% off');
  });
  it('the offer words leave the public output once the offer ends', () => {
    const r = applyFeatured(puck(), profile({ offers: [{ id: 'o1', name: 'Beta', discount: '20% off', endsAt: '2026-12-31', approved: true }] }), { kind: 'products', id: 'B' }, { now: NOW });
    const saved = sanitizePuck(r.puck);
    expect(heroOf(applyOfferWindows(saved, NOW)).chip).toBe('$25 · 20% off');
    expect(heroOf(applyOfferWindows(saved, Date.parse('2027-01-05T00:00:00Z'))).chip).toBe('$25');
  });
  it('changing the choice rewrites generated fields but keeps hand edits', () => {
    const first = applyFeatured(puck(), profile(), { kind: 'products', id: 'A' }, { now: NOW }).puck;
    const edited = JSON.parse(JSON.stringify(first)); edited.content[0].props.headline = 'My own headline';
    const r = applyFeatured(edited, profile(), { kind: 'products', id: 'B' }, { now: NOW });
    const h = heroOf(r.puck);
    expect(h.headline).toBe('My own headline'); expect(r.kept).toContain('headline');
    expect(h.chip).toBe('$25'); expect(h.buttons[0].url).toBe('https://shop.example/buy/B'); expect(h.slotImage).toContain('/B.jpg');
  });
  it("the design's starter '#video' button is a placeholder: the first choice puts the item's own link there (found by the browser run)", () => {
    const d = puck({ buttons: [{ label: 'Watch Your Personalized Video', url: '#video', style: 'primary' }] });
    const h = applyFeatured(d, profile(), { kind: 'products', id: 'B' }).puck.content[0].props;
    expect(h.buttons[0].url).not.toBe('#video');
  });
  it("a sender's own button address is never replaced", () => {
    const d = puck({ buttons: [{ label: 'Mine', url: 'https://sender.example/book', style: 'primary' }] });
    const h = heroOf(applyFeatured(d, profile(), { kind: 'products', id: 'B' }).puck);
    expect(h.buttons[0].url).toBe('https://sender.example/book'); expect(h.headline).toBe('Beta');
  });
  it('clearing the choice takes back what it wrote', () => {
    const on = applyFeatured(puck(), profile(), { kind: 'products', id: 'A' }).puck;
    const off = applyFeatured(on, profile(), null).puck;
    expect(heroOf(off).chip).toBe(''); expect(heroOf(off).buttons).toBeUndefined(); expect(heroOf(off)[FEATURED_KEY]).toBeUndefined();
  });
  it('refresh from the profile follows an item that stopped being approved', () => {
    const on = applyFeatured(puck(), profile(), { kind: 'products', id: 'B' }).puck;
    const gone = profile({ products: [prod('A', 'Alpha', 10), prod('B', 'Beta', 25, { approved: false })], featured: { kind: 'products', id: 'B' } });
    const r = refreshFromProfile({ puck: on }, gone, { now: NOW });
    expect(JSON.stringify(r.doc.puck)).not.toMatch(/Beta|buy\/B/);
  });
  it('featured video: only approved discovered videos; library video untouched', () => {
    const v = { id: 'v1', url: 'https://biz.example/promo.mp4', title: 'Promo', kind: 'file', approved: true, rights: 'owned' };
    const bad = { ...v, id: 'v2', approved: false };
    const p = profile({ videos: [v, bad] });
    expect(heroOf(applyFeaturedVideo(puck({ slotVideo: 'mine.mp4' }), p, { video: 'v1' }).puck).slotVideo).toBe('https://biz.example/promo.mp4');
    expect(heroOf(applyFeaturedVideo(puck({ slotVideo: 'mine.mp4' }), p, { video: 'v2' }).puck).slotVideo).toBe('mine.mp4');
    expect(heroOf(applyFeaturedVideo(puck({ slotVideo: 'mine.mp4' }), p, { video: 'library' }).puck).slotVideo).toBe('mine.mp4');
  });
  it('the saved profile keeps a clean choice and old profiles still load', () => {
    expect(sanitizeFeatured({ kind: 'bad', id: 'x' })).toBeNull();
    expect(sanitizeFeatured({ kind: 'products', id: 'B<script>' })).toEqual({ kind: 'products', id: 'Bscript' });
    expect(sanitizeSavedProfile({ ...profile(), featured: { kind: 'products', id: 'B' } })?.featured).toEqual({ kind: 'products', id: 'B' });
    expect(sanitizeSavedProfile(profile())?.featured).toBeUndefined();
  });
});

describe('featured picker in the discovery review and the draft page', () => {
  it('lists only approved items, saves the choice on the profile and the draft hero follows it', async () => {
    const { renderDiscoveryReview } = await import('../discovery/review.js');
    const { buildPageConfig, designChoices } = await import('../discovery/websitePageModal.js');
    const p = profile({ products: [prod('A', 'Alpha', 10), prod('B', 'Beta', 25, { approved: false })] });
    let saved = null;
    const r = renderDiscoveryReview(p, { onChange: (n) => { saved = n; } });
    const item = r.el.querySelector('[data-featured="item"]');
    const values = [...item.options].map((o) => o.value);
    expect(values).toContain('products:A'); expect(values).not.toContain('products:B');
    item.value = 'products:A'; item.dispatchEvent(new Event('change'));
    expect(saved.featured).toEqual({ kind: 'products', id: 'A' });
    const cfg = buildPageConfig(saved, designChoices(saved).top[0].id);
    const hero = cfg.editor.content.find((c) => c.type === 'Hero').props;
    expect(hero.headline).toBe('Alpha');
    expect(sanitizeSavedProfile(cfg.businessProfile).featured).toEqual({ kind: 'products', id: 'A' });
  });
});
