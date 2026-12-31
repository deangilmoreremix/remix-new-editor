// Fictional demo business for the personalization showcase. Every /api call is answered here, so a recording never reaches a
// real business, account, AI provider or database. The payloads have the same shape as the real routes return.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MEDIA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'media');
export const SITE = 'https://emberandoak.example.com';
export const BUSINESS = 'Ember & Oak Burger Co.';
const src = (page = '') => ({ source_url: `${SITE}/${page}`, method: 'json-ld', confidence: 0.95 });

const photo = (n, category, assignedSection, altText, extra = {}) => ({
  id: `eo-${n}`, sourceUrl: `${SITE}/media/${n}`, previewUrl: `${SITE}/media/${n}`, sourceType: 'WEBSITE', category, confidence: 94, qualityScore: 92, relevanceScore: 93,
  selected: true, recommended: true, rejected: false, assignedSection, autoAssigned: Boolean(assignedSection), bgOptOut: true, altText, sourcePage: `${SITE}/menu`, width: 1000, height: 563, orientation: 'landscape', ...extra,
});
export const ASSETS = [
  photo('logo.png', 'logo', 'logo', 'Ember & Oak logo', { width: 1280, height: 480, hasTransparency: true, transparencyHint: 'likely' }),
  photo('p03.jpg', 'product', 'products', 'The Oak Smash', { relatedName: 'The Oak Smash', relatedKind: 'product' }),
  photo('p04.jpg', 'product', 'products', 'Ember Double'),
  photo('p09.jpg', 'product', 'products', 'Hand-cut fries'),
  photo('p06.jpg', 'product', 'products', 'Fresh to order'),
  photo('p05.jpg', 'brand', 'brand', 'Flame-grilled patty'),
  photo('p01.jpg', 'person', 'person', 'Happy customer'),
  photo('p02.jpg', 'service', null, 'Takeaway box', { selected: false }),
  photo('p10.jpg', 'team', null, 'Taste test', { selected: false }),
];
export const PROFILE = {
  name: BUSINESS, category: 'Burger restaurant', address: '218 Harbor Street, Tampa, FL', website: SITE,
  phone: { value: '(555) 010-0142', source_url: SITE }, email: { value: 'hello@emberandoak.example.com', source_url: `${SITE}/contact` },
  social_profiles: { instagram: 'https://instagram.com/emberandoak.example', facebook: 'https://facebook.com/emberandoak.example' },
  about_text: 'Flame-grilled burgers, hand-cut fries and house pickles, made to order since 2014.', about_source_url: `${SITE}/about`,
  products: [['The Oak Smash', 12], ['Ember Double', 15], ['Hand-cut Fries', 5]].map(([name, p], i) => ({ name, price: `USD ${p}.00`, amount: `${p}.00`, currency: 'USD', featured: i === 0, availability: 'in_stock', image_url: `${SITE}/media/p0${[3, 4, 9][i]}.jpg`, ...src('menu') })),
  services: [{ name: 'Catering', benefits: ['Groups of 10 to 200'], ...src('catering') }, { name: 'Online ordering', ...src('order') }],
  offers: [{ text: 'Free fries with any burger on Tuesdays', limited: false, ...src('offers') }],
  ctas: [{ text: 'Order online', url: `${SITE}/order`, intent: 'purchase', detail: 'shopping', ...src() }, { text: 'Book a table', url: `${SITE}/book`, intent: 'booking', detail: 'reservation', ...src() }],
  testimonials: [{ text: 'Best smash burger in town.', author: 'Sample customer', rating: 5, kind: 'review', ...src('reviews') }],
  rating_summary: { value: 4.8, count: 120, best: 5, ...src('reviews') },
  faqs: [{ question: 'Do you have vegetarian burgers?', answer: 'Yes, two of them, every day.', ...src('faq') }, { question: 'Can I order ahead?', answer: 'Yes, order online for pickup.', ...src('faq') }],
  opening_hours: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((day) => ({ day, open: '11:00', close: '21:00', ...src('contact') })),
  history: [{ text: 'Founded in 2014', year: 2014, ...src('about') }],
  events: [{ name: 'Burger & Vinyl Night', start_date: '2027-02-12', location: 'Tampa', ...src('events') }],
  brand: { messaging: 'Flame-grilled burgers made to order.', headline: 'Fire-grilled. Hand-built.', slogan: 'Good things take fire', primary_color: '#F4B860', accent_color: '#C8452B', palette: ['#F4B860', '#C8452B', '#1E1410', '#FFF6E9'], heading_font: 'Oswald', body_font: 'Inter', tone_of_voice: 'warm' },
};
const RESEARCH = {
  canonicalUrl: SITE, finalUrl: SITE, reachable: true, statusCode: 200, title: BUSINESS, description: PROFILE.about_text, logoUrl: `${SITE}/media/logo.png`,
  socialLinks: PROFILE.social_profiles, jsonLd: [], openGraph: {}, twitterCard: {}, contactInfo: { phones: [PROFILE.phone.value], emails: [PROFILE.email.value], addresses: [PROFILE.address] },
  brandColors: { primary: '#F4B860', accent: '#C8452B', palette: PROFILE.brand.palette }, videoMarketing: { hasPromoVideo: false, signals: [] },
};
const biz = (id, name, address, o = {}) => ({ id, name, source: 'OPENSTREETMAP', osmType: 'node', osmId: id.slice(1), category: 'burger restaurant', address, city: 'Tampa', region: 'FL', latitude: 27.95, longitude: -82.46, websiteStatus: 'confirmed', verificationStatus: 'verified', ownership: 'independent', leadScore: 86, contactabilityScore: 92, activityScore: 80, videoOpportunityScore: 88, videoOpportunity: { hasPromoVideo: false, signals: [] }, openingHours: 'Mo-Sa 11:00-21:00', ...o });
export const BUSINESSES = [
  biz('b1', BUSINESS, '218 Harbor Street', { website: SITE, phone: PROFILE.phone.value }),
  biz('b2', 'Palm Street Grill', '40 Palm Street', { website: 'https://palmstreetgrill.example.com', phone: '(555) 010-0177', leadScore: 74 }),
  biz('b3', 'Bayside Diner', '9 Bayside Road', { phone: '(555) 010-0119', leadScore: 61, websiteStatus: 'unknown' }),
];

