/**
 * VP-017 Automatic Product Sections / VP-018 Automatic Service Sections: the pure parts. Which approved products or services appear, in what
 * order, as which card, and how a section remembers that it was filled automatically.
 *
 *   approvedCatalog(view, kind)                 the approved items of one kind: named, no duplicates, capped
 *   selectCatalog(list, { ids, pin, limit })    the owner's pick and order (or all, in the profile's order), a prospect-fit item pinned first, the cap
 *   catalogCard(view, kind, item, { now })      one ProfileCards card: name, picture (approved + rights cleared), price as published, excerpt, approved link, icon fallback
 *   catalogFeature(view, kind, item)            one FeaturesCard row (icon, name, text)
 *   iconForName(name, kind)                     a key of the fixed icon set, by keyword; a neutral default
 *   catalogTargets(components, { kinds })       where each kind goes: its own earlier section, a ProfileCards of that role, a free feature-card section, or a new section
 *   buildSection(view, kind, target, selection) the items to write plus the `autoFilled` marker
 *   sectionSig / readMarker / makeMarker        the marker: `props.autoFilled = { kind, mode, ids, pin, limit, sig }`; `sig` fingerprints the items as written, so a
 *                                               section whose items still match it is "still auto-filled" and one that does not was edited by hand
 *
 * Nothing here reads an unapproved item: callers hand in approvedView(profile). Text is plain (no markup, no {{token}} markers), links are https and only
 * when the owner approved them (`linkApproved`), pictures only when approved with a rights decision of owned or licensed. Pure; no network, no model.
 */
import { ICON_KEYS } from '../siteIcons.js';
import { plainText, httpsLink, sanitizeAutoFilled } from './profileBlocks.js';
import { assetKey } from './businessProfile.js';
import { offerStatus } from './factUtils.js';
import { clean, tidy, glyphLen, clamp, fitText, sentencesOf, joinSentences } from './textFit.js';

