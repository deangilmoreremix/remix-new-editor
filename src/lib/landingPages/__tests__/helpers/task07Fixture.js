// Shared fixture for the Task 07 tests (VP-019/020/021): a reviewed business profile with pictures, questions and offers, built through the real normalizeDiscovery / approveProfile.
import { normalizeDiscovery, approveProfile } from '../../enhance/businessProfile.js';

export const NOW = '2026-12-01T10:00:00.000Z';
export const NOWMS = Date.parse(NOW);
export const IMG = 'https://img.t7.test/';
export const pics = (n, over = {}) => Array.from({ length: n }, (_, i) => ({ id: `g${i}`, sourceUrl: `${IMG}p${i}.jpg`, category: 'gallery', altText: `Kitchen picture number ${i}`, ...over }));
export const RAW = {
  discoveredAssets: [
    { id: 'logo', sourceUrl: `${IMG}logo.png`, category: 'logo', isSiteLogo: true, altText: 'Luna logo' },
    ...pics(5),
    { id: 'plain', sourceUrl: `${IMG}plain.jpg`, category: 'storefront' },                       // no description at all
    { id: 'file', sourceUrl: `${IMG}file.jpg`, category: 'office', altText: 'IMG_2231.JPG' },       // a file name is not a description
  ],
  business_profile: {
    name: 'Luna Trattoria', industry: 'restaurant', description: 'A family kitchen.',
    faqs: [
      { q: 'Do you take walk-ins?', a: 'Yes, weekdays before 5pm. See https://luna.test/hours for more.' },
      { q: 'Is there parking?', a: 'Free parking behind the shop.' },
      { q: 'do you take WALK-ins', a: 'A repeat that must not appear twice.' },
      { q: 'Vegan options?', a: 'Several pasta dishes are vegan.' },
    ],
    offers: [
      { name: 'Lunch deal', terms: 'Any pasta and a drink.', discount: '20% off', price: '9.90', currency: 'USD', url: 'https://luna.test/lunch', endsAt: '2026-12-31' },
      { name: 'Open all year', terms: 'No end date was published.' },
      { name: 'Summer special', terms: 'Old.', endsAt: '2026-06-30' },
      { name: 'Spring tasting', terms: 'Later.', startsAt: '2027-02-01', endsAt: '2027-02-28' },
    ],
  },
};

export function reviewed(raw = RAW, { rights = 'owned', approveAll = true, tweak = (p) => p } = {}) {
  let p = normalizeDiscovery(raw, { websiteUrl: 'https://luna.test', now: NOW });
  const ids = ['business.name', 'business.industry', 'business.description'];
  ['faqs', 'offers', 'assets'].forEach((c) => p[c].forEach((i) => { if (approveAll) ids.push(i.id); }));
  p = approveProfile(p, ids);
  p = { ...p, assets: p.assets.map((a) => ({ ...a, rights })) };
  return tweak(p);
}
