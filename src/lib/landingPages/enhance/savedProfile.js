/**
 * The business profile as it is SAVED with a page (config.businessProfile).
 *
 * The profile is the owner's reviewed facts, pictures with their rights, quote permissions and approvals, built by
 * businessProfile.js. It is private to the owner: it is kept on the page row the owner alone can read, shared with the
 * owner's other tools (Video Outreach, Personalization) and never sent to a visitor of the public page.
 *
 *   sanitizeSavedProfile(raw, { minRevision })   rebuild a profile from allow-listed shapes only
 *   SAVED_PROFILE_MAX_BYTES                      hard size cap of the saved profile (JSON text)
 *
 * Nothing is trusted: the stored value may come from the browser, an older app version or a hand-edited row. Every
 * field is rebuilt from the shapes normalizeDiscovery produces; unknown keys are dropped, strings and lists are clipped,
 * addresses must be https without credentials or secrets, and an over-size profile loses its least important items
 * (unapproved first) instead of failing. Pure and idempotent: sanitizeSavedProfile(sanitizeSavedProfile(x)) equals it.
 */
import {
  PROFILE_SCHEMA_VERSION, DISCOVERY_SCOPES, PROFILE_LIMITS, ASSET_CATEGORIES, RIGHTS, FACT_METHODS,
  EXTRA_LISTS, MAX_EXTRA_ITEMS, WORKER_FACT_LIMITS, ratingLabel, cleanRatingNumber, isExtraApprovalId, extraApprovalValue,
  makeFact, normalizeAsset, normalizeWebsite, hashId, MAX_ITEM_IMAGES, DISMISSABLE_COLLECTIONS,
  clipText as clip, cleanHttpsUrl, cleanHex, cleanPhone, cleanEmail, cleanMoney, cleanCurrency, cleanIsoDate,
} from './businessProfile.js';
import { classifyVideoUrl, validatePhone, validateEmail, CONTACT_KINDS, phoneKey } from './factUtils.js';
import { cleanLocation } from './locations.js';
import { sanitizeLogoSlots } from './logos.js';
import { cleanTestimonial, aggregateShowable } from './testimonials.js';

export const SAVED_PROFILE_MAX_BYTES = 60000;
const MAX_REVISION = 1_000_000;
const MAX_MANUAL = 200;

const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const toList = (v) => (Array.isArray(v) ? v : []);

/** A value whose address carries a secret: ...?token=abc, &key=..., &sig=... */
const SECRET_IN_URL = /[?&#](token|key|secret|sig|signature|auth|password|apikey|api_key|access_token|x-amz-signature)=/i;

/** https only, at most 2048 characters, no username/password, no secret in the query. '' when not acceptable. */
export function safeProfileUrl(v) {
  if (typeof v !== 'string' || v.trim().length > 2048) return '';
  const s = cleanHttpsUrl(v);
  if (!s || SECRET_IN_URL.test(s)) return '';
  try { const u = new URL(s); return u.username || u.password ? '' : s; } catch { return ''; }
}

const BUSINESS_FIELDS = Object.freeze({ name: 120, tagline: 160, description: 600, industry: 80, phone: 40, email: 254, address: 200, hours: 240 });
const COLLECTIONS = Object.freeze(['products', 'services', 'offers', 'testimonials', 'faqs', 'locations', 'assets']);
const KINDS = ['observed', 'inferred', 'suggested'];

/** Anything the owner or the reader marked private never reaches storage. */
const markedPrivate = (r) => r.private === true || r.isPrivate === true || r.visibility === 'private' || r.category === 'private' || r.rejectedReason === 'private' || r.reason === 'private';

const idOf = (v, prefix, seed) => {
  const s = clip(v, 80).replace(/[^A-Za-z0-9_.:-]/g, '');
  return s || `${prefix}-${hashId(String(seed).toLowerCase())}`;
};

/** One fact: value, where it came from, how it was read. Always rebuilt through makeFact. */
function fact(raw, max, validate) {
  const r = rec(raw);
  const value = typeof r.value === 'string' ? clip(r.value, max) : '';
  const v = value && validate ? validate(value) : value;
  if (!v) return null;
  return makeFact(v, { sourceUrl: safeProfileUrl(r.sourceUrl), method: FACT_METHODS.includes(r.method) ? r.method : 'unknown', observedAt: r.observedAt, confidence: r.confidence, kind: KINDS.includes(r.kind) ? r.kind : 'observed', locationId: r.locationId });
}

/** The provenance of an item: its own value is always the item's label, so it can never carry other text. */
const provenance = (raw, value) => {
  const r = rec(raw);
  return makeFact(value, { sourceUrl: safeProfileUrl(r.sourceUrl), method: FACT_METHODS.includes(r.method) ? r.method : 'unknown', observedAt: r.observedAt, confidence: r.confidence, kind: KINDS.includes(r.kind) ? r.kind : 'observed', locationId: r.locationId });
};

const flags = (r) => {
  const rejected = r.rejected === true;
  const broken = r.broken === true;
  return { approved: r.approved === true && !rejected && !broken, ...(rejected ? { rejected: true } : {}), ...(broken ? { broken: true } : {}) };
};

function entity(raw, prefix) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const name = clip(r.name, 120);
  if (!name) return null;
  const images = [...new Set([r.image, ...toList(r.images).slice(0, MAX_ITEM_IMAGES * 2)].map((u) => safeProfileUrl(u)).filter(Boolean))].slice(0, MAX_ITEM_IMAGES);
  return { id: idOf(r.id, prefix, `${prefix}:${name}`), name, ...flags(r), provenance: provenance(r.provenance, name), description: clip(r.description, 400), image: images[0] || '', images, url: safeProfileUrl(r.url) };
}

