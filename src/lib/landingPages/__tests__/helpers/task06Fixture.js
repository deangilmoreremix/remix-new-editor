// Shared fixture for the Task 06 unit tests (VP-016/017/018): a reviewed business profile built through the real normalizeDiscovery / approveProfile.
import { normalizeDiscovery, approveProfile, editItem, setTestimonialPermission } from '../../enhance/businessProfile.js';

export const NOW = '2026-12-01T10:00:00.000Z';
export const IMG = 'https://img.t6.test/';

export const RAW = {
  discoveredAssets: [],
  business_profile: {
    name: 'Luna Trattoria', tagline: 'Fresh pasta daily', industry: 'restaurant', city: 'Austin',
    description: 'A family kitchen in the old town. We make pasta by hand every morning. Book a table for dinner.',
    products: [
      { name: 'Margherita', description: 'Wood-fired classic. Tomato, mozzarella and basil.', price: 'USD 12.50', image: `${IMG}marg.jpg`, buyUrl: 'https://luna.test/buy/margherita' },
      { name: 'Tiramisu', description: 'House dessert.' },
      { name: 'Olive oil', price: 'USD 9', image: `${IMG}oil.jpg` },
      { name: 'SECRETPRODUCT', description: 'never approved', price: 'USD 1' },
    ],
    services: [
      { name: 'Dine in', description: 'Lunch and dinner in the old town.', bookingUrl: 'https://luna.test/book' },
      { name: 'Catering', description: 'Trays for parties.' },
      { name: 'Pizza delivery' },
      { name: 'SECRETSERVICE' },
    ],
    testimonials: [{ quote: 'The pasta was the best I ever had, truly lovely evening!', by: 'Ann' }],
    locations: [{ name: 'Downtown', address: '1 Main St, Austin, TX 78701', city: 'Austin' }],
  },
};

/** A reviewed profile: everything except the SECRET* items approved, pictures cleared as owned. */
export function reviewed(raw = RAW, { approveNames = null, rights = 'owned', extra = (p) => p, website = 'https://luna.test' } = {}) {
  let p = normalizeDiscovery(raw, { websiteUrl: website, now: NOW });
  const ids = ['business.name', 'business.tagline', 'business.description', 'business.industry'];
  ['products', 'services', 'locations'].forEach((c) => p[c].forEach((i) => { if (!/SECRET/.test(i.name) && (!approveNames || approveNames.includes(i.name))) ids.push(i.id); }));
  ids.push(...p.assets.map((a) => a.id));
  p = approveProfile(p, ids);
  p = { ...p, assets: p.assets.map((a) => ({ ...a, rights })) };
  return extra(p);
}

/** Owner approval of one item's link (the new Task 06 flag). */
export const approveLink = (p, coll, name) => editItem(p, coll, p[coll].find((i) => i.name === name).id, { linkApproved: true });
export const idOf = (p, coll, name) => p[coll].find((i) => i.name === name)?.id;
export { normalizeDiscovery, approveProfile, editItem, setTestimonialPermission };
