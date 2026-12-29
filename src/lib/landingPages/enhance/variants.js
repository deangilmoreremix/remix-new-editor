/**
 * Per-contact page variants and conditional content (VP-040, 045..056).
 *
 * One design, many approved experiences. A variant is a small, allow-listed set of overrides stored with ONE contact
 * (landing_page_contacts.fields.variant) and resolved on the server for that contact's opaque link only:
 *
 *   sanitizeVariant(raw)                 bounded, typed; links/images https only; no HTML, no CSS
 *   applyVariantToPuck(data, variant)    headline, logo, accent, hero picture/video, cards, offer, button TEXT
 *                                        (a button's destination is the sender's and is never changed here)
 *   evaluateRule(rule, ctx)              typed conditions on allow-listed keys; never on private or sensitive data
 *   isVisible(visibility, ctx)           section visibility by device and rule
 *
 * Nothing here reads another contact, fetches anything or evaluates strings as code.
 */
import { contrastRatio, isCalendarUrl, safeImageUrl } from '../templates.js';
import { checkoutHref } from './sales.js';
import { componentsOf, getAt } from './profilePatch.js';
import { RULE_KEYS, RULE_OPS, DEVICES } from './ruleConstants.js';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/** Text with HTML removed (tags, angle brackets, backticks, control characters), whitespace collapsed, length capped. */
// eslint-disable-next-line no-control-regex -- control characters are exactly what is being stripped
const plain = (v, n) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/[<>`]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
/** A phone number worth a tel: link: 7 to 15 digits, an optional leading +, nothing else but spacing. Returns { text, dial } or null. */
export function variantPhone(v) {
  const raw = String(v ?? '').trim();
  if (!/^\+?[\d\s().-]{7,30}$/.test(raw)) return null;
  const d = raw.replace(/\D/g, '');
  return d.length >= 7 && d.length <= 15 ? { text: plain(raw, 30), dial: `${raw.startsWith('+') ? '+' : ''}${d}` } : null;
}
const EMAIL = /^[^\s@<>"'`()\\,;:]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
export const variantEmail = (v) => { const t = String(v ?? '').trim(); return t.length <= 120 && EMAIL.test(t) ? t : ''; };

/** A researched price is shown for one day after it was read (the same rule as the Outreach studio's TTL_MS.prices). */
export const PRICE_TTL_MS = 86400000;
/** The variant without its price when that price was researched and is now older than PRICE_TTL_MS (or from the future). A typed price stays. */
export function dropExpiredPrice(variant, now = Date.now()) {
  if (!variant?.price || variant.priceMethod !== 'researched') return variant;
  const age = now - Date.parse(variant.priceReadAt);
  if (Number.isFinite(age) && age >= 0 && age <= PRICE_TTL_MS) return variant;
  const { price: _p, priceMethod: _m, priceReadAt: _r, ...rest } = variant; void _p; void _m; void _r;
  return rest;
}