/** The published price of a product or service: the number, its currency, and the text as the page showed it. */
function priced(r) {
  const price = cleanMoney(r.price);
  return { price, currency: price == null ? '' : cleanCurrency(r.currency), priceText: price == null ? '' : clip(r.priceText, 40) };
}

function product(raw) {
  const e = entity(raw, 'prod');
  if (!e) return null;
  const r = rec(raw);
  const buyUrl = safeProfileUrl(r.buyUrl);
  return { ...e, ...priced(r), buyUrl, linkApproved: r.linkApproved === true && !!(buyUrl || e.url) };   // a card shows its link only when the owner approved it
}

function service(raw) {
  const e = entity(raw, 'svc');
  if (!e) return null;
  const r = rec(raw);
  const bookingUrl = safeProfileUrl(r.bookingUrl);
  return { ...e, ...priced(r), bookingUrl, linkApproved: r.linkApproved === true && !!(bookingUrl || e.url) };
}

function offer(raw) {
  const e = entity(raw, 'offer');
  if (!e) return null;
  const r = rec(raw);
  const endsAt = cleanIsoDate(r.endsAt);
  const price = cleanMoney(r.price);
  const pct = typeof r.discountPercent === 'number' && r.discountPercent > 0 && r.discountPercent <= 100 ? r.discountPercent : null;
  return {
    ...e, terms: clip(r.terms, 300), discount: clip(r.discount, 80), discountPercent: pct, discountAmount: clip(r.discountAmount, 20), promoCode: clip(r.promoCode, 30),
    ...(r.limited === true ? { limited: true } : {}), ...(price == null ? {} : { price, currency: cleanCurrency(r.currency) }), priceText: clip(r.priceText, 60), availability: clip(r.availability, 40),
    linkApproved: r.linkApproved === true && !!e.url,
    ...(Number.isInteger(r.duplicateCount) && r.duplicateCount > 1 && r.duplicateCount < 100 ? { duplicateCount: r.duplicateCount } : {}),
    startsAt: cleanIsoDate(r.startsAt), endsAt, validText: clip(r.validText, 80), validity: endsAt ? 'dated' : 'unknown',
  };
}

function testimonial(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const c = cleanTestimonial({ ...r, sourceUrl: safeProfileUrl(r.sourceUrl) || safeProfileUrl(rec(r.provenance).sourceUrl), authorImage: safeProfileUrl(r.authorImage) });
  if (!c) return null;
  const { sourceUrl: src, authorImage, ...rest } = c;
  return { ...rest, ...(authorImage ? { authorImage } : {}), ...flags(r), provenance: provenance(r.provenance, c.quote) };
}

function faqItem(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const q = clip(r.q, 200); const a = clip(r.a, 600);
  if (!q || !a) return null;
  return { id: idOf(r.id, 'faq', q), q, a, source: 'site', ...flags(r), provenance: provenance(r.provenance, q) };
}

