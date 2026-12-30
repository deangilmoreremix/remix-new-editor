// A worker-shaped answer for the stand-in discovery route (what /api/personalization/discover-assets returns for a finished read).
import { img } from './fixtures.js';

export const SITE = 'https://acme-plumbing.test';
export const future = (days) => new Date(Date.now() + days * 86_400_000).toISOString();

export function discoveryAnswer({ name = 'Acme Plumbing', site = SITE, expiredOffer = true } = {}) {
  const src = `${site}/`;
  return {
    status: 'complete',
    discoveredAssets: [
      { url: img('logo'), type: 'image', category: 'logo', source_page: src },
      { url: img('product'), type: 'image', category: 'product', source_page: `${site}/shop` },
      { url: img('hero'), type: 'image', category: 'hero', source_page: src },
      { url: img('gallery'), type: 'image', category: 'gallery', source_page: src },
    ],
    businessProfile: {
      name, website: site, city: 'Leeds',
      phone: { value: '+44 113 496 0000', source_url: src, method: 'tel', confidence: 0.9 },
      email: { value: 'hello@acme-plumbing.test', source_url: src, method: 'mailto', confidence: 0.9 },
      about_text: 'Family plumbers serving Leeds since 1998. Fast, tidy, fully insured.',
      products: [
        { name: 'Boiler service', price: 'GBP 79', description: 'Annual boiler service with safety check.', image_url: img('product'), url: 'https://shop.test/boiler-service', source_url: `${site}/shop`, confidence: 0.9 },
        { name: 'Drain unblock', price: 'GBP 59', description: 'Same day drain unblocking.', url: 'https://shop.test/drain', source_url: `${site}/shop`, confidence: 0.9 },
      ],
      services: [{ name: 'Emergency callout', price: 'GBP 99', description: 'Within two hours, any day.', source_url: `${site}/services`, confidence: 0.9 }],
      offers: [
        { title: 'Boiler service spring offer', text: '20% off a boiler service', description: '20% off this spring', valid_until: future(20).slice(0, 10), discount_percent: 20, url: 'https://shop.test/boiler-service', source_url: `${site}/offers`, confidence: 0.8 },
        ...(expiredOffer ? [{ title: 'Drain unblock winter offer', text: 'Free CCTV drain survey', description: 'Free CCTV drain survey', valid_until: '2020-01-31', source_url: `${site}/offers`, confidence: 0.8 }] : []),
      ],
      ctas: [
        { url: 'https://book.test/acme', text: 'Book online', intent: 'booking', source_url: src },
        { url: 'https://evil-unapproved.test/phish', text: 'Win a prize', intent: 'other', source_url: src },
      ],
      video_items: [{ url: 'https://media.test/tour.mp4', kind: 'file', provider: 'file', title: 'Meet the team', source_url: `${site}/about`, confidence: 0.8 }],
      testimonials: [{ text: 'Brilliant service, fixed it in an hour.', author: 'J. Patel', source_url: `${site}/reviews`, confidence: 0.8 }],
      brand: { primary_color: '#1d4ed8', accent_color: '#e11d48', palette: ['#0f172a', '#facc15'], typography: 'Poppins, Inter', logo_variants: [img('logo')], slogan: 'Pipes sorted, properly.', source_url: src, confidence: 0.8 },
    },
  };
}