// The demo gallery's clips live on a media host in production. The same files are in public/, so they are served from disk here.
const REPO = process.env.REPO_ROOT || process.cwd();
let index;
function localMedia(name) {
  if (!index) {
    index = new Map();
    const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f); else if (/\.(webm|mp4|webp|jpg|png)$/.test(e.name) && !index.has(e.name)) index.set(e.name, f); } };
    for (const d of ['public/media', 'public/landing-videos', 'public/landing']) if (fs.existsSync(path.join(REPO, d))) walk(path.join(REPO, d));
  }
  if (index.has(name)) return index.get(name);
  const stem = name.replace(/\.\w+$/, '');
  const clip = index.get(`${stem}.webm`) || index.get(`${stem}.mp4`);
  if (!clip || !/\.(webp|jpg|png)$/.test(name)) return clip || null;
  const out = path.join('/tmp/showcase-posters', name); fs.mkdirSync(path.dirname(out), { recursive: true });
  if (!fs.existsSync(out)) execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '3', '-i', clip, '-frames:v', '1', '-vf', 'scale=640:-2', out]);
  index.set(name, out); return out;
}
const TYPES = { '.webm': 'video/webm', '.mp4': 'video/mp4', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };
const serveMedia = (r) => serveMediaNamed(r, r.request().url());
async function serveMediaNamed(r, url) {
  const f = localMedia(path.basename(new URL(url, 'http://x').pathname));
  const headers = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' };
  if (!f) return /\.(webp|jpg|png)/.test(url) ? r.fulfill({ status: 200, contentType: 'image/svg+xml', headers, body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 36"><rect width="64" height="36" fill="#1b1d22"/><path d="M28 12l10 6-10 6z" fill="#6b7078"/></svg>' }) : r.fulfill({ status: 404, headers, body: '' });
  const body = fs.readFileSync(f); const type = TYPES[path.extname(f)]; const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range || '');
  if (!m) return r.fulfill({ status: 200, contentType: type, headers, body });
  const a = Number(m[1]); const z = m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
  return r.fulfill({ status: 206, contentType: type, headers: { ...headers, 'content-range': `bytes ${a}-${z}/${body.length}` }, body: body.subarray(a, z + 1) });
}

/** Answers every API call with fictional data. Anything not listed gets an empty OK, and paid providers are refused. */
export async function mockApis(context, { slowMs = 1400 } = {}) {
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  await context.route(`${SITE}/media/**`, (r) => {
    const f = path.join(MEDIA, path.basename(new URL(r.request().url()).pathname));
    return r.fulfill({ status: 200, contentType: f.endsWith('.png') ? 'image/png' : 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(f) });
  });
  await context.route((u) => /(^|\.)(muapi\.ai|openai\.com|elevenlabs\.io|replicate\.com|supabase\.co)$/.test(u.hostname) || u.pathname.startsWith('/functions/v1/'), (r) => json(r, { error: 'disabled in demo' }, 503));
  await context.route(/\/storage\/v1\/object\/public\//, serveMedia);
  const answer = async (r) => {
    const u = new URL(r.request().url()); const p = u.pathname; const method = r.request().method();
    const post = () => { try { return r.request().postDataJSON() || {}; } catch { return {}; } };
    if (p.includes('find-businesses')) { await wait(slowMs); return json(r, { ok: true, count: 3, businesses: BUSINESSES, providerUsed: 'OPENSTREETMAP', query: { niche: 'Restaurants / Food', location: 'Tampa, FL', radiusMiles: 15 } }); }
    if (p.includes('enrich-business')) return json(r, { ok: true, results: (post().businesses || []).map((x) => ({ id: x.id, website: x.website, ok: true, enrichment: { website: x.website, emails: [{ value: PROFILE.email.value, sourceUrl: `${x.website}/contact`, confidence: 0.95, method: 'mailto' }], phones: [], addresses: [], contactNames: [], socials: { instagram: { value: PROFILE.social_profiles.instagram, sourceUrl: x.website, confidence: 0.9, method: 'footer-link' } }, pagesVisited: [x.website], pagesSkipped: [], robots: { checked: true, status: 'allow-all' }, jsRendered: false, notes: [], enrichedAt: '2026-12-30T12:00:00Z', siteSignals: { rating: { value: 4.8, count: 120, best: 5, sourceUrl: x.website } } } })) });
    if (p.includes('resolve-website')) return json(r, { ok: true, website: SITE, websiteStatus: 'confirmed' });
    if (p.includes('research-business')) { await wait(slowMs / 2); return json(r, { ok: true, research: RESEARCH }); }
    if (p.includes('discover-assets/status')) return json(r, { ok: true, status: 'complete', pagesCrawled: 14, result: { discoveredAssets: ASSETS, businessProfile: { ...PROFILE, name: undefined } } });
    if (p.includes('discover-assets') || p.includes('/api/demo/discover')) {
      await wait(slowMs);
      const deep = post().depth;
      return json(r, { ok: true, cached: false, status: deep ? 'processing' : 'complete', providerUsed: 'SCRAPLING', providerAttempted: [], discoveredAssets: deep ? ASSETS.slice(0, 4) : ASSETS, candidates: [], count: ASSETS.length, pagesCrawled: 6, rawCandidates: 9, duration: 900, socialProfiles: [], jobId: deep ? 'demo-job' : undefined, browserQueued: false });
    }
    if (p.includes('download-image')) { const urls = post().urls || [post().url].filter(Boolean); return json(r, { ok: true, results: urls.map((url) => { const f = path.join(MEDIA, path.basename(new URL(url).pathname)); const ok = fs.existsSync(f); const type = f.endsWith('.png') ? 'image/png' : 'image/jpeg'; return ok ? { url, ok: true, success: true, dataUrl: `data:${type};base64,${fs.readFileSync(f).toString('base64')}`, contentType: type } : { url, ok: false, success: false, error: 'not found' }; }) }); }
    if (p.includes('business-profiles')) return json(r, { ok: true, profiles: [], account: 'demo', deletedIds: [] });
    if (p.includes('/api/personalization/')) return json(r, { ok: true, projects: [], searches: [], flags: [], leads: [], project: null, campaigns: [], approvals: [] });
    if (p.includes('/api/media/remote')) { const real = u.searchParams.get('url') || ''; return localMedia(path.basename(real.split('?')[0])) ? serveMediaNamed(r, real) : r.fallback(); }
    return method === 'GET' ? json(r, {}) : json(r, { ok: true });
  };
  await context.route((u) => /^\/api\//.test(u.pathname), answer);
}