function location(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const c = cleanLocation({ ...r, mapUrl: safeProfileUrl(r.mapUrl), pageUrl: safeProfileUrl(r.pageUrl), sourceUrl: safeProfileUrl(r.sourceUrl) });
  if (!c) return null;
  const { geo, hoursStructured, ...rest } = c;
  return { ...rest, id: idOf(r.id, 'loc', `${c.name}|${c.address}`), ...(geo ? { geo } : {}), ...(hoursStructured ? { hoursStructured } : {}), ...flags(r), provenance: provenance(r.provenance, c.name) };
}

/** A picture or video. A rejected one keeps only the decision (id, address, rights), not the text found around it. */
function asset(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const url = safeProfileUrl(r.url);
  if (!url) return null;
  const rights = RIGHTS.includes(r.rights) ? r.rights : 'unreviewed';
  const rejected = r.rejected === true || rights === 'rejected';
  const cat = ASSET_CATEGORIES.includes(r.category) ? r.category : 'other';
  const a = normalizeAsset({
    id: idOf(r.id, 'a', url), url, previewUrl: rejected ? '' : safeProfileUrl(r.previewUrl), category: cat, isSiteLogo: r.isSiteLogo === true,
    alt: rejected ? '' : r.alt, contextText: rejected ? '' : r.context, width: r.width, height: r.height, sourcePage: rejected ? '' : safeProfileUrl(r.sourcePage), rights, rejected,
    relatedName: rejected ? '' : r.relatedName, relatedKind: r.relatedKind, linkedTo: r.linkedTo,
    ...(rejected ? {} : { subtype: r.subtype, logoSource: r.logoSource, logoRole: r.logoRole, localUrl: safeProfileUrl(r.localUrl), hasTransparency: r.hasTransparency, meanLuminance: r.meanLuminance, generated: r.generated }),
  });
  if (!a) return null;
  const broken = r.broken === true;
  return { ...a, approved: r.approved === true && !rejected && !broken, rejected, broken, provenance: provenance(r.provenance, url) };
}

function brand(raw) {
  const r = rec(raw);
  let tone = null;
  if (typeof r.tone === 'string') tone = clip(r.tone, 40) || null;
  else if (r.tone && typeof r.tone === 'object' && !Array.isArray(r.tone)) {
    const t = clip(r.tone.tone, 40);
    tone = t ? { tone: t, kind: KINDS.includes(r.tone.kind) ? r.tone.kind : 'inferred', evidence: Math.max(0, Math.min(10000, Math.floor(Number(r.tone.evidence)) || 0)), note: clip(r.tone.note, 160) } : null;
  }
  return {
    colors: [...new Set(toList(r.colors).slice(0, 24).map((c) => cleanHex(c)).filter(Boolean))].slice(0, PROFILE_LIMITS.colors),
    fonts: [...new Set(toList(r.fonts).slice(0, 24).map((f) => clip(f, 60)).filter(Boolean))].slice(0, PROFILE_LIMITS.fonts),
    ...(toList(r.rejectedColors).length ? { rejectedColors: [...new Set(toList(r.rejectedColors).slice(0, 24).map((c) => cleanHex(c)).filter(Boolean))].slice(0, PROFILE_LIMITS.colors) } : {}),
    logoId: clip(r.logoId, 80).replace(/[^A-Za-z0-9_.:-]/g, ''),
    ...(Object.keys(sanitizeLogoSlots(r.logoSlots)).length ? { logoSlots: sanitizeLogoSlots(r.logoSlots) } : {}),   // which approved logo goes in which place (VP-024)
    tone,
    // What the worker read about the brand's wording (only keys that have a value, so older profiles keep their shape).
    ...Object.fromEntries([['slogan', 160], ['headline', 160], ['messaging', 300], ['personality', 120], ['toneOfVoice', 120]].map(([k, n]) => [k, clip(r[k], n)]).filter(([, v]) => v)),
    ...(toList(r.logoVariantIds).length ? { logoVariantIds: [...new Set(toList(r.logoVariantIds).slice(0, 16).map((i) => clip(i, 80).replace(/[^A-Za-z0-9_.:-]/g, '')).filter(Boolean))].slice(0, 8) } : {}),
    ...(rec(r.source).sourceUrl && safeProfileUrl(rec(r.source).sourceUrl) ? { source: provenance(r.source, 'brand') } : {}),
  };
}


