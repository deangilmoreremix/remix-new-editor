// apps/video-outreach/src/lib/outreach/review/sharedProfile.js
//
// The shared business profile (VP-012), as the Video Outreach campaign editor reads it. Pure functions, no network, no storage, no React.
//
// The host page (src/apps/video-outreach/VideoOutreachStudio.tsx) answers `window.__ovSharedProfile(website)` for the SIGNED-IN owner only, with a typed payload
// built from the profile the owner reviewed in Video Pages. This file is the one place that decides what a payload may contain, so the host, the
// Personalization side and the campaign editor all go through it (the host calls `validateSharedPayload` before answering, the editor calls it again on receipt):
//
//   validateSharedPayload(raw)             a clean payload, or null. Unapproved or unlicensed items are stripped; every address is https; text is clipped;
//                                          unknown keys and discovery-only fields (confidence, job ids, coverage, warnings, manual / dismissed maps) are dropped.
//   primaryLocation(payload, contact)      the branch that matches a prospect's city / branch (a match is never guessed: no match, no primary)
//   contactFieldsFrom(payload, contact)    what a campaign may fill for ONE prospect: business name, phone, email, address, city, logo and pictures (rights-cleared),
//                                          one permitted quote. NEVER a destination: no booking link, button link, form target or the sender's own phone / email.
//   profileSignature(payload)              a short string that changes whenever the owner's reviewed profile changes (to notice an out-of-date copy)
//
// Isolation. The payload carries no owner id. The host answers only for the user who is signed in and only for the profile whose normalised website
// matches the one asked for, so one business never receives another's facts, and one owner never receives another owner's profile.

export const SHARED_KIND = 'shared-business-profile';
export const SHARED_VERSION = 1;
export const SHARED_LIMITS = Object.freeze({ locations: 20, testimonials: 12, assets: 40, offers: 12, colors: 8, fonts: 6 });

// eslint-disable-next-line no-control-regex
const clip = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const SECRET_IN_URL = /[?&#](token|key|secret|sig|signature|auth|password|apikey|api_key|access_token|x-amz-signature)=/i;

/** https only, no credentials, no secret in the query, at most 2048 characters. '' otherwise. */
export function safeUrl(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || s.length > 2048 || !/^https:\/\/[^\s"'<>()\\`]+$/i.test(s) || SECRET_IN_URL.test(s)) return '';
  try { const u = new URL(s); return u.username || u.password ? '' : s; } catch { return ''; }
}

/** The business identity: the website's host without scheme, path or "www". '' when it is not a public site. */
export function hostOf(website) {
  const raw = String(website ?? '').trim();
  if (!raw) return '';
  try {
    const h = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '').toLowerCase();
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) ? h : '';
  } catch { return ''; }
}

const id = (v) => clip(v, 80).replace(/[^A-Za-z0-9_.:-]/g, '');
const when = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : '');
const source = (s) => ({ url: safeUrl(rec(s).url), observedAt: when(rec(s).observedAt) });
const phone = (v) => { const s = clip(v, 40); return /^[+()\d][\d\s().\-+]{5,}$/.test(s) ? s : ''; };
const email = (v) => { const s = clip(v, 254).toLowerCase(); return /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/.test(s) ? s : ''; };
const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v).toLowerCase() : '');

function cleanLocation(raw) {
  const r = rec(raw);
  if (r.approved !== true) return null;   // an unreviewed branch never travels
  const name = clip(r.name, 120);
  if (!name || !id(r.id)) return null;
  const geo = rec(r.geo);
  return {
    id: id(r.id), name, approved: true, address: clip(r.address, 200), city: clip(r.city, 80), region: clip(r.region, 80), postalCode: clip(r.postalCode, 20),
    country: /^[A-Z]{2}$/.test(String(r.country)) ? r.country : '', phone: phone(r.phone), email: email(r.email), hours: clip(r.hours, 240),
    mapUrl: safeUrl(r.mapUrl), pageUrl: safeUrl(r.pageUrl), timezone: /^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+){1,2}$/.test(String(r.timezone)) ? String(r.timezone) : '',
    ...(Number.isFinite(geo.lat) && Number.isFinite(geo.lng) ? { geo: { lat: geo.lat, lng: geo.lng } } : {}), source: source(r.source),
  };
}