const HEX6 = /^#[0-9a-f]{6}$/i;
const https = (v) => { const s = clip(v, 2048); return /^https:\/\/[^\s"'<>()\\]+$/i.test(s) ? s : ''; };
const VIDEO_EXT = /\.(mp4|webm|mov|m4v)(\?|#|$)/i;

export const VARIANT_LIMITS = Object.freeze({ products: 8, services: 8, bytes: 6000 });

const card = (c) => {
  const r = c && typeof c === 'object' ? c : {};
  const name = clip(r.name || r.title, 80);
  return name ? { name, description: clip(r.description || r.text, 200), image: safeImageUrl(r.image), approved: r.approved !== false } : null;
};

/** The only fields a variant may hold. Returns {} for anything unusable; the page then falls back to its generic content. */
export function sanitizeVariant(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const offer = r.offer && typeof r.offer === 'object' ? { name: clip(r.offer.name, 100), terms: clip(r.offer.terms, 160), endsAt: Number.isFinite(Date.parse(r.offer.endsAt)) ? new Date(Date.parse(r.offer.endsAt)).toISOString() : '', revision: Math.max(0, Math.floor(Number(r.offer.revision)) || 0) } : null;
  // Approved contact facts (VO-10): a phone, an email and an address, each validated on its own. The tel: / mailto: links are made from the validated value when the
  // page is built (applyVariantToPuck); a link is never accepted from the stored data.
  const c = r.contact && typeof r.contact === 'object' && !Array.isArray(r.contact) ? r.contact : {};
  const contact = { phone: variantPhone(c.phone)?.text || '', email: variantEmail(c.email), address: plain(c.address, 200).length >= 5 ? plain(c.address, 200) : '' };
  const cleanContact = Object.fromEntries(Object.entries(contact).filter(([, x]) => x));
  // A price carries where it came from: a typed price never expires, a researched one needs the time it was read (it expires after PRICE_TTL_MS, see dropExpiredPrice).
  const price = plain(r.price, 40);
  const priceMethod = r.priceMethod === 'typed' ? 'typed' : r.priceMethod === 'researched' && Number.isFinite(Date.parse(r.priceReadAt)) ? 'researched' : '';
  const priceReadAt = priceMethod === 'researched' ? new Date(Date.parse(r.priceReadAt)).toISOString() : '';
  const out = {
    headline: plain(r.headline, 160), subhead: plain(r.subhead, 300), ctaLabel: plain(r.ctaLabel, 60),
    price: /\d/.test(price) && priceMethod ? price : '', priceMethod: /\d/.test(price) && priceMethod ? priceMethod : '', priceReadAt: /\d/.test(price) ? priceReadAt : '', contact: Object.keys(cleanContact).length ? cleanContact : null,
    logo: safeImageUrl(r.logo), accent: HEX6.test(r.accent || '') ? String(r.accent).toLowerCase() : '',
    bookingUrl: isCalendarUrl(r.bookingUrl) ? clip(r.bookingUrl, 2048) : '', purchaseUrl: checkoutHref(clip(r.purchaseUrl, 2048)),
    heroImage: safeImageUrl(r.heroImage), video: VIDEO_EXT.test(https(r.video)) ? https(r.video) : '',
    offer: offer && offer.name ? offer : null,
    products: (Array.isArray(r.products) ? r.products : []).map(card).filter((c) => c && c.approved).map(({ approved, ...c }) => c).slice(0, VARIANT_LIMITS.products),
    services: (Array.isArray(r.services) ? r.services : []).map(card).filter((c) => c && c.approved).map(({ approved, ...c }) => c).slice(0, VARIANT_LIMITS.services),
    approvedProfileRevision: Math.max(0, Math.floor(Number(r.approvedProfileRevision)) || 0),
  };
  const clean = Object.fromEntries(Object.entries(out).filter(([, v]) => (Array.isArray(v) ? v.length : !!v)));
  return JSON.stringify(clean).length > VARIANT_LIMITS.bytes ? {} : clean;
}

/** What must be missing before a contact's page is ready (VP-055 / VP-120 use this). */
export function variantReadiness(variant, { needsVideo = false } = {}) {
  const v = sanitizeVariant(variant); const missing = [];
  if (!v.headline) missing.push('headline');
  if (!v.heroImage && !v.video) missing.push('hero picture or video');
  if (needsVideo && !v.video) missing.push('video');
  return { ready: missing.length === 0, missing, score: Math.round((1 - missing.length / (needsVideo ? 3 : 2)) * 100) };
}

/** A contact row (fields JSON) stays under the database's 8 KB limit; the variant must leave room for the contact's own fields. */
export const MAX_STORED_FIELDS_BYTES = 7000;

/**
 * Validate a variant the owner wants to STORE for one contact. Never trusts the browser: the result is sanitizeVariant output
 * stamped with the saved business-profile revision the server read itself (a revision sent by the browser is ignored).
 * @returns {{variant:object, profileRevision:number}|{error:'BAD_VARIANT'|'VARIANT_TOO_LARGE'|'VARIANT_EMPTY'}}
 */
export function storableVariant(raw, profileRevision = 0) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'BAD_VARIANT' };
  let size; try { size = JSON.stringify(raw).length; } catch { return { error: 'BAD_VARIANT' }; }
  if (size > VARIANT_LIMITS.bytes * 4) return { error: 'VARIANT_TOO_LARGE' };
  const variant = sanitizeVariant(raw);
  if (!Object.keys(variant).length) return { error: size > VARIANT_LIMITS.bytes ? 'VARIANT_TOO_LARGE' : 'VARIANT_EMPTY' };
  const rev = Math.max(0, Math.floor(Number(profileRevision)) || 0);
  if (rev) variant.approvedProfileRevision = rev; else delete variant.approvedProfileRevision;
  return { variant, profileRevision: rev };
}

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const expired = (endsAt, now) => { const t = Date.parse(endsAt || ''); return Number.isFinite(t) && t <= now; };

/**
 * Write one contact's approved variant into a COPY of the page data. Unknown or missing pieces fall back to the
 * generic page; the returned `fallbacks` says which ones did, so the preview can warn.
 * @returns {{data:object, applied:string[], fallbacks:string[]}}
 */
export function applyVariantToPuck(puckData, variantRaw, { now = Date.now() } = {}) {
  const v = dropExpiredPrice(sanitizeVariant(variantRaw), now);
  const data = clone(puckData);
  const applied = []; const fallbacks = [];
  const comps = componentsOf(data);
  const first = (t) => comps.find((c) => c.type === t);
  const set = (c, k, val, label) => { if (c && val) { c.props[k] = val; applied.push(label); return true; } return false; };
  const hero = first('Hero'); const nav = first('NavBar'); const bar = first('CtaBar');

  if (v.headline) { if (!set(hero, 'headline', v.headline, 'headline')) fallbacks.push('headline'); }
  if (v.subhead) { if (!set(hero, 'subhead', v.subhead, 'subhead')) fallbacks.push('subhead'); }
  if (v.logo) { if (!set(nav, 'logo', v.logo, 'logo')) fallbacks.push('logo'); }
  // An approved price goes on the hero's small label; approved contact details go to the page's own contact block. A page without that block says so (no invented place).
  if (sanitizeVariant(variantRaw).price && !v.price) fallbacks.push('price (the researched price is more than a day old)');
  if (v.price) { if (hero && !String(hero.props.chip || '').trim()) { hero.props.chip = v.price; applied.push('price'); } else fallbacks.push('price (this page has no free label to put it on)'); }
  if (v.contact) {
    const block = first('ContactDetails');
    if (!block) fallbacks.push('contact details (this page has no contact block)');
    else {
      const rows = [];
      const ph = variantPhone(v.contact.phone); if (ph) rows.push({ kind: 'phone', label: 'Phone', text: ph.text, to: `tel:${ph.dial}` });
      if (v.contact.email) rows.push({ kind: 'email', label: 'Email', text: v.contact.email, to: `mailto:${v.contact.email}` });
      if (v.contact.address) rows.push({ kind: 'address', label: 'Address', text: v.contact.address, to: '' });
      block.props.items = rows; applied.push('contact details');
    }
  }
  if (v.accent && data?.root?.props) {
    const bg = HEX6.test(data.root.props.background || '') ? data.root.props.background : '#ffffff';
    if (contrastRatio(v.accent, bg) >= 3) { data.root.props.accent = v.accent; applied.push('accent'); } else fallbacks.push('accent (too hard to read)');
  }
  if (v.heroImage) { if (hero) { hero.props.slotImage = v.heroImage; applied.push('hero image'); } else fallbacks.push('hero image'); }
  if (v.video) { if (hero) { hero.props.slotVideo = v.video; applied.push('video'); } else fallbacks.push('video'); }
  // The label changes; the destination (url) never does.
  if (v.ctaLabel) { if (bar) { bar.props.label = v.ctaLabel; applied.push('button text'); } else fallbacks.push('button text'); }
  if (v.offer) {
    if (expired(v.offer.endsAt, now)) fallbacks.push('offer (ended)');
    else if (bar) { bar.props.text = v.offer.terms ? `${v.offer.name} — ${v.offer.terms}` : v.offer.name; applied.push('offer'); } else fallbacks.push('offer');
  }
  // The business's own booking / checkout link replaces ONLY a link on the page that already is a calendar / hosted-checkout link
  // (never a plain button, a form or an anchor), so a stored variant cannot send a visitor anywhere new.
  const swapLinks = (value, test, to) => {
    let n = 0;
    const walk = (node) => {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== 'object') return;
      Object.keys(node).forEach((k) => {
        const val = node[k];
        if (typeof val === 'string' && /^(url|href|link|ctaUrl|buttonUrl|viewerCtaUrl|bookingUrl|checkoutUrl)$/i.test(k) && test(val.trim()) && val.trim() !== to) { node[k] = to; n += 1; }
        else if (val && typeof val === 'object') walk(val);
      });
    };
    walk(value);
    return n;
  };
  if (v.bookingUrl) { if (swapLinks([data.content, data.zones], isCalendarUrl, v.bookingUrl)) applied.push('booking link'); else fallbacks.push('booking link (this page has no calendar button)'); }
  if (v.purchaseUrl) { if (swapLinks([data.content, data.zones], (u) => !!checkoutHref(u), v.purchaseUrl)) applied.push('purchase link'); else fallbacks.push('purchase link (this page has no checkout button)'); }
  const cards = comps.filter((c) => c.type === 'FeaturesCard');
  let ci = 0;
  const fill = (list, label) => {
    if (!list?.length) return;
    const target = cards[ci];
    if (!target) { fallbacks.push(label); return; }
    ci += 1;
    target.props.items = list.map((it, i) => ({ icon: target.props.items?.[i]?.icon || target.props.items?.[0]?.icon || 'check', title: it.name, text: it.description }));
    applied.push(label);
  };
  fill(v.services, 'services'); fill(v.products, 'products');
  return { data, applied: [...new Set(applied)], fallbacks };
}

