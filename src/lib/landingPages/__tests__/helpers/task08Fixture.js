// Shared fixture for the Task 08 tests (VP-022 contact sections, VP-023 logo import, VP-024 logo variations): a reviewed profile built through the real normalizeDiscovery / approveProfile.
import { normalizeDiscovery, approveProfile } from '../../enhance/businessProfile.js';

export const S = 'https://acme.example/';
export const NOW = '2026-12-01T10:00:00.000Z';
export const IMG = 'https://img.t8.test/';
export const RAW = {
  discoveredAssets: [
    { id: 'lg-head', sourceUrl: `${IMG}acme-logo.svg`, category: 'logo', isSiteLogo: true, altText: 'Acme logo', contextText: 'header-logo', width: 600, height: 150 },
    { id: 'lg-white', sourceUrl: `${IMG}acme-white.png`, category: 'logo', altText: 'Acme white', contextText: 'footer-logo', width: 600, height: 150 },
    { id: 'lg-icon', sourceUrl: `${IMG}favicon-32.png`, category: 'logo', altText: '', contextText: 'site-icon', width: 32, height: 32 },
    { id: 'lg-touch', sourceUrl: `${IMG}apple-touch-icon.png`, category: 'logo', altText: '', contextText: 'apple-touch-icon', width: 180, height: 180 },
    { id: 'lg-og', sourceUrl: `${IMG}og.jpg`, category: 'logo', altText: '', contextText: 'opengraph', width: 1200, height: 630 },
    { id: 'g0', sourceUrl: `${IMG}p0.jpg`, category: 'gallery', altText: 'A picture' },
  ],
  business_profile: {
    website: S, name: 'Acme Plumbing', industry: 'plumber', phone: '(512) 555-0111', email: 'hello@acme.example', address: '1 Main St, Round Rock, TX 78664', hours: 'Mon-Fri 9am-5pm',
    socialProfiles: { facebook: 'https://facebook.com/acme', x: 'http://insecure.test/a' },
    contacts: [{ kind: 'phone', value: '+1 512 555 0199', label: 'Sales' }, { kind: 'email', value: 'sales@acme.example' }, { kind: 'email', value: 'jane.doe@gmail.com' }],
    locations: [
      { name: 'Round Rock', address: '1 Main St, Round Rock, TX 78664', phone: '+1 512 555 0111', hours: 'Mon-Fri 9am-5pm', source_url: S, method: 'json-ld' },
      { name: 'Austin', address: '9 Congress Ave, Austin, TX 78701', phone: '+1 512 555 0122', hours: 'By appointment', source_url: S },
    ],
  },
};

/** A reviewed profile: `approve(p)` returns the ids to approve; rights are set on every picture. */
export function reviewed(raw = RAW, { approve = (p) => ['business.name', 'business.phone', 'business.email', 'business.address', 'business.hours', 'business.industry', 'social.facebook', ...p.contacts.filter((c) => !c.personal).map((c) => c.id), ...p.locations.map((l) => l.id), ...p.assets.map((a) => a.id)], rights = 'owned', tweak = (p) => p } = {}) {
  let p = normalizeDiscovery(raw, { websiteUrl: S, now: NOW });
  p = approveProfile(p, approve(p));
  p = { ...p, assets: p.assets.map((a) => ({ ...a, rights })) };
  return tweak(p);
}

/** Measured fields for the logos, as "Check logos" writes them. */
export const MEASURED = {
  'lg-head': { hasTransparency: true, meanLuminance: 0.15, width: 600, height: 150 },
  'lg-white': { hasTransparency: true, meanLuminance: 0.95, width: 600, height: 150 },
  'lg-icon': { hasTransparency: true, meanLuminance: 0.3, width: 32, height: 32 },
  'lg-touch': { hasTransparency: false, meanLuminance: 0.4, width: 180, height: 180 },
  'lg-og': { hasTransparency: false, meanLuminance: 0.5, width: 1200, height: 630 },
};
export const measured = (p) => ({ ...p, assets: p.assets.map((a) => (MEASURED[a.id] ? { ...a, ...MEASURED[a.id] } : a)) });