export const CATALOG_KINDS = Object.freeze(['services', 'products']);   // the order feature-card sections are handed out in
export const SECTION_KINDS = Object.freeze(['gallery', 'faqs', 'offers', 'contact']);   // the other automatically filled sections (extraSections.js); they share the picker, the marker and the refresh
export const SECTION_PROP = Object.freeze({ gallery: 'images', faqs: 'items', offers: 'items', contact: 'items' });   // the prop each of those sections keeps its rows in
const SIG_KEYS = { gallery: ['src', 'alt', 'caption'], faqs: ['q', 'a'], offers: ['title', 'text', 'meta', 'image', 'url', 'validFrom', 'validUntil'], contact: ['kind', 'label', 'text', 'to', 'hours', 'phoneText', 'dial'] };
/** A short fingerprint of a gallery / question / offer section's rows as written: equal rows give an equal fingerprint, a hand edit changes it. */
export function rowsSig(kind, rows) {
  const keys = SIG_KEYS[kind] || [];
  const text = (Array.isArray(rows) ? rows : []).map((r) => keys.map((k) => String(r?.[k] ?? '')).join('␟')).join('␞');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${h.toString(16).padStart(8, '0')}${text.length.toString(16)}`;
}
export const CATALOG_LABEL = Object.freeze({ products: 'Products', services: 'Services' });
/** Cards that fit: a feature-card section holds 6 rows; a card section shows 6 by default and at most 12 (the section's own limit). */
export const CATALOG_CAPS = Object.freeze({ features: 6, cards: 6, max: 12, scan: 200 });
export const AUTO_KEY = 'autoFilled';

const norm = (v) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';

// ---------------------------------------------------------------------------------------------------------------
// icons: the same fixed set the design's feature cards use; chosen by a keyword in the name, first match wins

const KW = (words) => new RegExp(`(?:^|[^\\p{L}])(?:${words})`, 'u');
const ICON_RULES = [
  ['heart', KW('dent|teeth|tooth|care\\b|health|medic|clinic|therap|massage|spa\\b|wellness|physio|doctor|nurs|pet|vet')],
  ['sparkles', KW('clean|wash|maid|laundr|janitor|polish|shine')],
  ['cutlery', KW('food|dine|dining|menu|cater|restaurant|pizza|pasta|bak|cafe|coffee|meal|lunch|dinner|kitchen|brunch|burger|sushi')],
  ['gear', KW('repair|fix|maintenance|install|plumb|hvac|heating|cooling|electric|mechanic|tune|service call')],
  ['home', KW('roof|home\\b|house|real estate|propert|renovat|construct|remodel|gutter|window|floor')],
  ['camera', KW('photo|video|film|shoot|camera|portrait')],
  ['dumbbell', KW('fitness|gym|train(?:ing|er)\\b|workout|yoga|pilates|crossfit')],
  ['car', KW('car\\b|cars\\b|auto|vehicle|tyre|tire|towing|detailing|driv|taxi|garage')],
  ['plane', KW('travel|flight|tour|trip|airport|holiday|vacation')],
  ['shield', KW('legal|law\\b|insur|secur|protect|safety|warranty|alarm')],
  ['chart', KW('consult|advis|coach|strateg|account|tax|financ|bookkeep|audit|analytic')],
  ['palette', KW('design|art\\b|creative|brand|print|decor|paint|tattoo|hair|salon|beauty|makeup|nail')],
  ['book', KW('teach|lesson|course|class\\b|classes|tutor|school|learn|workshop|educat')],
  ['calendar', KW('event|party|wedding|appointment|reserv|schedul|booking|rental|hire')],
  ['leaf', KW('garden|lawn|landscap|plant|tree|green|organic|eco')],
  ['send', KW('deliver|shipping|moving|mover|courier|logistic|freight|post')],
  ['building', KW('office|commercial|corporate|b2b|enterprise')],
  ['users', KW('support|team|staff|communit|partner|family|group|kids|children')],
  ['rocket', KW('web|software|app\\b|digital|marketing|seo|ads\\b|online')],
  ['tag', KW('sale|shop|store|gift|merch|product')],
];
/** An icon key for a name, by keyword (deterministic: the same name always gives the same icon). Services default to a neutral tick, products to a tag. */
export function iconForName(name, kind = 'services') {
  const s = norm(name);
  for (const [icon, re] of ICON_RULES) if (ICON_KEYS.includes(icon) && re.test(s)) return icon;
  return kind === 'products' ? 'tag' : 'check';
}

// ---------------------------------------------------------------------------------------------------------------
// the approved items

const nameOf = (s) => tidy(clean(s?.name, 160)).slice(0, 100);
const richness = (s) => [s?.description, s?.price != null ? 'p' : '', s?.image, s?.url, s?.buyUrl, s?.bookingUrl].filter(has).length;

/** The approved items of one kind that have a usable name, without duplicates (same name once), at most CATALOG_CAPS.scan looked at. Pure. */
export function approvedCatalog(view, kind) {
  const src = Array.isArray(view?.[kind]) ? view[kind].slice(0, CATALOG_CAPS.scan) : [];
  const seen = new Map(); const out = [];
  src.forEach((s) => {
    if (!s || typeof s !== 'object' || s.rejected || s.broken) return;
    const name = nameOf(s); if (!name || !/[\p{L}\p{N}]/u.test(name)) return;
    const key = norm(name); if (!key) return;
    if (seen.has(key)) { const at = seen.get(key); if (richness(s) > richness(out[at])) out[at] = s; return; }   // a duplicate keeps the richer entry, once
    seen.set(key, out.length); out.push(s);
  });
  return out;
}

const cleanTerms = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[,;\n]/)).map((t) => tidy(clean(t, 60)).slice(0, 40)).filter((t) => glyphLen(t) >= 2).filter((t, i, all) => all.findIndex((x) => norm(x) === norm(t)) === i).slice(0, 5);
export { cleanTerms as pinTerms };

/**
 * The selection to use for each kind when a page is created: the owner's choice (ids, pin, limit) from the picker; a kind with no typed keyword is
 * pinned by the prospect's approved industry (a word in a product's name or description that matches it moves that item first; nothing else is reordered).
 */
export function catalogSelections(view, chosen = {}) {
  const industry = cleanTerms(String(view?.business?.industry?.value ?? view?.business?.industry ?? '').replace(/[()]/g, ' '));
  const out = {};
  [...CATALOG_KINDS, ...SECTION_KINDS].forEach((k) => { const c = chosen?.[k] || {}; out[k] = { ...c, pin: cleanTerms(c.pin).length ? cleanTerms(c.pin) : (c.pin === false || k === 'contact' ? [] : industry) }; });   // a contact section keeps its own order (the matching branch first), never an industry pin
  return out;
}

/** How well an item fits the prospect's industry or keywords: a word in its name counts twice, one in its description once. */
export function pinScore(item, terms) {
  const ts = cleanTerms(terms).map(norm).filter(Boolean);
  if (!ts.length) return 0;
  const name = ` ${norm(nameOf(item))} `; const desc = ` ${norm(clean(item?.description, 400))} `;
  return ts.reduce((n, t) => n + (name.includes(` ${t} `) || name.includes(t) ? 2 : desc.includes(t) ? 1 : 0), 0);
}

/**
 * @param {object[]} list  approvedCatalog(...) output
 * @param {{ids?:string[], pin?:string[]|string, limit?:number}} [sel]  `ids`: the owner's pick, in the owner's order (an id that is no longer approved is dropped); without it every approved item in profile order
 * @returns {{shown:object[], hidden:object[], total:number, mode:'auto'|'picked', pinned:string[], limit:number}}
 */
export function selectCatalog(list, sel = {}) {
  const byId = new Map(list.map((i) => [i.id, i]));
  const picked = Array.isArray(sel.ids);
  let ordered = picked ? [...new Set(sel.ids)].map((id) => byId.get(id)).filter(Boolean) : list.slice();
  const terms = cleanTerms(sel.pin);
  let pinned = [];
  if (terms.length) {
    const scored = ordered.map((it, i) => ({ it, i, s: pinScore(it, terms) }));
    const hit = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
    ordered = [...hit, ...scored.filter((x) => x.s === 0)].map((x) => x.it);
    pinned = hit.map((x) => x.it.id);
  }
  const limit = clamp(Math.round(Number(sel.limit)) || CATALOG_CAPS.cards, 1, CATALOG_CAPS.max);
  const shown = ordered.slice(0, limit);
  const ids = new Set(shown.map((i) => i.id));
  return { shown, hidden: ordered.slice(limit), total: list.length, mode: picked ? 'picked' : 'auto', pinned: pinned.filter((id) => ids.has(id)), limit };
}

// ---------------------------------------------------------------------------------------------------------------
// one card

/** A description cut at a sentence boundary so it fits; whole sentences only, else one cut at a word boundary. */
export function excerptOf(text, limit) {
  const sentences = sentencesOf(text);
  if (!sentences.length) return { text: '', shortened: false };
  let out = ''; let used = 0;
  for (const s of sentences) { const next = joinSentences([out, s]); if (glyphLen(next) > limit) break; out = next; used += 1; }
  if (out) return { text: out, shortened: used < sentences.length };
  return fitText(sentences[0], limit);
}

const priceOf = (s) => {
  if (s?.price == null || (typeof s.price === 'number' && !Number.isFinite(s.price))) return '';
  const shown = s.priceText || `${s.currency || ''} ${s.price}`.trim();
  return plainText(shown, 80);   // only a price the page published (or the owner typed), exactly as shown
};

const rightsOk = (a) => a && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights);
/** The first of the item's pictures the owner approved and cleared the rights for (its main picture, another it published, else one the crawl linked to it). */
export function pictureOf(view, s, kind) {
  const assets = Array.isArray(view?.assets) ? view.assets : [];
  const byUrl = (u) => { const k = assetKey(u); return k ? assets.find((a) => a.type !== 'video' && rightsOk(a) && assetKey(a.url) === k) : null; };
  for (const u of [s.image, ...(Array.isArray(s.images) ? s.images : [])]) { const a = byUrl(u); if (a) return a; }
  return assets.find((a) => a.type !== 'video' && rightsOk(a) && a.linkedTo && a.linkedTo.coll === kind && a.linkedTo.id === s.id) || null;
}

/** The address a card may link to: only a link the owner approved (`linkApproved`), https only. */
export function approvedLink(s, kind) {
  if (!s || s.linkApproved !== true) return { url: '', linkLabel: '' };
  const buy = httpsLink(kind === 'products' ? s.buyUrl : s.bookingUrl);
  if (buy) return { url: buy, linkLabel: kind === 'products' ? 'Buy now' : 'Book now' };
  const page = httpsLink(s.url);
  return page ? { url: page, linkLabel: 'Learn more' } : { url: '', linkLabel: '' };
}

const nk = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** An approved offer that is about this item (its title names it) gives the card a badge, for the dates the offer is valid. */
function relatedOffer(view, s, now) {
  return (Array.isArray(view?.offers) ? view.offers : []).filter((x) => offerStatus(x, now) !== 'expired').find((x) => { const a = nk(x.name); const b = nk(s.name); return a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a)); });
}

/**
 * @returns {{image:string,imageAlt:string,title:string,text:string,meta:string,url:string,linkLabel:string,icon?:string,offerMeta?:string,validFrom?:string,validUntil?:string}}
 * An empty price, description or picture is an empty string (the card simply leaves it out); no field is ever the word "undefined".
 */
export function catalogCard(view, kind, s, { now = Date.now() } = {}) {
  const a = pictureOf(view, s, kind);
  const title = nameOf(s);
  const rel = relatedOffer(view, s, now);
  const badge = rel ? plainText(rel.discount || (rel.discountPercent ? `${rel.discountPercent}% off` : '') || rel.terms, 60) : '';
  const link = approvedLink(s, kind);
  return {
    image: a ? httpsLink(a.url) : '', imageAlt: a ? plainText(a.alt || a.context || title, 120) : '',
    title, text: excerptOf(s.description, 200).text, meta: priceOf(s), url: link.url, linkLabel: link.linkLabel,
    ...(a && httpsLink(a.url) ? {} : { icon: iconForName(title, kind) }),
    ...(badge ? { offerMeta: badge, ...(rel.startsAt && /^\d{4}-\d{2}-\d{2}$/.test(rel.startsAt) ? { validFrom: rel.startsAt } : {}), ...(rel.endsAt && /^\d{4}-\d{2}-\d{2}$/.test(rel.endsAt) ? { validUntil: rel.endsAt } : {}) } : {}),
  };
}

/** One row of a feature-card section: an icon, the name, and the excerpt with the published price. */
export function catalogFeature(view, kind, s) {
  const title = nameOf(s);
  const price = priceOf(s);
  return { icon: iconForName(title, kind), title, text: [excerptOf(s.description, 140).text, price].filter(Boolean).join(' · ') };
}

// ---------------------------------------------------------------------------------------------------------------
// the marker

/** A short fingerprint of the items as written (title, text, short fact, picture, link, icon): equal items give an equal fingerprint. */
export function sectionSig(items) {
  const rows = (Array.isArray(items) ? items : []).map((i) => ['title', 'text', 'meta', 'image', 'url', 'icon'].map((k) => String(i?.[k] ?? '')).join('␟')).join('␞');
  let h = 0x811c9dc5;
  for (let i = 0; i < rows.length; i += 1) { h ^= rows.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${h.toString(16).padStart(8, '0')}${rows.length.toString(16)}`;
}

