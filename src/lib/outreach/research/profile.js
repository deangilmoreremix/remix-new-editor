// apps/video-outreach/src/lib/outreach/research/profile.js
//
// The PUBLIC business profile contract used by Video Outreach (schema "vo-public-profile/1") and the adapters that fill it from the
// shared discovery service. This is an adapter, not a second source of truth: the server stays the one place that fetches and
// extracts; this module only normalizes what it returns, keeps provenance on every fact, and refuses unsafe values.
//
// Rules this module enforces:
//   - Every fact carries { sourceUrl, method, discoveredAt } (a "Sourced" value). Nothing is invented; an extracted fact is never
//     mixed with an inferred label (those carry `inferred: true`).
//   - "Not found on the scanned pages" is never "does not exist": coverage (what was visited, what was skipped, whether it is
//     incomplete) travels with the profile.
//   - A confidence number is a heuristic ordering of trust, not a calibrated probability.
//   - A shallow result never satisfies a deeper request (see cacheSatisfies), and offers/prices go stale after a day, not a week.
//   - Scraped text is untrusted data: tags and control characters are removed and lengths capped; instructions in it are never followed.
//
// Works with the two producers that exist today:
//   normalizeEnrichment(e)  - the quick engine's BusinessEnrichment (src/server/businessEnrichment/types.ts)
//   normalizeBeam(resp)     - the worker's DiscoveryResponse (services/scrapling-worker/schemas.py). The worker currently returns
//                             assets and a page COUNT only, so its profile is empty and its coverage is marked unknown.

export const PROFILE_SCHEMA = 'vo-public-profile/1';
export const DEPTHS = Object.freeze({ quick: 0, deep: 1, complete_profile: 2 });

const DAY = 24 * 3600 * 1000;
/** How long a fact may be reused before it must be looked at again. Offers and prices change far faster than a phone number. */
export const TTL_MS = Object.freeze({ default: 7 * DAY, offers: DAY, prices: DAY });

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|0\.0\.0\.0|\[?::1?\]?)$|^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/i;

/** Plain text from untrusted page text: no tags, no control characters, one line, capped. */
export function cleanText(value, max = 300) {
  return [...String(value ?? '').replace(/<[^>]*>/g, ' ')].map((ch) => { const c = ch.codePointAt(0); return c <= 0x1f || c === 0x7f ? ' ' : ch; }).join('').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** An http(s) address with no credentials and no private/loopback/metadata host, or ''. (The server does the real SSRF checks; this is the second wall.) */
export function safeUrl(value, base) {
  try {
    const u = new URL(String(value ?? '').trim(), base);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (u.username || u.password) return '';
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!host || PRIVATE_HOST.test(host) || !host.includes('.')) return '';
    return u.toString();
  } catch { return ''; }
}