function cleanTestimonial(raw) {
  const r = rec(raw);
  // Only a quote the owner approved AND confirmed permission for (and, for a review platform, the platform's and the reviewer's permission) can be here.
  if (r.approved !== true || r.permission !== 'granted') return null;
  if (r.platform && r.platformPermission !== 'granted') return null;
  const quote = clip(r.quote, 400);
  if (!quote || !id(r.id)) return null;
  const rt = rec(r.rating);
  return {
    id: id(r.id), quote, approved: true, permission: 'granted', ...(r.platform ? { platform: clip(r.platform, 30).toLowerCase(), platformPermission: 'granted' } : {}),
    by: clip(r.by, 120), role: clip(r.role, 100), company: clip(r.company, 100), date: clip(r.date, 10),
    rating: Number.isFinite(rt.value) && Number.isFinite(rt.best) && rt.value >= 0 && rt.value <= rt.best && rt.best <= 100 ? { value: rt.value, best: rt.best } : null,
    ...(r.edited === true ? { edited: true } : {}), source: source(r.source),
  };
}

function cleanAsset(raw) {
  const r = rec(raw);
  if (r.approved !== true || !['owned', 'licensed'].includes(r.rights) || r.rejected === true) return null;   // a picture without a rights decision never travels
  const url = safeUrl(r.url);
  if (!url || !id(r.id)) return null;
  return { id: id(r.id), url, approved: true, rights: r.rights, category: clip(r.category, 30) || 'other', alt: clip(r.alt, 160), isLogo: r.isLogo === true, source: source(r.source) };
}

function cleanOffer(raw) {
  const r = rec(raw);
  if (r.approved !== true) return null;
  const name = clip(r.name, 120);
  return name && id(r.id) ? { id: id(r.id), name, approved: true, endsAt: /^\d{4}-\d{2}-\d{2}$/.test(String(r.endsAt)) ? r.endsAt : '' } : null;
}

const uniqueById = (items, max) => { const seen = new Set(); return items.filter((x) => x && !seen.has(x.id) && seen.add(x.id)).slice(0, max); };

/** A clean shared payload from anything: null when it is not one, for another version, or for no public website. Items that are not approved / cleared are removed, not repaired. */
export function validateSharedPayload(raw) {
  const r = rec(raw);
  if (r.kind !== SHARED_KIND || r.v !== SHARED_VERSION) return null;
  const host = hostOf(r.website);
  const website = safeUrl(r.website);
  if (!host || !website || (r.host && hostOf(r.host) !== host)) return null;
  const b = rec(r.business);
  const brand = rec(r.brand);
  return {
    kind: SHARED_KIND, v: SHARED_VERSION, host, website,
    revision: Math.min(1_000_000, Math.max(0, Math.floor(Number(r.revision)) || 0)), updatedAt: when(r.updatedAt),
    business: { name: clip(b.name, 120), industry: clip(b.industry, 80), tagline: clip(b.tagline, 160), description: clip(b.description, 600), phone: phone(b.phone), email: email(b.email), address: clip(b.address, 200), hours: clip(b.hours, 240) },
    locations: uniqueById(list(r.locations).slice(0, SHARED_LIMITS.locations * 2).map(cleanLocation), SHARED_LIMITS.locations),
    testimonials: uniqueById(list(r.testimonials).slice(0, SHARED_LIMITS.testimonials * 2).map(cleanTestimonial), SHARED_LIMITS.testimonials),
    assets: uniqueById(list(r.assets).slice(0, SHARED_LIMITS.assets * 2).map(cleanAsset), SHARED_LIMITS.assets),
    offers: uniqueById(list(r.offers).slice(0, SHARED_LIMITS.offers * 2).map(cleanOffer), SHARED_LIMITS.offers),
    brand: { colors: [...new Set(list(brand.colors).map(hex).filter(Boolean))].slice(0, SHARED_LIMITS.colors), fonts: list(brand.fonts).map((f) => clip(f, 60)).filter(Boolean).slice(0, SHARED_LIMITS.fonts), logoUrl: safeUrl(brand.logoUrl), tagline: clip(brand.tagline, 160) },
  };
}