// Facts only the Beam worker reads (workerProfile.js). Each is rebuilt from an allow-list like everything else: the
// owner's approval is kept only when it is an explicit `true`, nothing is ever approved here.
const MAX_SELLING_POINTS = 20;
const MAX_CTAS = 30;
const MAX_VIDEOS = PROFILE_LIMITS.videos;
const MAX_CONTACTS = PROFILE_LIMITS.contacts;
const MAX_SOCIAL = 12;
const CTA_INTENTS = ['booking', 'purchase', 'contact', 'quote', 'other'];

function sellingPoint(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const text = clip(r.text, 180);
  if (!text) return null;
  return { id: idOf(r.id, 'sell', text.toLowerCase()), text, kind: clip(r.kind, 20) || 'other', ...flags(r), provenance: provenance(r.provenance, text) };
}

function cta(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const url = safeProfileUrl(r.url);
  if (!url) return null;
  return { id: idOf(r.id, 'cta', url), url, text: clip(r.text, 80), intent: CTA_INTENTS.includes(r.intent) ? r.intent : 'other', ...flags(r), provenance: provenance(r.provenance, url) };
}

/** A video: address, kind, title, thumbnail, source page and the owner's rights decision. A rejected video is never approved; only an https video address is kept. */
function video(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const url = safeProfileUrl(r.url);
  const c = url ? classifyVideoUrl(url) : null;
  if (!c || !c.https) return null;
  const rights = RIGHTS.includes(r.rights) ? r.rights : 'unreviewed';
  const rejected = r.rejected === true || rights === 'rejected';
  return {
    id: idOf(r.id, 'vid', url), url, kind: c.kind, provider: c.provider, title: clip(r.title, 120), thumbnail: safeProfileUrl(r.thumbnail), sourcePage: safeProfileUrl(r.sourcePage),
    rights, ...(rejected ? { rejected: true } : {}), approved: r.approved === true && !rejected, provenance: provenance(r.provenance, url),
  };
}

/** A contact detail: re-validated here, so a hand-edited row can never carry an invalid phone number or email address. */
function contact(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const kind = CONTACT_KINDS.includes(r.kind) ? r.kind : '';
  if (!kind) return null;
  let value = '';
  if (kind === 'phone') { const v = validatePhone(clip(r.value, 60)); value = v.ok ? v.value : ''; }
  else if (kind === 'email') { const v = validateEmail(clip(r.value, 254)); value = v.ok ? v.value : ''; }
  else if (kind === 'contact_page' || kind === 'contact_form') value = safeProfileUrl(r.value);
  else value = clip(r.value, kind === 'hours' ? 240 : 200);
  if (!value) return null;
  const pages = kind === 'contact_page' || kind === 'contact_form';
  const key = kind === 'phone' ? phoneKey(value) : value.toLowerCase();
  const ph = kind === 'phone' ? validatePhone(value) : null;
  const loc = typeof r.locationId === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(r.locationId) ? r.locationId : '';
  return {
    id: idOf(r.id, 'contact', `${kind}:${key}`), kind, value, label: clip(r.label, 80), url: pages ? value : '', personal: kind === 'email' && validateEmail(value).personal, ...flags(r), provenance: provenance(r.provenance, value),
    ...(ph && ph.e164 ? { e164: ph.e164 } : {}), ...(typeof r.country === 'string' && /^[A-Z]{2}$/.test(r.country) ? { country: r.country } : {}), ...(ph && ph.warning ? { warning: ph.warning } : {}),
    ...(loc ? { locationId: loc, locationName: clip(r.locationName, 120) } : {}), ...(clip(r.contactType, 60) ? { contactType: clip(r.contactType, 60) } : {}),
  };
}

/** A job, menu item, listing or credential the worker found: a label, a line of detail, an optional link. */
function extraItem(raw, prefix) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const label = clip(r.label, 120);
  if (!label) return null;
  const title = clip(r.title, 120); const name = clip(r.name, 120); const kind = clip(r.kind, 30);
  return { id: idOf(r.id, prefix, `${prefix}:${label.toLowerCase()}`), label, ...(title ? { title } : {}), ...(name ? { name } : {}), ...(kind ? { kind } : {}), detail: clip(r.detail, 300), url: safeProfileUrl(r.url), ...flags(r), provenance: provenance(r.provenance, label) };
}
const EXTRA_PREFIX = { jobs: 'job', menuItems: 'menu', listings: 'listing', credentials: 'cred' };

