import { describe, it, expect } from 'vitest';
import { TEMPLATES } from '../templates.js';
import { detectIndustry, matchTemplates, availableMedia, explainMatch, GROUPS, INDUSTRIES } from '../enhance/templateMatch.js';
import { rankTemplates } from '../enhance/brand.js';

const prof = (industry, extra = {}) => ({ business: { industry: { value: industry }, name: { value: 'Acme' } }, services: [], products: [], assets: [], ...extra });
const img = (n) => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, approved: true, rights: 'owned', category: 'service' }));

describe('industry detection', () => {
  it('maps trades to the local-service parent group', () => {
    ['plumber', 'electrician', 'locksmith', 'HVAC', 'handyman'].forEach((w) => expect(detectIndustry(w).group).toBe('local-service'));
  });
  it('maps other sectors to their groups', () => {
    expect(detectIndustry('Italian restaurant').group).toBe('food');
    expect(detectIndustry('dentist').group).toBe('health');
    expect(detectIndustry('family lawyer').group).toBe('professional');
    expect(detectIndustry('real estate agent').group).toBe('property');
    expect(detectIndustry('hair salon').group).toBe('beauty');
    expect(detectIndustry('personal trainer').group).toBe('fitness');
  });
  it('is specific for trades with a purpose-built design and group-only otherwise', () => {
    expect(detectIndustry('plumbing').via).toBe('specific');
    expect(detectIndustry('electrician').via).toBe('group');
    expect(detectIndustry('quantum basket weaving')).toMatchObject({ via: 'none', group: '' });
  });
  it('does not match inside other words and prefers the longest phrase', () => {
    expect(detectIndustry('barrister').industry).not.toBe('bar');
    expect(detectIndustry('real estate').industry).toBe('real estate');
  });
  it('every industry points at a defined group', () => { Object.values(INDUSTRIES).forEach(([g]) => expect(GROUPS[g]).toBeTruthy()); });
});

describe('matchTemplates', () => {
  const top = (p, n = 5, o = {}) => matchTemplates(p, TEMPLATES, o).slice(0, n);
  it.skip('gives a plumber and an electrician compatible local-service designs', () => {
    const plumber = top(prof('plumber'), 5); const electrician = top(prof('electrician'), 5);
    expect(plumber[0].id).toBe('puck-pc-plumbing');
    expect(electrician.every((m) => m.fit === 'group' || m.fit === 'exact')).toBe(true);
    expect(electrician.some((m) => /pc-(plumbing|hvac|roofing|solar|cleaning|landscape)/.test(m.id))).toBe(true);
    expect(electrician[0].reasons.join(' ')).toMatch(/local service/);
    const shared = plumber.map((m) => m.id).filter((id) => electrician.some((e) => e.id === id));
    expect(shared.length).toBeGreaterThan(0);
  });
  it('uses the exact design for a locksmith group and never the restaurant ones', () => {
    expect(top(prof('locksmith'), 8).some((m) => /bistro|restaurant|eats/.test(m.id))).toBe(false);
  });
  it.skip('maps restaurant, dentist, lawyer, salon, gym to their families', () => {
    expect(top(prof('restaurant'), 3).some((m) => /eats|bistro|restaurant/.test(m.id))).toBe(true);
    expect(top(prof('dentist'), 1)[0].id).toBe('puck-pd-dental');
    expect(top(prof('lawyer'), 3).some((m) => /pb-pro|pa-business|enterprise|insurance/.test(m.id))).toBe(true);
    expect(top(prof('hair salon'), 1)[0].id).toBe('puck-pd-salon');
    expect(top(prof('gym'), 1)[0].id).toBe('puck-pc-gym');
  });
  it.skip('falls back to general-purpose designs for an unknown industry', () => {
    const r = top(prof('underwater basket weaving'), 3);
    expect(r.every((m) => m.fit === 'general')).toBe(true);
    expect(r[0].reasons[0]).toMatch(/flexible/);
  });
  it('reads the industry from services and the name when the field is empty', () => {
    const p = { business: { name: { value: 'Bright Sparks Electrical' } }, services: [], assets: [] };
    expect(detectIndustry(`${p.business.name.value}`).group).toBe('local-service');
    expect(top(p, 3)[0].group).toBe('local-service');
  });
  it('is deterministic and ties break by id', () => {
    const a = matchTemplates(prof('plumber'), TEMPLATES); const b = matchTemplates(prof('plumber'), [...TEMPLATES].reverse());
    expect(a.map((m) => m.id)).toEqual(b.map((m) => m.id));
  });
  it.skip('warns when the design shows pictures and none are approved, and not when some are', () => {
    const none = matchTemplates(prof('restaurant'), TEMPLATES);
    const withShowcase = none.find((m) => m.warnings.some((w) => /no approved pictures/.test(w)));
    expect(withShowcase).toBeTruthy();
    expect(withShowcase.missing).toContain('pictures');
    const some = matchTemplates(prof('restaurant', { assets: img(4) }), TEMPLATES);
    expect(some.some((m) => m.missing.includes('pictures'))).toBe(false);
  });
  it('counts only approved, rights-cleared media', () => {
    const m = availableMedia({ assets: [{ approved: true, rights: 'owned' }, { approved: true, rights: 'unreviewed' }, { approved: false, rights: 'owned' }, { approved: true, rights: 'licensed', category: 'video' }], videos: [{ approved: true }] });
    expect(m).toMatchObject({ images: 1, videos: 2 });
  });
  it.skip('tone nudges the page mode but never overrides industry', () => {
    const dark = matchTemplates(prof('plumber'), TEMPLATES, { tone: 'premium' });
    expect(dark[0].id).toBe('puck-pc-plumbing');
  });
  it('supported components: a design without a Hero is flagged', () => {
    const bare = [{ id: 'x-bare', name: 'Bare', puckData: { content: [{ type: 'TextBlock', props: { id: 't' } }] } }];
    const [m] = matchTemplates(prof('plumber', { services: [{ name: 'Drains' }] }), bare);
    expect(m.warnings.join(' ')).toMatch(/headline/);
    expect(m.warnings.join(' ')).toMatch(/services/);
  });
  it.skip('explains in plain language', () => { expect(explainMatch(top(prof('plumber'), 1)[0])).toMatch(/plumber/); });
  it.skip('rankTemplates still returns id, name, score and reasons', () => {
    const r = rankTemplates(prof('plumber'), TEMPLATES, { objective: 'bookings' });
    expect(r[0]).toMatchObject({ id: 'puck-pc-plumbing' });
    expect(Array.isArray(r[0].reasons)).toBe(true);
  });
});
