/**
 * Business profile adapter (VP-001..012, 031, 032).
 *
 * Turns what discovery found about a business (the existing /api/personalization/discover-assets job result, the
 * research-business / enrich-business answers, or a Beam "complete profile") into ONE versioned, reviewable shape.
 *
 *   normalizeWebsite(input)          owned-site check done in the browser; the server still applies its own SSRF gate
 *   profileCacheKey(identity)        website + path + location + scope + schema -> same business, same key; branches differ
 *   normalizeDiscovery(raw, opts)    raw discovery answer -> profile (every fact carries provenance; nothing is invented)
 *   dedupeAssets(list)               one entry per picture, even when it was found under several URLs
 *   approveProfile(profile, ids)     owner approval; only approved items can ever reach a page
 *   diffProfiles(prev, next, manual) per-field changes between two revisions; manual edits win
 *   isStaleRequest(token, current)   a late answer for another business/page is dropped
 *
 * Pure functions: no network, storage or React. Everything is clipped and URL-checked here.
 */

import { adaptWorkerProfile } from './workerProfile.js';
import { classifyVideoUrl, validatePhone, validateEmail, phoneKey, countryHint, offerDuplicateKeys, CONTACT_KINDS } from './factUtils.js';
import { cleanLocation, dedupeLocations } from './locations.js';
import { cleanTestimonial, dedupeTestimonials, isUsable as quoteUsable, aggregateShowable } from './testimonials.js';

export const PROFILE_SCHEMA_VERSION = 1;
export const DISCOVERY_SCOPES = Object.freeze(['quick', 'deep', 'complete_profile']);