/** The marker as stored on a section's props, or null when absent or malformed. Never throws. */
export function readMarker(props) {
  return sanitizeAutoFilled(props && typeof props === 'object' ? props[AUTO_KEY] : null);
}
/** Is the section still exactly what the automatic fill wrote (so a refresh may replace it)? */
export const isStillAuto = (props) => { const m = readMarker(props); if (!m) return false; return m.sig === (SECTION_PROP[m.kind] ? rowsSig(m.kind, props?.[SECTION_PROP[m.kind]]) : sectionSig(props?.items)); };

/** The owner's earlier choice, read back from a section's marker (so a refresh keeps the pick and its order). */
export const selectionFromMarker = (props) => { const m = readMarker(props); return m ? { ...(m.mode === 'picked' ? { ids: m.ids } : {}), pin: m.pin, limit: m.limit } : null; };

// ---------------------------------------------------------------------------------------------------------------
// where each kind goes

/**
 * Same rule the profile patch has always used, so the summary, the editor and the picker agree: a section already filled for that kind; else a ProfileCards of
 * that role; else the next feature-card section nothing else claimed; else a new ProfileCards section.
 * @param {object[]} comps  componentsOf(puck)
 * @param {{kinds?:string[], cards?:string[]}} [opts]  `cards`: kinds the owner wants as picture cards (a ProfileCards section) instead of the design's feature list
 * @returns {Record<string,{type:'FeaturesCard'|'ProfileCards', id:string|null, existing:boolean}>}  `id: null` = a new section
 */