/** The business a website belongs to: host without "www", lowercase. '' when it is not a usable address. */
export function hostOf(website) {
  const u = safeUrl(/^https?:\/\//i.test(String(website || '')) ? website : `https://${website}`);
  return u ? new URL(u).hostname.toLowerCase().replace(/^www\./, '') : '';
}

/** What kind of page a URL looks like. This is INFERRED from the address, so callers label it as such. */
export function pageKindOf(url) {
  let path = '/';
  try { path = new URL(url).pathname.toLowerCase(); } catch { return 'other'; }
  if (path === '/' || path === '') return 'home';
  const rules = [['about', /about|our-story|who-we-are|company/], ['contact', /contact|get-in-touch/], ['locations', /location|branch|store|find-us|visit/],
    ['menu', /menu|dishes|food/], ['products', /product|shop|catalog|store\/|collections?/], ['services', /service|what-we-do|treatment|solutions/],
    ['offers', /offer|special|promo|deal|coupon|sale/], ['events', /event|calendar|whats-on/], ['careers', /career|jobs|hiring|join-us/],
    ['faq', /faq|questions|help/], ['reviews', /review|testimonial|customers|stories/], ['blog', /blog|news|article|journal/]];
  const hit = rules.find(([, re]) => re.test(path));
  return hit ? hit[0] : 'other';
}

/**
 * One fact with where it came from. Returns null when there is no value or the source is not a safe address, so a fact without
 * provenance can never enter a profile.
 */
export function sourced(value, { sourceUrl, method, discoveredAt, confidence, inferred } = {}) {
  const src = safeUrl(sourceUrl);
  const empty = value === undefined || value === null || (typeof value === 'string' && !value.trim());
  if (empty || !src || !method) return null;
  return {
    value, sourceUrl: src, method: cleanText(method, 40), discoveredAt: discoveredAt || new Date(0).toISOString(),
    ...(Number.isFinite(Number(confidence)) ? { confidence: Math.max(0, Math.min(1, Number(confidence))) } : {}),
    ...(inferred ? { inferred: true } : {}),
  };
}

export const emptyProfile = (website = '') => ({
  schemaVersion: PROFILE_SCHEMA, website: safeUrl(website) || '', businessName: null, locations: [], contacts: [],
  brand: { logos: [], colors: [], fonts: [], messaging: [] }, products: [], services: [], offers: [], testimonials: [], videos: [],
  faqs: [], events: [], rating: null, jobs: [], menuItems: [], listings: [], credentials: [],
  people: [], ctas: [], headlines: [],
  pages: [], assets: [], coverage: { visited: [], skipped: [], incomplete: true, known: false },
});

const keep = (list) => list.filter(Boolean);

/** The quick engine's BusinessEnrichment -> a profile. Contact details, addresses, social pages, pages read and the video signal. */
export function normalizeEnrichment(e, { now = new Date().toISOString() } = {}) {
  const p = emptyProfile(e?.website);
  if (!e || !p.website) return p;
  const at = e.enrichedAt || now;
  const mk = (ev, value) => sourced(value, { sourceUrl: ev?.sourceUrl, method: ev?.method, discoveredAt: at, confidence: ev?.confidence });
  p.contacts = keep([
    ...(e.emails || []).map((ev) => mk(ev, { kind: 'email', value: cleanText(ev.value, 200) })),
    ...(e.phones || []).map((ev) => mk(ev, { kind: 'phone', value: cleanText(ev.value, 60) })),
    ...Object.entries(e.socials || {}).map(([net, ev]) => (safeUrl(ev?.value) ? mk(ev, { kind: `social:${net}`, value: safeUrl(ev.value) }) : null)),
  ]);
  p.locations = keep((e.addresses || []).map((ev) => mk(ev, { address: cleanText(ev.value, 200) })));
  p.pages = keep((e.pagesVisited || []).map((url) => sourced({ url: safeUrl(url), kind: pageKindOf(url) }, { sourceUrl: url, method: 'url-pattern', discoveredAt: at, inferred: true })))
    .filter((x) => x.value.url);
  const skipped = (e.pagesSkipped || []).map((s) => ({ url: safeUrl(s.url), reason: s.reason })).filter((s) => s.url);
  const robots = e.robots?.status;
  p.coverage = {
    visited: (e.pagesVisited || []).map((u) => safeUrl(u)).filter(Boolean),
    skipped: skipped.map((s) => s.url), skippedReasons: Object.fromEntries(skipped.map((s) => [s.url, s.reason])),
    // A page we were not allowed or able to read, a blocked robots file, or a site built with JavaScript means the picture may be partial.
    incomplete: skipped.length > 0 || robots === 'disallow-all' || robots === 'unavailable' || !!e.jsRendered, known: true,
    ...(robots ? { robots } : {}), ...(e.jsRendered ? { jsRendered: true } : {}),
  };
  const v = e.siteSignals?.video;
  if (v?.sourceUrl) p.videos = keep([sourced({ kinds: (v.kinds || []).map((k) => cleanText(k, 20)), onPage: safeUrl(v.sourceUrl) }, { sourceUrl: v.sourceUrl, method: 'embed', discoveredAt: at })]);
  return p;
}

const ASSET_CATEGORIES = new Set(['logo', 'product', 'service', 'team', 'storefront', 'office', 'brand', 'person', 'completed_work', 'branded_vehicle']);

/**
 * The worker's DiscoveryResponse -> a profile. The worker returns assets and a page count; `business_profile` is null today (the worker's
 * profile builder is never called), so coverage is recorded as UNKNOWN, never as complete. Fields appear here as soon as the worker sends them.
 */
export function normalizeBeam(resp, { website = '', now = new Date().toISOString() } = {}) {
  // The worker answers in snake_case; the app's job route answers in camelCase. Both are read.
  const bp = resp?.business_profile || resp?.businessProfile || null;
  const p = emptyProfile(bp?.website || website);
  if (!resp) return p;
  const home = p.website || safeUrl(website);
  const g = (o, snake, camel) => o?.[snake] ?? o?.[camel];
  const list = resp.discovered_assets || resp.discoveredAssets || [];
  p.assets = keep(list.map((a) => {
    if (a?.rejected === true) return null;
    const url = safeUrl(g(a, 'preview_url', 'previewUrl') || g(a, 'source_url', 'sourceUrl'));
    const category = ASSET_CATEGORIES.has(a?.category) ? a.category : null;
    if (!url || !category) return null; // unsafe, or "irrelevant"/unknown: never offered
    const quality = g(a, 'quality_score', 'qualityScore'); const relevance = g(a, 'relevance_score', 'relevanceScore');
    return {
      id: cleanText(a.id, 60), url, sourceUrl: safeUrl(g(a, 'source_page', 'sourcePage')) || safeUrl(g(a, 'source_url', 'sourceUrl')) || home, category,
      ...(Number.isFinite(quality) ? { qualityScore: quality } : {}), ...(Number.isFinite(relevance) ? { relevanceScore: relevance } : {}),
      ...(Number.isFinite(a.confidence) ? { confidence: a.confidence } : {}), altText: cleanText(g(a, 'alt_text', 'altText'), 160), method: cleanText(g(a, 'extraction_method', 'extractionMethod'), 40) || 'unknown',
      ...(a.isSiteLogo ? { isSiteLogo: true } : {}), discoveredAt: g(a, 'extracted_at', 'extractedAt') || now,
    };
  }));
  p.coverage = { visited: [], skipped: [], incomplete: true, known: false, pagesCrawled: Number(resp.pages_crawled ?? resp.pagesCrawled) || 0 };
  if (!bp) return p;
  const at = bp.extracted_at || now;
  const m = (value, src, method = bp.extraction_method || 'unknown', confidence) => sourced(value, { sourceUrl: src || home, method, discoveredAt: at, confidence });
  p.businessName = m(cleanText(bp.name, 120), home);
  p.locations = keep((bp.locations || []).map((l) => m({ name: cleanText(l?.name, 120) || undefined, address: cleanText(l?.address, 200) || undefined, hours: cleanText(l?.hours, 200) || undefined }, l?.source_url)));
  if (bp.address) p.locations.unshift(m({ address: cleanText(bp.address, 200) }, home));
  p.contacts = keep([bp.phone && m({ kind: 'phone', value: cleanText(bp.phone.value, 60) }, bp.phone.source_url, bp.phone.method, bp.phone.confidence),
    bp.email && m({ kind: 'email', value: cleanText(bp.email.value, 200) }, bp.email.source_url, bp.email.method, bp.email.confidence),
    ...Object.entries(bp.social_profiles || {}).map(([n, u]) => (safeUrl(u) ? m({ kind: `social:${n}`, value: safeUrl(u) }, u) : null))]);
  const urls = (l, max = 6) => (Array.isArray(l) ? l : []).map((u) => safeUrl(u)).filter(Boolean).slice(0, max);
  const opt = (v, n) => cleanText(v, n) || undefined;
  // A product or service keeps what its own page published: price (as printed), its own page, where the page lets a shopper buy or book, more pictures. Nothing is derived.
  const offering = (x) => (!cleanText(x?.name, 160) ? null : m({ name: cleanText(x.name, 160), description: cleanText(x.description, 400) || undefined, price: cleanText(x.price, 60) || undefined, imageUrl: safeUrl(x.image_url) || undefined,
    amount: opt(x.amount, 30), currency: opt(x.currency, 8), availability: opt(x.availability, 30), category: opt(x.category, 80), imageUrls: urls(x.image_urls).length ? urls(x.image_urls) : undefined,
    itemUrl: safeUrl(x.item_url) || undefined, purchaseUrl: safeUrl(x.purchase_url) || undefined, bookingUrl: safeUrl(x.booking_url) || undefined }, x.source_url, undefined, x.confidence));
  p.products = keep((bp.products || []).map(offering));
  p.services = keep((bp.services || []).map(offering));
  p.testimonials = keep((bp.testimonials || []).map((t) => (!cleanText(t?.text, 400) ? null : m({ quote: cleanText(t.text, 400), attribution: cleanText(t.author, 80) || undefined, permission: 'unknown',
    ...(t.published_by === 'third_party' ? { thirdParty: true } : {}), ...(opt(t.platform, 30) ? { platform: opt(t.platform, 30) } : {}), ...(Number.isFinite(Number(t.rating)) && t.rating !== null ? { rating: Number(t.rating) } : {}), ...(opt(t.about, 120) ? { about: opt(t.about, 120) } : {}) }, t.source_url, undefined, t.confidence))));
  // A video the site itself publishes: its address, and the title / picture / provider the page printed about it. Nothing is searched for or hosted.
  p.videos = keep((bp.video_items || bp.videoItems || []).map((v) => (safeUrl(v?.url) ? m({ url: safeUrl(v.url), title: opt(v.title, 160), thumbnailUrl: safeUrl(v.thumbnail_url ?? v.thumbnailUrl) || undefined, kind: opt(v.kind, 12), provider: opt(v.provider, 20) }, v.source_url, v.method, v.confidence) : null)));
  for (const u of bp.videos || []) if (safeUrl(u) && !p.videos.some((x) => x.value.url === safeUrl(u))) { const f = m({ url: safeUrl(u) }, u); if (f) p.videos.push(f); }
  // People the business itself publishes (owner, team). Listed for review only: a person is never put in a video or on a page without their consent.
  p.people = keep([...(bp.people || []), ...(bp.team_members || bp.teamMembers || [])].map((x) => (!cleanText(x?.name, 120) ? null : m({ name: cleanText(x.name, 120), role: opt(x.role, 120), imageUrl: safeUrl(x.image_url ?? x.imageUrl) || undefined }, x.source_url ?? x.sourceUrl, x.method, x.confidence))))
    .filter((f, i, a) => a.findIndex((g) => g.value.name.toLowerCase() === f.value.name.toLowerCase()) === i);
  // Calls to action and booking / purchase links as the site words them. `intent` is the worker's reading of the link's own words (booking, purchase, contact, quote).
  p.ctas = keep((bp.ctas || []).map((c) => (safeUrl(c?.url) && cleanText(c?.text, 80) ? m({ text: cleanText(c.text, 80), url: safeUrl(c.url), intent: ['booking', 'purchase', 'contact', 'quote'].includes(c.intent) ? c.intent : 'other', detail: opt(c.detail, 30) }, c.source_url ?? c.sourceUrl, c.method, c.confidence) : null)));
  p.headlines = keep((bp.headlines || []).map((h) => (!cleanText(h?.text, 200) ? null : m({ text: cleanText(h.text, 200), subtext: opt(h.subtext, 240), kind: opt(h.kind, 12) }, h.source_url ?? h.sourceUrl, h.method, h.confidence))));
  // Extra phones, emails, contact pages and forms the site published (a detail is added once; address and hours are covered by locations).
  for (const cp of bp.contact_points || bp.contactPoints || []) {
    const kind = { phone: 'phone', email: 'email', contact_page: 'contact_page', contact_form: 'contact_form' }[cp?.kind]; if (!kind) continue;
    const value = kind === 'phone' || kind === 'email' ? cleanText(cp.value, kind === 'email' ? 200 : 60) : safeUrl(cp.value); if (!value) continue;
    if (p.contacts.some((c) => c.value.kind === kind && String(c.value.value).toLowerCase() === value.toLowerCase())) continue;
    const f = m({ kind, value, ...(opt(cp.label, 80) ? { label: opt(cp.label, 80) } : {}), ...(opt(cp.location_name, 80) ? { locationName: opt(cp.location_name, 80) } : {}) }, cp.source_url, cp.method, cp.confidence); if (f) p.contacts.push(f);
  }
  // Read from a page's own structured data only (the worker never infers these). Each keeps the page it came from.
  p.faqs = keep((bp.faqs || []).slice(0, 30).map((f) => (!cleanText(f?.question, 200) ? null : m({ question: cleanText(f.question, 200), answer: cleanText(f.answer, 400) || undefined }, f.source_url, f.method, f.confidence))));
  // Events and the site's own published rating. Dates are kept as the page wrote them (never parsed or shifted); a rating is only ever a value
  // the page published, so it is dropped unless it is a finite number inside its stated scale and comes with a source page.
  p.events = keep((bp.events || []).slice(0, 20).map((e) => (!cleanText(e?.name, 160) || !safeUrl(e.source_url ?? e.sourceUrl) ? null : m({
    name: cleanText(e.name, 160), startDate: cleanText(e.start_date ?? e.startDate, 60) || undefined, endDate: cleanText(e.end_date ?? e.endDate, 60) || undefined,
    place: cleanText(e.location, 160) || undefined, url: safeUrl(e.url) || undefined }, e.source_url ?? e.sourceUrl, e.method, e.confidence))));
  const rs = bp.rating_summary ?? bp.ratingSummary;
  const rv = Number(rs?.value); const rb = rs?.best == null ? null : Number(rs.best); const rc = rs?.count == null ? null : Number(rs.count);
  if (rs && safeUrl(rs.source_url ?? rs.sourceUrl) && Number.isFinite(rv) && rv > 0 && (rb === null || (Number.isFinite(rb) && rb > 0 && rv <= rb))) {
    p.rating = m({ value: rv, ...(rb !== null ? { best: rb } : {}), ...(Number.isFinite(rc) && rc >= 0 ? { count: Math.floor(rc) } : {}) }, rs.source_url ?? rs.sourceUrl, rs.method);
  }
  p.jobs = keep((bp.jobs || []).map((j) => (!cleanText(j?.title, 160) ? null : m({ title: cleanText(j.title, 160), posted: cleanText(j.posted, 40) || undefined }, j.source_url))));
  p.menuItems = keep((bp.menu_items || []).map(offering));
  p.listings = keep((bp.listings || []).map(offering));
  p.credentials = keep((bp.credentials || []).map((c) => (!cleanText(c?.text, 200) ? null : m({ kind: ['award', 'credential', 'membership', 'rating'].includes(c.kind) ? c.kind : 'other', text: cleanText(c.text, 200) }, c.source_url))));
  const b = bp.brand;
  let brandOffers = [];
  if (b) {
    const bs = b.source_url;
    p.brand.logos = keep((b.logo_variants || []).map((u) => (safeUrl(u) ? m({ url: safeUrl(u) }, bs) : null)));
    p.brand.colors = keep([b.primary_color, b.accent_color, ...(b.palette || [])].filter((c) => /^#[0-9a-f]{6}$/i.test(String(c || '').trim())).map((c) => m(String(c).trim().toLowerCase(), bs, undefined, b.confidence)));
    p.brand.fonts = keep([b.typography].map((f) => m(cleanText(f, 80), bs)));
    p.brand.messaging = keep([['slogan', b.slogan], ['headline', b.headline], ['messaging', b.messaging]].map(([kind, t]) => (cleanText(t, 200) ? m({ kind, text: cleanText(t, 200) }, bs, undefined, b.confidence) : null)));
    // Offers arrive as bare strings with no terms and no dates: they are recorded as UNREVIEWED and can never be asserted as current.
    brandOffers = keep((b.offers || []).map((o) => (!cleanText(o, 200) ? null : m({ title: cleanText(o, 200), terms: undefined, expiresAt: undefined, freshness: 'unknown' }, bs))));
  }
  // The worker's own offers (a promotion read from a page) keep their page, how they were read, how sure the worker is and the end date the page states.
  const datedOffers = keep((bp.offers || []).map((o) => { const t = cleanText(o?.text, 200); if (!t) return null; const end = o.valid_until ?? o.validUntil; const from = o.valid_from ?? o.validFrom; return m({ title: t, terms: opt(o.conditions, 160), expiresAt: end && Number.isFinite(Date.parse(end)) ? end : undefined, freshness: 'unknown',
    ...(opt(o.description, 300) ? { description: opt(o.description, 300) } : {}), ...(opt(o.discount, 60) ? { discount: opt(o.discount, 60) } : {}), ...(opt(o.availability, 40) ? { availability: opt(o.availability, 40) } : {}), ...(safeUrl(o.url) ? { url: safeUrl(o.url) } : {}), ...(from && Number.isFinite(Date.parse(from)) ? { startsAt: from } : {}) }, o.source_url ?? o.sourceUrl, o.method, o.confidence); }));
  const seenOffer = new Set(datedOffers.map((f) => f.value.title.toLowerCase()));
  p.offers = [...datedOffers, ...brandOffers.filter((f) => !seenOffer.has(f.value.title.toLowerCase()))];
  return p;
}

const same = (a, b) => JSON.stringify([a.value, a.sourceUrl]) === JSON.stringify([b.value, b.sourceUrl]);
const union = (a = [], b = []) => [...a, ...b.filter((y) => !a.some((x) => same(x, y)))];

/** Two profiles of the same business (the quick read and a deeper one) -> one. Nothing is dropped; the same fact from the same page appears once. */
export function mergeProfiles(a, b) {
  if (!a) return b; if (!b) return a;
  const out = emptyProfile(a.website || b.website);
  out.businessName = a.businessName || b.businessName;
  out.rating = a.rating || b.rating || null;
  for (const k of ['locations', 'contacts', 'products', 'services', 'offers', 'testimonials', 'videos', 'pages', 'faqs', 'events', 'jobs', 'menuItems', 'listings', 'credentials', 'people', 'ctas', 'headlines']) out[k] = union(a[k], b[k]);
  for (const k of ['logos', 'colors', 'fonts', 'messaging']) out.brand[k] = union(a.brand?.[k], b.brand?.[k]);
  out.assets = [...(a.assets || []), ...(b.assets || []).filter((y) => !(a.assets || []).some((x) => x.url === y.url))];
  const ca = a.coverage || {}; const cb = b.coverage || {};
  out.coverage = { visited: [...new Set([...(ca.visited || []), ...(cb.visited || [])])], skipped: [...new Set([...(ca.skipped || []), ...(cb.skipped || [])])],
    // Conservative: incomplete unless a source with known coverage exists, and incomplete if any source with known coverage says so.
    incomplete: !(ca.known || cb.known) || [ca, cb].some((c) => c.known && c.incomplete), known: !!(ca.known || cb.known) };
  return out;
}

/** Problems that make a profile unfit to store or show (an empty list means fine). */
export function validateProfile(p) {
  const errs = [];
  if (!p || typeof p !== 'object') return ['not an object'];
  if (p.schemaVersion !== PROFILE_SCHEMA) errs.push(`schemaVersion must be ${PROFILE_SCHEMA}`);
  if (p.website && !safeUrl(p.website)) errs.push('website is not a safe address');
  const facts = [p.businessName, ...(p.locations || []), ...(p.contacts || []), ...(p.products || []), ...(p.services || []), ...(p.offers || []), ...(p.testimonials || []), ...(p.videos || []), ...(p.faqs || []), ...(p.events || []), p.rating, ...(p.jobs || []), ...(p.menuItems || []), ...(p.listings || []), ...(p.credentials || []), ...(p.people || []), ...(p.ctas || []), ...(p.headlines || []),
    ...(p.pages || []), ...(p.brand?.logos || []), ...(p.brand?.colors || []), ...(p.brand?.fonts || []), ...(p.brand?.messaging || [])].filter(Boolean);
  facts.forEach((f, i) => { if (!f.sourceUrl || !safeUrl(f.sourceUrl)) errs.push(`fact ${i} has no safe sourceUrl`); if (!f.method) errs.push(`fact ${i} has no method`); if (!f.discoveredAt) errs.push(`fact ${i} has no discoveredAt`); });
  (p.assets || []).forEach((a, i) => { if (!safeUrl(a.url)) errs.push(`asset ${i} has an unsafe url`); });
  if (!p.coverage || typeof p.coverage.incomplete !== 'boolean') errs.push('coverage.incomplete is required');
  return errs;
}

/** Cache identity: the business (host, and the path when a branch page is asked for), how deep, which categories, and the schema. Never the user. */
export function scopeKey({ website, depth = 'quick', categories = [], path = false } = {}) {
  const u = safeUrl(/^https?:\/\//i.test(String(website || '')) ? website : `https://${website}`);
  if (!u) return '';
  const url = new URL(u);
  const place = `${url.hostname.toLowerCase().replace(/^www\./, '')}${path ? url.pathname.replace(/\/+$/, '').toLowerCase() : ''}`;
  return [PROFILE_SCHEMA, place, DEPTHS[depth] === undefined ? 'quick' : depth, [...new Set(categories.map((c) => cleanText(c, 30).toLowerCase()).filter(Boolean))].sort().join(',')].join('|');
}

/**
 * May a stored result answer this request? Only when it is the same business and schema, at least as deep, covers every category asked for,
 * and is fresh. A quick read NEVER answers a deep or complete request.
 * @param {{ schema?:string, website:string, depth:string, categories?:string[], fetchedAt:string }} entry
 */
export function cacheSatisfies(entry, request, { now = Date.now(), ttlMs = TTL_MS.default } = {}) {
  if (!entry) return { ok: false, reason: 'no stored result' };
  if (entry.partial) return { ok: false, reason: 'stored result covers only the parts that were looked at again' };
  if ((entry.schema || PROFILE_SCHEMA) !== PROFILE_SCHEMA) return { ok: false, reason: 'different schema version' };
  if (hostOf(entry.website) !== hostOf(request.website)) return { ok: false, reason: 'different business' };
  if ((DEPTHS[entry.depth] ?? -1) < (DEPTHS[request.depth] ?? 0)) return { ok: false, reason: 'stored result is shallower than the request' };
  const have = new Set((entry.categories || []).map((c) => String(c).toLowerCase()));
  const want = (request.categories || []).map((c) => String(c).toLowerCase());
  if (have.size && want.some((c) => !have.has(c))) return { ok: false, reason: 'stored result does not cover the requested categories' };
  const age = now - Date.parse(entry.fetchedAt);
  if (!Number.isFinite(age) || age < 0 || age > ttlMs) return { ok: false, reason: 'stored result is stale' };
  return { ok: true, reason: '' };
}

/** Is one fact still fresh enough to use? Offers and prices are checked against a day; an offer whose end date has passed is never fresh. */
export function isFresh(fact, kind = 'default', now = Date.now()) {
  if (!fact?.discoveredAt) return false;
  const exp = fact.value?.expiresAt ? Date.parse(fact.value.expiresAt) : NaN;
  if (Number.isFinite(exp) && exp < now) return false;
  const age = now - Date.parse(fact.discoveredAt);
  return Number.isFinite(age) && age >= 0 && age <= (TTL_MS[kind] ?? TTL_MS.default);
}
