import { describe, expect, it } from 'vitest';
import { applyAuditSeedToPuck, auditPageSeed } from '../auditPage.ts';
import { sanitizePayload, type HandoffPayload } from '../handoff.ts';

const payload = (over: Record<string, unknown> = {}): HandoffPayload => sanitizePayload({
  business: { name: 'Acme Plumbing', website: 'https://acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber', email: '' },
  facts: [], brand: { colors: ['#0057b8'], logoUrl: '' }, services: [], offers: [],
  ctas: [{ text: 'Book a visit', url: 'https://acme.example/book', intent: 'booking' }],
  findings: [
    { id: 'f1', title: 'No service videos', action: 'Add a short video for each service', impact: 'high', effort: 'medium', priority: 'high', service: 'Service explainer videos',
      evidence: [{ text: 'No video found on 6 pages read', source: 'https://acme.example/services', collectedAt: '2026-06-01T12:00:00.000Z' }] },
    { id: 'f2', title: 'Slow phone load', action: 'Compress the hero image', impact: 'medium', effort: 'low', priority: 'medium', service: 'Mobile site tune-up', evidence: [] },
  ],
  proposal: { saved: false, packages: [] }, reportId: 'a'.repeat(32), createdAt: '2026-06-01T12:00:00.000Z', ...over,
}) as HandoffPayload;

const design = () => ({ content: [{ type: 'NavBar', props: { brand: 'x' } }, { type: 'Hero', props: { eyebrow: 'e', headline: 'h', subhead: 's', bullets: [], buttons: [] } }, { type: 'Footer', props: {} }], root: { props: {} } });

describe('auditPageSeed', () => {
  it('labels what the audit read (with where and when) apart from what it recommends', () => {
    const s = auditPageSeed(payload())!;
    const found = s.sections.find((x) => x.eyebrow === 'Found on your website')!;
    expect(found.text).toContain('No video found on 6 pages read (seen on acme.example, 2026-06-01)');
    expect(s.sections.find((x) => x.eyebrow === 'Recommendations')!.text).toContain('Add a short video for each service');
    expect(s.sections.find((x) => x.eyebrow === 'Recommended services')!.text).toContain('Service explainer videos');
  });

  it('uses the site\'s own call to action and brand colour, and no invented booking link', () => {
    expect(auditPageSeed(payload())).toMatchObject({ button: { label: 'Book a visit', url: 'https://acme.example/book' }, accent: '#0057b8' });
    expect(auditPageSeed(payload({ ctas: [] }))!.button).toBeNull();
  });

  it('shows package prices only when the person saved a proposal, and says what is not priced', () => {
    expect(auditPageSeed(payload())!.sections.some((x) => x.eyebrow === 'Package options')).toBe(false);
    const withPrices = auditPageSeed(payload({ proposal: { saved: true, packages: [{ name: 'Better', items: ['Video', 'Landing page'], unpriced: 1, oneTime: 1200, monthly: 300 }] } }))!;
    const text = withPrices.sections.find((x) => x.eyebrow === 'Package options')!.text;
    expect(text).toContain('$1200 one-time and $300 a month');
    expect(text).toContain('1 item not priced yet');
  });

  it('strips template tokens, highlight brackets and control characters from website-derived text', () => {
    const s = auditPageSeed(payload({ business: { name: 'Evil {{firstname}} [[Co]]\u0007', website: 'https://acme.example/', place: '' } }))!;
    expect(/\{\{|\[\[/.test(s.headline)).toBe(false);
    expect(s.headline.includes(String.fromCharCode(7))).toBe(false);
  });

  it('returns nothing without a business name', () => {
    expect(auditPageSeed({ ...payload(), business: { ...payload().business, name: '' } })).toBeNull();
  });
});

describe('applyAuditSeedToPuck', () => {
  it('fills the hero and adds one text block per section right after it, without touching the template', () => {
    const d = design(); const before = JSON.stringify(d);
    const seed = auditPageSeed(payload())!;
    const r = applyAuditSeedToPuck(d, seed);
    expect(JSON.stringify(d)).toBe(before);
    expect(r.data.content![1].props!.headline).toBe(seed.headline);
    expect((r.data.content![1].props!.buttons as unknown[])).toHaveLength(1);
    expect(r.data.content!.slice(2, 2 + seed.sections.length).every((b) => b.type === 'TextBlock')).toBe(true);
    expect(r.data.content![r.data.content!.length - 1].type).toBe('Footer');
    expect(JSON.parse(JSON.stringify(r.data))).toEqual(r.data);   // plain data only (the editor's own sanitiser is checked in the other repo's test, where it loads)
  });

  it('leaves a design with no headline block alone', () => {
    const d = { content: [{ type: 'Footer', props: {} }] };
    expect(applyAuditSeedToPuck(d, auditPageSeed(payload())!)).toEqual({ data: d, applied: [] });
  });
});