const clip = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// https only; no embedded credentials (https://user:pw@host); no loopback / private-range / link-local / metadata / internal host literal (Task 08).
const PRIVATE_FETCH_HOST = /^(localhost|.*\.(local|localhost|internal|lan|home|corp))$|^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|^\[?(::1?|f[cd][0-9a-f]{2}:|fe80:)/i;
const httpsUrl = (v) => {
  const s = clip(v, 2048);
  if (!/^https:\/\/[^\s"'<>()\\]+$/i.test(s)) return '';
  const authority = s.slice(8).split(/[/?#]/)[0];
  if (authority.includes('@')) return '';
  const host = authority.replace(/:\d*$/, '');
  return PRIVATE_FETCH_HOST.test(host) ? '' : s;
};
const hex = (v) => { const s = clip(v, 9).toLowerCase(); return /^#[0-9a-f]{6}$/.test(s) ? s : (/^#[0-9a-f]{3}$/.test(s) ? `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}` : ''); };
const toList = (v) => (Array.isArray(v) ? v : []);
const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export const PROFILE_LIMITS = Object.freeze({ products: 40, services: 24, offers: 12, testimonials: 12, faqs: 20, locations: 20, assets: 120, colors: 8, fonts: 6, videos: 24, contacts: 24 });
const MAX = PROFILE_LIMITS;

// ---------------------------------------------------------------------------------------------------------------
// website identity

const PRIVATE_HOST = /^(localhost|.*\.(local|localhost|internal|lan|home|corp|intranet))$/i;

function privateIpv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/**
 * Normalise what a person typed into a public https website. Bare domains get https://. Anything that points at a
 * private network, carries credentials or is not http(s) is rejected. This is a first, friendly check only: the
 * server route repeats it with the shared SSRF gate (DNS, redirects), which is the one that protects the fetch.
 * @returns {{ok:true,url:string,host:string,origin:string,path:string}|{ok:false,error:string}}
 */
export function normalizeWebsite(input) {
  let s = clip(input, 2100);
  if (!s) return { ok: false, error: 'Enter your business website' };
  if (s.length > 2048) return { ok: false, error: 'That address is too long' };
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s)) return { ok: false, error: 'Use a normal web address (https://...)' };
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  let u;
  try { u = new URL(s); } catch { return { ok: false, error: 'That does not look like a web address' }; }
  if (u.username || u.password) return { ok: false, error: 'Remove the username or password from the address' };
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') && !host.includes(':')) return { ok: false, error: 'Enter a full address such as example.com' };
  if (PRIVATE_HOST.test(host) || privateIpv4(host) || host.includes(':') || /^\[/.test(host) || /^\d+$/.test(host) || /^0x/i.test(host)) return { ok: false, error: 'That address is not a public website' };
  if (u.port && !['80', '443', ''].includes(u.port)) return { ok: false, error: 'Use a standard web address without a port' };
  const path = u.pathname.replace(/\/+$/, '') || '';
  return { ok: true, url: `https://${host}${path}`, host: host.replace(/^www\./, ''), origin: `https://${host}`, path };
}

/**
 * Cache identity. Same business site + same branch + same depth => same key; different branches on one domain or a
 * different scope never share a result. `schema` invalidates every key when the profile shape changes.
 */
export function profileCacheKey({ website, locationId = '', scope = 'quick', schema = PROFILE_SCHEMA_VERSION } = {}) {
  const w = normalizeWebsite(website);
  if (!w.ok) return '';
  const sc = DISCOVERY_SCOPES.includes(scope) ? scope : 'quick';
  const loc = clip(locationId, 80).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  return ['bp', `v${schema}`, w.host, w.path || '/', loc || '_', sc].join('|');
}

/** Does a cached profile already answer the scope that is being asked for? (deep covers quick; complete covers both) */
export function scopeSatisfies(have, want) {
  const order = { quick: 1, deep: 2, complete_profile: 3 };
  return (order[have] || 0) >= (order[want] || 99);
}

/** Freshness: a profile older than `maxAgeMs` should be refreshed (default 14 days). */
export function isFresh(profile, now = Date.now(), maxAgeMs = 14 * 864e5) {
  const t = Date.parse(profile?.discoveredAt || '');
  return Number.isFinite(t) && now - t >= 0 && now - t < maxAgeMs;
}

// ---------------------------------------------------------------------------------------------------------------
// facts

const METHODS = ['structured-data', 'page-text', 'meta-tag', 'image-context', 'css', 'manual', 'worker', 'unknown'];

/**
 * One observed value with where it came from. `kind`: observed (read from the site), inferred (worked out from what
 * was read, e.g. a tone) or suggested (written by us as a starting point). Only observed facts may be shown as
 * "from your website".
 */
export function makeFact(value, { sourceUrl = '', method = 'unknown', observedAt = '', confidence = null, kind = 'observed', locationId = '' } = {}) {
  const c = confidence === null || confidence === undefined || confidence === '' ? NaN : Number(confidence);   // no score stays "unknown", never 0%
  return {
    value,
    sourceUrl: httpsUrl(sourceUrl),
    method: METHODS.includes(method) ? method : 'unknown',
    observedAt: clip(observedAt, 40),
    confidence: Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : null,   // a heuristic score, not a probability
    kind: ['observed', 'inferred', 'suggested'].includes(kind) ? kind : 'observed',
    ...(locationId ? { locationId: clip(locationId, 80) } : {}),
  };
}

const factOf = (value, ctx, extra = {}) => makeFact(value, { sourceUrl: ctx.sourceUrl, method: ctx.method, observedAt: ctx.observedAt, confidence: ctx.confidence, ...extra });

/** Stable short hash for ids (FNV-1a, 32 bit). Not security. */
export function hashId(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36).padStart(7, '0');
}

// ---------------------------------------------------------------------------------------------------------------
// assets

const TRACKING = /^(utm_|fbclid|gclid|mc_|ref$|_ga|v$|ver$|cb$|t$|timestamp)/i;

/** The identity of a picture regardless of host case, fragments, tracking parameters and a trailing size suffix. */
export function assetKey(url) {
  const s = httpsUrl(url);
  if (!s) return '';
  try {
    const u = new URL(s);
    const keep = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const q = keep.length ? `?${keep.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    const path = u.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.[a-z0-9]+$)/i, '');
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${path}${q}`;
  } catch { return ''; }
}

export const ASSET_CATEGORIES = Object.freeze(['logo', 'hero', 'gallery', 'product', 'service', 'completed_work', 'storefront', 'office', 'branded_vehicle', 'team', 'person', 'brand', 'video', 'other']);
export const RIGHTS = Object.freeze(['unreviewed', 'owned', 'licensed', 'third_party', 'rejected']);

// Logo facts a picture may carry (VP-023 / VP-024): the scan's own hint (subtype), where on the site it was found, the owner's choice of role, an owner-kept copy of it,
// what the browser measured, and (for a one-colour version the owner made) which logo it came from. Only these keys, only these values.
export const LOGO_SUBTYPES = Object.freeze(['primary', 'icon', 'favicon', 'light_on_dark', 'dark_on_light', 'horizontal', 'vertical', 'secondary']);
const LOGO_SOURCE_KEYS = ['header', 'footer', 'favicon', 'apple-touch', 'og', 'jsonld', 'page', 'upload', 'generated'];
const LOGO_ROLE_KEYS = ['primary', 'light_on_dark', 'dark_on_light', 'icon', 'wordmark'];
function logoFields(r, cat) {
  const out = {};
  const sub = clip(r.subtype, 30).toLowerCase();
  if (cat === 'logo' && LOGO_SUBTYPES.includes(sub)) out.subtype = sub;
  const src = clip(r.logoSource ?? r.logo_source, 20);
  if (LOGO_SOURCE_KEYS.includes(src)) out.logoSource = src;
  if (LOGO_ROLE_KEYS.includes(r.logoRole)) out.logoRole = r.logoRole;
  const local = httpsUrl(r.localUrl);
  if (local) out.localUrl = local;
  if (typeof r.hasTransparency === 'boolean') out.hasTransparency = r.hasTransparency;
  const lum = Number(r.meanLuminance);
  if (r.meanLuminance != null && Number.isFinite(lum) && lum >= 0 && lum <= 1) out.meanLuminance = Math.round(lum * 1000) / 1000;
  const g = rec(r.generated);
  if (g.kind === 'one-colour' && /^#[0-9a-f]{6}$/i.test(g.colour || '') && clip(g.from, 80)) out.generated = { from: clip(g.from, 80).replace(/[^A-Za-z0-9_.:-]/g, ''), kind: 'one-colour', colour: String(g.colour).toLowerCase() };
  return out;
}

/** One asset in the profile shape. Rights start as `unreviewed`: third-party imagery needs review before publishing. */
export function normalizeAsset(raw, ctx = {}) {
  const r = rec(raw);
  const url = httpsUrl(r.sourceUrl || r.source_url || r.url || r.previewUrl || r.preview_url);
  if (!url) return null;
  let cat = clip(r.category, 40);
  const sub = clip(r.subtype, 30).toLowerCase();
  if (cat !== 'logo' && ['other', 'brand', ''].includes(cat) && ['hero', 'banner'].includes(sub)) cat = 'hero';
  else if (['other', 'brand', ''].includes(cat) && sub === 'gallery') cat = 'gallery';
  const isVideo = /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(url) || cat === 'video';
  const w = Number(r.width); const h = Number(r.height);
  return {
    id: clip(r.id, 80) || `a-${hashId(assetKey(url) || url)}`,
    key: assetKey(url) || url,
    url,
    previewUrl: httpsUrl(r.previewUrl || r.preview_url) || url,
    type: isVideo ? 'video' : 'image',
    category: ASSET_CATEGORIES.includes(cat) ? cat : (r.isSiteLogo ? 'logo' : 'other'),
    isSiteLogo: !!(r.isSiteLogo || cat === 'logo'),
    alt: clip(r.altText || r.alt_text || r.alt, 160),
    context: clip(r.contextText || r.context_text || r.ogContext, 240),
    width: Number.isFinite(w) && w > 0 ? Math.round(w) : 0,
    height: Number.isFinite(h) && h > 0 ? Math.round(h) : 0,
    sourcePage: httpsUrl(r.sourcePage || r.source_page),
    provenance: factOf(url, { ...ctx, method: ctx.method || 'image-context', sourceUrl: httpsUrl(r.sourcePage || r.source_page) || ctx.sourceUrl, confidence: r.confidence ?? r.relevanceScore ?? r.relevance_score ?? null }),
    rights: RIGHTS.includes(r.rights) ? r.rights : 'unreviewed',
    approved: false,
    rejected: !!r.rejected || cat === 'irrelevant',
    broken: false,
    ...logoFields(r, cat),
    ...(clip(r.relatedName || r.related_name, 120) && ['product', 'service', 'team'].includes(clip(r.relatedKind || r.related_kind, 12))
      ? { relatedName: clip(r.relatedName || r.related_name, 120), relatedKind: clip(r.relatedKind || r.related_kind, 12) } : {}),
    ...(rec(r.linkedTo).id && ['products', 'services'].includes(rec(r.linkedTo).coll) ? { linkedTo: { coll: rec(r.linkedTo).coll, id: clip(rec(r.linkedTo).id, 80) } } : {}),
  };
}

/** One entry per picture (see assetKey). The richer entry wins: logo flag, alt text, dimensions, a category other than `other`. */
export function dedupeAssets(list) {
  const out = new Map();
  const richness = (a) => (a.isSiteLogo ? 4 : 0) + (a.alt ? 2 : 0) + (a.width ? 1 : 0) + (a.category !== 'other' ? 2 : 0) + (a.context ? 1 : 0);
  toList(list).filter(Boolean).forEach((a) => {
    const k = a.key || assetKey(a.url) || a.url;
    const had = out.get(k);
    if (!had) { out.set(k, a); return; }
    if (richness(a) > richness(had)) out.set(k, { ...a, approved: had.approved || a.approved, rights: had.rights !== 'unreviewed' ? had.rights : a.rights });
  });
  return [...out.values()];
}

// ---------------------------------------------------------------------------------------------------------------
// normalising a discovery answer

/** Worker-only lists whose items carry their own `approved` flag (see ITEM_LISTS below). */
export const EXTRA_LISTS = Object.freeze(['jobs', 'menuItems', 'listings', 'credentials']);
export const MAX_EXTRA_ITEMS = 12;

/**
 * One loosely shaped worker fact (a job, menu item, listing or credential: the worker sends plain dicts) as a reviewable
 * item. `title`, `name`, `text` and `kind` of the worker's own item are kept so older readers still find them.
 */
function extraItem(raw, prefix, ctx) {
  const r = typeof raw === 'string' ? { title: raw } : rec(raw);
  const title = clip(r.title || r.name, 120);
  const text = clip(r.text || r.description || r.summary, 300);
  const kind = clip(r.kind, 30);
  const label = title || text || kind;
  if (!label) return null;
  const detail = clip([title && text && text !== title ? text : '', clip(r.price, 40), clip(r.location || r.city, 80)].filter(Boolean).join(' · '), 300);
  return {
    id: `${prefix}-${hashId(`${prefix}:${label.toLowerCase()}`)}`, label, ...(title ? { title } : {}), ...(clip(r.name, 120) ? { name: clip(r.name, 120) } : {}), ...(kind ? { kind } : {}), detail,
    url: httpsUrl(r.url || r.link), approved: false,
    provenance: factOf(label, { ...ctx, sourceUrl: httpsUrl(r.sourceUrl || r.source_url) || ctx.sourceUrl, ...itemProv(r) }),
  };
}

/**
 * Every item of the worker-only lists, in one place: `fn(item, key)` maps each. Used by approval and by the refresh
 * merges so a decision on a selling point, call to action, video or extra fact is handled like one on a product.
 */
export const WORKER_FACT_LISTS = Object.freeze(['sellingPoints', 'ctas', 'videos', 'contacts', 'ratings', 'events', 'team', 'headlines', 'industryHints', 'openQuestions']);
export const WORKER_FACT_LIMITS = Object.freeze({ ratings: 10, events: 20, team: 30, headlines: 12, industryHints: 12, openQuestions: 20 });
const numOrNull = (v, max = 1e9) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n >= 0 && n <= max && String(v ?? '').trim() !== '' ? n : null; };
/** A rating label such as "4.6 out of 5"; shared with the saved-profile sanitizer so both agree. */
export const ratingLabel = (value, best, reviewCount) => `${value} out of ${best || 5}${reviewCount ? ` (${reviewCount} reviews)` : ''}`;
export { numOrNull as cleanRatingNumber };
function mapWorkerItems(profile, fn) {
  const out = { ...profile };
  [...WORKER_FACT_LISTS].forEach((k) => { if (Array.isArray(profile[k])) out[k] = profile[k].map((it) => fn(it, k)); });
  if (profile.extras && typeof profile.extras === 'object') {
    out.extras = { ...profile.extras };
    EXTRA_LISTS.forEach((k) => { if (Array.isArray(profile.extras[k])) out.extras[k] = profile.extras[k].map((it) => fn(it, `extras.${k}`)); });
  }
  return out;
}

/** The value an approval id of the social links / brand wording stands for (`social.facebook`, `brand.messaging`); '' when there is none. */
export function extraApprovalValue(profile, id) {
  const [group, key] = String(id).split('.');
  if (group === 'social') return clip(rec(profile?.socialProfiles)[key], 2048);
  if (group === 'brand' && BRAND_APPROVABLE.includes(key)) { const v = rec(profile?.brand)[key]; return Array.isArray(v) ? v.join(', ') : clip(v, 300); }
  return '';
}
export const BRAND_APPROVABLE = Object.freeze(['slogan', 'headline', 'messaging', 'personality', 'toneOfVoice', 'fonts']);
export const isExtraApprovalId = (id) => /^(social\.[a-z0-9_-]{1,30}|brand\.(slogan|headline|messaging|personality|toneOfVoice|fonts))$/.test(String(id));

/** A published phone number, tidied (junk characters dropped) and kept only when it is a plausible number (7 to 15 digits; see factUtils.validatePhone). */
const phone = (v) => { const r = validatePhone(clip(v, 60).replace(/[^\d+()\-.\s]/g, '').trim()); return r.ok ? r.value : ''; };
const email = (v) => { const r = validateEmail(clip(v, 254)); return r.ok ? r.value : ''; };
const money = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n >= 0 && n < 1e9 && String(v ?? '').trim() !== '' ? n : null; };
const currency = (v) => { const s = clip(v, 3).toUpperCase(); return /^[A-Z]{3}$/.test(s) ? s : ''; };
const isoDate = (v) => {
  const raw = String(v ?? '').trim();
  const lead = /^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/.exec(raw);   // the date as the site wrote it (a time zone must not move it to another day)
  if (lead) return Number.isFinite(Date.parse(lead[1])) ? lead[1] : '';
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
};

/** Per-item provenance a source supplied (the Beam worker's `method` and `confidence`); absent means the profile-level default. */
const itemProv = (r) => ({ ...(METHODS.includes(r.method) ? { method: r.method } : {}), ...(typeof r.confidence === 'number' ? { confidence: r.confidence } : {}) });

function entity(raw, ctx, fields) {
  const r = typeof raw === 'string' ? { name: raw } : rec(raw);
  const name = clip(r.name || r.title, 120);
  if (!name) return null;
  const out = { id: `${fields.prefix}-${hashId(`${fields.prefix}:${name.toLowerCase()}`)}`, name, approved: false, provenance: factOf(name, { ...ctx, sourceUrl: httpsUrl(r.sourceUrl || r.url) || ctx.sourceUrl, ...itemProv(r) }) };
  out.description = clip(r.description || r.text || r.summary, 400);
  out.images = itemImages(r);
  out.image = out.images[0] || '';
  out.url = httpsUrl(r.url || r.link || r.itemUrl || r.item_url);
  return out;
}

export const MAX_ITEM_IMAGES = 6;
/** The pictures of one product or service the source published (main picture first), https only, no repeats. */
function itemImages(r) {
  const all = [r.image, r.imageUrl, r.image_url, ...toList(r.images), ...toList(r.imageUrls), ...toList(r.image_urls)].map(httpsUrl).filter(Boolean);
  return all.filter((u, i) => all.findIndex((x) => assetKey(x) === assetKey(u)) === i).slice(0, MAX_ITEM_IMAGES);
}

/** A price the page published: the number, its currency when stated, and the text as shown. Nothing published gives null / '' (never a guess). */
function itemPrice(r) {
  const price = money(r.amount ?? r.price);
  const shown = clip(r.price, 40);
  return { price, currency: price == null ? '' : currency(r.currency || r.priceCurrency || (/^([A-Z]{3})\s/.exec(shown) || [])[1]), priceText: price == null ? '' : shown };
}

const nameKey = (n) => String(n || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const richer = (a, b) => (a != null && a !== '' && !(Array.isArray(a) && !a.length) ? a : b);

/** One entry per product or service: the same name (ignoring case and punctuation) found on several pages is merged, keeping every field either copy published. */
export function dedupeItems(list) {
  const out = new Map();
  toList(list).filter(Boolean).forEach((it) => {
    const k = nameKey(it.name);
    const had = out.get(k);
    if (!had) { out.set(k, it); return; }
    const [a, b] = (it.provenance?.confidence ?? 0) > (had.provenance?.confidence ?? 0) ? [it, had] : [had, it];
    const images = [...a.images || [], ...b.images || []].filter((u, i, all) => all.findIndex((x) => assetKey(x) === assetKey(u)) === i).slice(0, MAX_ITEM_IMAGES);
    out.set(k, { ...b, ...a, description: richer(a.description, b.description), url: richer(a.url, b.url), images, image: images[0] || '',
      ...('price' in a || 'price' in b ? { price: a.price != null ? a.price : b.price ?? null, currency: a.price != null ? a.currency : b.currency || '', priceText: a.price != null ? a.priceText : b.priceText || '' } : {}),
      ...('buyUrl' in a || 'buyUrl' in b ? { buyUrl: richer(a.buyUrl, b.buyUrl) } : {}), ...('bookingUrl' in a || 'bookingUrl' in b ? { bookingUrl: richer(a.bookingUrl, b.bookingUrl) } : {}) });
  });
  return [...out.values()];
}

/**
 * Connect pictures with the product or service they belong to, and make sure every picture a product or service published is
 * also in the picture list (unapproved) so the owner can approve it. A link is made only from an exact picture address match or
 * from the name the worker attached to the picture; nothing is guessed from looks.
 * @returns {object[]} assets, each with `linkedTo: {coll,id}` when it belongs to an item
 */
const looseKey = (url) => { const k = assetKey(url); return k.split('?')[0]; };   // a CDN resize query string does not make it another picture (the worker matches the same way)
export function linkItemImages(assets, products, services, ctx = {}) {
  const items = [['products', toList(products)], ['services', toList(services)]];
  const byImage = new Map();
  const byName = new Map();
  items.forEach(([coll, list]) => list.forEach((it) => {
    toList(it.images).forEach((u) => { const k = looseKey(u); if (k && !byImage.has(k)) byImage.set(k, { coll, id: it.id, name: it.name }); });
    const nk = `${coll === 'products' ? 'product' : 'service'}|${nameKey(it.name)}`;
    if (!byName.has(nk)) byName.set(nk, { coll, id: it.id, name: it.name });
  }));
  const out = toList(assets).map((a) => {
    if (a.linkedTo) return a;
    const hit = byImage.get(looseKey(a.url)) || (a.relatedName ? byName.get(`${a.relatedKind}|${nameKey(a.relatedName)}`) : null);
    if (!hit) return a;
    const cat = ['other', 'brand'].includes(a.category) ? (hit.coll === 'products' ? 'product' : 'service') : a.category;
    return { ...a, category: cat, linkedTo: { coll: hit.coll, id: hit.id }, relatedName: a.relatedName || hit.name, relatedKind: a.relatedKind || (hit.coll === 'products' ? 'product' : 'service') };
  });
  const have = new Set(out.map((a) => looseKey(a.url)));
  items.forEach(([coll, list]) => list.forEach((it) => toList(it.images).forEach((u) => {
    const k = looseKey(u);
    if (!k || have.has(k)) return;
    const a = normalizeAsset({ url: u, category: coll === 'products' ? 'product' : 'service', alt: it.name, sourcePage: it.provenance?.sourceUrl, relatedName: it.name, relatedKind: coll === 'products' ? 'product' : 'service', linkedTo: { coll, id: it.id } }, { ...ctx, method: 'structured-data', confidence: it.provenance?.confidence ?? null });
    if (a) { have.add(k); out.push(a); }
  })));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// offers, videos and contact details (Task 03: VP-008, VP-007, VP-009)

/**
 * One published offer: its title, the terms and validity exactly as the site printed them, the source and when it was read.
 * Nothing is calculated: a discount, price, code or date the site did not state stays empty.
 */
function offerItem(raw, ctx) {
  const e = entity(raw, ctx, { prefix: 'offer' });
  if (!e) return null;
  const or = rec(raw);
  const from = or.startsAt ?? or.validFrom ?? or.valid_from; const until = or.endsAt ?? or.validThrough ?? or.valid_until ?? or.expires;
  const startsAt = isoDate(from); const endsAt = isoDate(until);
  const published = clip(or.validText || [clip(from, 30), clip(until, 30)].filter(Boolean).join(' to '), 80);
  const price = money(or.priceAmount ?? or.price);
  const shownPrice = clip(or.priceText ?? [or.price_currency ?? or.currency, or.price].filter((x) => x !== undefined && x !== null && x !== '').join(' '), 60);
  const pct = typeof or.discountPercent === 'number' && or.discountPercent > 0 && or.discountPercent <= 100 ? or.discountPercent : (typeof or.discount_percent === 'number' && or.discount_percent > 0 && or.discount_percent <= 100 ? or.discount_percent : null);
  return {
    ...e, terms: clip(or.terms ?? or.conditions, 300), discount: clip(or.discount, 80), promoCode: clip(or.promoCode ?? or.promo_code, 30), limited: or.limited === true,
    discountPercent: pct, discountAmount: clip(or.discountAmount ?? or.discount_amount, 20),
    ...(price == null ? {} : { price, currency: currency(or.currency ?? or.price_currency ?? or.priceCurrency) }), priceText: shownPrice,
    availability: clip(or.availability, 40),   // shown to the owner as published; never turned into a "few left" claim on a page
    linkApproved: false,   // the offer's link reaches a page only after the owner approves it (or types it)
    startsAt, endsAt, validText: published, validity: endsAt ? 'dated' : 'unknown',
  };
}

/**
 * One entry per offer. Two offers are the same when they have the same title and terms, or the same source page and discount (factUtils.offerDuplicateKeys); the
 * copy with more published detail wins and records how many copies it stands for. Two offers that share a title but state different terms stay apart, each with its own id.
 */
export function dedupeOffers(list) {
  const kept = [];
  const byKey = new Map();
  const richness = (o) => [o.terms, o.discount, o.promoCode, o.startsAt, o.endsAt, o.description, o.url, o.image, o.priceText, o.discountPercent, o.discountAmount].filter(Boolean).length;
  toList(list).filter(Boolean).forEach((o) => {
    const keys = offerDuplicateKeys(o);
    const hit = keys.map((k) => byKey.get(k)).find((i) => i !== undefined);
    if (hit === undefined) { const i = kept.length; kept.push({ ...o }); keys.forEach((k) => byKey.set(k, i)); return; }
    const had = kept[hit];
    const copies = (had.duplicateCount || 1) + 1;
    kept[hit] = { ...(richness(o) > richness(had) ? o : had), duplicateCount: copies };
    offerDuplicateKeys(kept[hit]).forEach((k) => byKey.set(k, hit));
    keys.forEach((k) => byKey.set(k, hit));
  });
  // Same title, different terms: the first keeps the title's id, the others get an id that also carries their terms.
  const used = new Set();
  return kept.map((o) => {
    let id = o.id;
    if (used.has(id)) id = `offer-${hashId(`offer:${nameKey(o.name)}|${nameKey(o.terms)}|${nameKey(o.discount)}`)}`;
    used.add(id);
    return id === o.id ? o : { ...o, id };
  });
}

/** One published video: address, kind (hosted file / embed provider), title, thumbnail and source page as published. Only https addresses of a video are kept. */
function videoItem(raw, ctx) {
  const r = typeof raw === 'string' ? { url: raw } : rec(raw);
  const url = httpsUrl(r.url ?? r.contentUrl ?? r.embedUrl);
  const c = url ? classifyVideoUrl(url) : null;
  if (!c || !c.https) return null;
  const page = httpsUrl(r.sourcePage ?? r.sourceUrl ?? r.source_url);
  return {
    id: `vid-${hashId(url)}`, url, kind: c.kind, provider: c.provider, title: clip(r.title ?? r.name, 120), thumbnail: httpsUrl(r.thumbnail ?? r.thumbnailUrl ?? r.thumbnail_url ?? r.poster),
    sourcePage: page, approved: false, rights: 'unreviewed',
    provenance: factOf(url, { ...ctx, sourceUrl: page || ctx.sourceUrl, ...itemProv(r) }),
  };
}

/** One entry per video (two addresses of the same YouTube / Vimeo / Wistia video, or the same file, are one); a later copy fills a title or thumbnail the first lacked. */
export function dedupeVideos(list) {
  const out = new Map();
  toList(list).filter(Boolean).forEach((v) => {
    const k = classifyVideoUrl(v.url)?.key || v.url;
    const had = out.get(k);
    if (!had) out.set(k, v); else out.set(k, { ...had, title: had.title || v.title, thumbnail: had.thumbnail || v.thumbnail, sourcePage: had.sourcePage || v.sourcePage });
  });
  return [...out.values()];
}

const phoneOk = (v, country = '') => validatePhone(v, { country });
/**
 * A contact detail value, checked for its kind: a phone is checked by libphonenumber-js (with a country hint when the business's own address or web
 * domain gives one) and kept as E.164 when it can be worked out; an email is validated; pages must be https; an address and opening hours are text.
 * '' when it is not acceptable.
 */
function contactValue(kind, v, country = '') {
  if (kind === 'phone') { const r = phoneOk(v, country); return r.ok ? (r.e164 && country ? r.e164 : r.value) : ''; }
  if (kind === 'email') { const r = validateEmail(v); return r.ok ? r.value : ''; }
  if (kind === 'contact_page' || kind === 'contact_form') return httpsUrl(v);
  if (kind === 'address') return clip(v, 200);
  if (kind === 'hours') return clip(v, 240);
  return '';
}
const contactKey = (kind, value, country = '') => (kind === 'phone' ? phoneKey(value, country) : String(value).toLowerCase());

/** The country the business's own address or web address points to ('' when neither does), used to read and format a national phone number. */
export const profileCountry = (profile) => countryHint(profile?.business?.address?.value, profile?.website);

/**
 * One contact detail item (the id is stable for the same kind and value). `personal` marks an email address that looks like a private person's.
 * A phone number also carries `e164`, `country` and a `warning` when its country's number patterns do not recognise it. A detail that belongs to one
 * branch carries `locationId` / `locationName`; the sender's own booking, sales and contact destinations are never contact items (see profilePatch).
 */
function contactItem(kind, value, label, prov, extra = {}) {
  const country = extra.country || '';
  const v = contactValue(kind, value, country);
  if (!v) return null;
  const pages = kind === 'contact_page' || kind === 'contact_form';
  const ph = kind === 'phone' ? validatePhone(v, { country }) : null;
  return {
    id: `contact-${hashId(`${kind}:${contactKey(kind, v, country)}`)}`, kind, value: v, label: clip(label, 80), url: pages ? v : '', personal: kind === 'email' && validateEmail(v).personal, approved: false, provenance: prov,
    ...(ph && ph.e164 ? { e164: ph.e164 } : {}), ...(ph && ph.country ? { country: ph.country } : {}), ...(ph && ph.warning ? { warning: ph.warning } : {}),
    ...(extra.locationId ? { locationId: extra.locationId, locationName: clip(extra.locationName, 120) } : {}), ...(extra.contactType ? { contactType: clip(extra.contactType, 60) } : {}),
  };
}

/**
 * The contact details the site published beyond the main phone, email, address and hours (those stay in `business`): extra
 * phone numbers and emails, addresses and opening hours, the contact page and contact form addresses. Invalid values and repeats of the main ones
 * are left out; a detail tied to a branch keeps that branch (`locMap`: the worker's branch id -> the profile branch).
 */
function contactItems(bp, business, ctx, warnings, { country = '', locMap = new Map() } = {}) {
  const main = { phone: business.phone ? phoneKey(business.phone.value, country) : '', email: business.email ? String(business.email.value).toLowerCase() : '', address: business.address ? String(business.address.value).toLowerCase() : '' };
  const seen = new Set();
  const out = [];
  let invalid = 0;
  toList(bp.contactPoints ?? bp.contacts).forEach((raw) => {
    const r = rec(raw);
    const kind = CONTACT_KINDS.includes(r.kind) ? r.kind : '';
    if (!kind) return;
    const loc = locMap.get(String(r.locationId ?? r.location_id ?? '')) || null;
    const it = contactItem(kind, r.value, r.label, factOf(r.value, { ...ctx, sourceUrl: httpsUrl(r.sourceUrl ?? r.source_url) || ctx.sourceUrl, ...itemProv(r) }), { country, locationId: loc?.id, locationName: loc?.name, contactType: r.contactType ?? r.contact_type });
    if (!it) { invalid += 1; return; }
    const k = `${kind}|${contactKey(kind, it.value, country)}${it.locationId ? `|${it.locationId}` : ''}`;
    if (seen.has(k) || (kind === 'phone' && main.phone && phoneKey(it.value, country) === main.phone && !it.locationId) || (kind === 'email' && main.email && it.value === main.email && !it.locationId) || (kind === 'address' && it.value.toLowerCase() === main.address)) return;
    seen.add(k); out.push(it);
  });
  if (invalid) warnings.push(`${invalid} contact detail${invalid === 1 ? '' : 's'} found on the website did not look valid and ${invalid === 1 ? 'was' : 'were'} left out.`);
  return out;
}

/**
 * @param {object} raw  a discovery answer: the discover-assets job (`discoveredAssets`, `pagesCrawled`, ...) and/or a
 *                      business profile (`business_profile`, `businessProfile`, `profile`) from research/enrich/Beam.
 * @param {{websiteUrl?:string, scope?:string, locationId?:string, now?:string, jobId?:string, previousRevision?:number}} [opts]
 */
export function normalizeDiscovery(raw, opts = {}) {
  const r = rec(raw);
  const result = rec(r.result);
  const bp = adaptWorkerProfile(rec(r.business_profile || r.businessProfile || r.profile || result.business_profile || result.businessProfile));
  const prov = rec(bp._prov);   // per-field provenance the Beam worker supplied (see workerProfile.js)
  const site = normalizeWebsite(opts.websiteUrl || r.websiteUrl || r.website_url || bp.website);
  const observedAt = clip(opts.now || new Date().toISOString(), 40);
  const ctx = { sourceUrl: site.ok ? site.url : '', method: bp.method || 'page-text', observedAt, confidence: null };
  const warnings = [];

  const assetsRaw = [...toList(r.discoveredAssets), ...toList(r.discovered_assets), ...toList(result.discoveredAssets), ...toList(result.discovered_assets), ...toList(bp.assets)];
  const assets = dedupeAssets(assetsRaw.map((a) => normalizeAsset(a, ctx)).filter(Boolean)).slice(0, MAX.assets);

  const name = clip(bp.name || bp.businessName || bp.business_name, 120);
  const bf = (v, key) => factOf(v, ctx, rec(prov[key]).sourceUrl ? { sourceUrl: prov[key].sourceUrl, method: prov[key].method || ctx.method, confidence: prov[key].confidence ?? null } : {});
  const field = (v, key) => (v ? bf(v, key) : null);
  const business = {
    name: field(name, 'name'),
    tagline: field(clip(bp.tagline || bp.slogan, 160), 'tagline'),
    description: field(clip(bp.description || bp.about || bp.summary, 600), 'description'),
    industry: field(clip(bp.industry || bp.category, 80), 'industry'),
    phone: field(phone(bp.phone || bp.telephone), 'phone'),
    email: field(email(bp.email), 'email'),
    address: field(clip(bp.address || bp.location, 200), 'address'),
    hours: field(clip(bp.hours || bp.openingHours, 240), 'hours'),
  };

  if ((bp.phone || bp.telephone) && !business.phone) warnings.push('A phone number found on the website did not look valid and was left out.');
  if (bp.email && !business.email) warnings.push('An email address found on the website did not look valid and was left out.');

  const productsAll = dedupeItems(toList(bp.products).map((p) => {
    const e = entity(p, ctx, { prefix: 'prod' });
    if (!e) return null;
    const pr = rec(p);
    return { ...e, ...itemPrice(pr), buyUrl: httpsUrl(pr.buyUrl || pr.checkoutUrl || pr.purchaseUrl || pr.purchase_url) };
  }).filter(Boolean));
  const products = productsAll.slice(0, MAX.products);

  const servicesAll = dedupeItems(toList(bp.services).map((s) => {
    const e = entity(s, ctx, { prefix: 'svc' });
    if (!e) return null;
    const sr = rec(s);
    return { ...e, ...itemPrice(sr), bookingUrl: httpsUrl(sr.bookingUrl || sr.booking_url) };
  }).filter(Boolean));
  const services = servicesAll.slice(0, MAX.services);
  if (productsAll.length > products.length) warnings.push(`${productsAll.length - products.length} more products were found than can be reviewed here. The first ${products.length} are shown.`);
  if (servicesAll.length > services.length) warnings.push(`${servicesAll.length - services.length} more services were found than can be reviewed here. The first ${services.length} are shown.`);

  const offersAll = dedupeOffers(toList(bp.offers || bp.promotions).map((o) => offerItem(o, ctx)).filter(Boolean));
  const offers = offersAll.slice(0, MAX.offers);
  if (offersAll.length > offers.length) warnings.push(`${offersAll.length - offers.length} more offers were found than can be reviewed here. The first ${offers.length} are shown.`);

  const testimonialsAll = dedupeTestimonials(toList(bp.testimonials || bp.reviews).map((t) => {
    const tr = typeof t === 'string' ? { quote: t } : rec(t);
    const c = cleanTestimonial(tr, ctx);
    if (!c) return null;
    const { sourceUrl: src, ...rest } = c;
    return { ...rest, approved: false, provenance: factOf(c.quote, { ...ctx, sourceUrl: src || ctx.sourceUrl, ...itemProv(tr) }) };
  }).filter(Boolean));
  const testimonials = testimonialsAll.slice(0, MAX.testimonials);
  if (testimonialsAll.length > testimonials.length) warnings.push(`${testimonialsAll.length - testimonials.length} more customer quotes were found than can be reviewed here. The first ${testimonials.length} are shown.`);

  const faqs = toList(bp.faqs || bp.faq).map((f) => {
    const fr = rec(f);
    const q = clip(fr.q || fr.question, 200); const a = clip(fr.a || fr.answer, 600);
    return q && a ? { id: `faq-${hashId(q.toLowerCase())}`, q, a, source: 'site', approved: false, provenance: factOf(q, { ...ctx, sourceUrl: httpsUrl(fr.sourceUrl || fr.url) || ctx.sourceUrl, ...itemProv(fr) }) } : null;
  }).filter(Boolean).slice(0, MAX.faqs);

  const locationsAll = dedupeLocations(toList(bp.locations || bp.branches).map((l) => {
    const lr = rec(l);
    const c = cleanLocation(lr, ctx);
    if (!c) return null;
    const { sourceUrl: src, ...rest } = c;
    return { ...rest, sourceUrl: src, approved: false, provenance: factOf(c.name, { ...ctx, sourceUrl: src || ctx.sourceUrl, ...itemProv(lr) }) };
  }).filter(Boolean));
  const locations = locationsAll.slice(0, MAX.locations);
  if (locationsAll.length > locations.length) warnings.push(`${locationsAll.length - locations.length} more branches were found than can be reviewed here. The first ${locations.length} are shown.`);

  // Worker-only facts (see workerProfile.js): selling points, calls to action, videos, social links, extra structured lists.
  const sellingPoints = toList(bp.sellingPoints).map((sp) => {
    const sr = rec(sp); const text = clip(sr.text, 180);
    return text ? { id: `sell-${hashId(text.toLowerCase())}`, text, kind: clip(sr.kind, 20) || 'other', approved: false, provenance: factOf(text, { ...ctx, sourceUrl: httpsUrl(sr.sourceUrl) || ctx.sourceUrl, ...itemProv(sr) }) } : null;
  }).filter(Boolean).slice(0, 20);
  const ctas = toList(bp.ctas).map((c) => {
    const cr = rec(c); const url = httpsUrl(cr.url);
    const text = clip(cr.text, 80);
    return url ? { id: `cta-${hashId(url)}`, url, text, intent: ['booking', 'purchase', 'contact', 'quote'].includes(cr.intent) ? cr.intent : 'other', approved: false, provenance: factOf(url, { ...ctx, sourceUrl: httpsUrl(cr.sourceUrl) || ctx.sourceUrl, ...itemProv(cr) }) } : null;
  }).filter(Boolean).slice(0, 30);
  const videoRows = toList(bp.videoItems).length ? toList(bp.videoItems) : toList(bp.videos);
  const videosAll = dedupeVideos(videoRows.map((v) => videoItem(v, ctx)).filter(Boolean));
  const videos = videosAll.slice(0, MAX.videos);
  const skippedVideos = videoRows.length - videoRows.map((v) => videoItem(v, ctx)).filter(Boolean).length;
  if (skippedVideos > 0) warnings.push(`${skippedVideos} video address${skippedVideos === 1 ? ' was' : 'es were'} left out because it is not a secure (https) video link.`);
  if (videosAll.length > videos.length) warnings.push(`${videosAll.length - videos.length} more videos were found than can be reviewed here. The first ${videos.length} are shown.`);
  const locMap = new Map(toList(bp.locations || bp.branches).map((l, i) => [String(rec(l).locationId ?? rec(l).location_id ?? ''), locations.find((x) => x.name === (clip(rec(l).name || rec(l).label, 120) || clip(rec(l).address, 120)))]).filter(([k, v]) => k && v));
  const contactsAll = contactItems(bp, business, ctx, warnings, { country: countryHint(business.address?.value, bp.website), locMap });
  const contacts = contactsAll.slice(0, MAX.contacts);
  if (contactsAll.length > contacts.length) warnings.push(`${contactsAll.length - contacts.length} more contact details were found than can be reviewed here. The first ${contacts.length} are shown.`);
  // Published ratings, events, team members (name and role only), headlines and industry hints: shown and approvable, never turned into claims.
  const dedupe = (list, limit) => list.filter(Boolean).filter((it, i, all) => all.findIndex((o) => o.id === it.id) === i).slice(0, limit);
  const provOf = (r, label) => factOf(label, { ...ctx, sourceUrl: httpsUrl(r.sourceUrl) || ctx.sourceUrl, ...itemProv(r) });
  const ratings = dedupe(toList(bp.ratings).map((x) => {
    const r = rec(x); const value = numOrNull(r.value, 1000);
    if (value === null) return null;
    const best = numOrNull(r.best, 1000) || 5;
    if (value > best) return null;
    const reviewCount = numOrNull(r.reviewCount ?? r.ratingCount, 1e8);
    const itemName = clip(r.itemName, 120); const sourceName = clip(r.sourceName, 60);
    const publishedBy = r.publishedBy === 'third_party' ? 'third_party' : 'site';
    return { id: `rate-${hashId(`${r.kind}|${itemName}|${value}|${best}|${reviewCount}|${sourceName}`.toLowerCase())}`, label: ratingLabel(value, best, reviewCount), kind: clip(r.kind, 30), value, best, ...(numOrNull(r.worst, 1000) !== null ? { worst: numOrNull(r.worst, 1000) } : {}), ...(reviewCount !== null ? { reviewCount } : {}), itemName, sourceName, publishedBy, date: isoDate(r.date), approved: false, provenance: provOf(r, ratingLabel(value, best, reviewCount)) };
  }), WORKER_FACT_LIMITS.ratings);
  const events = dedupe(toList(bp.events).map((x) => {
    const r = rec(x); const name = clip(r.name, 120);
    if (!name) return null;
    const startDate = isoDate(r.startDate);
    return { id: `event-${hashId(`${name}|${startDate}`.toLowerCase())}`, name, startDate, endDate: isoDate(r.endDate), location: clip(r.location, 120), url: httpsUrl(r.url), description: clip(r.description, 300), status: clip(r.status, 30), approved: false, provenance: provOf(r, name) };
  }), WORKER_FACT_LIMITS.events);
  const team = dedupe(toList(bp.team).map((x) => {
    const r = rec(x); const name = clip(r.name, 100);
    return name ? { id: `team-${hashId(`${name}|${clip(r.role, 100)}`.toLowerCase())}`, name, role: clip(r.role, 100), approved: false, provenance: provOf(r, name) } : null;
  }), WORKER_FACT_LIMITS.team);
  const headlines = dedupe(toList(bp.headlines).map((x) => {
    const r = rec(x); const text = clip(r.text, 160);
    return text ? { id: `head-${hashId(text.toLowerCase())}`, text, subtext: clip(r.subtext, 200), kind: clip(r.kind, 20), approved: false, provenance: provOf(r, text) } : null;
  }), WORKER_FACT_LIMITS.headlines);
  const industryHints = dedupe(toList(bp.industryHints).map((x) => {
    const r = rec(x); const value = clip(r.value, 60);
    return value ? { id: `hint-${hashId(value.toLowerCase())}`, value, label: clip(r.label, 80) || value, kind: clip(r.kind, 20), approved: false, provenance: provOf(r, value) } : null;
  }), WORKER_FACT_LIMITS.industryHints);
  // A question the site published with no answer. Never approvable as a fact and never published: the owner writes the answer themselves.
  const openQuestions = dedupe(toList(bp.openQuestions).map((x) => {
    const r = rec(x); const question = clip(r.question, 200);
    return question ? { id: `oq-${hashId(question.toLowerCase())}`, question, approved: false, provenance: provOf(r, question) } : null;
  }), WORKER_FACT_LIMITS.openQuestions);
  const socialProfiles = Object.fromEntries(Object.entries(rec(bp.socialProfiles)).map(([k, v]) => [clip(k, 30).toLowerCase(), httpsUrl(v)]).filter(([k, v]) => k && v).slice(0, 12));
  const brandBp = rec(bp.brand);
  const brandText = (v, n) => clip(v, n);
  const extras = rec(bp.extras);
  const extraList = (v, prefix) => toList(v).map((x) => extraItem(x, prefix, ctx)).filter(Boolean).filter((it, i, all) => all.findIndex((o) => o.id === it.id) === i).slice(0, MAX_EXTRA_ITEMS);
  const workerMeta = rec(bp.workerMeta);

  const colorsRaw = [...toList(bp.colors), ...toList(rec(bp.brand).colors), ...(bp.brandColor ? [bp.brandColor] : [])];
  const colors = [...new Set(colorsRaw.map((c) => hex(typeof c === 'string' ? c : c?.hex)).filter(Boolean))].slice(0, MAX.colors);
  const fontsRaw = [...toList(bp.fonts), ...toList(rec(bp.brand).fonts)];
  const fonts = [...new Set(fontsRaw.map((f) => clip(typeof f === 'string' ? f : f?.family, 60)).filter(Boolean))].slice(0, MAX.fonts);

  const pagesCrawled = Number(r.pagesCrawled ?? r.pages_crawled ?? result.pagesCrawled ?? 0) || 0;
  if (!assets.length) warnings.push('No pictures were found on the pages that could be read.');
  if (!business.name) warnings.push('No business name was found. Type it in.');
  if (r.error || r.errorMessage) warnings.push(clip(r.errorMessage || r.error, 160));
  const scope = DISCOVERY_SCOPES.includes(opts.scope) ? opts.scope : (DISCOVERY_SCOPES.includes(r.depth) ? r.depth : 'quick');

  // Logo variants the worker reports (JSON-LD logo, logo-category images) join the pictures, unapproved like any other.
  const variantAssets = toList(brandBp.logoVariants).map((u) => normalizeAsset({ url: u, category: 'logo', sourcePage: brandBp.sourceUrl }, { ...ctx, method: 'worker' })).filter(Boolean);
  const withItems = linkItemImages(dedupeAssets([...assets, ...variantAssets]), products, services, ctx);
  const allAssets = withItems.slice(0, MAX.assets);
  if (withItems.length > allAssets.length) warnings.push(`${withItems.length - allAssets.length} more pictures were found than can be reviewed here. The first ${allAssets.length} are shown.`);
  const logo = allAssets.find((a) => a.isSiteLogo) || allAssets.find((a) => a.category === 'logo');
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id: `bp-${hashId(profileCacheKey({ website: site.ok ? site.url : '', locationId: opts.locationId, scope }) || observedAt)}`,
    revision: Math.max(0, Number(opts.previousRevision) || 0) + 1,
    website: site.ok ? site.url : '',
    locationId: clip(opts.locationId, 80),
    scope,
    jobId: clip(opts.jobId || r.jobId || r.job_id || r.id, 80),
    discoveredAt: observedAt,
    coverage: { pagesCrawled, assets: allAssets.length, products: products.length, services: services.length, offers: offers.length, testimonials: testimonials.length, faqs: faqs.length, locations: locations.length, videos: videos.length, contacts: contacts.length },
    warnings,
    business,
    products, services, offers, testimonials, faqs, locations,
    assets: allAssets,
    sellingPoints, ctas, videos, contacts, socialProfiles, ratings, events, team, headlines, industryHints, openQuestions,
    extras: { jobs: extraList(extras.jobs, 'job'), menuItems: extraList(extras.menuItems, 'menu'), listings: extraList(extras.listings, 'listing'), credentials: extraList(extras.credentials, 'cred') },
    workerMeta: { contentHash: clip(workerMeta.contentHash, 40), extractedAt: clip(workerMeta.extractedAt, 40), extractionMethod: clip(workerMeta.extractionMethod, 40), multiLocation: !!workerMeta.multiLocation },
    brand: {
      colors, fonts, logoId: logo?.id || '', tone: null,
      slogan: brandText(brandBp.slogan, 160), headline: brandText(brandBp.headline, 160), messaging: brandText(brandBp.messaging, 300),
      personality: brandText(brandBp.personality, 120), toneOfVoice: brandText(brandBp.toneOfVoice, 120),
      logoVariantIds: variantAssets.map((a) => a.id),
      source: brandBp.sourceUrl ? factOf('brand', { ...ctx, sourceUrl: httpsUrl(brandBp.sourceUrl) || ctx.sourceUrl, method: 'worker', confidence: typeof brandBp.confidence === 'number' ? brandBp.confidence : null }) : null,
    },
    approvedExtras: [],   // ids of the social links and brand wording the owner approved ("social.facebook", "brand.messaging" ...)
    manual: {},   // field path -> true once the owner typed it; refreshes never overwrite these
    dismissed: {},   // `products.<id>` / `services.<id>` / `offers.<id>` / `videos.<id>` / `contacts.<id>` -> true once the owner removed a found item; a refresh does not bring it back
    ownConfirmed: [],   // `business.email` / contact ids the owner confirmed are the BUSINESS's own address although it looks like a private person's
  };
}

// ---------------------------------------------------------------------------------------------------------------
// review, approval, manual edits

export const PROFILE_COLLECTIONS = ['products', 'services', 'offers', 'testimonials', 'faqs', 'locations', 'assets'];
const COLLECTIONS = PROFILE_COLLECTIONS;

/** Mark items approved by id. `ids` is a Set/array of item ids and business field names ("business.phone"). Never un-approves anything. */
export function approveProfile(profile, ids) {
  const want = new Set(toList(ids instanceof Set ? [...ids] : ids));
  const next = JSON.parse(JSON.stringify(profile));
  COLLECTIONS.forEach((c) => { next[c] = toList(next[c]).map((it) => (want.has(it.id) && !it.broken && !it.rejected ? { ...it, approved: true } : it)); });
  const confirmed = new Set(toList(profile.ownConfirmed));
  const blocked = (it, key) => (key === 'contacts' && it.personal === true && !confirmed.has(it.id)) || (key === 'ratings' && !aggregateShowable(it));   // an aggregate rating without its count or source is never approvable   // a private person's email needs the owner's "this is the business's own" first
  const withWorker = mapWorkerItems(next, (it, key) => (want.has(it?.id) && !it.broken && !it.rejected && !blocked(it, key) ? { ...it, approved: true } : it));
  const personalEmail = personalBusinessEmail(profile) && !confirmed.has('business.email');
  withWorker.approvedFields = [...new Set([...toList(profile.approvedFields), ...[...want].filter((i) => /^business\./.test(i) && !(i === 'business.email' && personalEmail))])];
  // Social links and brand wording: approved only when there is a value to approve.
  if (profile.approvedExtras !== undefined || [...want].some(isExtraApprovalId)) {
    withWorker.approvedExtras = [...new Set([...toList(profile.approvedExtras), ...[...want].filter((i) => isExtraApprovalId(i) && extraApprovalValue(profile, i))])];
  }
  return withWorker;
}

/** An owner edit of a business field: marks it manual so a refresh keeps it. */
export function editBusinessField(profile, field, value) {
  const check = validateBusinessField(field, value);
  if (!check.ok) return profile;   // an invalid phone number or email is never stored (the review shows why)
  const next = JSON.parse(JSON.stringify(profile));
  const v = check.value;
  next.business = { ...next.business, [field]: v ? makeFact(v, { method: 'manual', observedAt: new Date().toISOString(), kind: 'observed', sourceUrl: '' }) : null };
  next.manual = { ...rec(next.manual), [`business.${field}`]: true };
  next.approvedFields = [...new Set([...toList(next.approvedFields), `business.${field}`])];
  if (field === 'email') {   // a new address needs its own confirmation when it looks like a private person's
    next.ownConfirmed = toList(next.ownConfirmed).filter((i) => i !== 'business.email');
    if (v && validateEmail(v).personal) next.approvedFields = next.approvedFields.filter((f) => f !== 'business.email');
  }
  return next;
}

/** Is the business email of this profile one that looks like a private person's (free-mail provider, first.last)? */
export function personalBusinessEmail(profile) {
  const v = profile?.business?.email?.value;
  return !!v && validateEmail(v).personal;
}

/**
 * Check what the owner typed into one business field before it is stored. Phone and email are validated; everything else is text.
 * @returns {{ok:true,value:string,display?:string,personal?:boolean,error:''}|{ok:false,value:string,error:string}}
 */
export function validateBusinessField(field, raw) {
  const v = clip(raw, 600);
  if (!v) return { ok: true, value: '', error: '' };   // clearing a field is always allowed
  if (field === 'phone') { const r = validatePhone(v); return r.ok ? { ok: true, value: r.value, display: r.display, error: '' } : { ok: false, value: v, error: r.error }; }
  if (field === 'email') { const r = validateEmail(v); return r.ok ? { ok: true, value: r.value, personal: r.personal, error: '' } : { ok: false, value: v, error: r.error }; }
  return { ok: true, value: v, error: '' };
}

/**
 * An item the owner typed in because the website had none (a service, product, offer or branch). It is marked manual, so a refresh
 * never removes or renames it, and it starts approved because the owner wrote it. Nothing is invented: a blank name adds nothing.
 */
export const MANUAL_COLLECTIONS = Object.freeze(['services', 'products', 'offers', 'locations']);
const MANUAL_PREFIX = { services: 'svc', products: 'prod', offers: 'offer', locations: 'loc' };
export function addManualItem(profile, coll, name, { now = new Date().toISOString() } = {}) {
  const label = clip(name, 120);
  if (!label || !MANUAL_COLLECTIONS.includes(coll) || !profile || typeof profile !== 'object') return profile;
  if (toList(profile[coll]).some((i) => nameKey(i.name) === nameKey(label))) return profile;   // already there (same name, ignoring case and punctuation)
  const id = `${MANUAL_PREFIX[coll]}-${hashId(`manual:${coll}:${label.toLowerCase()}`)}`;
  const item = { id, name: label, approved: true, description: '', image: '', images: [], url: '', provenance: makeFact(label, { method: 'manual', observedAt: now, kind: 'observed' }), ...(coll === 'locations' ? { address: '', phone: '', hours: '' } : {}), ...(coll === 'products' ? { price: null, currency: '', priceText: '', buyUrl: '' } : {}), ...(coll === 'services' ? { price: null, currency: '', priceText: '', bookingUrl: '' } : {}), ...(coll === 'offers' ? { terms: '', discount: '', discountPercent: null, discountAmount: '', promoCode: '', limited: false, priceText: '', availability: '', linkApproved: false, startsAt: '', endsAt: '', validText: '', validity: 'unknown' } : {}) };
  return { ...profile, [coll]: [...toList(profile[coll]), item].slice(0, MAX[coll] || 40), manual: { ...rec(profile.manual), [`${coll}.${id}`]: true } };
}

export const CATALOG_COLLECTIONS = Object.freeze(['products', 'services']);
/** Lists whose found items the owner can remove; a removed one is remembered in `dismissed` so a refresh does not bring it back. */
export const DISMISSABLE_COLLECTIONS = Object.freeze(['products', 'services', 'offers', 'videos', 'contacts', 'locations', 'testimonials', 'faqs']);

/**
 * An owner edit of one product or service: name, description, price, currency, address of its page, main picture. The item is marked
 * manual so a refresh keeps what the owner typed. An empty price clears it (a price is never invented). Unknown keys are ignored.
 */
export function editItem(profile, coll, id, patch) {
  if (!profile || !CATALOG_COLLECTIONS.includes(coll) || !patch || typeof patch !== 'object') return profile;
  if (!toList(profile[coll]).some((i) => i.id === id)) return profile;
  const p = rec(patch);
  const apply = (it) => {
    const next = { ...it };
    if ('name' in p && clip(p.name, 120)) next.name = clip(p.name, 120);
    if ('description' in p) next.description = clip(p.description, 400);
    if ('price' in p) {
      const n = money(p.price);
      next.price = n;
      next.priceText = '';
      if (n == null) next.currency = ''; else if ('currency' in p) next.currency = currency(p.currency);
    } else if ('currency' in p && next.price != null) { next.currency = currency(p.currency); next.priceText = ''; }
    if ('url' in p) next.url = httpsUrl(p.url);
    // The link a card may show (the buy or booking address, else the item's own page) only after the owner says so. Clearing the link clears the OK.
    if ('linkApproved' in p) next.linkApproved = p.linkApproved === true && !!(next.buyUrl || next.bookingUrl || next.url);
    if (!(next.buyUrl || next.bookingUrl || next.url)) next.linkApproved = false;
    if ('image' in p) { const u = httpsUrl(p.image); next.images = u ? [u, ...toList(it.images).filter((x) => x !== u)].slice(0, MAX_ITEM_IMAGES) : toList(it.images).slice(1); next.image = next.images[0] || ''; }
    return next;
  };
  return { ...profile, [coll]: toList(profile[coll]).map((i) => (i.id === id ? apply(i) : i)), manual: { ...rec(profile.manual), [`${coll}.${id}`]: true } };
}

/**
 * Take a product or service out of the profile. A found item is remembered in `dismissed` so a refresh does not bring it back;
 * one the owner typed is simply gone. Pictures that belonged to it stay in the picture list, unlinked.
 */
export function removeItem(profile, coll, id) {
  if (!profile || !DISMISSABLE_COLLECTIONS.includes(coll)) return profile;
  const item = toList(profile[coll]).find((i) => i.id === id);
  if (!item) return profile;
  const manual = { ...rec(profile.manual) };
  const typed = item.provenance?.method === 'manual';
  delete manual[`${coll}.${id}`];
  return {
    ...profile,
    [coll]: toList(profile[coll]).filter((i) => i.id !== id),
    assets: CATALOG_COLLECTIONS.includes(coll) ? toList(profile.assets).map((a) => (a.linkedTo?.coll === coll && a.linkedTo.id === id ? (({ linkedTo, ...rest }) => rest)(a) : a)) : profile.assets,
    ownConfirmed: toList(profile.ownConfirmed).filter((i) => i !== id),
    manual,
    dismissed: typed ? rec(profile.dismissed) : { ...rec(profile.dismissed), [`${coll}.${id}`]: true },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// offers, videos and contact details: owner edits (Task 03)

const mark = (profile, coll, id) => ({ ...rec(profile.manual), [`${coll}.${id}`]: true });
const dateOrBlank = (v) => { const s = clip(v, 40); return !s ? '' : (isoDate(s) || null); };

/**
 * An owner edit of one offer: title, the terms as written, the discount, the promo code, the start and end date, the address of its page.
 * The offer becomes manual, so a refresh keeps what was typed. A date that is not a real date is refused (`error`); an empty one clears it.
 * @returns {{profile:object, error?:string}}
 */
export function editOffer(profile, id, patch) {
  if (!profile || !toList(profile.offers).some((o) => o.id === id) || !patch || typeof patch !== 'object') return { profile };
  const p = rec(patch);
  let error = '';
  const apply = (o) => {
    const next = { ...o };
    if ('name' in p && clip(p.name, 120)) next.name = clip(p.name, 120);
    if ('terms' in p) next.terms = clip(p.terms, 300);
    if ('discount' in p) next.discount = clip(p.discount, 80);
    if ('promoCode' in p) next.promoCode = clip(p.promoCode, 30);
    if ('description' in p) next.description = clip(p.description, 400);
    if ('url' in p) { next.url = httpsUrl(p.url); next.linkApproved = !!next.url; }   // a link the owner typed is the owner's own choice
    if ('linkApproved' in p) next.linkApproved = p.linkApproved === true && !!next.url;
    if ('image' in p) { next.image = httpsUrl(p.image); next.images = next.image ? [next.image] : []; }
    if ('priceText' in p) {
      const raw = clip(p.priceText, 60); const n = raw ? money(raw) : null;
      if (raw && n === null) error = 'Enter the price as a number, for example 49.00';
      else { if (n === null) { delete next.price; delete next.currency; } else next.price = n; next.priceText = raw; }
    }
    if ('currency' in p) { const c = currency(p.currency); if (clip(p.currency, 3) && !c) error = 'Use a three-letter currency code, for example USD'; else if (next.price != null) next.currency = c; }
    if ('discountPercent' in p) {
      const raw = String(p.discountPercent ?? '').trim();
      const n = raw === '' ? null : Number(raw);
      if (raw !== '' && !(Number.isFinite(n) && n > 0 && n <= 100)) error = 'Enter the discount percentage as a number from 1 to 100';
      else next.discountPercent = n;
    }
    if ('discountAmount' in p) next.discountAmount = clip(p.discountAmount, 20);
    ['startsAt', 'endsAt'].forEach((k) => {
      if (!(k in p)) return;
      const d = dateOrBlank(p[k]);
      if (d === null) error = 'Enter the date as year-month-day, for example 2026-12-31';
      else next[k] = d;
    });
    next.validity = next.endsAt ? 'dated' : 'unknown';
    if ('startsAt' in p || 'endsAt' in p) next.validText = [next.startsAt, next.endsAt].filter(Boolean).join(' to ');
    return next;
  };
  const out = { ...profile, offers: toList(profile.offers).map((o) => (o.id === id ? apply(o) : o)), manual: mark(profile, 'offers', id) };
  return error ? { profile, error } : { profile: out };
}

/**
 * Questions and answers (VP-020). An owner edit of one FAQ: the question and the answer exactly as typed (never rewritten or shortened for the owner); both must stay
 * non-empty. The FAQ becomes manual, so a refresh keeps what was typed.
 * @returns {{profile:object, error?:string}}
 */
const qKey = (v) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();   // letters of any script count, so two questions in Thai or Arabic are not the same question
export function editFaq(profile, id, patch) {
  if (!profile || !toList(profile.faqs).some((f) => f.id === id) || !patch || typeof patch !== 'object') return { profile };
  const p = rec(patch);
  let error = '';
  const apply = (f) => {
    const next = { ...f };
    if ('q' in p) { const q = clip(p.q, 200); if (!q) error = 'A question needs some words'; else next.q = q; }
    if ('a' in p) { const a = clip(p.a, 600); if (!a) error = 'An answer needs some words'; else next.a = a; }
    if (!error && toList(profile.faqs).some((o) => o.id !== id && qKey(o.q) === qKey(next.q))) error = 'That question is already in the list';
    return next;
  };
  const out = { ...profile, faqs: toList(profile.faqs).map((f) => (f.id === id ? apply(f) : f)), manual: mark(profile, 'faqs', id) };
  return error ? { profile, error } : { profile: out };
}

/**
 * Add a question and answer the owner typed. It is approved (the owner wrote it), marked manual and capped like found ones; a question already listed is refused.
 * @returns {{profile:object, error?:string, id?:string}}
 */
export function addFaq(profile, question, answer, { now = new Date().toISOString() } = {}) {
  if (!profile || typeof profile !== 'object') return { profile };
  const q = clip(question, 200); const a = clip(answer, 600);
  if (!q) return { profile, error: 'Type the question' };
  if (!a) return { profile, error: 'Type the answer' };
  const list = toList(profile.faqs);
  if (list.some((f) => qKey(f.q) === qKey(q))) return { profile, error: 'That question is already in the list' };
  if (list.length >= PROFILE_LIMITS.faqs) return { profile, error: `You can keep up to ${PROFILE_LIMITS.faqs} questions. Remove one first.` };
  const id = `faq-${hashId(`manual:${q.toLowerCase()}`)}`;
  const item = { id, q, a, source: 'manual', approved: true, provenance: makeFact(q, { method: 'manual', observedAt: now, kind: 'observed' }) };
  const gone = { ...rec(profile.dismissed) }; delete gone[`faqs.${id}`];
  return { profile: { ...profile, faqs: [...list, item], dismissed: gone, manual: mark(profile, 'faqs', id) }, id };
}

/** The owner's own title for a found video; the video becomes manual so a refresh keeps it. */
export function editVideo(profile, id, patch) {
  if (!profile || !toList(profile.videos).some((v) => v.id === id) || !patch || typeof patch !== 'object') return profile;
  const apply = (v) => ({ ...v, ...('title' in patch ? { title: clip(patch.title, 120) } : {}) });
  return { ...profile, videos: toList(profile.videos).map((v) => (v.id === id ? apply(v) : v)), manual: mark(profile, 'videos', id) };
}

/** Does this video already exist in the profile (same file, or the same YouTube / Vimeo / Wistia video under another address)? */
const sameVideo = (a, b) => (classifyVideoUrl(a)?.key || a) === (classifyVideoUrl(b)?.key || b);

/**
 * Add a video by its address. Only an https address of a video file or a YouTube / Vimeo / Wistia video is accepted, and one that is
 * already listed is not added twice. The video is the owner's own entry (manual) but still starts NOT approved and with no rights
 * decision: it reaches a page only after the owner approves it and says they own it or have a licence.
 * @returns {{profile:object, error?:string, id?:string}}
 */
export function addVideoByUrl(profile, input, { title = '', now = new Date().toISOString() } = {}) {
  if (!profile || typeof profile !== 'object') return { profile };
  const raw = clip(input, 2100);
  if (!raw) return { profile, error: 'Paste the address of a video' };
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) return { profile, error: 'Use a normal web address (https://...)' };
  const url = httpsUrl(raw);
  if (!url) return { profile, error: /^http:\/\//i.test(raw) ? 'Use a secure address that starts with https://' : 'That does not look like a web address' };
  const c = classifyVideoUrl(url);
  if (!c) return { profile, error: 'That address is not a video file (.mp4, .webm, .mov, .m3u8) or a YouTube, Vimeo or Wistia video' };
  const list = toList(profile.videos);
  const had = list.find((v) => sameVideo(v.url, url));
  if (had) return { profile, error: 'That video is already in the list', id: had.id };
  if (list.length >= PROFILE_LIMITS.videos) return { profile, error: `You can keep up to ${PROFILE_LIMITS.videos} videos. Remove one first.` };
  const ctx = { sourceUrl: '', method: 'manual', observedAt: now, confidence: null };
  const item = { ...videoItem({ url, title }, ctx), provenance: makeFact(url, { method: 'manual', observedAt: now, kind: 'observed' }) };
  const gone = { ...rec(profile.dismissed) }; delete gone[`videos.${item.id}`];   // typing a removed video back in is a decision to have it
  return { profile: { ...profile, videos: [...list, item], dismissed: gone, manual: mark(profile, 'videos', item.id) }, id: item.id };
}

/** Rights decision for a video: only `owned` or `licensed` let it reach a page; `rejected` also un-approves it. */
export function setVideoRights(profile, id, rights) {
  if (!RIGHTS.includes(rights)) return profile;
  return { ...profile, videos: toList(profile.videos).map((v) => (v.id !== id ? v : { ...v, rights, rejected: rights === 'rejected', ...(rights === 'rejected' ? { approved: false } : {}) })) };
}

/**
 * Check a contact detail the owner typed. `value` is the cleaned form; `personal` is true for an email that looks like a private person's.
 * @returns {{ok:boolean, value:string, error:string, personal?:boolean, display?:string}}
 */
export function validateContactValue(kind, raw, country = '') {
  if (!CONTACT_KINDS.includes(kind)) return { ok: false, value: '', error: 'Choose what kind of detail it is' };
  const v = clip(raw, 400);
  if (!v) return { ok: false, value: '', error: 'Enter the detail' };
  if (kind === 'phone') { const r = validatePhone(v, { country }); return r.ok ? { ok: true, value: r.e164 && country ? r.e164 : r.value, display: r.display, error: '', ...(r.warning ? { warning: r.warning } : {}) } : { ok: false, value: v, error: r.error }; }
  if (kind === 'email') { const r = validateEmail(v); return r.ok ? { ok: true, value: r.value, personal: r.personal, error: '' } : { ok: false, value: v, error: r.error }; }
  if (kind === 'contact_page' || kind === 'contact_form') { const u = httpsUrl(v); return u ? { ok: true, value: u, error: '' } : { ok: false, value: v, error: 'Use a web address that starts with https://' }; }
  return { ok: true, value: contactValue(kind, v, country), error: '' };
}

/** Add a contact detail the owner typed (a phone, email, address, opening hours, contact page or contact form). Starts approved only when it is not an email that looks private. */
export function addContact(profile, kind, value, { label = '', now = new Date().toISOString() } = {}) {
  if (!profile || typeof profile !== 'object') return { profile };
  const country = profileCountry(profile);
  const check = validateContactValue(kind, value, country);
  if (!check.ok) return { profile, error: check.error };
  const item = contactItem(kind, check.value, label, makeFact(check.value, { method: 'manual', observedAt: now, kind: 'observed' }), { country });
  const list = toList(profile.contacts);
  if (list.some((c) => c.id === item.id)) return { profile, error: 'That detail is already in the list', id: item.id };
  if (list.length >= PROFILE_LIMITS.contacts) return { profile, error: `You can keep up to ${PROFILE_LIMITS.contacts} contact details. Remove one first.` };
  const gone = { ...rec(profile.dismissed) }; delete gone[`contacts.${item.id}`];
  return { profile: { ...profile, contacts: [...list, { ...item, approved: !item.personal }], dismissed: gone, manual: mark(profile, 'contacts', item.id) }, id: item.id };
}

/** Change a contact detail's value or label. The item gets its id from the new value, so it stays one entry; a refresh keeps it. */
export function editContact(profile, id, patch) {
  const was = toList(profile?.contacts).find((c) => c.id === id);
  if (!was || !patch || typeof patch !== 'object') return { profile };
  const p = rec(patch);
  let value = was.value;
  if ('value' in p) {
    const check = validateContactValue(was.kind, p.value, profileCountry(profile));
    if (!check.ok) return { profile, error: check.error };
    value = check.value;
  }
  const fresh = contactItem(was.kind, value, 'label' in p ? p.label : was.label, was.provenance?.method === 'manual' ? was.provenance : makeFact(value, { ...was.provenance, method: 'manual' }), { country: profileCountry(profile), locationId: was.locationId, locationName: was.locationName, contactType: was.contactType });
  if (toList(profile.contacts).some((c) => c.id === fresh.id && c.id !== id)) return { profile, error: 'That detail is already in the list' };
  const changedValue = fresh.value !== was.value;
  const next = { ...fresh, approved: changedValue && fresh.personal ? false : was.approved, provenance: { ...was.provenance, ...(changedValue ? { value, method: 'manual' } : {}) } };
  const manual = { ...rec(profile.manual) }; delete manual[`contacts.${id}`]; manual[`contacts.${next.id}`] = true;
  // A found detail the owner corrected is not brought back with its old value by the next read of the website.
  const dismissed = was.provenance?.method !== 'manual' && next.id !== id ? { ...rec(profile.dismissed), [`contacts.${id}`]: true } : rec(profile.dismissed);
  return { profile: { ...profile, contacts: toList(profile.contacts).map((c) => (c.id === id ? next : c)), dismissed, manual, ownConfirmed: changedValue ? toList(profile.ownConfirmed).filter((i) => i !== id) : toList(profile.ownConfirmed) } };
}

/**
 * "This is the business's own address, not a private person's": needed before an email that looks personal can be approved.
 * `id` is `business.email` or a contact id. Taking it back also un-approves the address.
 */
export function confirmOwnAddress(profile, id, on) {
  if (!profile) return profile;
  const has = toList(profile.ownConfirmed).filter((i) => i !== id);
  const out = { ...profile, ownConfirmed: on ? [...has, id].slice(0, 40) : has };
  if (!on) {
    if (id === 'business.email') out.approvedFields = toList(profile.approvedFields).filter((f) => f !== 'business.email');
    else out.contacts = toList(profile.contacts).map((c) => (c.id === id ? { ...c, approved: false } : c));
  }
  return out;
}

/** Contact details of the profile that the owner may approve without extra confirmation (every kind except a personal-looking email). */
export const needsOwnConfirmation = (profile, item) => !!item && item.kind === 'email' && item.personal === true && !toList(profile?.ownConfirmed).includes(item.id);

/** A picture's link to the item it came from, as `{ coll, id, name }` (or null). */
export function linkedItemOf(profile, asset) {
  const l = asset?.linkedTo;
  if (!l) return null;
  const it = toList(profile?.[l.coll]).find((i) => i.id === l.id);
  return it ? { coll: l.coll, id: it.id, name: it.name } : null;
}

/** Pictures grouped for the picture grid: `[category, count]` for every category present, most common first. */
export function assetCategoryCounts(profile) {
  const m = new Map();
  toList(profile?.assets).forEach((a) => m.set(a.category, (m.get(a.category) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * The owner's answer to "may we show this customer quote?". Only an explicit `granted` lets a testimonial reach a
 * page; taking permission away also un-approves it. Anything else is stored as `unconfirmed`.
 */
export function setTestimonialPermission(profile, id, granted) {
  return { ...profile, testimonials: toList(profile.testimonials).map((t) => (t.id !== id ? t : { ...t, permission: granted === true ? 'granted' : 'unconfirmed', ...(granted === true ? {} : { approved: false }) })) };
}

/** Items the owner has approved and rights-cleared, ready to publish. Testimonials need permission; third-party assets need a rights decision. */
export function publishable(profile) {
  const ok = (it) => it.approved;
  return {
    products: toList(profile.products).filter(ok),
    services: toList(profile.services).filter(ok),
    offers: toList(profile.offers).filter(ok),
    faqs: toList(profile.faqs).filter(ok),
    locations: toList(profile.locations).filter(ok),
    testimonials: toList(profile.testimonials).filter(quoteUsable),
    videos: toList(profile.videos).filter((v) => v.approved && !v.rejected && ['owned', 'licensed'].includes(v.rights)),
    contacts: toList(profile.contacts).filter((c) => c.approved && !needsOwnConfirmation(profile, c)),
    assets: toList(profile.assets).filter((a) => a.approved && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights)),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// refresh

const itemLabel = (i) => i.name || i.title || i.q || i.quote || i.value || i.url;
const brief = (f) => (f && typeof f === 'object' && 'value' in f ? f.value : f ?? null);

/**
 * Compare two revisions field by field. `manual` (the previous profile's manual map) always wins: a manually edited
 * field is reported as `kept`, never as a change to apply.
 * @returns {{path:string,kind:'added'|'removed'|'changed'|'kept',before:any,after:any}[]}
 */
export function diffProfiles(prev, next, manual = rec(prev?.manual)) {
  const out = [];
  const keys = new Set([...Object.keys(rec(prev?.business)), ...Object.keys(rec(next?.business))]);
  keys.forEach((k) => {
    const [a, b] = [brief(prev?.business?.[k]), brief(next?.business?.[k])];
    const path = `business.${k}`;
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    if (manual[path]) { out.push({ path, kind: 'kept', before: a, after: b }); return; }
    out.push({ path, kind: a == null ? 'added' : b == null ? 'removed' : 'changed', before: a, after: b });
  });
  [...COLLECTIONS, 'videos', 'contacts'].forEach((c) => {
    const before = new Map(toList(prev?.[c]).map((i) => [i.id, i]));
    const gone = rec(prev?.dismissed);   // products and services the owner removed are not offered back as new
    const after = new Map(toList(next?.[c]).filter((i) => !gone[`${c}.${i.id}`]).map((i) => [i.id, i]));
    after.forEach((item, id) => {
      if (!before.has(id)) out.push({ path: `${c}.${id}`, kind: 'added', before: null, after: itemLabel(item) });
      else {
        const [x, y] = [before.get(id), item];
        const sig = (i) => JSON.stringify([i.description, i.price, i.currency, (i.images || []).join(), i.endsAt, i.startsAt, i.terms, i.a, i.address, i.hours, i.alt, i.title, i.value, i.label, i.phone, i.email, i.mapUrl, i.pageUrl, i.quote, i.by, i.authorRole, i.authorCompany, i.rating && i.rating.value]);
        if (sig(x) !== sig(y)) out.push({ path: `${c}.${id}`, kind: manual[`${c}.${id}`] ? 'kept' : 'changed', before: itemLabel(x), after: itemLabel(y) });
      }
    });
    before.forEach((item, id) => { if (!after.has(id) && !(manual[`${c}.${id}`] && item.provenance?.method === 'manual')) out.push({ path: `${c}.${id}`, kind: 'removed', before: itemLabel(item), after: null }); });
  });
  return out;
}

/**
 * Merge a refreshed profile into the previous one: new/changed items arrive unapproved, approved flags and manual
 * edits of unchanged items are kept. The revision goes up by one.
 */
export function mergeRefresh(prev, next) {
  const merged = JSON.parse(JSON.stringify(next));
  const manual = rec(prev.manual);
  merged.manual = { ...manual };
  Object.keys(manual).forEach((path) => {
    const [group, field] = path.split('.');
    if (group === 'business' && prev.business?.[field]) merged.business[field] = prev.business[field];
  });
  COLLECTIONS.forEach((c) => {
    const old = new Map(toList(prev[c]).map((i) => [i.id, i]));
    merged[c] = toList(merged[c]).map((i) => (old.has(i.id) ? carryDecisions(i, old.get(i.id), manual, c) : i));
    merged[c] = keepTypedItems(merged[c], prev[c], manual, c);
  });
  merged.dismissed = { ...rec(prev.dismissed), ...rec(merged.dismissed) };
  DISMISSABLE_COLLECTIONS.forEach((c) => { if (Array.isArray(merged[c])) merged[c] = merged[c].filter((i) => !merged.dismissed[`${c}.${i.id}`]); });
  const out = carryFactLists(prev, carryWorkerDecisions(prev, merged));
  out.approvedFields = toList(prev.approvedFields);
  out.revision = (Number(prev.revision) || 0) + 1;
  return out;
}

/** The owner's decisions on selling points, calls to action, videos and extra facts, laid over a fresh read; social links and wording stay ticked only while their value is unchanged. */
function carryWorkerDecisions(prev, merged) {
  const old = new Map();
  mapWorkerItems(prev, (it, k) => { if (it?.id) old.set(`${k}|${it.id}`, it); return it; });
  const out = mapWorkerItems(merged, (it, k) => {
    const was = old.get(`${k}|${it?.id}`);
    if (!was) return it;
    const next = { ...it, approved: !!was.approved && !was.rejected && !was.broken };
    if (was.rights) next.rights = was.rights;
    if (was.rejected) next.rejected = true;
    return next;
  });
  out.approvedExtras = toList(prev.approvedExtras).filter((id) => {
    const now = extraApprovalValue(merged, id);
    return !!now && now === extraApprovalValue(prev, id);
  });
  return out;
}

/** Items the owner typed in by hand are theirs: a fresh read of the website never removes them. */
function keepTypedItems(list, prevList, manual, coll) {
  const out = toList(list);
  const have = new Set(out.map((i) => i.id));
  const labelOf = (i) => String(i.name || i.quote || i.q || '').toLowerCase();
  const names = new Set(out.map(labelOf));
  toList(prevList).forEach((i) => {
    if (manual[`${coll}.${i.id}`] && i.provenance?.method === 'manual' && !have.has(i.id) && !names.has(labelOf(i))) out.push(i);
  });
  return out;
}

/** The owner's decisions on one item (approval, rights, permission, rejection, a typed name) laid over a freshly read copy of it. */
function carryDecisions(fresh, old, manual, coll) {
  const out = { ...fresh, approved: !!old.approved };
  if (old.rights) out.rights = old.rights;
  if (old.permission) out.permission = old.permission;
  if (old.platformPermission) out.platformPermission = old.platformPermission;
  if (coll === 'testimonials' && old.edited) { out.edited = true; out.originalQuote = old.originalQuote; out.quote = old.quote; }
  if (coll === 'testimonials' && manual[`${coll}.${old.id}`]) ['by', 'authorRole', 'authorCompany', 'useAuthorImage'].forEach((k) => { if (k in old) out[k] = old[k]; });
  if (coll === 'locations' && manual[`${coll}.${old.id}`]) ['address', 'city', 'region', 'postalCode', 'country', 'phone', 'email', 'hours', 'hoursStructured', 'mapUrl', 'pageUrl', 'geo', 'timezone'].forEach((k) => { if (k in old) out[k] = old[k]; });
  if (old.rejected) out.rejected = true;
  if (old.broken) out.broken = true;
  // The owner's OK to show a product's or service's link holds only while the link is the one they saw.
  if (old.linkApproved === true && ['products', 'services'].includes(coll) && (old.buyUrl || old.bookingUrl || old.url) === (out.buyUrl || out.bookingUrl || out.url)) out.linkApproved = true;
  if (manual[`${coll}.${old.id}`] && old.name) out.name = old.name;
  if (manual[`${coll}.${old.id}`] && ['products', 'services'].includes(coll)) {
    ['description', 'price', 'currency', 'priceText', 'url', 'images', 'image'].forEach((k) => { if (k in old) out[k] = old[k]; });
  }
  if (manual[`${coll}.${old.id}`] && coll === 'offers') {
    ['terms', 'discount', 'promoCode', 'startsAt', 'endsAt', 'validText', 'validity', 'url'].forEach((k) => { if (k in old) out[k] = old[k]; });
  }
  if (manual[`${coll}.${old.id}`] && coll === 'faqs') ['q', 'a'].forEach((k) => { if (k in old) out[k] = old[k]; });   // a question or answer the owner edited stays as typed
  if (old.linkedTo && !out.linkedTo) out.linkedTo = old.linkedTo;
  if (out.broken || out.rejected) out.approved = false;
  return out;
}

/**
 * Videos and contact details after a fresh read: what the owner removed stays removed, what the owner typed (a video address, a
 * contact detail, a changed title / value) stays, and the ticks, rights and confirmations are kept (carryWorkerDecisions did the ticks).
 */
function carryFactLists(prev, merged) {
  const out = { ...merged };
  const gone = rec(out.dismissed);
  const manual = rec(out.manual);
  ['videos', 'contacts'].forEach((coll) => {
    const old = new Map(toList(prev[coll]).map((i) => [i.id, i]));
    const list = toList(out[coll]).filter((i) => !gone[`${coll}.${i.id}`]).map((i) => {
      const was = old.get(i.id);
      if (!was || !manual[`${coll}.${i.id}`]) return i;
      return coll === 'videos' ? { ...i, title: was.title } : { ...i, label: was.label };
    });
    const have = new Set(list.map((i) => i.id));
    const keys = new Set(list.map((i) => (coll === 'videos' ? classifyVideoUrl(i.url)?.key || i.url : `${i.kind}|${contactKey(i.kind, i.value)}`)));
    toList(prev[coll]).forEach((i) => {
      const key = coll === 'videos' ? classifyVideoUrl(i.url)?.key || i.url : `${i.kind}|${contactKey(i.kind, i.value)}`;
      if (manual[`${coll}.${i.id}`] && i.provenance?.method === 'manual' && !have.has(i.id) && !keys.has(key) && !gone[`${coll}.${i.id}`]) list.push(i);
    });
    out[coll] = list.slice(0, MAX[coll]);
  });
  const ids = new Set([...toList(out.videos), ...toList(out.contacts)].map((i) => i.id));
  out.ownConfirmed = toList(prev.ownConfirmed).filter((i) => i === 'business.email' ? validateEmail(out.business?.email?.value || '').ok && out.business?.email?.value === prev.business?.email?.value : ids.has(i));
  // A contact detail whose value changed on the website is not carried over as approved if it is now personal-looking and unconfirmed.
  out.contacts = toList(out.contacts).map((c) => (needsOwnConfirmation(out, c) ? { ...c, approved: false } : c));
  return out;
}

/**
 * Lay the owner's decisions made on an earlier (partial) read of the same website over the full result: ticks, rights,
 * permissions, rejections and typed values are kept for everything that still exists; items that are gone are dropped;
 * new items arrive unapproved. A ticked business fact stays ticked only while its value is the same (or the owner typed it).
 */
export function mergeOwnerDecisions(prev, next) {
  if (!prev) return next;
  if (!next) return prev;
  const merged = JSON.parse(JSON.stringify(next));
  const manual = { ...rec(next.manual), ...rec(prev.manual) };
  merged.manual = manual;
  Object.keys(rec(prev.business)).forEach((k) => { if (manual[`business.${k}`] && prev.business[k]) merged.business[k] = prev.business[k]; });
  merged.approvedFields = toList(prev.approvedFields).filter((path) => {
    const k = String(path).replace(/^business\./, '');
    const now = merged.business?.[k];
    return !!now && (!!manual[path] || JSON.stringify(brief(now)) === JSON.stringify(brief(prev.business?.[k])));
  });
  COLLECTIONS.forEach((c) => {
    const old = new Map(toList(prev[c]).map((i) => [i.id, i]));
    merged[c] = toList(merged[c]).map((i) => (old.has(i.id) ? carryDecisions(i, old.get(i.id), manual, c) : i));
    merged[c] = keepTypedItems(merged[c], prev[c], manual, c);
  });
  merged.dismissed = { ...rec(prev.dismissed), ...rec(merged.dismissed) };
  DISMISSABLE_COLLECTIONS.forEach((c) => { if (Array.isArray(merged[c])) merged[c] = merged[c].filter((i) => !merged.dismissed[`${c}.${i.id}`]); });
  return carryFactLists(prev, carryWorkerDecisions(prev, merged));
}

const ITEM_WORD = { products: 'product', services: 'service', offers: 'offer', testimonials: 'testimonial', faqs: 'question', locations: 'branch', assets: 'picture', videos: 'video', contacts: 'contact detail' };
const FIELD_WORD = { name: 'business name', tagline: 'tagline', description: 'description', industry: 'industry', phone: 'phone', email: 'email', address: 'address', hours: 'opening hours' };
const readable = (v) => { const s = String(v ?? ''); try { const u = new URL(s); return u.protocol === 'https:' ? decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || u.hostname) : s; } catch { return s; } };

/**
 * A change from diffProfiles in plain words: `{verb, what, detail}`. Never exposes an internal id.
 * "Changed: phone (a to b)", "New: service \"Wine pairing\"", "Gone: picture \"dish.jpg\"", "Kept your edit: tagline".
 */
export function describeChange(change) {
  const [group, ...rest] = String(change?.path || '').split('.');
  const verb = change.kind === 'added' ? 'New' : change.kind === 'removed' ? 'Gone' : change.kind === 'kept' ? 'Kept your edit' : 'Changed';
  if (group === 'business') {
    const key = rest.join('.');
    const what = FIELD_WORD[key] || key;
    const detail = change.kind === 'changed' ? `${clip(change.before, 80)} to ${clip(change.after, 80)}` : change.kind === 'added' ? clip(change.after, 80) : '';
    return { verb, what, detail };
  }
  const word = ITEM_WORD[group] || 'item';
  const name = clip(readable(change.after ?? change.before), 80);
  return { verb, what: `${word}${name ? ` "${name}"` : ''}`, detail: '' };
}

/**
 * A request token is `{ key, seq }` made when the request starts. When the person switches business/page/contact the
 * current token changes; an answer that arrives with an older one is stale and must not be applied.
 */
export const makeRequestToken = (key, seq) => ({ key: String(key || ''), seq: Number(seq) || 0 });
export const isStaleRequest = (token, current) => !token || !current || token.key !== current.key || token.seq !== current.seq;

/**
 * Keep the revision going up when the owner edits the profile. A refresh already raises it (mergeRefresh); any other change
 * that comes back with the same revision is bumped past `knownRevision` (the larger of the profile in hand and the number
 * saved on the page), so approved contact variants made against the older one are noticed as out of date.
 */
export function withNextRevision(next, knownRevision) {
  if (!next || typeof next !== 'object') return next;
  const known = Math.max(0, Math.floor(Number(knownRevision)) || 0);
  return (Number(next.revision) || 0) > known ? next : { ...next, revision: known + 1 };
}

// Small cleaners shared with the saved-profile sanitizer (savedProfile.js), so both agree on what a clean value is.
export { clip as clipText, httpsUrl as cleanHttpsUrl, hex as cleanHex, phone as cleanPhone, email as cleanEmail, money as cleanMoney, currency as cleanCurrency, isoDate as cleanIsoDate, METHODS as FACT_METHODS };