/** A rating exactly as the site published it: numbers, the source it came from, who published it. Never a claim. */
function rating(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const value = cleanRatingNumber(r.value, 1000); const best = cleanRatingNumber(r.best, 1000) || 5;
  if (value === null || value > best) return null;
  const reviewCount = cleanRatingNumber(r.reviewCount, 1e8); const worst = cleanRatingNumber(r.worst, 1000);
  const label = ratingLabel(value, best, reviewCount);
  return {
    id: idOf(r.id, 'rate', `${value}|${best}|${reviewCount}|${r.itemName}`), label, kind: clip(r.kind, 30), value, best, ...(worst !== null ? { worst } : {}), ...(reviewCount !== null ? { reviewCount } : {}),
    itemName: clip(r.itemName, 120), sourceName: clip(r.sourceName, 60), publishedBy: r.publishedBy === 'third_party' ? 'third_party' : 'site', date: cleanIsoDate(r.date), ...flags(r), provenance: provenance(r.provenance, label),
  };
}

function event(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const name = clip(r.name, 120);
  if (!name) return null;
  return { id: idOf(r.id, 'event', `${name}|${cleanIsoDate(r.startDate)}`), name, startDate: cleanIsoDate(r.startDate), endDate: cleanIsoDate(r.endDate), location: clip(r.location, 120), url: safeProfileUrl(r.url), description: clip(r.description, 300), status: clip(r.status, 30), ...flags(r), provenance: provenance(r.provenance, name) };
}

/** A team member: name and role only. Nothing else about the person is kept. */
function teamMember(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const name = clip(r.name, 100);
  if (!name) return null;
  return { id: idOf(r.id, 'team', `${name}|${clip(r.role, 100)}`), name, role: clip(r.role, 100), ...flags(r), provenance: provenance(r.provenance, name) };
}

function headline(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const text = clip(r.text, 160);
  if (!text) return null;
  return { id: idOf(r.id, 'head', text.toLowerCase()), text, subtext: clip(r.subtext, 200), kind: clip(r.kind, 20), ...flags(r), provenance: provenance(r.provenance, text) };
}

/** A question the site published with no answer: the question and where it was found, never an answer. */
function openQuestion(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const question = clip(r.question, 200);
  if (!question) return null;
  return { id: idOf(r.id, 'oq', question.toLowerCase()), question, ...flags(r), approved: false, provenance: provenance(r.provenance, question) };
}

function industryHint(raw) {
  const r = rec(raw);
  if (markedPrivate(r)) return null;
  const value = clip(r.value, 60);
  if (!value) return null;
  return { id: idOf(r.id, 'hint', value.toLowerCase()), value, label: clip(r.label, 80) || value, kind: clip(r.kind, 20), ...flags(r), provenance: provenance(r.provenance, value) };
}

/** Social links: a short lower-case network name and an https address. */
function socialProfiles(raw) {
  return Object.fromEntries(Object.entries(rec(raw)).slice(0, MAX_SOCIAL * 3)
    .map(([k, v]) => [clip(k, 30).toLowerCase(), safeProfileUrl(v)]).filter(([k, v]) => /^[a-z0-9_-]{1,30}$/.test(k) && v).slice(0, MAX_SOCIAL));
}

function workerMeta(raw) {
  const r = rec(raw);
  const at = typeof r.extractedAt === 'string' && Number.isFinite(Date.parse(r.extractedAt)) ? clip(r.extractedAt, 40) : '';
  const meta = { contentHash: clip(r.contentHash, 40).replace(/[^A-Za-z0-9_-]/g, ''), extractedAt: at, extractionMethod: clip(r.extractionMethod, 40).replace(/[^A-Za-z0-9_.-]/g, ''), multiLocation: r.multiLocation === true };
  return meta.contentHash || meta.extractedAt || meta.extractionMethod || meta.multiLocation ? meta : null;
}

/** The profile saved on a page config: config.businessProfile, or the object an older editor left on config.imports.profile. */
export function savedProfileOf(config) {
  const c = rec(config);
  const legacy = Array.isArray(c.imports) ? null : rec(c.imports).profile;
  const p = c.businessProfile || legacy;
  return p && typeof p === 'object' && !Array.isArray(p) ? p : null;
}

const MANUAL_PATH = new RegExp(`^(?:business\\.(?:${Object.keys(BUSINESS_FIELDS).join('|')})|(?:${[...COLLECTIONS, 'videos', 'contacts'].join('|')})\\.[A-Za-z0-9_.:-]{1,80})$`);

