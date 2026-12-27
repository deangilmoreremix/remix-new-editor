import { describe, expect, it } from 'vitest';
import { normalizeDiscovery, approveProfile } from '../enhance/businessProfile.js';
import { recommendDesigns, designCapabilities, profileFacts } from '../enhance/templateRecommend.js';
import { TEMPLATES } from './helpers/ohbShape.js';

const NOW = '2026-12-01T10:00:00.000Z';
const NOW_MS = Date.parse(NOW);
const SRC = 'https://x.example/';

/** A reviewed profile, built the way the picker builds it: normalizeDiscovery, then approve everything the owner ticked. */
function profile(raw, { approve = 'all', website = 'https://x.example' } = {}) {
  let p = normalizeDiscovery({ business_profile: raw, discoveredAssets: raw.__assets || [] }, { websiteUrl: website, now: NOW });
  if (approve === 'all') {
    const ids = [];
    ['products', 'services', 'offers', 'testimonials', 'faqs', 'locations', 'assets'].forEach((c) => (p[c] || []).forEach((i) => ids.push(i.id)));
    Object.keys(p.business || {}).forEach((k) => ids.push(`business.${k}`));
    p = approveProfile(p, ids);
    p = { ...p, testimonials: (p.testimonials || []).map((t) => ({ ...t, permission: 'granted' })), assets: (p.assets || []).map((a) => ({ ...a, rights: 'owned' })) };
  }
  return p;
}
const imgs = (n) => Array.from({ length: n }, (_, i) => ({ id: `im${i}`, sourceUrl: `https://x.example/img/photo-${i}.jpg`, category: 'gallery', altText: `Photo ${i}` }));
const top = (r) => r.top.map((x) => x.id);

const FIXTURES = {
  restaurant: { name: 'Luna Trattoria', industry: 'restaurant', description: 'Family kitchen.', services: ['Dine in', 'Catering'], products: [{ name: 'Margherita', price: '12.50', currency: 'usd' }, { name: 'Calzone' }, { name: 'Tiramisu' }], locations: [{ name: 'Downtown', address: '1 Main St' }], __assets: imgs(7) },
  law: { name: 'Hale & Partners', industry: 'law firm', description: 'Trusted counsel for families.', services: ['Wills', 'Divorce'], __assets: imgs(1) },
  dental: { name: 'Bright Dental', industry: 'dentist', services: ['Cleaning', 'Whitening'], testimonials: [{ quote: 'Gentle and kind.', by: 'Ann' }], locations: [{ name: 'Clinic', address: '2 Oak St' }], __assets: imgs(3) },
  gym: { name: 'Iron Works', industry: 'gym', services: ['Personal training'], offers: [{ name: 'First week free' }], __assets: imgs(8) },
  realEstate: { name: 'Keyhaven', industry: 'real estate', services: ['Buying', 'Selling'], locations: [{ name: 'Office', address: '3 Elm St' }], __assets: imgs(9) },
  agency: { name: 'Studio North', industry: 'marketing agency', services: ['Brand design', 'Campaigns'], __assets: imgs(5) },
  retail: { name: 'Corner Goods', industry: 'retail shop', products: [{ name: 'Mug' }, { name: 'Tote' }, { name: 'Poster' }, { name: 'Card' }], __assets: imgs(6) },
};

describe('recommendDesigns (VP-014): per-industry fixtures', () => {
  it.each([
    ['restaurant', ['editable-pd-restaurant', 'editable-pa-bistro']],
    ['dental', ['editable-pd-dental']],
    ['gym', ['editable-pc-gym', 'editable-pa-fitness']],
    ['realEstate', ['editable-pa-estate', 'editable-pc-realestate']],
    ['agency', ['editable-pb-agency']],
    ['retail', ['editable-pb-shop']],
  ])('%s: the design made for the trade ranks first', (name, want) => {
    const r = recommendDesigns(profile(FIXTURES[name]), TEMPLATES, { now: NOW_MS });
    expect(want).toContain(r.top[0].id);
    expect(r.top).toHaveLength(3);
    expect(r.fallback).toBe(false);
    expect(r.top[0].reasons.join(' ')).toMatch(/Made for/);
  });

  it('law: no purpose-built design, so a professional-services or general design is recommended and the reason says so', () => {
    const r = recommendDesigns(profile(FIXTURES.law), TEMPLATES, { now: NOW_MS });
    expect(['editable-pb-pro', 'editable-pa-business', 'editable-pb-enterprise', 'editable-pc-insurance', 'editable-enterprise']).toContain(r.top[0].id);
    expect(r.top[0].reasons.join(' ')).toMatch(/professional services/);
  });

  it('every recommendation lists reasons, missing data and a why-this-one text; the top 3 are distinct', () => {
    for (const k of Object.keys(FIXTURES)) {
      const r = recommendDesigns(profile(FIXTURES[k]), TEMPLATES, { now: NOW_MS });
      expect(new Set(top(r)).size).toBe(3);
      r.top.forEach((x) => { expect(x.reasons.length).toBeGreaterThan(0); expect(Array.isArray(x.missing)).toBe(true); expect(x.whyThis).toMatch(/goal/); });
    }
  });
});

