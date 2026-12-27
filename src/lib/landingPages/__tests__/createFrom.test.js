import { describe, it, expect } from 'vitest';
import { TEMPLATES } from '../templates.js';
import { sanitizePuck } from '../enhance/sanitizePuck.js';
import { SOURCES, isSource, listSourceItems, restrictProfile, prospectsFromDraftText, profileForProspect, suggestedObjective } from '../enhance/createFrom.js';
import { approveProfile, publishable } from '../enhance/businessProfile.js';
import { buildProposals, applyProposals, defaultSelection, componentsOf } from '../enhance/profilePatch.js';

const full = {
  website: 'https://joes.example', revision: 4,
  business: { name: { value: 'Joe’s Plumbing' }, tagline: { value: 'Fast fixes' }, description: { value: 'Long text' }, industry: { value: 'plumber' }, phone: { value: '555' }, email: { value: 'a@b.co' } },
  brand: { colors: ['#112233'], fonts: ['Inter'], logoId: 'logo1' },
  assets: [{ id: 'logo1', url: 'https://joes.example/l.png', category: 'logo', isSiteLogo: true, approved: true, rights: 'owned' }, { id: 'p1', url: 'https://joes.example/pipe.jpg', category: 'product', approved: true, rights: 'owned' }, { id: 'p2', url: 'https://joes.example/other.jpg', category: 'service', approved: true, rights: 'owned' }],
  products: [{ id: 'prod-1', name: 'Pipe kit', description: 'All you need', price: 20, currency: 'USD', image: 'https://joes.example/pipe.jpg', approved: true }, { id: 'prod-2', name: 'Valve', approved: true }],
  services: [{ id: 'svc-1', name: 'Drain cleaning', description: 'Fast', approved: true }],
  offers: [{ id: 'o-1', name: 'Spring special', terms: '10% off', endsAt: '2099-01-01', approved: true }, { id: 'o-2', name: 'Old', endsAt: '2001-01-01', approved: true }],
  testimonials: [{ id: 'q', quote: 'Great', approved: true, permission: 'granted' }], faqs: [{ id: 'f', q: 'a', a: 'b', approved: true }], locations: [],
};

describe('create-from sources', () => {
  it('lists the seven entry points', () => { expect(SOURCES.map((s) => s.id)).toEqual(['website', 'saved', 'brand-kit', 'product', 'service', 'offer', 'prospect']); expect(isSource('product')).toBe(true); expect(isSource('x')).toBe(false); });
  it('lists items; ended offers are not offered', () => {
    expect(listSourceItems('product', full).map((i) => i.id)).toEqual(['prod-1', 'prod-2']);
    expect(listSourceItems('offer', full).map((i) => i.id)).toEqual(['o-1']);
    expect(listSourceItems('brand-kit', full)).toHaveLength(1);
    expect(listSourceItems('service', null)).toEqual([]);
  });
  it('a product profile holds only that product, its picture and the logo, and nothing is approved', () => {
    const p = restrictProfile('product', full, 'prod-1');
    expect(p.products.map((x) => x.id)).toEqual(['prod-1']);
    expect(p.services).toEqual([]); expect(p.offers).toEqual([]); expect(p.testimonials).toEqual([]); expect(p.faqs).toEqual([]);
    expect(p.assets.map((a) => a.id).sort()).toEqual(['logo1', 'p1']);
    expect(p.assets.every((a) => a.approved === false)).toBe(true);
    expect(p.products[0].approved).toBe(false);
    expect(p.business.description).toBeNull(); expect(p.business.phone).toBeNull();
    expect(publishable(p).products).toEqual([]);
  });
  it('a service or offer keeps contact details for the owner to tick; brand kit keeps no items', () => {
    expect(restrictProfile('service', full, 'svc-1').business.phone.value).toBe('555');
    const kit = restrictProfile('brand-kit', full);
    expect([kit.products, kit.services, kit.offers].every((l) => l.length === 0)).toBe(true);
    expect(kit.business.tagline.value).toBe('Fast fixes'); expect(kit.brand.colors).toEqual(['#112233']);
  });
  it('refuses unknown items and ended offers; does not mutate the input', () => {
    const before = JSON.stringify(full);
    expect(restrictProfile('product', full, 'nope')).toBeNull();
    expect(restrictProfile('offer', full, 'o-2')).toBeNull();
    expect(restrictProfile('website', full)).toBeNull();
    expect(JSON.stringify(full)).toBe(before);
  });
  it('flows through approval into a valid, editable Puck page with existing component ids and no unapproved data', () => {
    const t = TEMPLATES.find((x) => x.id === 'editable-pc-plumbing');
    const review = restrictProfile('service', full, 'svc-1');
    const approved = { ...approveProfile(review, ['svc-1', 'logo1', 'business.name']) };
    const view = { ...approved, business: { ...approved.business, phone: null, email: null }, ...publishable(approved) };
    const { proposals } = buildProposals(view, t.editorData);
    const out = applyProposals(t.editorData, proposals, defaultSelection(proposals)).data;
    const ids = new Set(componentsOf(t.editorData).map((c) => c.props.id));
    componentsOf(out).forEach((c) => expect(ids.has(c.props.id)).toBe(true));
    expect(sanitizePuck(out)).toBeTruthy();
    const text = JSON.stringify(out);
    expect(text).not.toMatch(/Pipe kit|Spring special|Great/);
  });
  it('suggests goals', () => { expect(suggestedObjective('product')).toBe('sales'); expect(suggestedObjective('zzz')).toBe('leads'); });
});

describe('prospects', () => {
  const draft = JSON.stringify({ contacts: [{ id: 'c1abc', firstName: 'Ann', lastName: 'Lee', email: 'ann@x.co', company: 'Lee Electric', website: 'lee-electric.example' }, { id: 'bad id', company: 'x' }, { id: 'c2', company: '' }] });
  it('reads prospects without emails and drops bad ids', () => {
    const p = prospectsFromDraftText(draft);
    expect(p).toEqual([{ id: 'c1abc', name: 'Ann Lee', company: 'Lee Electric', website: 'https://lee-electric.example' }]);
    expect(JSON.stringify(p)).not.toMatch(/ann@x/);
    expect(prospectsFromDraftText('not json')).toEqual([]);
    expect(prospectsFromDraftText(null)).toEqual([]);
  });
  it('uses a saved profile only when the website matches', () => {
    const saved = [{ host: 'joes.example', website: 'https://joes.example', clientName: 'Joe', profile: full }];
    expect(profileForProspect({ company: 'Joe', website: 'https://www.joes.example/x' }, saved).source).toBe('saved');
    const other = profileForProspect({ company: 'Lee Electric', website: 'https://lee-electric.example' }, saved);
    expect(other.source).toBe('typed');
    expect(JSON.stringify(other.profile)).not.toMatch(/Joe|Pipe kit|555/);
    expect(other.profile.business.name.value).toBe('Lee Electric');
    expect(other.profile.approvedFields).toEqual([]);
  });
  it('says so when there is nothing to start from', () => { expect(profileForProspect({}, []).profile).toBeNull(); });
});
