import { describe, expect, it } from 'vitest';
import { normalizeDiscovery, approveProfile, removeItem } from '../enhance/businessProfile.js';
import { previewCreation, factCounts, summaryLine } from '../enhance/creationSummary.js';
import { getAt, componentsOf } from '../enhance/profilePatch.js';
import { TEMPLATES } from './helpers/ohbShape.js';
import { defaultConfig } from '../templates.js';

const NOW = '2026-12-01T10:00:00.000Z';
const raw = {
  business_profile: {
    name: 'Approved Co', tagline: 'We heat homes', description: 'Heating and cooling.', industry: 'hvac',
    services: [{ name: 'Furnace repair' }, { name: 'SECRETSERVICE' }], products: [{ name: 'Thermostat' }, { name: 'SECRETPRODUCT' }],
    offers: [{ name: 'Tune-up special', endsAt: '2099-01-01' }, { name: 'SECRETOFFER' }],
    testimonials: [{ quote: 'Fast and tidy', by: 'Ann' }, { quote: 'SECRETQUOTE', by: 'Bo' }], locations: [{ name: 'Main', address: '1 Main St', city: 'Austin' }],
  },
  discoveredAssets: [],
};
function site() {
  let p = normalizeDiscovery(raw, { websiteUrl: 'https://approved.example', now: NOW });
  const by = (c, m) => p[c].find((i) => JSON.stringify(i).includes(m)).id;
  p = approveProfile(p, ['business.name', 'business.tagline', 'business.description', by('services', 'Furnace'), by('products', 'Thermostat'), by('offers', 'Tune-up'), by('testimonials', 'Fast'), by('locations', 'Main')]);
  p = { ...p, testimonials: p.testimonials.map((t) => (JSON.stringify(t).includes('Fast') ? { ...t, permission: 'granted' } : t)) };
  return p;
}

describe('previewCreation (VP-013): what will be filled and what stays', () => {
  const p = site();
  it('lists what is filled with where each came from, and never mentions an unapproved item', () => {
    const s = previewCreation(p, 'editable-pc-hvac', { now: Date.parse(NOW) });
    expect(s.filled.length).toBeGreaterThan(0);
    s.filled.forEach((f) => { expect(f.label).toBeTruthy(); expect(f.from).toBeTruthy(); });
    expect(JSON.stringify({ ...s, config: null, template: null })).not.toMatch(/SECRETSERVICE|SECRETPRODUCT|SECRETOFFER|SECRETQUOTE/);   // the owner's private copy (config.businessProfile) keeps everything; the page and the summary use approved items only
    expect(JSON.stringify(s.config.editor)).not.toMatch(/SECRETSERVICE|SECRETPRODUCT|SECRETOFFER|SECRETQUOTE/);
    expect(s.filled.some((f) => /services: Furnace repair/.test(f.from) || /products: Thermostat/.test(f.from))).toBe(true);
  });
  it('counts what was approved and what stays unused', () => {
    const c = factCounts(p);
    expect(c.approved.services).toBe(1); expect(c.notUsed.services).toBe(1);
    expect(c.approved.products).toBe(1); expect(c.notUsed.products).toBe(1);
    expect(c.approved.offers).toBe(1); expect(c.notUsed.offers).toBe(1);
    expect(c.approved.testimonials).toBe(1); expect(c.notUsed.testimonials).toBe(1);
    const s = previewCreation(p, 'editable-pc-hvac', { now: Date.parse(NOW) });
    expect(s.notUsed.services).toBe(1);
  });
  it('the config it returns is the page that gets created: the filled paths hold the approved words', () => {
    const s = previewCreation(p, 'editable-pc-hvac', { now: Date.parse(NOW) });
    const hero = componentsOf(s.config.editor).find((c) => c.type === 'Hero');
    expect(hero.props.headline).toBe('We heat homes');
    expect(s.config.businessProfile).toBeTruthy();
  });
  it('sections that keep the design text are listed, proof sections flagged as sample', () => {
    const s = previewCreation(p, 'editable-pa-bistro', { now: Date.parse(NOW) });
    expect(s.placeholders.length).toBeGreaterThan(0);
    expect(s.placeholders.some((x) => x.sample)).toBe(true);
    s.placeholders.forEach((x) => { expect(['NavBar', 'Footer']).not.toContain(x.type); });
    expect(summaryLine(s)).toMatch(/filled from your approved details/);
  });
  it('a rejected item is gone; an empty profile fills nothing and everything stays as the design', () => {
    const q = removeItem(p, 'offers', p.offers.find((o) => /Tune-up/.test(o.name)).id);
    const pv = previewCreation(q, 'editable-pc-hvac', { now: Date.parse(NOW) });
    expect(JSON.stringify({ ...pv, config: pv.config.editor, template: null })).not.toMatch(/Tune-up/);
    const e = previewCreation({}, 'editable-pc-hvac', { now: Date.parse(NOW) });
    expect(e.filled).toEqual([]); expect(e.anyApproved).toBe(false);
    expect(e.config.editor).toEqual(defaultConfig('editable-pc-hvac', {}).editor);
  });
  it('every design can be previewed without throwing, and unknown designs return null', () => {
    for (const t of TEMPLATES) expect(() => previewCreation(p, t, { now: Date.parse(NOW) })).not.toThrow();
    expect(previewCreation(p, 'nope')).toBeNull();
  });
});
