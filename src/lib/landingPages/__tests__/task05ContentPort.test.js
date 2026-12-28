// Tasks 05/06 content port (from OpenHiggsBolt): a prospect's offer is its own section, products/services keep picture, price and link,
// the page's poster never shows over a prospect's own video, the owner's "own page" view equals the public one, thumbnail posters ride in the variant.
import { describe, it, expect } from 'vitest';
import { sanitizeVariant, applyVariantToPuck, posterForVariant, previewVariantFor, stripUnapprovedAssets, unapprovedAssetUrls, endInstant } from '../enhance/variants.js';
import { prepareVariants, profileFromCustomer } from '../enhance/campaign.js';
import { sanitizePuckBlocks } from '../enhance/profileBlocks.js';

const page = () => ({ root: { props: {} }, content: [
  { type: 'Hero', props: { id: 'h1', headline: 'Generic', slotImage: 'https://img.test/page.png', slotVideo: '' } },
  { type: 'ProfileCards', props: { id: 'pc', role: 'products', title: 'Products', items: [{ title: 'Old' }] } },
  { type: 'CtaBar', props: { id: 'cb', text: 'Our own offer: free audit', label: 'Book now', url: '#lead' } },
], zones: {} });
const NOW = Date.parse('2026-12-01T00:00:00Z');

describe('prospect offer section', () => {
  it('is its own "Offer from <business>" section after the hero, never the sender\'s button bar', () => {
    const r = applyVariantToPuck(page(), { offer: { name: '20% off cleanings', description: 'New patients', terms: 'Mention this page', discount: '20% off', by: 'Sunshine Dental', url: 'https://sunshine.test/offer', endsAt: '2027-01-31' } }, { now: NOW });
    expect(r.applied).toContain('offer');
    const sec = r.data.content.find((c) => c.props.id === 'variant-offer');
    expect(sec.props.title).toBe('Offer from Sunshine Dental');
    expect(r.data.content.indexOf(sec)).toBe(1);
    expect(sec.props.items[0]).toMatchObject({ title: '20% off cleanings', meta: '20% off', url: 'https://sunshine.test/offer', validUntil: '2027-01-31T23:59:59.999Z' });
    expect(r.data.content.find((c) => c.type === 'CtaBar').props.text).toBe('Our own offer: free audit');
  });
  it('a date-only end ("valid until 31 Dec") is the END of that day; one that has passed is dropped', () => {
    expect(endInstant('2026-12-31')).toBe('2026-12-31T23:59:59.999Z');
    expect(applyVariantToPuck(page(), { offer: { name: 'Sale', endsAt: '2026-12-31' } }, { now: Date.parse('2026-12-31T20:00:00Z') }).applied).toContain('offer');
    expect(applyVariantToPuck(page(), { offer: { name: 'Sale', endsAt: '2026-12-31' } }, { now: Date.parse('2027-01-01T00:00:01Z') }).fallbacks).toContain('offer (ended)');
  });
  it('validUntil as an ISO instant survives the profile block sanitizer', () => {
    const [b] = sanitizePuckBlocks([{ type: 'ProfileCards', props: { id: 'x', role: 'offers', title: 'Offers', items: [{ title: 'A', validUntil: '2027-01-31T23:59:59.999Z' }, { title: 'B', validUntil: 'not a date' }] } }]);
    expect(b.props.items[0].validUntil).toBe('2027-01-31T23:59:59.999Z'); expect(b.props.items[1].validUntil).toBeUndefined();
  });
});