/** Public-safe projection for one contact: only allow-listed variant keys, never the contact's email or notes. */
export const publicVariant = (fields) => sanitizeVariant(fields && typeof fields === 'object' ? fields.variant : null);

// ---------------------------------------------------------------------------------------------------------------
// conditional content

/** Keys a rule may test. Everything else (email, notes, inferred traits, health/finance...) is refused, not ignored. */
export { RULE_KEYS, RULE_OPS, DEVICES };
const MAX_CONDITIONS = 8;

const norm = (v) => String(v ?? '').trim().toLowerCase();

/** @returns {{valid:boolean, errors:string[]}} */
export function validateRule(rule, depth = 0, counter = { n: 0 }) {
  const errors = [];
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return { valid: false, errors: ['Rule must be an object'] };
  if (depth > 2) return { valid: false, errors: ['Rule is nested too deeply'] };
  if (rule.all || rule.any) {
    const list = rule.all || rule.any;
    if (!Array.isArray(list) || !list.length) return { valid: false, errors: ['Group needs conditions'] };
    list.forEach((c) => errors.push(...validateRule(c, depth + 1, counter).errors));
  } else {
    counter.n += 1;
    if (counter.n > MAX_CONDITIONS) errors.push('Too many conditions');
    if (!RULE_KEYS.includes(rule.key)) errors.push(`“${String(rule.key).slice(0, 30)}” cannot be used in a rule`);
    if (!RULE_OPS.includes(rule.op)) errors.push(`Unknown test “${String(rule.op).slice(0, 20)}”`);
    if (rule.key === 'device' && !(Array.isArray(rule.value) ? rule.value : [rule.value]).every((d) => DEVICES.includes(d)) && ['equals', 'in', 'notEquals'].includes(rule.op)) errors.push('Device must be mobile, tablet or desktop');
    if (['before', 'after'].includes(rule.op) && (rule.key !== 'now' || !Number.isFinite(Date.parse(rule.value)))) errors.push('Date tests need a date');
  }
  return { valid: errors.length === 0, errors };
}

