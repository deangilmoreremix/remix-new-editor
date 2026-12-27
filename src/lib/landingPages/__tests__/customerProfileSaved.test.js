import { describe, it, expect } from 'vitest';
import { normalizeCustomer, mergeCustomer, customerTokens, profileForPage, applyConfirmedFacts } from '../customerProfile.js';

const CLIENT = { id: 'c1', name: 'Dana Whitfield', businessName: 'Riverside Plumbing', industry: 'Plumbing', location: 'Austin, TX', phone: '(512) 555-0142', website: 'riversideplumbing.com', offer: 'Free quote', callToAction: 'Book now', ctaHeadline: 'Fast fixes', email: 'dana@riversideplumbing.com', brandDescription: 'Family plumbers since 1999' };

describe('saved Personalization profile -> landing page suggestions (item 23)', () => {
  const S = 'https://riversideplumbing.com/p';
  const saved = {
    savedAt: '2026-12-01T00:00:00Z',
    profile: {
      products: [{ name: 'Water heater', price: '$899', image_url: 'https://riversideplumbing.com/wh.jpg', source_url: S }, { name: 'No source', source_url: 'javascript:x' }],
      offers: [{ text: '10% off', valid_until: '2999-01-01', source_url: S }, { text: 'Old deal', valid_until: '2020-01-01', source_url: S }],
      ctas: [{ text: 'Book online', url: 'https://riversideplumbing.com/book', intent: 'booking', source_url: S }, { text: 'Bad', url: 'http://insecure.example', intent: 'other', source_url: S }],
      testimonials: [{ text: 'Great!', author: 'Sam', source_url: S }],
      brand: { slogan: 'Fixed right', headline: '' },
    },
  };
  it('keeps only sourced, https, unexpired facts', () => {
    const c = normalizeCustomer({ ...CLIENT, savedProfile: saved }, 'client');
    expect(c.profile.products.map((p) => p.name)).toEqual(['Water heater']);
    expect(c.profile.offers.map((o) => o.text)).toEqual(['10% off']);
    expect(c.profile.ctas.map((x) => x.text)).toEqual(['Book online']);
  });
  it('carries a quote only with its author and source (too short or unattributed quotes are dropped)', () => {
    const c = normalizeCustomer({ ...CLIENT, savedProfile: { profile: { testimonials: [
      { text: 'Great!', author: 'Sam', source_url: S },
      { text: 'Fixed our boiler in an hour', author: 'Sam', source_url: S },
      { text: 'Fixed our boiler in an hour too', source_url: S },
      { text: 'Fixed our boiler in an hour three', author: 'Pat', source_url: 'javascript:x' },
    ] } } }, 'client');
    expect(c.profile.testimonials).toEqual([{ text: 'Fixed our boiler in an hour', author: 'Sam', source: S }]);
  });
  it('carries hours only from a source page, merged into ranges', () => {
    const day = (d, o, cl, u = S) => ({ day: d, open: o, close: cl, source_url: u });
    const c = normalizeCustomer({ ...CLIENT, savedProfile: { profile: { opening_hours: [day('monday', '9:00', '17:00'), day('tuesday', '9:00', '17:00'), day('saturday', '10:00', '14:00'), day('sunday', '9:00', '12:00', 'http://bad.example')] } } }, 'client');
    expect(c.profile.hours).toEqual({ lines: ['Mon–Tue 9:00–17:00', 'Sat 10:00–14:00'], source: S });
    expect(profileForPage(c).testimonials).toEqual([]);
  });
  it('applyConfirmedFacts writes only what was confirmed, with author and source', () => {
    const editor = { content: [{ type: 'QuoteCard', props: { quotes: [{ text: 'Add a quote you have permission to use.', name: 'Name' }] } }, { type: 'Footer', props: { text: 'Riverside · 555 0100' } }] };
    const none = applyConfirmedFacts(editor, {});
    expect(none.applied).toEqual([]);
    expect(none.data).toEqual(editor);
    const r = applyConfirmedFacts(editor, { testimonials: [{ text: 'Fixed our boiler in an hour', author: 'Sam', source: S }, { text: 'No author', author: '', source: S }], hours: { lines: ['Mon–Fri 9:00–17:00'], source: S } });
    expect(r.data.content[0].props.quotes).toEqual([{ text: 'Fixed our boiler in an hour', name: 'Sam', role: 'From riversideplumbing.com' }]);
    expect(r.data.content[1].props.text).toBe('Riverside · 555 0100 · Hours: Mon–Fri 9:00–17:00');
    expect(r.applied).toEqual(['testimonials', 'opening hours']);
    expect(editor.content[0].props.quotes[0].name).toBe('Name'); // input not mutated
  });
  it('applyConfirmedFacts leaves a page without a quote card alone and never adds hours twice', () => {
    const r = applyConfirmedFacts({ content: [{ type: 'Footer', props: { text: 'X · Hours: Mon 9–5' } }] }, { testimonials: [{ text: 'Fixed our boiler in an hour', author: 'Sam', source: S }], hours: { lines: ['Mon 9:00–17:00'], source: S } });
    expect(r.applied).toEqual([]);
  });
  it('offers suggestions only; it does not change the sender call to action or page tokens', () => {
    const c = normalizeCustomer({ ...CLIENT, savedProfile: saved }, 'client');
    const sug = profileForPage(c);
    expect(sug.businessLinks[0].url).toBe('https://riversideplumbing.com/book');
    expect(sug.headlines).toEqual(['Fixed right']);
    expect(sug.images[0]).toMatchObject({ label: 'Water heater', source: S });
    expect(c.business.cta).toBe('Book now');
    expect(customerTokens(c)).not.toHaveProperty('profile');
  });
  it('a client with no saved profile, or an empty one, has profile null', () => {
    expect(normalizeCustomer(CLIENT, 'client').profile).toBeNull();
    expect(normalizeCustomer({ ...CLIENT, savedProfile: { profile: {} } }, 'client').profile).toBeNull();
    expect(profileForPage(normalizeCustomer(CLIENT, 'client'))).toBeNull();
  });
  it('survives merging with another record of the same customer', () => {
    const a = normalizeCustomer(CLIENT, 'client');
    const b = normalizeCustomer({ ...CLIENT, savedProfile: saved }, 'client');
    expect(mergeCustomer(a, b).profile.products).toHaveLength(1);
  });
});