describe('products and services in a variant', () => {
  it('keep the picture, the published price and the approved https link; the design\'s picture-card section is filled first', () => {
    const v = { products: [{ name: 'Whitening', description: 'Brighter', image: 'https://img.test/w.png', price: '$99', url: 'https://sunshine.test/w' }, { name: 'Bad', url: 'javascript:alert(1)' }] };
    expect(sanitizeVariant(v).products[1].url).toBeUndefined();
    const r = applyVariantToPuck(page(), v, { now: NOW });
    const pc = r.data.content.find((c) => c.props.id === 'pc');
    expect(pc.props.items[0]).toMatchObject({ title: 'Whitening', meta: '$99', image: 'https://img.test/w.png', url: 'https://sunshine.test/w' });
  });
  it('prepareVariants carries a price only when published and a link only when approved', () => {
    const profile = { revision: 1, business: { name: { value: 'Sunshine' } }, assets: [], products: [{ name: 'A', description: '', price: '$5', url: 'https://s.test/a', linkApproved: true, approved: true }, { name: 'B', description: '', url: 'https://s.test/b', approved: true }], services: [], offer: { name: 'Deal', endsAt: '2027-01-01' } };
    const [it] = prepareVariants([{ id: 'c1', fields: { company: 'Sunshine', firstname: 'Sarah' } }], { sunshine: profile }, { posters: { c1: 'https://img.test/thumb.png' } });
    expect(it.variant.products[0]).toMatchObject({ price: '$5', url: 'https://s.test/a' });
    expect(it.variant.products[1].url).toBeUndefined(); expect(it.variant.products[1].price).toBeUndefined();
    expect(it.variant.poster).toBe('https://img.test/thumb.png'); expect(it.variant.offer.by).toBe('Sunshine');
  });
  it('a saved customer\'s price stays a price, not part of the description', () => {
    const p = profileFromCustomer({ business: { name: 'X' }, profile: { products: [{ name: 'Mug', price: '$12' }] } });
    expect(p.products[0]).toMatchObject({ description: '', price: '$12' });
  });
});

describe('poster and approvals', () => {
  it('the page\'s generic poster never shows over a prospect\'s own video; a thumbnail or picture of theirs does', () => {
    expect(posterForVariant('https://img.test/page.png', { video: 'https://cdn.test/a.mp4' })).toBeNull();
    expect(posterForVariant('https://img.test/page.png', { video: 'https://cdn.test/a.mp4', poster: 'https://img.test/t.png' })).toBe('https://img.test/page.png');
    expect(posterForVariant('https://img.test/page.png', null)).toBe('https://img.test/page.png');
    const r = applyVariantToPuck(page(), { video: 'https://cdn.test/a.mp4', poster: 'https://img.test/t.png' });
    expect(r.data.content[0].props.slotImage).toBe('https://img.test/t.png'); expect(r.applied).toContain('thumbnail');
  });
  it('a video or embed the saved profile lists as unapproved is matched by provider and id and excluded', () => {
    const config = { businessProfile: { videos: [{ url: 'https://youtu.be/abcDEF12345', approved: false }, { url: 'https://cdn.test/ok.mp4', approved: true, rights: 'owned' }], assets: [] } };
    const blocked = unapprovedAssetUrls(config);
    expect(stripUnapprovedAssets({ video: 'https://www.youtube.com/watch?v=abcDEF12345' }, blocked).video).toBeUndefined();
    expect(stripUnapprovedAssets({ video: 'https://cdn.test/ok.mp4', poster: 'https://img.test/t.png' }, blocked)).toMatchObject({ video: 'https://cdn.test/ok.mp4', poster: 'https://img.test/t.png' });
  });
  it('previewVariantFor equals what the public link would show: stale, revoked, unapproved and ended parts are gone', () => {
    const cfg = { profileRevision: 2, businessProfile: { assets: [{ url: 'https://img.test/bad.png', approved: false }], videos: [] } };
    const fields = { variant: { headline: 'Hi', logo: 'https://img.test/bad.png', poster: 'https://img.test/t.png', video: 'https://cdn.test/a.mp4', offer: { name: 'Gone', endsAt: '2020-01-01' }, approvedProfileRevision: 2 } };
    const v = previewVariantFor(fields, cfg);
    expect(v).toMatchObject({ headline: 'Hi', poster: 'https://img.test/t.png', video: 'https://cdn.test/a.mp4' }); expect(v.logo).toBeUndefined(); expect(v.offer).toBeUndefined();
    expect(previewVariantFor({ ...fields, linkRevoked: true }, cfg)).toBeNull();
    expect(previewVariantFor({ variant: { ...fields.variant, approvedProfileRevision: 1 } }, cfg)).toBeNull();
    expect(previewVariantFor({}, cfg)).toBeNull();
  });
});