/**
 * @param {object} rule  { key, op, value } | { all: [...] } | { any: [...] }
 * @param {{device?:string, tokens?:Record<string,string>, personalLink?:boolean, now?:number}} ctx
 * An invalid rule is false (the section stays hidden / the variant is not used), never "true by accident".
 */
export function evaluateRule(rule, ctx = {}) {
  if (!validateRule(rule).valid) return false;
  const evalOne = (c) => {
    if (c.all) return c.all.every(evalOne);
    if (c.any) return c.any.some(evalOne);
    const tokens = ctx.tokens || {};
    const actual = c.key === 'device' ? ctx.device : c.key === 'personalLink' ? (ctx.personalLink ? 'true' : 'false') : c.key === 'now' ? (ctx.now ?? Date.now()) : tokens[c.key];
    switch (c.op) {
      case 'exists': return actual !== undefined && String(actual).trim() !== '';
      case 'notExists': return actual === undefined || String(actual).trim() === '';
      case 'equals': return norm(actual) === norm(Array.isArray(c.value) ? c.value[0] : c.value);
      case 'notEquals': return norm(actual) !== norm(Array.isArray(c.value) ? c.value[0] : c.value);
      case 'in': return (Array.isArray(c.value) ? c.value : [c.value]).map(norm).includes(norm(actual));
      case 'contains': return norm(c.value) !== '' && norm(actual).includes(norm(c.value));
      case 'before': return Number(actual) < Date.parse(c.value);
      case 'after': return Number(actual) >= Date.parse(c.value);
      default: return false;
    }
  };
  return evalOne(rule);
}

