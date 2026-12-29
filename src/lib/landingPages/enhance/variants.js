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
import { parseEmbed, canonicalEmbedUrl, isProviderHost } from './embedProviders.js';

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
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i;
// A prospect's own thumbnail (VO-10 slice C): a STILL picture (never an animated GIF: chat and social previews do not animate it) at a plain https address,
// without credentials or a secret in the address. It is that contact's video poster and, on a personal link only, the social preview picture.
const SECRET_QUERY = /[?&#](token|key|secret|sig|signature|password|apikey|access_token)=/i;
const SECRET_NAME = /^(token|key|secret|sig|signature|password|apikey|access_token)$/i;
/** True when a query or fragment parameter NAME, once percent-decoded the way URL does, is a credential name (`?%74oken=` is `token`). */
export function hasSecretParam(u) {
  try {
    const names = [...u.searchParams.keys(), ...new URLSearchParams(String(u.hash || '').replace(/^#/, '')).keys()];
    return names.some((k) => SECRET_NAME.test(k.trim()));
  } catch { return true; }
}
export function variantThumbnail(v) {
  if (typeof v !== 'string' || v.length > 2048) return ''; // a longer address is refused, never cut short into a different one
  const s = https(v);
  if (!s || SECRET_QUERY.test(s)) return '';
  try { const u = new URL(s); return u.username || u.password || /\.gif$/i.test(u.pathname) || hasSecretParam(u) ? '' : s; } catch { return ''; }
}

/**
 * The one video a prospect's page may play (VP-049): a direct https video file, or a YouTube / Vimeo / Wistia address (rewritten to its
 * canonical watch address, so the existing embed player is the only thing that ever plays it). A provider address that is not a video,
 * a plain http address, credentials and anything else give ''. Nothing is downloaded or rehosted.
 */
export function sanitizeVariantVideo(value) {
  const u = https(value);
  if (!u) return '';
  let parsed; try { parsed = new URL(u); } catch { return ''; }
  if (parsed.username || parsed.password) return '';
  const embed = parseEmbed(u);
  if (embed) return embed.https ? canonicalEmbedUrl(embed) : '';
  if (isProviderHost(u)) return '';
  return VIDEO_EXT.test(u) ? u : '';
}

export const VARIANT_LIMITS = Object.freeze({ products: 8, services: 8, bytes: 6000 });

const card = (c) => {
  const r = c && typeof c === 'object' ? c : {};
  const name = clip(r.name || r.title, 80);
  // price and link are carried only when the approved profile published them; nothing here makes one up
  return name ? { name, description: clip(r.description || r.text, 200), image: safeImageUrl(r.image), ...(clip(r.price, 40) ? { price: clip(r.price, 40) } : {}), ...(https(r.url) ? { url: https(r.url) } : {}), approved: r.approved !== false } : null;
};

/** An offer's end as an ISO instant. A date alone (the business published "valid until 31 Dec") ends at the END of that day, never at its start. '' when unreadable. */
export const endInstant = (v) => {
  const x = String(v ?? '').trim();
  const t = /^\d{4}-\d{2}-\d{2}$/.test(x) ? Date.parse(`${x}T23:59:59.999Z`) : Date.parse(x);
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
};

/** The only fields a variant may hold. Returns {} for anything unusable; the page then falls back to its generic content. */
export function sanitizeVariant(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  // A prospect business's own published offer. Optional fields are only what the business published (never invented); `by` is the business's name.
  const offer = r.offer && typeof r.offer === 'object' ? { name: clip(r.offer.name, 100), description: clip(r.offer.description, 200), terms: clip(r.offer.terms, 160), price: clip(r.offer.price, 40), discount: clip(r.offer.discount, 60), by: clip(r.offer.by, 80), url: https(r.offer.url), endsAt: endInstant(r.offer.endsAt), revision: Math.max(0, Math.floor(Number(r.offer.revision)) || 0) } : null;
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
    heroImage: safeImageUrl(r.heroImage), poster: variantThumbnail(r.poster), video: sanitizeVariantVideo(r.video),
    offer: offer && offer.name ? offer : null,
    products: (Array.isArray(r.products) ? r.products : []).map(card).filter((c) => c && c.approved).map(({ approved, ...c }) => c).slice(0, VARIANT_LIMITS.products),
    services: (Array.isArray(r.services) ? r.services : []).map(card).filter((c) => c && c.approved).map(({ approved, ...c }) => c).slice(0, VARIANT_LIMITS.services),
    approvedProfileRevision: Math.max(0, Math.floor(Number(r.approvedProfileRevision)) || 0),
  };
  const clean = Object.fromEntries(Object.entries(out).filter(([, v]) => (Array.isArray(v) ? v.length : !!v)));
  return JSON.stringify(clean).length > VARIANT_LIMITS.bytes ? {} : clean;
}

/**
 * The words for one prospect's page, from plain facts only (their first name, business and industry, one APPROVED service or product, the
 * sender's own business name). Fixed formulas, no model, no claims, no numbers; a missing fact gives a shorter sentence, never a gap or a token.
 *   headline  "Hey Sarah, we created this video specifically for Sunshine Dental."
 *   subhead   "Here is how <Sender> can help <Sunshine Dental> with <approved service>." (parts left out when unknown)
 *   ctaLabel  "Book a call about Sunshine Dental" (only when asked for: the destination stays the sender's)
 * Every value is cleaned: braces and accent marks removed, whitespace collapsed, length clamped.
 */
export function personalCopy({ firstname = '', company = '', industry = '', service = '', sender = '', cta = false } = {}) {
  const w = (x, n) => String(x ?? '').replace(/\{\{|\}\}|\[\[|\]\]|[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  const first = w(firstname, 40); const co = w(company, 80); const ind = w(industry, 60); const svc = w(service, 80); const from = w(sender, 80);
  const forWhom = co ? `for ${co}` : first ? 'for you' : 'for you';
  const headline = `${first ? `Hey ${first}, we` : 'We'} created this video specifically ${forWhom}.`;
  const what = svc || (ind ? `your ${ind.toLowerCase()} business` : '');
  const subhead = what || co
    ? `Here is how ${from || 'we'} can help${co ? ` ${co}` : ''}${svc ? ` with ${svc}` : ind ? ` as a ${ind.toLowerCase()} business` : ''}.`
    : '';
  const ctaLabel = cta ? (co ? `Book a call about ${co}` : 'Book a call') : '';
  return { headline: headline.slice(0, 160), subhead: subhead.slice(0, 300), ctaLabel: ctaLabel.slice(0, 60) };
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
  // The hero's small label first; the default designs use it for a greeting ("Hi Ann!"), so then the price goes on the hero's list of short points as "Price: ...", in front of the
  // page's own points (never replacing one, never more than four). Only a design with neither says so.
  if (v.price) {
    const points = hero && Array.isArray(hero.props.bullets) ? hero.props.bullets : null;
    if (hero && !String(hero.props.chip || '').trim()) { hero.props.chip = v.price; applied.push('price'); }
    else if (points && points.length < 4) { hero.props.bullets = [{ text: plain(`Price: ${v.price}`, 60) }, ...points]; applied.push('price'); }
    else fallbacks.push('price (this page has no free label to put it on)');
  }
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
  // The picture shown before play: the prospect's thumbnail, else their approved picture. A variant never keeps the page's own picture over a video of its own (see posterForVariant).
  if (v.poster || v.heroImage) { if (hero) { hero.props.slotImage = v.poster || v.heroImage; applied.push(v.poster ? 'thumbnail' : 'hero image'); } else fallbacks.push(v.poster ? 'thumbnail' : 'hero image'); }
  if (v.video) { if (hero) { hero.props.slotVideo = v.video; applied.push('video'); } else fallbacks.push('video'); }
  // The label changes; the destination (url) never does.
  // Where the button text goes: the page's CtaBar, else the Hero's first button, else the Hero form button, else the menu bar button
  // (the same boxes the headline generator fills). Only the words are written; a button's link is the sender's and is never touched.
  if (v.ctaLabel) {
    const btn = hero && Array.isArray(hero.props.buttons) && hero.props.buttons[0] && typeof hero.props.buttons[0].label === 'string' ? hero.props.buttons[0] : null;
    if (bar) { bar.props.label = v.ctaLabel; applied.push('button text'); }
    else if (btn) { btn.label = v.ctaLabel; applied.push('button text'); }
    else if (hero && typeof hero.props.submitLabel === 'string' && hero.props.showForm !== 'no') { hero.props.submitLabel = v.ctaLabel; applied.push('button text'); }
    else if (nav && typeof nav.props.ctaLabel === 'string' && nav.props.ctaLabel) { nav.props.ctaLabel = v.ctaLabel; applied.push('button text'); }
    else fallbacks.push('button text');
  }
  if (v.offer) {
    if (expired(v.offer.endsAt, now)) fallbacks.push('offer (ended)');
    else if (Array.isArray(data.content)) {
      // The prospect business's offer is its own section, labelled with the business, and never replaces the sender's own offer or button bar.
      const at = hero ? data.content.findIndex((c) => c?.props?.id === hero.props.id) : -1;
      const meta = [v.offer.price, v.offer.discount].filter(Boolean).join(' · ');
      const text = [v.offer.description, v.offer.terms].filter(Boolean).join(' - ');
      data.content.splice(at >= 0 ? at + 1 : Math.min(1, data.content.length), 0, { type: 'ProfileCards', props: { id: 'variant-offer', role: 'offers', title: v.offer.by ? `Offer from ${v.offer.by}` : 'Offer', text: '', items: [{ title: v.offer.name, text, ...(meta ? { meta } : {}), ...(v.offer.endsAt ? { validUntil: v.offer.endsAt } : {}), ...(v.offer.url ? { url: v.offer.url, linkLabel: 'See the offer' } : {}), icon: 'sparkles' }] } });
      applied.push('offer');
    } else fallbacks.push('offer');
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
    // The design's own picture-card section for this kind first (it shows the picture, the published price and the approved link), else a feature list.
    const own = comps.find((c) => c.type === 'ProfileCards' && c.props.role === label);
    if (own) {
      const no = (k) => own.props[k] === 'no' || own.props[k] === false;   // the owner's field choices; nothing hidden is written into the prospect's page
      own.props.items = list.map((it) => ({ title: it.name, ...(no('showDescription') ? {} : { text: it.description }), ...(it.price && !no('showPrice') ? { meta: it.price } : {}), ...(it.image && !no('showImage') ? { image: it.image, imageAlt: it.name } : {}), ...(it.url && !no('showLink') ? { url: it.url, linkLabel: 'Learn more' } : {}) }));
      delete own.props.autoFilled;
      applied.push(label);
      return;
    }
    const target = cards[ci];
    if (!target) { fallbacks.push(label); return; }
    ci += 1;
    target.props.items = list.map((it, i) => ({ icon: target.props.items?.[i]?.icon || target.props.items?.[0]?.icon || 'check', title: it.name, text: [it.description, it.price].filter(Boolean).join(' · ') }));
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
  // An embed is blocked by what it IS (provider and id), whichever way its address was written.
  const add = (u) => { if (typeof u !== 'string' || !u) return; bad.add(u); const e = parseEmbed(u); if (e) bad.add(canonicalEmbedUrl(e)); };
  for (const a of assets) {
    if (!a || typeof a !== 'object') continue;
    const ok = a.approved === true && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights);
    if (!ok) for (const u of [a.url, a.previewUrl, a.key]) add(u);
  }
  // The profile's videos too: one that is not approved with a rights decision never plays on a personal page.
  for (const v of Array.isArray(profile?.videos) ? profile.videos : []) {
    if (!v || typeof v !== 'object') continue;
    const ok = v.approved === true && !v.rejected && !v.broken && ['owned', 'licensed'].includes(v.rights);
    if (!ok) for (const u of [v.url, v.useUrl, v.previewUrl, v.key]) add(u);
  }
  return bad;
}

/** Drop logo, hero, video and card pictures whose URL is in `blocked`. Returns a new sanitized variant. */
export function stripUnapprovedAssets(variantRaw, blocked) {
  const v = sanitizeVariant(variantRaw);
  if (!blocked || !blocked.size) return v;
  const out = { ...v };
  for (const k of ['logo', 'heroImage', 'poster', 'video']) if (out[k] && blocked.has(out[k])) delete out[k];
  // A video the profile lists as not approved is matched by what it is, not how it was typed (youtu.be and watch?v= are the same video).
  if (out.video) {
    const mine = parseEmbed(out.video);
    if (mine) for (const b of blocked) { const o = parseEmbed(b); if (o && o.key === mine.key) { delete out.video; break; } }
  }
  for (const k of ['products', 'services']) if (out[k]) { out[k] = out[k].map((c) => (c.image && blocked.has(c.image) ? { ...c, image: '' } : c)).map((c) => Object.fromEntries(Object.entries(c).filter(([, x]) => x))); }
  return out;
}

/** The page's own picture for ITS video is not shown over a prospect's own video (their thumbnail, picture or the provider's picture shows instead). */
export const posterForVariant = (poster, variant) => (variant && variant.video && !variant.poster && !variant.heroImage ? null : poster ?? null);

/**
 * What the owner's "Show this prospect's own page" shows for one saved contact: exactly what that contact's public link renders (same checks as the
 * server: stored variant only, stale or revoked links and unapproved pictures/videos dropped, ended offer dropped). null = the generic page.
 */
export function previewVariantFor(fields, config) {
  if (!fields || typeof fields !== 'object' || fields.linkRevoked === true) return null;
  const raw = fields.variant;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = sanitizeVariant(raw);
  if (!Object.keys(v).length) return null;
  if (variantStale(v, Math.max(Number(fields.profileRevision) || 0, Number(config?.profileRevision) || 0))) return null;
  const safe = stripUnapprovedAssets(v, unapprovedAssetUrls(config));
  if (safe.offer && Date.parse(safe.offer.endsAt || '') <= Date.now()) delete safe.offer;
  return Object.keys(safe).length ? safe : null;
}

export { getAt };
