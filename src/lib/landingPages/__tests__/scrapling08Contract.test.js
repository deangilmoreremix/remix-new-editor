// Task 08: the worker response contract. The parsers must accept the old worker (no videos / offers / contacts /
// testimonials / locations), the new one, a partial one and garbage, and never put an unsafe address on a page.
import { describe, it, expect } from 'vitest';
import oldShape from './fixtures/beamWorkerComplete.json';
import newShape from './fixtures/workerNewShape.json';
import { adaptWorkerProfile } from '../enhance/workerProfile.js';
import { normalizeDiscovery } from '../enhance/businessProfile.js';
import { listSourceItems } from '../enhance/createFrom.js';

const NOW = '2026-12-28T00:00:00.000Z';
const run = (bp) => normalizeDiscovery({ status: 'complete', result: { depth: 'complete_profile', pagesCrawled: 1, businessProfile: bp } }, { websiteUrl: 'https://joes.example', scope: 'complete_profile', now: NOW });
const LISTS = ['products', 'services', 'offers', 'videos', 'contacts', 'locations', 'testimonials', 'faqs', 'ctas', 'assets'];
const clone = (o) => JSON.parse(JSON.stringify(o));
const STRIPPED = ['videos', 'video_items', 'offers', 'contact_points', 'testimonials', 'locations'];
const oldWorker = () => { const bp = clone(oldShape.business_profile); STRIPPED.forEach((k) => delete bp[k]); delete bp.brand?.offers; return bp; };

describe('old worker shape (none of videos, offers, contacts, testimonials, locations)', () => {
  it('parses to empty lists without throwing', () => {
    const p = run(oldWorker());
    ['videos', 'offers', 'contacts', 'testimonials', 'locations'].forEach((k) => expect(p[k]).toEqual([]));
  });
});