const words = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The branch for a prospect: its own branch name, else its city (the branch's city, else the city named in its address). No match = null (never the first one by default). */
export function primaryLocation(payload, contact = {}) {
  const p = validateSharedPayload(payload);
  if (!p) return null;
  const branch = words(contact.branch || contact.locationName); const city = words(contact.city || contact.location);
  if (branch) { const hit = p.locations.find((l) => words(l.name) === branch); if (hit) return hit; }
  if (city) return p.locations.find((l) => words(l.city) === city) || p.locations.find((l) => ` ${words(l.address)} `.includes(` ${city} `)) || null;
  return null;
}

/**
 * What a campaign may fill for ONE prospect from the owner's shared profile. Text and picture fields only: business name, phone, email,
 * address, city, the logo, a product / service picture, and one permitted quote. Nothing here is a link a prospect can be sent to, and nothing is
 * the sender's own booking link, button link, form destination, phone or email: the caller writes these into overlay fields, never into a destination.
 */
export function contactFieldsFrom(payload, contact = {}) {
  const p = validateSharedPayload(payload);
  if (!p) return null;
  const loc = primaryLocation(p, contact);
  const logo = p.assets.find((a) => a.isLogo || a.category === 'logo') || null;
  const pic = (cat) => p.assets.find((a) => a.category === cat && !a.isLogo) || null;
  const quote = p.testimonials[0] || null;
  const fields = {
    company: p.business.name, website: p.website, phone: loc?.phone || p.business.phone, email: loc?.email || p.business.email,
    address: loc?.address || p.business.address, city: loc?.city || '', locationName: loc?.name || '',
    logoUrl: logo?.url || p.brand.logoUrl || '', productImageUrl: pic('product')?.url || '', serviceImageUrl: pic('service')?.url || '',
    quote: quote ? { text: quote.quote, by: quote.by, role: quote.role, company: quote.company } : null,
    isPrimaryBranch: !!loc,
  };
  return fields;
}

/** Changes whenever what the owner approved changes (used to say "your saved profile has changed"). */
export function profileSignature(payload) {
  const p = validateSharedPayload(payload);
  if (!p) return '';
  const s = JSON.stringify([p.revision, p.updatedAt, p.business, p.locations.map((l) => l.id), p.testimonials.map((t) => [t.id, t.quote]), p.assets.map((a) => a.id), p.offers.map((o) => o.id)]);
  let h = 5381; for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Does this look like the answer for the business asked for? A different business's payload is refused. */
export const isForWebsite = (payload, website) => { const p = validateSharedPayload(payload); return !!p && p.host === hostOf(website); };

/** The host getter for the shared profile from this window or its parent; null when there is none. */
export function sharedProfileGetter(win = globalThis.window) {
  const pick = (w) => { try { return w && typeof w.__ovSharedProfile === 'function' ? w.__ovSharedProfile.bind(w) : null; } catch { return null; } };
  let parent = null; try { parent = win?.parent && win.parent !== win ? win.parent : null; } catch { parent = null; }
  return pick(win) || pick(parent);
}

/** Ask the host for a prospect's shared profile. Always asks again (nothing is cached across accounts) and refuses an answer about another business. */
export function readSharedProfile(website, win = globalThis.window) {
  const get = sharedProfileGetter(win);
  if (!get) return null;
  let raw = null; try { raw = get(String(website || '')); } catch { raw = null; }
  const p = validateSharedPayload(raw);
  return p && p.host === hostOf(website) ? p : null;
}