/** Items of one collection: rebuilt, de-duplicated by id, limited. */
const rebuild = (raw, limit, make) => {
  const seen = new Set();
  return toList(raw).slice(0, limit * 3).map(make).filter((it) => it && !seen.has(it.id) && seen.add(it.id)).slice(0, limit);
};

const FEATURED_KINDS = ['products', 'services'];
const fid = (v) => String(v ?? '').replace(/[^a-z0-9_.:-]/gi, '').slice(0, 80);
/** The stored choice, rebuilt from allow-listed shapes. `video`: '' / 'library' (the customer's own video, untouched) or the id of an approved discovered video. */
export function sanitizeFeatured(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const kind = FEATURED_KINDS.includes(raw.kind) ? raw.kind : '';
  const id = kind ? fid(raw.id) : '';
  const video = fid(raw.video);
  if (!id && !video) return null;
  return { ...(id ? { kind, id } : {}), ...(video ? { video } : {}) };
}

/**
 * @param {*} raw whatever was stored or sent as the page's business profile
 * @param {{ minRevision?: number }} [opts] the revision never goes below this (the revision already saved)
 * @returns {object|null} a clean profile, or null when there is nothing worth keeping
 */
export function sanitizeSavedProfile(raw, { minRevision = 0 } = {}) {
  const r = rec(raw);
  if (!Object.keys(r).length) return null;
  const site = normalizeWebsite(typeof r.website === 'string' ? r.website : '');
  const website = site.ok && !SECRET_IN_URL.test(site.url) ? site.url : '';
  const biz = rec(r.business);
  const business = {};
  Object.entries(BUSINESS_FIELDS).forEach(([k, max]) => { business[k] = fact(biz[k], max, k === 'phone' ? cleanPhone : k === 'email' ? cleanEmail : null); });
  const scope = DISCOVERY_SCOPES.includes(r.scope) ? r.scope : 'quick';
  const discoveredAt = typeof r.discoveredAt === 'string' && Number.isFinite(Date.parse(r.discoveredAt)) ? clip(r.discoveredAt, 40) : '';
  const revision = Math.min(MAX_REVISION, Math.max(0, Math.floor(Number(r.revision)) || 0, Math.floor(Number(minRevision)) || 0));

  const out = {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id: idOf(r.id, 'bp', website || discoveredAt),
    revision,
    website,
    locationId: clip(r.locationId, 80),
    scope,
    jobId: clip(r.jobId, 80),
    discoveredAt,
    coverage: { pagesCrawled: Math.min(100000, Math.max(0, Math.floor(Number(rec(r.coverage).pagesCrawled)) || 0)), assets: 0, products: 0, services: 0, offers: 0, testimonials: 0, faqs: 0, locations: 0, videos: 0, contacts: 0 },
    warnings: toList(r.warnings).slice(0, 10).map((w) => clip(w, 160)).filter(Boolean),
    business,
    products: rebuild(r.products, PROFILE_LIMITS.products, product),
    services: rebuild(r.services, PROFILE_LIMITS.services, service),
    offers: rebuild(r.offers, PROFILE_LIMITS.offers, offer),
    testimonials: rebuild(r.testimonials, PROFILE_LIMITS.testimonials, testimonial),
    faqs: rebuild(r.faqs, PROFILE_LIMITS.faqs, faqItem),
    locations: rebuild(r.locations, PROFILE_LIMITS.locations, location),
    assets: rebuild(r.assets, PROFILE_LIMITS.assets, asset),
    brand: brand(r.brand),
    sellingPoints: rebuild(r.sellingPoints, MAX_SELLING_POINTS, sellingPoint),
    ctas: rebuild(r.ctas, MAX_CTAS, cta),
    videos: rebuild(r.videos, MAX_VIDEOS, video),
    contacts: rebuild(r.contacts, MAX_CONTACTS, contact),
    socialProfiles: socialProfiles(r.socialProfiles),
    ratings: rebuild(r.ratings, WORKER_FACT_LIMITS.ratings, rating),
    events: rebuild(r.events, WORKER_FACT_LIMITS.events, event),
    team: rebuild(r.team, WORKER_FACT_LIMITS.team, teamMember),
    headlines: rebuild(r.headlines, WORKER_FACT_LIMITS.headlines, headline),
    industryHints: rebuild(r.industryHints, WORKER_FACT_LIMITS.industryHints, industryHint),
    openQuestions: rebuild(r.openQuestions, WORKER_FACT_LIMITS.openQuestions, openQuestion),
    extras: Object.fromEntries(EXTRA_LISTS.map((k) => [k, rebuild(rec(r.extras)[k], MAX_EXTRA_ITEMS, (x) => extraItem(x, EXTRA_PREFIX[k]))])),
    ...(workerMeta(r.workerMeta) ? { workerMeta: workerMeta(r.workerMeta) } : {}),
    ...(sanitizeFeatured(r.featured) ? { featured: sanitizeFeatured(r.featured) } : {}),
    manual: Object.fromEntries(Object.entries(rec(r.manual)).slice(0, MAX_MANUAL * 2).filter(([k, v]) => v === true && MANUAL_PATH.test(k)).slice(0, MAX_MANUAL).map(([k]) => [k, true])),
    dismissed: Object.fromEntries(Object.entries(rec(r.dismissed)).slice(0, MAX_MANUAL * 2).filter(([k, v]) => v === true && new RegExp(`^(?:${DISMISSABLE_COLLECTIONS.join('|')})\\.[A-Za-z0-9_.:-]{1,80}$`).test(k)).slice(0, MAX_MANUAL).map(([k]) => [k, true])),
    approvedFields: [...new Set(toList(r.approvedFields).slice(0, 40).map((f) => String(f)).filter((f) => /^business\./.test(f) && Object.prototype.hasOwnProperty.call(BUSINESS_FIELDS, f.slice(9))))],
  };

  // Approvals of social links and brand wording survive only while the thing approved is still there.
  out.ownConfirmed = [...new Set(toList(r.ownConfirmed).slice(0, 60).map((f) => String(f)).filter((f) => f === 'business.email' ? !!business.email : /^[A-Za-z0-9_.:-]{1,80}$/.test(f) && out.contacts.some((c) => c.id === f)))].slice(0, 40);
  out.approvedExtras = [...new Set(toList(r.approvedExtras).slice(0, 40).map((f) => String(f)).filter((f) => isExtraApprovalId(f) && extraApprovalValue(out, f)))];

  const empty = !out.website && !revision && !Object.values(business).some(Boolean) && COLLECTIONS.every((c) => !out[c].length);
  if (empty) return null;
  return fitToSize(out);
}