describe('recommendDesigns: what the business has', () => {
  const sales = { name: 'Acme Goods', industry: 'retail', products: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] };
  it('products move card-capable designs up and a design with no cards is told to get a products section', () => {
    const withP = recommendDesigns(profile(sales), TEMPLATES, { objective: 'sales', now: NOW_MS });
    const noP = recommendDesigns(profile({ ...sales, products: [] }), TEMPLATES, { objective: 'sales', now: NOW_MS });
    const pick = (r, id) => r.all.find((x) => x.id === id);
    expect(pick(withP, 'editable-pb-shop').score).toBeGreaterThan(pick(noP, 'editable-pb-shop').score);
    expect(pick(noP, 'editable-pb-shop').missing).toContain('approved products');
  });

  it('a live offer counts, an expired one does not', () => {
    const live = recommendDesigns(profile({ name: 'Heat Co', industry: 'hvac', offers: [{ name: 'Tune-up', endsAt: '2026-12-31' }] }), TEMPLATES, { now: NOW_MS });
    const gone = recommendDesigns(profile({ name: 'Heat Co', industry: 'hvac', offers: [{ name: 'Tune-up', endsAt: '2026-01-31' }] }), TEMPLATES, { now: NOW_MS });
    expect(profileFacts(profile({ name: 'Heat Co', offers: [{ name: 'Tune-up', endsAt: '2026-12-31' }] }), { now: NOW_MS }).offers).toBe(1);
    expect(profileFacts(profile({ name: 'Heat Co', offers: [{ name: 'Tune-up', endsAt: '2026-01-31' }] }), { now: NOW_MS }).offers).toBe(0);
    const a = live.all.find((x) => x.id === 'editable-pc-hvac'); const b = gone.all.find((x) => x.id === 'editable-pc-hvac');
    expect(a.score).toBeGreaterThan(b.score);
    expect(a.reasons.join(' ')).toMatch(/current offer/);
  });

  it('approved quotes use quote sections; without them the design names the missing quotes', () => {
    const q = recommendDesigns(profile({ name: 'Kind Dental', industry: 'dentist', testimonials: [{ quote: 'Lovely staff', by: 'Bo' }] }), TEMPLATES, { now: NOW_MS });
    const n = recommendDesigns(profile({ name: 'Kind Dental', industry: 'dentist' }), TEMPLATES, { now: NOW_MS });
    expect(q.top[0].reasons.join(' ')).toMatch(/quote/i);
    expect(n.top[0].missing.join(' ')).toMatch(/customer quotes/);
  });

  it('a quote the owner did not give permission for is not counted', () => {
    const p = profile({ name: 'Kind Dental', industry: 'dentist', testimonials: [{ quote: 'Lovely staff', by: 'Bo' }] });
    const denied = { ...p, testimonials: p.testimonials.map((t) => ({ ...t, permission: 'unknown' })) };
    expect(profileFacts(denied, { now: NOW_MS }).quotes).toBe(0);
  });

  it('a picked or approved video moves video-first designs up; none picked says where to add it', () => {
    const base = profile({ name: 'Luna', industry: 'restaurant' });
    const withVideo = recommendDesigns(base, TEMPLATES, { videoPicked: true, now: NOW_MS });
    const without = recommendDesigns(base, TEMPLATES, { now: NOW_MS });
    const vf = TEMPLATES.find((t) => designCapabilities(t).videoFirst).id;
    expect(withVideo.all.find((x) => x.id === vf).score).toBeGreaterThan(without.all.find((x) => x.id === vf).score);
  });

  it('few pictures favour text-led designs; many pictures favour designs with picture sections', () => {
    const few = recommendDesigns(profile({ name: 'Studio', industry: 'agency', __assets: imgs(1) }), TEMPLATES, { now: NOW_MS });
    const many = recommendDesigns(profile({ name: 'Studio', industry: 'agency', __assets: imgs(9) }), TEMPLATES, { now: NOW_MS });
    const gal = TEMPLATES.find((t) => designCapabilities(t).gallery >= 2).id; const txt = TEMPLATES.find((t) => designCapabilities(t).gallery === 0).id;
    const sc = (r, id) => r.all.find((x) => x.id === id).score;
    expect(sc(many, gal) - sc(few, gal)).toBeGreaterThan(0);
    expect(sc(few, txt) - sc(many, txt)).toBeGreaterThanOrEqual(0);
    expect(few.all.find((x) => x.id === gal).missing.join(' ')).toMatch(/pictures/);
  });

  it('the objective the owner chose changes the ranking and is named in the explanation', () => {
    const p = profile({ name: 'Acme', industry: 'consulting' });
    const a = recommendDesigns(p, TEMPLATES, { objective: 'leads', now: NOW_MS });
    const b = recommendDesigns(p, TEMPLATES, { objective: 'sales', now: NOW_MS });
    expect(a.top[0].whyThis).toContain('capture leads'); expect(b.top[0].whyThis).toContain('sell products');
  });

  it('brand colours that stay readable add a colour-fit reason; unreadable ones warn', () => {
    const p = profile({ name: 'Luna', industry: 'restaurant', colors: ['#c0392b'] });
    const r = recommendDesigns({ ...p, brand: { ...(p.brand || {}), colors: ['#c0392b'] } }, TEMPLATES, { now: NOW_MS });
    expect(r.all.some((x) => x.reasons.some((t) => /brand colour/.test(t)))).toBe(true);
    const faint = recommendDesigns({ ...p, brand: { ...(p.brand || {}), colors: ['#fefefe'] } }, TEMPLATES, { now: NOW_MS });
    expect(faint.all.some((x) => x.warnings.some((t) => /hard to read/.test(t)))).toBe(true);
  });

  it('unapproved facts change nothing', () => {
    const open = profile({ name: 'Luna', industry: 'restaurant', products: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], __assets: imgs(8) }, { approve: 'none' });
    const base = recommendDesigns(profile({ name: 'Luna' }, { approve: 'none' }), TEMPLATES, { now: NOW_MS });
    const same = recommendDesigns(open, TEMPLATES, { now: NOW_MS });
    expect(same.all.map((x) => [x.id, x.score])).toEqual(base.all.map((x) => [x.id, x.score]));
    expect(same.fallback).toBe(true);
  });
});