describe('new worker shape', () => {
  it('parses every list, unapproved, and ignores unknown top-level and nested fields', () => {
    const bp = clone(newShape.business_profile);
    bp.video_items = [{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', kind: 'embed', provider: 'youtube', title: 'Tour', thumbnail_url: 'https://i.ytimg.com/vi/x/hq.jpg', source_url: 'https://acme.example/', method: 'iframe', confidence: 0.9, extra: { a: 1 } }];
    const p = run(bp);
    expect(p.videos.length).toBe(1);
    expect(p.offers.length).toBeGreaterThan(0);
    expect(p.contacts.length).toBeGreaterThan(0);
    ['videos', 'offers', 'contacts', 'testimonials', 'locations'].forEach((k) => p[k].forEach((i) => expect(i.approved).toBe(false)));
    expect(JSON.stringify(p)).not.toMatch(/future_unknown_field/);
  });
});

describe('partial, null and garbage input never throws', () => {
  const GARBAGE = [null, undefined, 0, 'x', [], [[]], true, { products: 'x', offers: 5, videos: { a: 1 }, video_items: 'nope', contact_points: [null, 1, 'a', {}, { kind: 5, value: {} }], testimonials: [null, { text: null }, 7],
    locations: [null, 3, { address: {} }], ctas: [null, { url: 5 }], brand: 'x', phone: { value: null }, email: [], social_profiles: 'a', opening_hours: [null, 5, { day: {} }] }];
  GARBAGE.forEach((g, i) => it(`garbage #${i} adapts and normalises`, () => {
    expect(() => adaptWorkerProfile(g)).not.toThrow();
    const p = run(g);
    LISTS.forEach((k) => expect(Array.isArray(p[k])).toBe(true));
  }));
  it('null in every field of the new shape', () => {
    const bp = Object.fromEntries(Object.keys(newShape.business_profile).map((k) => [k, null]));
    expect(() => run(bp)).not.toThrow();
  });
  it('a partial worker (only video_items, rows missing most keys)', () => {
    const p = run({ extraction_method: 'x', video_items: [{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, {}, null] });
    expect(p.videos).toHaveLength(1);
  });
});

describe('oversize arrays are capped', () => {
  it('caps videos, offers, contacts, testimonials, locations', () => {
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const p = run({ extraction_method: 'x', about_text: 'a',
      video_items: many(500, (i) => ({ url: `https://cdn.example/v${i}.mp4`, kind: 'file', source_url: 'https://joes.example/', method: 'video-tag', confidence: 0.9 })),
      offers: many(500, (i) => ({ text: `Offer number ${i}`, source_url: 'https://joes.example/', method: 'page-text', confidence: 0.5 })),
      contact_points: many(500, (i) => ({ kind: 'email', value: `p${i}@joes.example`, source_url: 'https://joes.example/', method: 'mailto', confidence: 0.9 })),
      testimonials: many(500, (i) => ({ text: `Great service ${i}`, source_url: 'https://joes.example/', confidence: 0.5 })),
      locations: many(500, (i) => ({ name: `Branch ${i}`, address: `${i} Main St`, source_url: 'https://joes.example/' })) });
    expect(p.videos.length).toBeLessThanOrEqual(24);
    expect(p.offers.length).toBeLessThanOrEqual(12);
    expect(p.contacts.length).toBeLessThanOrEqual(24);
    expect(p.testimonials.length).toBeLessThanOrEqual(12);
    expect(p.locations.length).toBeLessThanOrEqual(20);
  });
});

describe('hostile addresses never survive', () => {
  const BAD = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'http://10.0.0.1/a.mp4', 'http://127.0.0.1/a.mp4', 'http://169.254.169.254/latest', 'https://user:pw@evil.example/a.mp4', 'https://127.0.0.1/a.mp4', 'https://localhost/a.mp4', 'https://192.168.1.5/a.mp4', 'https://[::1]/a.mp4', 'https://metadata.internal/a.mp4', '//evil.example/a.mp4', 'https://evil.example/a b.mp4', 'https://evil.example/"onerror="x'];
  it('videos, thumbnails, images, links and offer urls', () => {
    const src = { source_url: 'https://joes.example/', method: 'page-text', confidence: 0.5 };
    const p = run({ extraction_method: 'x', about_text: 'a',
      video_items: BAD.map((u) => ({ url: u, thumbnail_url: u, kind: 'file', ...src })),
      videos: BAD,
      offers: BAD.map((u, i) => ({ text: `Offer ${i}`, url: u, image_url: u, ...src })),
      products: BAD.map((u, i) => ({ name: `Prod ${i}`, image_url: u, item_url: u, purchase_url: u, ...src })),
      ctas: BAD.map((u) => ({ url: u, text: 'Go', intent: 'booking', ...src })),
      social_profiles: { facebook: 'javascript:alert(1)', x: 'http://x.com/a' },
      contact_points: BAD.map((u) => ({ kind: 'contact_page', value: u, ...src })) });
    const s = JSON.stringify(p);
    expect(p.videos).toEqual([]);
    expect(p.ctas).toEqual([]);
    expect(p.contacts).toEqual([]);
    expect(s).not.toMatch(/javascript:|data:text|http:\/\/|\/\/evil\.example\/a\.mp4"|user:pw|169\.254|"onerror/i);
    p.offers.forEach((o) => { expect(o.url || '').toBe(''); expect(o.image || '').toBe(''); });
  });
  it('an embed that is not on the allowlist is not a video; allowlisted ones are', () => {
    const p = run({ extraction_method: 'x', about_text: 'a', video_items: [
      { url: 'https://evil.example/embed/abc', kind: 'embed', provider: 'youtube' }, { url: 'https://www.youtube.com.evil.example/watch?v=dQw4w9WgXcQ', kind: 'embed' },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, { url: 'https://player.vimeo.com/video/12345' }] });
    const hosts = p.videos.map((v) => new URL(v.url).hostname);
    expect(hosts.every((h) => /(^|\.)(youtube\.com|vimeo\.com|wistia\.com|wistia\.net)$/.test(h))).toBe(true);
    expect(p.videos.length).toBe(2);
  });
});

describe('offer expiry', () => {
  it('an expired offer is not approved onto the page', () => {
    const src = { source_url: 'https://joes.example/', method: 'json-ld', confidence: 0.9 };
    const p = run({ extraction_method: 'x', about_text: 'a', offers: [{ text: 'Old sale 20% off', valid_until: '2020-01-01', ...src }, { text: 'Future sale 10% off', valid_until: '2099-01-01', ...src }, { text: 'Undated deal', ...src }] });
    expect(p.offers.every((o) => o.approved === false)).toBe(true);
    expect(p.offers.find((o) => /Old sale/.test(o.name)).endsAt).toBe('2020-01-01');
    const old = p.offers.find((o) => /Old sale/.test(o.name));
    expect(old.endsAt).toBe('2020-01-01');
    const live = listSourceItems('offer', p, { now: Date.parse(NOW) }).map((o) => o.name || o.title || o.label || JSON.stringify(o));
    expect(live.join('|')).not.toMatch(/Old sale/);
    expect(live.join('|')).toMatch(/Future sale/);
    expect(live.join('|')).toMatch(/Undated deal/);
  });
});
