/* global window, Response */
// Fake business and responses, shaped like the real services (see tests/e2e/guide-targets/lead-finder.json).
export const STUB = () => {
  const J = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } });
  const art = '/landing-art/pa-bistro/';
  const url = 'https://bellacucina.example.com';
  const kinds = [['logo.webp', 'logo', 'logo'], ['avatar.webp', 'person', 'person'], ['hero.webp', 'storefront', 'brand'], ['poster.webp', 'product', 'products']];
  const research = { canonicalUrl: url, finalUrl: url, reachable: true, title: 'Bella Cucina Bistro', description: 'Handmade pasta and wood-fired pizza.', logoUrl: `${art}logo.webp`,
    socialLinks: { facebook: 'https://facebook.com/bellacucina', instagram: 'https://instagram.com/bellacucina', linkedin: 'https://linkedin.com/company/bellacucina', youtube: 'https://youtube.com/@bellacucina', tiktok: 'https://tiktok.com/@bellacucina' },
    jsonLd: [], openGraph: {}, twitterCard: {}, contactInfo: { phones: ['+1 954-555-0142'], emails: ['hello@bellacucina.example.com'], addresses: [] } };
  const assets = kinds.map(([f, category, section], i) => ({ id: `da${i}`, sourceUrl: art + f, previewUrl: art + f, sourceType: 'WEBSITE', category, selected: true, recommended: true, rejected: false, assignedSection: section, autoAssigned: true, bgOptOut: true }));
  const real = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    const s = String((u && u.url) || u);
    if (s.includes('/api/personalization/research-business')) return J({ research });
    if (s.includes('/api/personalization/discover-assets')) return J({ status: 'complete', providerUsed: 'WEBSITE', discoveredAssets: assets });
    if (s.includes('/api/personalization/') || s.includes('/api/demo/')) return J({}, 404);
    return real(u, o);
  };
};

