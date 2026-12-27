// VO-05 CONTRACT fixture, written from services/scrapling-worker/schemas.py (ProductCatalogItem, ServiceCatalogItem, Offer, ContactPoint, CallToAction,
// VideoItem, PersonFact, Testimonial). It is NOT worker output and nothing built on it counts as verified against the deployed worker.
export const T5 = '2026-12-01T10:00:00.000Z'
export const NOW5 = Date.parse('2026-12-01T12:00:00.000Z')
const H = 'https://acme-plumbing.example'
export const BEAM_VO05 = {
  job_id: 'job_vo05', status: 'complete', depth: 'complete_profile', provider_used: 'scrapling_beam', pages_crawled: 9, discovered_assets: [], cache_hit: false,
  business_profile: {
    name: 'Acme Plumbing', website: `${H}/`, extracted_at: T5, extraction_method: 'scrapling_static',
    products: [
      { name: 'Tankless water heater', description: 'Gas tankless unit, 199,000 BTU.', price: '$1,200.00', amount: '1200.00', currency: 'USD', availability: 'in_stock', image_url: `${H}/img/heater.jpg`, image_urls: [`${H}/img/heater-2.jpg`, 'javascript:alert(1)'],
        item_url: `${H}/products/tankless`, purchase_url: `${H}/cart/add/tankless`, source_url: `${H}/products/tankless`, confidence: 0.9 },
      { name: 'Pipe wrap', source_url: `${H}/products`, confidence: 0.6 },
    ],
    services: [
      { name: 'Drain cleaning', description: 'Camera inspection and jetting.', price: 'From $149', item_url: `${H}/services/drains`, booking_url: `${H}/book/drains?token=SECRET123`, source_url: `${H}/services/drains`, confidence: 0.85 },
      { name: 'Leak repair', description: 'Same-day leak repair.', item_url: `${H}/services/leaks`, booking_url: `${H}/book/leaks`, source_url: `${H}/services/leaks`, confidence: 0.8 },
    ],
    offers: [{ text: '10% off drain cleaning', discount: '10% off', description: 'For new customers', availability: 'LimitedAvailability', url: `${H}/offers/drain`, valid_from: '2026-11-01', valid_until: '2027-01-31', method: 'json-ld', source_url: `${H}/offers`, confidence: 0.8 }],
    testimonials: [{ text: 'Fast and tidy.', author: 'J. Smith', rating: 5, platform: 'google', published_by: 'third_party', about: 'Drain cleaning', source_url: `${H}/reviews`, confidence: 0.7 }],
    people: [{ name: 'Pat Acme', role: 'Owner', image_url: `${H}/img/pat.jpg`, source_url: `${H}/about`, method: 'json-ld', confidence: 0.8 }],
    team_members: [{ name: 'pat acme', role: 'Owner', source_url: `${H}/team`, method: 'page-markup', confidence: 0.6 }, { name: 'Sam Lee', role: 'Plumber', source_url: `${H}/team`, method: 'page-markup', confidence: 0.6 }],
    ctas: [{ url: `${H}/book`, text: 'Book online', intent: 'booking', detail: 'appointment', source_url: `${H}/`, confidence: 0.8, method: 'anchor-text' }, { url: 'javascript:void(0)', text: 'Bad', intent: 'booking', source_url: `${H}/`, confidence: 0.5 }],
    headlines: [{ text: 'Plumbing done right', subtext: 'Since 1998', kind: 'h1', source_url: `${H}/`, method: 'html-h1', confidence: 0.8 }],
    contact_points: [
      { kind: 'phone', value: '+1 813 555 0100', source_url: `${H}/contact`, method: 'tel', confidence: 0.9 }, { kind: 'phone', value: '+1 813 555 0199', label: 'After hours', source_url: `${H}/contact`, method: 'tel', confidence: 0.9 },
      { kind: 'contact_form', value: `${H}/contact`, source_url: `${H}/contact`, method: 'form', confidence: 0.8 }, { kind: 'hours', value: 'Mon-Fri 8-5', source_url: `${H}/contact`, method: 'text', confidence: 0.6 },
    ],
    phone: { value: '+1 813 555 0100', source_url: `${H}/contact`, method: 'tel', confidence: 0.9 },
    video_items: [{ url: 'https://www.youtube.com/embed/abc123', kind: 'embed', provider: 'youtube', title: 'How we clear a drain', thumbnail_url: `${H}/img/v.jpg`, source_url: `${H}/services/drains`, method: 'iframe', confidence: 0.9 }],
    videos: ['https://www.youtube.com/embed/abc123', `${H}/media/intro.mp4`],
    brand: { primary_color: '#0a5cff', palette: ['#0A5CFF'], logo_variants: [`${H}/img/logo.png`], source_url: `${H}/`, confidence: 0.8 },
  },
}
