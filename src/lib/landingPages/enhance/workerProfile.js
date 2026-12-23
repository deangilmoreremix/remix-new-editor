/**
 * Beam worker business_profile -> the camelCase shape normalizeDiscovery reads.
 *
 * The worker (services/scrapling-worker/schemas.py `BusinessProfile`, built by business_extractor.py and
 * structured_facts.py) answers in snake_case with objects where the Video Pages profile wants strings
 * (`phone: {value, source_url, method, confidence}`, `opening_hours: [{day, open, close, ...}]`, brand colours as
 * `primary_color` / `accent_color` / `palette`, fonts as one `typography` string ...). The app status route passes
 * that object through untouched as `businessProfile`, so this adapter is the only place that knows both shapes.
 *
 * Rules: pure; nothing is invented (a field the worker did not send stays empty); per-fact provenance
 * (`source_url`, `method`, `confidence`) is carried through in `_prov` / `sourceUrl` / `method` / `confidence`
 * fields; input that is already camelCase is returned with its own values winning, so older callers still work.
 */

const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Worker extraction method -> one of the profile fact methods (businessProfile.js METHODS). Unknown stays `worker`. */
export function workerMethod(m) {
  switch (str(m).toLowerCase()) {
    case 'json-ld': case 'microdata': return 'structured-data';
    case 'mailto': case 'tel': case 'page-text': case 'obfuscated-decoded': return 'page-text';
    case 'meta-tag': case 'opengraph': return 'meta-tag';
    case 'css': return 'css';
    // Phase 26 markup methods (site_signals.py): all read from the page's own visible HTML.
    case 'details-summary': case 'question-heading': case 'team-section': case 'html-h1': case 'hero-section':
    case 'anchor-text': case 'booking-platform': case 'cta-class': return 'page-text';
    // Task 03: videos, contact links and forms read from the page's own markup.
    case 'video-tag': case 'iframe': case 'link': case 'form': return 'page-text';
    case 'og-video': return 'meta-tag';
    default: return 'worker';
  }
}

const prov = (o, fallbackUrl = '', fallbackMethod = 'worker') => {
  const r = rec(o);
  return { sourceUrl: str(r.source_url) || fallbackUrl, method: r.method ? workerMethod(r.method) : fallbackMethod, confidence: num(r.confidence) };
};

