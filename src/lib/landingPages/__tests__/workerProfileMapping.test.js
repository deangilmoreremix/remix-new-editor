// The fixture is the output of the worker's own extractor (services/scrapling-worker business_extractor.py +
// structured_facts.py + brand_style.py, scrapling 0.5.1) run on a small local HTML sample, wrapped in the worker's
// DiscoveryResponse model. It proves the mapping on worker-shaped data; it is NOT a live production run.
import { describe, it, expect } from 'vitest';
import fixture from './fixtures/beamWorkerComplete.json';
import { normalizeDiscovery } from '../enhance/businessProfile.js';
import { adaptWorkerProfile } from '../enhance/workerProfile.js';

const NOW = '2026-12-02T00:00:00.000Z';
// What /api/personalization/discover-assets/status returns for a Beam job (discoveryBeamPoll.normalizeBeamResult).
const statusBody = { status: 'complete', jobId: 'j1', result: { depth: 'complete_profile', pagesCrawled: fixture.pages_crawled, businessProfile: fixture.business_profile, discoveredAssets: [{ id: 'disc_fixture0001', sourceUrl: 'https://joes.example/m.jpg', previewUrl: 'https://joes.example/m.jpg', category: 'product', sourcePage: 'https://joes.example/', altText: 'Margherita' }] } };
const p = normalizeDiscovery(statusBody, { websiteUrl: 'https://joes.example', scope: 'complete_profile', now: NOW });

