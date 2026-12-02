import { describe, it, expect } from 'vitest';
import { OFFERS, BUNDLE, ALL_OFFER_SLUGS, getOffer } from '../../data/funnelOffers.js';
import { NAV_GROUPS } from '../../lib/studioRoutes.js';
import { renderOfferHtml } from '../OfferPage.js';

describe('funnel offers', () => {
  it('price rises at every step', () => {
    const prices = OFFERS.map((o) => o.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(new Set(prices).size).toBe(prices.length);
  });

  it('every menu group named by an offer exists in the side menu, and tools match its items', () => {
    const groups = Object.fromEntries(NAV_GROUPS.map((g) => [g.title, g.items.map((i) => i.label)]));
    for (const o of OFFERS) {
      for (const g of o.menuGroups) expect(groups[g], `${o.slug}: ${g}`).toBeTruthy();
      const expected = o.menuGroups.flatMap((g) => groups[g]);
      for (const t of o.tools) expect(expected, `${o.slug}: ${t}`).toContain(t);
    }
  });

  it('bundle is cheaper than buying each product', () => {
    expect(BUNDLE.price).toBeLessThan(OFFERS.reduce((s, o) => s + o.price, 0));
    for (const s of BUNDLE.includes) expect(getOffer(s)).toBeTruthy();
  });

  it('every page renders with a buy button, and an unknown slug does not throw', () => {
    for (const slug of ALL_OFFER_SLUGS) expect(renderOfferHtml(slug)).toContain('data-buy=');
    expect(renderOfferHtml('nope')).toContain('Offer not found');
  });
});