const DAY = { monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri', saturday: 'Sat', sunday: 'Sun' };
const hoursText = (rows) => list(rows).map((h) => {
  const r = rec(h); const day = DAY[str(r.day).toLowerCase()] || str(r.day);
  if (!day) return '';
  return r.open && r.close ? `${day} ${str(r.open)}-${str(r.close)}` : (r.open ? `${day} from ${str(r.open)}` : '');
}).filter(Boolean).join('; ');

/** "USD 12.50" (the worker's price string) -> currency code when it carries one; a bare "$" is ambiguous and is not guessed. */
const priceCurrency = (p) => { const m = /^([A-Z]{3})\s/.exec(str(p)); return m ? m[1] : ''; };

const sourced = (it, extra = {}) => {
  const r = rec(it);
  return { sourceUrl: str(r.source_url), method: r.method ? workerMethod(r.method) : undefined, confidence: num(r.confidence), ...extra };
};

/** Fonts from the worker's `typography` (one comma separated string of CSS family names). */
const fontList = (t) => str(t).split(',').map((f) => f.replace(/^["'\s]+|["'\s]+$/g, '')).filter(Boolean);

const isWorkerShaped = (bp) => ['opening_hours', 'about_text', 'social_profiles', 'multi_location', 'content_hash', 'extraction_method', 'selling_points', 'menu_items', 'team_members', 'industry_hints', 'video_items', 'contact_points', 'unanswered_questions'].some((k) => k in bp)
  || (bp.phone && typeof bp.phone === 'object') || (bp.email && typeof bp.email === 'object') || (bp.brand && 'source_url' in rec(bp.brand))
  || list(bp.products).some((p) => rec(p).source_url !== undefined) || list(bp.services).some((p) => rec(p).source_url !== undefined)
  || list(bp.ctas).length > 0 || list(bp.videos).length > 0;

/**
 * @param {object} bp the worker's business_profile (snake_case) or any already-camelCase profile
 * @returns {object} a profile normalizeDiscovery can read; extra keys: `_prov` (per scalar field), `sellingPoints`,
 *   `ctas`, `videos`, `socialProfiles`, `ratings`, `events`, `team`, `headlines`, `industryHints`, `extras`, `workerMeta`, and `brand` carrying slogan/headline/messaging/tone
 */
export function adaptWorkerProfile(bp) {
  const src = rec(bp);
  if (!isWorkerShaped(src)) return src;
  const brand = rec(src.brand);
  const site = str(src.website);
  const _prov = {};
  const out = { ...src };
  const keep = (k, v) => { if (out[k] === undefined || out[k] === null || out[k] === '') out[k] = v; };

  if (src.phone && typeof src.phone === 'object') { out.phone = str(src.phone.value); _prov.phone = prov(src.phone, site); }
  if (src.email && typeof src.email === 'object') { out.email = str(src.email.value); _prov.email = prov(src.email, site); }
  _prov.name = { sourceUrl: site, method: 'worker', confidence: null };
  const city = str(src.city); const address = str(src.address);
  if (address) { out.address = address; _prov.address = { sourceUrl: site, method: 'worker', confidence: null }; }
  else if (city) { out.address = city; _prov.address = { sourceUrl: site, method: 'worker', confidence: null }; }

  const hrs = hoursText(src.opening_hours);
  if (hrs) { out.hours = hrs; _prov.hours = prov(list(src.opening_hours)[0], site, 'structured-data'); }

  if (str(src.about_text)) { keep('description', str(src.about_text)); _prov.description = { sourceUrl: str(src.about_source_url) || site, method: 'page-text', confidence: null }; }
  else if (str(brand.messaging)) { keep('description', str(brand.messaging)); _prov.description = { sourceUrl: str(brand.source_url) || site, method: 'meta-tag', confidence: num(brand.confidence) }; }
  if (str(brand.slogan)) { keep('tagline', str(brand.slogan)); _prov.tagline = { sourceUrl: str(brand.source_url) || site, method: 'structured-data', confidence: num(brand.confidence) }; }

  out.products = list(src.products).map((p) => ({ ...rec(p), ...sourced(p), currency: rec(p).currency || priceCurrency(rec(p).price), image: rec(p).image_url || rec(p).image }));
  out.services = list(src.services).map((s) => ({ ...rec(s), ...sourced(s), currency: rec(s).currency || priceCurrency(rec(s).price), image: rec(s).image_url || rec(s).image }));
  // A quote: the customer's own words, who said it (name, role, company, photo), the rating the page published, the source and date (Task 04, VP-011).
  out.testimonials = list(src.testimonials).map((t) => ({ ...rec(t), quote: rec(t).text, by: rec(t).author, authorRole: str(rec(t).author_role), authorCompany: str(rec(t).author_company), authorImage: str(rec(t).author_image),
    rating: num(rec(t).rating), bestRating: num(rec(t).best_rating), publishedBy: str(rec(t).published_by), sourceName: str(rec(t).source_name), platform: str(rec(t).platform), ...sourced(t) }));
  const brandOffers = list(brand.offers).map(str).filter(Boolean);
  // An offer: its title (else its own words) as the name; the terms, discount, code and validity exactly as the page printed them (Task 03).
  const offerRows = list(src.offers).map((o) => {
    const r = rec(o);
    return { ...r, name: str(r.title) || r.text, description: str(r.description) || (str(r.title) ? r.text : ''), terms: r.conditions, promoCode: r.promo_code, validFrom: r.valid_from, validThrough: r.valid_until, price: r.price, price_currency: r.price_currency,
      discountPercent: num(r.discount_percent), discountAmount: str(r.discount_amount), availability: str(r.availability), image: str(r.image_url), url: str(r.url), ...sourced(o) };
  });
  brandOffers.forEach((t) => { if (!offerRows.some((o) => o.text === t)) offerRows.push({ name: t, text: t, sourceUrl: str(brand.source_url), confidence: num(brand.confidence) }); });
  out.offers = offerRows;
  out.faqs = list(src.faqs).map((f) => ({ q: rec(f).question, a: rec(f).answer, ...sourced(f) }));
  // Questions the site published with NO answer text ("question found, answer needed"). Kept apart from `faqs`: no answer is invented or
  // guessed, and none of these can reach a page. Needs the redeployed worker; absent key = empty list.
  out.openQuestions = list(src.unanswered_questions).map((f) => ({ question: str(rec(f).question), ...sourced(f) })).filter((f) => f.question);
  // A branch: address parts, phone, email, hours (as published text, else the structured days), map and page links, coordinates and a time zone only when published (Task 04, VP-010).
  out.locations = list(src.locations).map((l) => { const r = rec(l); return {
    ...r, locationId: r.location_id, email: str(r.email), sourceUrl: r.source_url, postalCode: str(r.postal_code), pageUrl: str(r.page_url), mapUrl: str(r.map_url), timezone: str(r.timezone),
    hours: str(r.hours) || hoursText(r.opening_hours), geo: num(r.latitude) !== null && num(r.longitude) !== null ? { lat: r.latitude, lng: r.longitude } : null,
  }; });

  const points = list(src.selling_points).map((s) => ({ text: rec(s).text, kind: rec(s).kind, ...sourced(s, { method: 'page-text' }) }));
  [...list(brand.selling_points), ...list(brand.differentiators)].map(str).filter(Boolean).forEach((t) => {
    if (!points.some((p) => p.text === t)) points.push({ text: t, kind: 'other', sourceUrl: str(brand.source_url), method: 'worker', confidence: num(brand.confidence) });
  });
  out.sellingPoints = points;

  const ctas = list(src.ctas).map((c) => ({ url: rec(c).url, text: rec(c).text, intent: rec(c).intent, ...sourced(c, { method: rec(c).method ? workerMethod(rec(c).method) : 'page-text' }) }));
  [[brand.booking_links, 'booking'], [brand.cta_links, 'other']].forEach(([urls, intent]) => list(urls).map(str).filter(Boolean).forEach((u) => {
    if (!ctas.some((c) => c.url === u)) ctas.push({ url: u, text: '', intent, sourceUrl: str(brand.source_url), method: 'worker', confidence: num(brand.confidence) });
  }));
  out.ctas = ctas;

  // Phase 26 (needs the redeployed worker; absent keys give empty lists). Every row keeps sourceUrl/method/confidence.
  out.ratings = list(src.ratings).map((r) => ({
    kind: str(rec(r).kind), value: num(rec(r).rating_value), best: num(rec(r).best_rating), worst: num(rec(r).worst_rating),
    reviewCount: num(rec(r).review_count), ratingCount: num(rec(r).rating_count), itemName: str(rec(r).item_name), itemType: str(rec(r).item_type),
    author: str(rec(r).author), text: str(rec(r).text), date: str(rec(r).date), sourceName: str(rec(r).source_name),
    publishedBy: str(rec(r).published_by) || 'site', ...sourced(r),
  })).filter((r) => r.value !== null);
  out.events = list(src.events).map((e) => ({
    name: str(rec(e).name), startDate: str(rec(e).start_date), endDate: str(rec(e).end_date), location: str(rec(e).location),
    url: str(rec(e).url), description: str(rec(e).description), status: str(rec(e).status), ...sourced(e),
  })).filter((e) => e.name);
  out.team = list(src.team_members).map((m) => ({ name: str(rec(m).name), role: str(rec(m).role), profileUrl: str(rec(m).profile_url), ...sourced(m) })).filter((m) => m.name);
  out.headlines = list(src.headlines).map((h) => ({ text: str(rec(h).text), subtext: str(rec(h).subtext), kind: str(rec(h).kind), ...sourced(h) })).filter((h) => h.text);
  out.industryHints = list(src.industry_hints).map((h) => ({ value: str(rec(h).value), label: str(rec(h).label) || str(rec(h).value), kind: str(rec(h).kind), ...sourced(h) })).filter((h) => h.value);

  // Videos: the rich list (title, thumbnail, kind, source page) when the worker sends it, else the plain addresses of an older worker.
  out.videos = list(src.videos).map(str).filter(Boolean);
  out.videoItems = list(src.video_items).map((v) => ({
    url: str(rec(v).url), kind: str(rec(v).kind), provider: str(rec(v).provider), title: str(rec(v).title), thumbnail: str(rec(v).thumbnail_url), sourcePage: str(rec(v).source_url),
    ...sourced(v, { method: rec(v).method ? workerMethod(rec(v).method) : 'page-text' }),
  })).filter((v) => v.url);
  // Extra phone numbers, emails, contact pages and contact forms (Task 03), each with its source.
  out.contactPoints = list(src.contact_points).map((c) => ({ kind: str(rec(c).kind), value: str(rec(c).value), label: str(rec(c).label), locationId: str(rec(c).location_id), contactType: str(rec(c).contact_type), ...sourced(c, { method: rec(c).method ? workerMethod(rec(c).method) : 'page-text' }) })).filter((c) => c.kind && c.value);
  out.socialProfiles = rec(src.social_profiles);

  const logos = list(brand.logo_variants).map(str).filter(Boolean);
  out.brand = {
    ...brand,
    colors: [brand.primary_color, brand.accent_color, ...list(brand.palette)].map(str).filter(Boolean),
    fonts: fontList(brand.typography),
    logoVariants: logos,
    slogan: str(brand.slogan), headline: str(brand.headline), messaging: str(brand.messaging),
    personality: str(brand.personality), toneOfVoice: str(brand.tone_of_voice),
    sourceUrl: str(brand.source_url), confidence: num(brand.confidence),
  };

  out.extras = {
    jobs: list(src.jobs), menuItems: list(src.menu_items), listings: list(src.listings), credentials: list(src.credentials),
  };
  out.workerMeta = { contentHash: str(src.content_hash), extractedAt: str(src.extracted_at), extractionMethod: str(src.extraction_method), multiLocation: !!src.multi_location };
  out._prov = _prov;
  return out;
}