describe('worker business_profile -> Video Pages profile', () => {
  it('maps contact, hours, tagline and description with the worker provenance', () => {
    expect(p.business.name.value).toBe("Joe's Pizza");
    expect(p.business.phone).toMatchObject({ value: '+1 512 555 0100', sourceUrl: 'https://joes.example/', method: 'structured-data', confidence: 0.9 });
    expect(p.business.email).toMatchObject({ value: 'hello@joes.example', method: 'structured-data' });
    expect(p.business.address.value).toBe('1 Main St, Austin, TX, 78701');
    expect(p.business.hours.value).toBe('Mon 11:00-22:00; Tue 11:00-22:00');
    expect(p.business.tagline.value).toBe('Slice of Austin');
    expect(p.business.description).toMatchObject({ sourceUrl: 'https://joes.example/about', method: 'page-text' });
    expect(p.business.description.value).toMatch(/^Joe opened the first shop/);
  });
  it('does not invent what the worker did not return (category is never filled by the extractor)', () => {
    expect(fixture.business_profile.category).toBeNull();
    expect(p.business.industry).toBeNull();
  });
  it('maps brand colours, fonts, messaging and logo variants', () => {
    expect(p.brand.colors).toEqual(['#c0392b', '#f39c12']);
    expect(p.brand.fonts).toEqual(['Lato', 'Playfair Display']);
    expect(p.brand).toMatchObject({ slogan: 'Slice of Austin', headline: "Joe's Pizza", messaging: 'Wood-fired pizza in Austin since 1999.' });
    expect(p.brand.source).toMatchObject({ sourceUrl: 'https://joes.example/', confidence: 0.6 });
    const logo = p.assets.find((a) => a.url === 'https://joes.example/logo.png');
    expect(logo).toMatchObject({ category: 'logo', approved: false, rights: 'unreviewed' });
    expect(p.brand.logoId).toBe(logo.id);
  });
  it('maps catalog items with per-item source, confidence and currency', () => {
    expect(p.products[0]).toMatchObject({ name: 'Margherita', price: 12.5, currency: 'USD', image: 'https://joes.example/m.jpg' });
    expect(p.products[0].provenance).toMatchObject({ sourceUrl: 'https://joes.example/', confidence: 0.9 });
    expect(p.services.map((s) => s.name)).toEqual(['Catering']);
    expect(p.testimonials[0]).toMatchObject({ quote: 'Best pizza in town', by: 'Ann', permission: 'unconfirmed', approved: false });
    expect(p.faqs[0]).toMatchObject({ q: 'Do you deliver?', a: 'Yes, within 5 miles.' });
    expect(p.locations[0]).toMatchObject({ address: '1 Main St, Austin, TX, 78701' });
    expect(p.locations[0].provenance).toMatchObject({ sourceUrl: 'https://joes.example/', confidence: 0.85 });
  });
  it('maps selling points, calls to action, videos and social links, all unapproved', () => {
    expect(p.sellingPoints[0]).toMatchObject({ text: 'Family owned and licensed since 1999.', kind: 'credential', approved: false });
    expect(p.sellingPoints[0].provenance).toMatchObject({ method: 'page-text', confidence: 0.5 });
    expect(p.ctas[0]).toMatchObject({ url: 'https://joes.example/book', text: 'Book a table', intent: 'booking', approved: false });
    expect(p.videos[0]).toMatchObject({ url: 'https://joes.example/tour.mp4', approved: false, rights: 'unreviewed' });
    expect(p.socialProfiles).toEqual({ facebook: 'https://www.facebook.com/joespizza' });
    expect(p.workerMeta).toMatchObject({ contentHash: fixture.business_profile.content_hash, extractionMethod: 'scrapling_static' });
  });
  it('keeps the discovered pictures and the page-text offer with its own method and score', () => {
    expect(p.assets.find((a) => a.url.endsWith('/m.jpg'))).toBeTruthy();
    expect(p.offers[0]).toMatchObject({ name: expect.stringContaining('Free delivery'), validity: 'unknown' });
    expect(p.offers[0].provenance).toMatchObject({ method: 'page-text', confidence: 0.5, sourceUrl: 'https://joes.example/' });
    expect(p.coverage).toMatchObject({ pagesCrawled: 2, offers: 1, products: 1, services: 1, faqs: 1, locations: 1 });
  });
  it('also reads the raw snake_case DiscoveryResponse (business_profile / discovered_assets at the top level)', () => {
    const raw = normalizeDiscovery(fixture, { websiteUrl: 'https://joes.example', now: NOW });
    expect(raw.business.phone.value).toBe('+1 512 555 0100');
    expect(raw.assets.some((a) => a.url.endsWith('/m.jpg'))).toBe(true);
  });
  it('maps every field the schema can return that the sample did not exercise', () => {
    const q = ({
      website: 'https://x.test/', city: 'Leeds', multi_location: true, jobs: [{ title: 'Chef', source_url: 'https://x.test/j' }], menu_items: [{ name: 'Soup' }], listings: [{ name: 'Flat' }], credentials: [{ kind: 'award', text: 'Best of Leeds' }],
      offers: [{ text: '10% off', valid_until: '2027-01-01', source_url: 'https://x.test/o', method: 'page-text', confidence: 0.5 }],
      brand: { personality: 'warm', tone_of_voice: 'friendly', differentiators: ['Hand made'], selling_points: ['Local'], offers: ['Free quote'], cta_links: ['https://x.test/c'], booking_links: ['https://x.test/b'], source_url: 'https://x.test/', confidence: 0.6 },
    });
    const n = normalizeDiscovery({ businessProfile: q }, { websiteUrl: 'https://x.test', now: NOW });
    expect(n.business.address.value).toBe('Leeds');
    expect(n.offers.map((o) => o.name)).toEqual(['10% off', 'Free quote']);
    expect(n.offers[0]).toMatchObject({ validity: 'dated', endsAt: '2027-01-01' });
    expect(n.brand).toMatchObject({ personality: 'warm', toneOfVoice: 'friendly' });
    expect(n.sellingPoints.map((s) => s.text)).toEqual(['Local', 'Hand made']);
    expect(n.ctas.map((c) => c.intent)).toEqual(['booking', 'other']);
    expect(n.extras).toMatchObject({ jobs: [{ title: 'Chef' }], menuItems: [{ name: 'Soup' }], listings: [{ name: 'Flat' }], credentials: [{ kind: 'award' }] });
    expect(n.workerMeta.multiLocation).toBe(true);
  });
  it('leaves already-camelCase input untouched', () => {
    const camel = { name: 'A', phone: '+1 555 010 9999', hours: 'Mon-Fri 9-5', brand: { colors: ['#112233'], fonts: ['Lato'] } };
    expect(adaptWorkerProfile(camel)).toBe(camel);
  });
});