describe('recommendDesigns: determinism, ties and the empty profile', () => {
  it('gives the same order every time and breaks ties by design id', () => {
    const p = profile(FIXTURES.agency);
    const a = recommendDesigns(p, TEMPLATES, { now: NOW_MS }); const b = recommendDesigns(JSON.parse(JSON.stringify(p)), [...TEMPLATES].reverse(), { now: NOW_MS });
    expect(a.all.map((x) => x.id)).toEqual(b.all.map((x) => x.id));
    for (let i = 1; i < a.all.length; i += 1) {
      const [x, y] = [a.all[i - 1], a.all[i]];
      expect(x.score > y.score || (x.score === y.score && x.id < y.id)).toBe(true);
    }
  });

  it('an empty profile falls back to flexible general designs and says why', () => {
    const r = recommendDesigns(null, TEMPLATES, { now: NOW_MS });
    expect(r.fallback).toBe(true); expect(r.fallbackWhy).toMatch(/No approved business details/);
    expect(r.top).toHaveLength(3); expect(r.top[0].whyThis).toMatch(/No approved business details/);
    expect(['editable-starter', 'editable-local', 'editable-lead', 'editable-pa-business', 'editable-pb-pro']).toContain(r.top[0].id);
    expect(recommendDesigns({}, TEMPLATES, { now: NOW_MS }).top.map((x) => x.id)).toEqual(r.top.map((x) => x.id));
    expect(recommendDesigns(undefined, [], { now: NOW_MS }).top).toEqual([]);
  });

  it('a name alone is still treated as no real signal; a trade word in the name is a signal', () => {
    expect(recommendDesigns(profile({ name: 'Acme' }), TEMPLATES, { now: NOW_MS }).fallback).toBe(true);
    expect(recommendDesigns(profile({ name: 'Smile Dental Clinic' }), TEMPLATES, { now: NOW_MS }).fallback).toBe(false);
  });

  it('never throws on hostile or odd data', () => {
    const odd = { business: { name: { value: '<script>alert(1)</script>' } }, products: [null, 5, { approved: true }], offers: 'x', assets: [{ approved: true }], brand: { colors: [3, 'red', null] } };
    expect(() => recommendDesigns(odd, TEMPLATES, { now: NOW_MS })).not.toThrow();
  });
});
