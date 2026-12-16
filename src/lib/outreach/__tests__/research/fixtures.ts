// Fixtures for the Video Outreach research contract. Shaped like the real producers:
//  - ENRICHMENT: the quick engine's BusinessEnrichment (src/server/businessEnrichment/types.ts)
//  - BEAM_TODAY: what the worker returns TODAY (assets + a page count; business_profile is null because its profile builder is never called)
//  - BEAM_CONTRACT: what the worker WOULD return once its profile is built, written from services/scrapling-worker/schemas.py.
//    It is a CONTRACT fixture, not worker output; nothing built on it counts as verified against the real worker.
export const T = '2026-12-01T10:00:00.000Z'
export const NOW = Date.parse('2026-12-01T12:00:00.000Z')

export const ENRICHMENT = {
  website: 'https://www.acme-plumbing.example/',
  emails: [{ value: 'hello@acme-plumbing.example', sourceUrl: 'https://www.acme-plumbing.example/contact', confidence: 0.9, method: 'mailto' }],
  phones: [{ value: '+1 813 555 0100', sourceUrl: 'https://www.acme-plumbing.example/contact', confidence: 0.85, method: 'tel' }],
  addresses: [{ value: '12 Main St, Tampa FL', sourceUrl: 'https://www.acme-plumbing.example/contact', confidence: 0.7, method: 'json-ld' }],
  contactNames: [],
  socials: {
    facebook: { value: 'https://www.facebook.com/acmeplumbing', sourceUrl: 'https://www.acme-plumbing.example/', confidence: 0.8, method: 'footer-link' },
    instagram: { value: 'javascript:alert(1)', sourceUrl: 'https://www.acme-plumbing.example/', confidence: 0.8, method: 'footer-link' },
  },
  pagesVisited: ['https://www.acme-plumbing.example/', 'https://www.acme-plumbing.example/about', 'https://www.acme-plumbing.example/contact'],
  pagesSkipped: [{ url: 'https://www.acme-plumbing.example/private', reason: 'robots' }],
  robots: { checked: true, status: 'rules' },
  jsRendered: false,
  notes: [],
  siteSignals: { video: { sourceUrl: 'https://www.acme-plumbing.example/', kinds: ['youtube'] } },
  enrichedAt: T,
}

export const BEAM_TODAY = {
  job_id: 'job_abc', status: 'complete', depth: 'deep', provider_used: 'scrapling_beam', pages_crawled: 7, raw_candidates: 12,
  discovered_assets: [
    { id: 'disc_1', source_url: 'https://acme-plumbing.example/img/logo.png', preview_url: 'https://acme-plumbing.example/img/logo.png', category: 'logo', quality_score: 0.9, source_page: 'https://acme-plumbing.example/', extraction_method: 'scrapling_static', extracted_at: T },
    { id: 'disc_2', source_url: 'https://acme-plumbing.example/img/van.jpg', preview_url: 'https://acme-plumbing.example/img/van.jpg', category: 'branded_vehicle', extraction_method: 'scrapling_static', extracted_at: T },
    { id: 'disc_3', source_url: 'https://acme-plumbing.example/img/banner.gif', preview_url: 'https://acme-plumbing.example/img/banner.gif', category: 'irrelevant', extraction_method: 'scrapling_static', extracted_at: T },
    { id: 'disc_4', source_url: 'http://169.254.169.254/latest/meta-data', preview_url: 'http://169.254.169.254/latest/meta-data', category: 'product', extraction_method: 'scrapling_static', extracted_at: T },
  ],
  business_profile: null, duration_ms: 4000, cache_hit: false,
}

export const BEAM_CONTRACT = {
  ...BEAM_TODAY, depth: 'complete_profile',
  business_profile: {
    name: 'Acme Plumbing', website: 'https://acme-plumbing.example/', address: '12 Main St, Tampa FL',
    phone: { value: '+1 813 555 0100', source_url: 'https://acme-plumbing.example/contact', method: 'tel', confidence: 0.9 },
    email: { value: 'hello@acme-plumbing.example', source_url: 'https://acme-plumbing.example/contact', method: 'mailto', confidence: 0.9 },
    social_profiles: { facebook: 'https://www.facebook.com/acmeplumbing' },
    products: [{ name: 'Water heater', description: 'Tankless <b>units</b>', price: '$1,200', image_url: 'https://acme-plumbing.example/img/heater.jpg', source_url: 'https://acme-plumbing.example/products/heater', confidence: 0.8 }],
    services: [{ name: 'Drain cleaning', source_url: 'https://acme-plumbing.example/services/drains', confidence: 0.8 }],
    testimonials: [{ text: 'Fast and tidy.', author: 'J. Smith', source_url: 'https://acme-plumbing.example/reviews', confidence: 0.7 }],
    brand: { primary_color: '#0a5cff', accent_color: 'red', palette: ['#0A5CFF', '#ffffff'], typography: 'Inter', logo_variants: ['https://acme-plumbing.example/img/logo-dark.png'], slogan: 'Fixed right, first time', headline: 'Tampa’s plumbers', offers: ['10% off drain cleaning'], source_url: 'https://acme-plumbing.example/', confidence: 0.75 },
    locations: [{ name: 'Tampa', address: '12 Main St, Tampa FL', source_url: 'https://acme-plumbing.example/locations' }],
    videos: ['https://acme-plumbing.example/media/intro.mp4'],
    extraction_method: 'scrapling_static', extracted_at: T,
  },
}