export function catalogTargets(comps, { kinds = CATALOG_KINDS, cards = [] } = {}) {
  const list = Array.isArray(comps) ? comps : [];
  const free = list.filter((c) => c.type === 'FeaturesCard' && !readMarker(c.props));
  const out = {}; let ci = 0;
  kinds.forEach((kind) => {
    const wantCards = cards.includes(kind);   // the owner asked for cards with pictures and links: the design's own feature list (name, price and text only) is not used for this kind
    const marked = list.find((c) => (c.type === 'ProfileCards' || (c.type === 'FeaturesCard' && !wantCards)) && readMarker(c.props)?.kind === kind);
    if (marked) { out[kind] = { type: marked.type, id: marked.props.id, existing: true }; return; }
    const own = list.find((c) => c.type === 'ProfileCards' && c.props?.role === kind);
    if (own) { out[kind] = { type: 'ProfileCards', id: own.props.id, existing: true }; return; }
    const f = wantCards ? null : free[ci];
    if (f) { out[kind] = { type: 'FeaturesCard', id: f.props.id, existing: true }; ci += 1; return; }
    out[kind] = { type: 'ProfileCards', id: null, existing: false };
  });
  return out;
}

/**
 * The items one section should hold, and its marker.
 * @param {object} view  approvedView(profile)
 * @param {'products'|'services'} kind
 * @param {{type:string}} target  one entry of catalogTargets
 * @param {{ids?:string[], pin?:string[]|string, limit?:number}} [sel]
 * @returns {{items:object[], ids:string[], marker:object, total:number, shown:number, hidden:number, mode:string, pinned:string[], names:string[]}}
 */
export function buildSection(view, kind, target, sel = {}, { now = Date.now() } = {}) {
  const list = approvedCatalog(view, kind);
  const features = target?.type === 'FeaturesCard';
  const r = selectCatalog(list, { ...sel, limit: features ? Math.min(CATALOG_CAPS.features, Number(sel.limit) || CATALOG_CAPS.features) : sel.limit });
  const items = r.shown.map((s) => (features ? catalogFeature(view, kind, s) : catalogCard(view, kind, s, { now }))).filter((c) => c.title);
  const ids = r.shown.map((s) => s.id).filter(Boolean);
  const marker = { kind, mode: r.mode, ids, pin: cleanTerms(sel.pin), limit: r.limit, sig: sectionSig(items) };
  return { items, ids, marker, total: r.total, shown: items.length, hidden: Math.max(0, r.total - items.length), mode: r.mode, pinned: r.pinned, names: r.shown.map(nameOf) };
}