/** Section visibility: { devices?: ['mobile'|'tablet'|'desktop'], when?: rule }. No visibility object = always visible. */
export function isVisible(visibility, ctx = {}) {
  if (!visibility || typeof visibility !== 'object') return true;
  const devices = Array.isArray(visibility.devices) ? visibility.devices.filter((d) => DEVICES.includes(d)) : [];
  if (devices.length && ctx.device && !devices.includes(ctx.device)) return false;
  if (visibility.when && !evaluateRule(visibility.when, ctx)) return false;
  return true;
}

/** Device bucket from a viewport width (coarse, no fingerprinting). */
export const deviceFor = (width) => { const w = Number(width) || 0; return w > 0 && w < 640 ? 'mobile' : w < 1024 && w > 0 ? 'tablet' : 'desktop'; };

/** Whether a contact variant still matches the profile revision it was approved against (VP-056 revocation/refresh). */
export const variantStale = (variant, profileRevision) => !!variant?.approvedProfileRevision && Number(profileRevision) > variant.approvedProfileRevision;

/**
 * URLs of pictures the page's own saved business profile lists but the owner has NOT approved and rights-cleared
 * (not approved, rejected, broken, or rights other than owned/licensed). Read from config.businessProfile (or the older
 * config.imports.profile). A variant must never carry one of these into public output.
 */
export function unapprovedAssetUrls(config) {
  const profile = config?.businessProfile || config?.imports?.profile;
  const assets = Array.isArray(profile?.assets) ? profile.assets : [];
  const bad = new Set();
  for (const a of assets) {
    if (!a || typeof a !== 'object') continue;
    const ok = a.approved === true && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights);
    if (!ok) for (const u of [a.url, a.previewUrl, a.key]) if (typeof u === 'string' && u) bad.add(u);
  }
  return bad;
}

/** Drop logo, hero, video and card pictures whose URL is in `blocked`. Returns a new sanitized variant. */
export function stripUnapprovedAssets(variantRaw, blocked) {
  const v = sanitizeVariant(variantRaw);
  if (!blocked || !blocked.size) return v;
  const out = { ...v };
  for (const k of ['logo', 'heroImage', 'video']) if (out[k] && blocked.has(out[k])) delete out[k];
  for (const k of ['products', 'services']) if (out[k]) { out[k] = out[k].map((c) => (c.image && blocked.has(c.image) ? { ...c, image: '' } : c)).map((c) => Object.fromEntries(Object.entries(c).filter(([, x]) => x))); }
  return out;
}

export { getAt };