const WORKER_LISTS = ['sellingPoints', 'ctas', 'videos', 'contacts', 'ratings', 'events', 'team', 'headlines', 'industryHints', 'openQuestions', ...EXTRA_LISTS.map((k) => `extras.${k}`)];
const listOf = (out, key) => (key.startsWith('extras.') ? out.extras?.[key.slice(7)] : out[key]) || [];

// Items go in this order when the profile is too big: what the owner has not approved first, the owner's decisions last.
const DROP_ORDER = [
  ['assets', (a) => !a.approved && !a.rejected], ['faqs', (x) => !x.approved], ['locations', (x) => !x.approved], ['offers', (x) => !x.approved],
  ['products', (x) => !x.approved], ['services', (x) => !x.approved], ['testimonials', (x) => !x.approved],
  ...WORKER_LISTS.map((k) => [k, (x) => !x.approved]),
  ['warnings'], ['assets', (a) => a.rejected], ['assets', () => true], ['faqs', () => true], ['locations', () => true], ['offers', () => true], ['products', () => true], ['services', () => true], ['testimonials', () => true],
  ...WORKER_LISTS.map((k) => [k, () => true]),
];

function fitToSize(out) {
  const size = () => {
    out.coverage = { ...out.coverage, assets: out.assets.length, products: out.products.length, services: out.services.length, offers: out.offers.length, testimonials: out.testimonials.length, faqs: out.faqs.length, locations: out.locations.length, videos: out.videos.length, contacts: out.contacts.length };
    return JSON.stringify(out).length;
  };
  let bytes = size();
  for (const [key, test] of DROP_ORDER) {
    if (bytes <= SAVED_PROFILE_MAX_BYTES) break;
    if (!test) { out[key] = []; bytes = size(); continue; }
    const items = listOf(out, key);
    while (bytes > SAVED_PROFILE_MAX_BYTES) {
      let at = -1;
      for (let i = items.length - 1; i >= 0; i -= 1) if (test(items[i])) { at = i; break; }
      if (at < 0) break;
      items.splice(at, 1);
      bytes = size();
    }
  }
  return out;
}
