/**
 * VP-019 Automatic Business Galleries, VP-020 Automatic FAQ Sections, VP-021 Automatic Offer Sections: the pure parts, built on the same picker, the same
 * `autoFilled` marker and the same apply / undo / "Refresh from approved profile" rules as products and services (catalogItems.js, catalogSections.js).
 *
 *   gallery   ImageGallery   approved, rights-cleared pictures (logos left out), the owner's pick and order, captions only from the approved alt / title
 *   faqs      FaqSection     approved questions and answers word for word (or a design's own FaqCard), trimmed only by the owner
 *   offers    ProfileCards   approved LIVE offers as cards; each card carries its own published window, so the page hides an offer when it ends (offerWindow.js)
 *
 *   approvedExtra(view, kind, { comps, now, exclude })    the approved candidates of one kind (named, no duplicates, scanned up to a bound)
 *   selectExtra(list, kind, sel)                            pick, order, pin-first by keyword, cap
 *   extraTarget(comps, kind)                                where it goes: a section already marked, the design's own, or a new section
 *   buildExtra(view, kind, target, sel, opts)               the rows to write, the section's extra props and the marker
 *   extraOverview / applyExtra / undoExtra / refreshExtra   what catalogSections.js calls so one picker and one refresh serve all five kinds
 *   faqJsonLd(data)                                         FAQPage structured data for the FAQs the page shows word for word (approved ones only)
 *
 * Nothing here reads an unapproved item (callers hand in approvedView(profile)); text is plain, links are https and only when the owner approved them, pictures
 * only with a rights decision of owned or licensed. Pure; no network, no model.
 */
import { plainText, httpsLink } from './profileBlocks.js';
import { assetKey } from './businessProfile.js';
import { offerIsLive } from './factUtils.js';
import { clean, tidy, clamp } from './textFit.js';
import { contactCandidates, contactName, contactJsonLdFor, CONTACT_GROUP_LABEL, CONTACT_SENDER_NOTE } from './contactSections.js';
import { SECTION_KINDS, SECTION_PROP as PROP_OF, AUTO_KEY, pinTerms, pinScore, readMarker, selectionFromMarker, pictureOf, rowsSig, isStillAuto } from './catalogItems.js';

export { SECTION_KINDS, rowsSig };
export const extraStillAuto = (props) => { const m = readMarker(props); return !!m && SECTION_KINDS.includes(m.kind) && isStillAuto(props); };
export const EXTRA_LABEL = Object.freeze({ gallery: 'Picture gallery', faqs: 'Questions and answers', offers: 'Offers', contact: 'Contact details' });
export const EXTRA_NOUN = Object.freeze({ gallery: 'pictures', faqs: 'questions', offers: 'offers', contact: 'contact details' });
/** Cards that fit: how many show by default, the most the owner can ask for, and the fewest that make a section worth adding. */
export const EXTRA_CAPS = Object.freeze({ gallery: { def: 12, max: 24, min: 2, scan: 200 }, faqs: { def: 8, max: 20, min: 1, scan: 100 }, offers: { def: 4, max: 6, min: 1, scan: 50 }, contact: { def: 14, max: 20, min: 1, scan: 60 } });
export const GALLERY_LAYOUT_LABEL = Object.freeze({ grid: 'Grid', carousel: 'Carousel (swipe or scroll)', masonry: 'Masonry (mixed heights)' });
const ANCHORS = ['ContactBand', 'CtaBar', 'Footer'];
const GALLERY_CATEGORIES = ['product', 'service', 'completed_work', 'storefront', 'office', 'team', 'branded_vehicle', 'brand', 'hero', 'gallery'];   // logos are never in the list
const CATEGORY_WORD = { product: 'product', service: 'service', completed_work: 'completed work', storefront: 'storefront', office: 'office', team: 'team', branded_vehicle: 'vehicle', brand: 'brand', hero: 'photo', gallery: 'gallery picture' };

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const norm = (v) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const list = (v) => (Array.isArray(v) ? v : []);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Every component of a page (also those in slots), the way profilePatch.componentsOf walks it (kept local so the two modules do not import each other). */
export function allComponents(data) {
  const out = [];
  const walk = (l) => list(l).forEach((c) => {
    if (!c || typeof c.type !== 'string') return;
    out.push(c);
    Object.values(c.props || {}).forEach((v) => { if (Array.isArray(v) && v.length && v.every((x) => x && typeof x.type === 'string' && x.props)) walk(v); });
  });
  walk(data?.content);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// candidates

const looksLikeFile = (s) => /^[\w\-. ]+\.(?:jpe?g|png|gif|webp|avif|svg|bmp|tiff?)$/i.test(s) || /^(?:img|dsc|image|photo|pic|screenshot)[\s_-]*\d+$/i.test(s) || /^https?:/i.test(s) || !/\p{L}/u.test(s);
/** A picture description the page published (or the owner typed) that reads like words, not a file name. '' otherwise: nothing is invented. */
const usableWords = (v, n = 160) => { const s = tidy(clean(v, n)); return s && !looksLikeFile(s) ? s : ''; };

/** Keys (assetKey) of the pictures the page's single-picture slots already show, so an automatic gallery does not repeat them. */
export function placedPictureKeys(comps) {
  return new Set(list(comps).filter((c) => c.type === 'PageImage').map((c) => assetKey(c.props?.src)).filter(Boolean));
}

const bizName = (view) => tidy(clean(view?.business?.name?.value ?? view?.business?.name, 80));
const dim = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 16 && n <= 12000 ? n : 0; };

function galleryCandidates(view, { comps, exclude }) {
  const placed = placedPictureKeys(comps);
  const skip = new Set(list(exclude));
  const seen = new Set(); const out = [];
  list(view?.assets).slice(0, EXTRA_CAPS.gallery.scan).forEach((a) => {
    if (!a || a.type === 'video' || a.isSiteLogo || a.category === 'logo' || a.rejected || a.broken || !['owned', 'licensed'].includes(a.rights)) return;
    if (!GALLERY_CATEGORIES.includes(a.category)) return;
    const src = httpsLink(a.url); const key = assetKey(a.url);
    if (!src || !key || seen.has(key)) return;
    seen.add(key);
    const words = usableWords(a.alt) || usableWords(a.title) || usableWords(a.context);
    const word = CATEGORY_WORD[a.category] || 'picture';
    const name = words || [bizName(view), word].filter(Boolean).join(' ') || word;
    out.push({ id: a.id, name: name.slice(0, 100), description: [word, usableWords(a.context, 200)].filter(Boolean).join(' '), asset: a, src, key, words, auto: !placed.has(key) && !skip.has(a.id) });
  });
  return out;
}

function faqCandidates(view) {
  const seen = new Map(); const out = [];
  list(view?.faqs).slice(0, EXTRA_CAPS.faqs.scan).forEach((f) => {
    if (!f || typeof f !== 'object' || f.rejected || f.source === 'suggested') return;
    const q = tidy(clean(f.q, 200)); const a = tidy(clean(f.a, 600));
    if (!q || !a || !/\p{L}/u.test(q)) return;
    const key = norm(q);
    if (seen.has(key)) { const at = seen.get(key); if (a.length > out[at].a.length) { out[at].a = a; out[at].description = a; } return; }   // a repeated question keeps its fuller answer, once
    seen.set(key, out.length);
    out.push({ id: f.id, name: q, description: a, q, a, raw: f });
  });
  return out;
}

const priceText = (o) => (o?.price == null || (typeof o.price === 'number' && !Number.isFinite(o.price)) ? '' : plainText(o.priceText || `${o.currency || ''} ${o.price}`.trim(), 60));
function offerCandidates(view, { now }) {
  const seen = new Map(); const out = [];
  list(view?.offers).slice(0, EXTRA_CAPS.offers.scan).forEach((o) => {
    if (!o || typeof o !== 'object' || o.rejected || !offerIsLive(o, now)) return;   // expired and not-yet-started offers are never put on a page here
    const name = tidy(clean(o.name, 160)).slice(0, 100);
    if (!name || !/\p{L}/u.test(name)) return;
    const key = norm(`${name} ${o.terms || ''}`);
    if (seen.has(key)) return;
    seen.set(key, out.length);
    out.push({ id: o.id, name, description: [o.description, o.discount, o.terms].filter(Boolean).join(' '), raw: o });
  });
  return out;
}

/** How many approved items of this kind are left out and why (shown in the picker so nothing silently disappears). */
function skippedNote(view, kind, now) {
  if (kind === 'offers') {
    const all = list(view?.offers).filter((o) => o && !o.rejected);
    const gone = all.filter((o) => !offerIsLive(o, now));
    return gone.length ? `${gone.length} approved offer${gone.length === 1 ? ' is' : 's are'} not running now (ended or not started), so ${gone.length === 1 ? 'it is' : 'they are'} left out.` : '';
  }
  return '';
}

/**
 * The approved candidates of one kind, each { id, name, description, ... }.
 * @param {object} view  approvedView(profile)
 * @param {'gallery'|'faqs'|'offers'} kind
 * @param {{comps?:object[], now?:number, exclude?:string[]}} [opts]  `comps`: the page's components (gallery: pictures already in a picture slot are left to those slots unless the owner picks them);
 *   `exclude`: ids of pictures the creation puts in picture slots
 */
export function approvedExtra(view, kind, { comps = [], now = Date.now(), exclude = [], prefer } = {}) {
  if (kind === 'contact') return contactCandidates(view, { prefer }).slice(0, EXTRA_CAPS.contact.scan);
  if (kind === 'gallery') return galleryCandidates(view, { comps, exclude });
  if (kind === 'faqs') return faqCandidates(view);
  if (kind === 'offers') return offerCandidates(view, { now });
  return [];
}

/**
 * @param {object[]} candidates  approvedExtra output
 * @param {'gallery'|'faqs'|'offers'} kind
 * @param {{ids?:string[], pin?:string[]|string, limit?:number}} [sel]  `ids`: the owner's pick in the owner's order; without it every approved candidate (a gallery: those not already in a picture slot) in profile order
 * @returns {{shown:object[], hidden:object[], total:number, mode:'auto'|'picked', pinned:string[], limit:number}}
 */
export function selectExtra(candidates, kind, sel = {}) {
  const caps = EXTRA_CAPS[kind];
  const byId = new Map(candidates.map((i) => [i.id, i]));
  const picked = Array.isArray(sel.ids);
  let ordered = picked ? [...new Set(sel.ids)].map((id) => byId.get(id)).filter(Boolean) : candidates.filter((c) => c.auto !== false);
  const terms = pinTerms(sel.pin);
  let pinned = [];
  if (terms.length) {
    const scored = ordered.map((it, i) => ({ it, i, s: pinScore(it, terms) }));
    const hit = scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
    ordered = [...hit, ...scored.filter((x) => x.s === 0)].map((x) => x.it);
    pinned = hit.map((x) => x.it.id);
  }
  const limit = clamp(Math.round(Number(sel.limit)) || caps.def, 1, caps.max);
  const shown = ordered.slice(0, limit);
  const ids = new Set(shown.map((i) => i.id));
  return { shown, hidden: ordered.slice(limit), total: picked ? candidates.length : ordered.length, mode: picked ? 'picked' : 'auto', pinned: pinned.filter((id) => ids.has(id)), limit };
}

// ---------------------------------------------------------------------------------------------------------------
// rows

const galleryRow = (c) => { const a = c.asset; const w = dim(a.width); const h = dim(a.height); return { src: c.src, alt: plainText(c.name, 160), caption: c.words ? plainText(usableWords(a.title) || usableWords(a.alt) || '', 120) : '', ...(w && h ? { width: w, height: h } : {}) }; };
const faqRow = (c) => ({ q: plainText(c.q, 200), a: plainText(c.a, 600) });
function offerRow(view, c, now) {
  const o = c.raw; const pic = pictureOf(view, o, 'offers');
  const discount = o.discount && !norm(o.name).includes(norm(o.discount)) ? o.discount : '';
  const text = plainText([o.description, discount, o.terms, o.promoCode ? `Code ${o.promoCode}` : ''].filter(Boolean).join(' · '), 300);
  const end = DAY.test(String(o.endsAt || '')) ? o.endsAt : ''; const start = DAY.test(String(o.startsAt || '')) ? o.startsAt : '';
  const link = o.linkApproved === true ? httpsLink(o.buyUrl || o.bookingUrl || o.url) : '';
  return {
    image: pic ? httpsLink(pic.url) : '', imageAlt: pic ? plainText(pic.alt || o.name, 120) : '', title: plainText(c.name, 100), text,
    meta: plainText([priceText(o), end ? `Until ${end}` : ''].filter(Boolean).join(' · '), 80),   // "Until" only for a real published end date
    url: link, linkLabel: link ? (o.bookingUrl && !o.buyUrl ? 'Book now' : 'See the offer') : '',
    ...(start ? { validFrom: start } : {}), ...(end ? { validUntil: end } : {}),
  };
}

/**
 * The rows one section should hold, its extra props and its marker.
 * @returns {{rows:object[], prop:string, extra:object, marker:object, ids:string[], total:number, shown:number, hidden:number, mode:string, pinned:string[], names:string[], note:string, enough:boolean}}
 */
export function buildExtra(view, kind, sel = {}, { comps = [], now = Date.now(), exclude = [], prefer } = {}) {
  const caps = EXTRA_CAPS[kind];
  const cands = approvedExtra(view, kind, { comps, now, exclude, prefer });
  const r = selectExtra(cands, kind, sel);
  const rows = r.shown.map((c) => (kind === 'gallery' ? galleryRow(c) : kind === 'faqs' ? faqRow(c) : kind === 'contact' ? c.row : offerRow(view, c, now))).filter((x) => (kind === 'gallery' ? x.src : kind === 'faqs' ? x.q && x.a : kind === 'contact' ? x.kind : x.title));
  const enough = rows.length >= caps.min;
  const ids = r.shown.map((c) => c.id).filter(Boolean);
  const marker = { kind, mode: r.mode, ids, pin: pinTerms(sel.pin), limit: r.limit, sig: rowsSig(kind, rows) };
  const extra = { total: Math.max(r.total, rows.length), ...(kind === 'contact' ? { name: contactName(view) } : {}) };
  return { rows: enough ? rows : [], prop: PROP_OF[kind], extra, marker, ids, total: r.total, shown: enough ? rows.length : 0, hidden: Math.max(0, r.total - rows.length), mode: r.mode, pinned: r.pinned, names: r.shown.map((c) => c.name), enough,
    note: !enough && kind === 'gallery' ? `A gallery needs at least ${caps.min} approved pictures; ${rows.length ? 'only one is approved' : 'none are approved'} for it.` : skippedNote(view, kind, now) };
}

// ---------------------------------------------------------------------------------------------------------------
// where each kind goes

/**
 * A section already filled for that kind; else the design's own (an unmarked ImageGallery; a FaqSection or FaqCard; a ProfileCards of role offers); else a new section.
 * @returns {{type:string, id:string|null, existing:boolean}}  `id: null` = a new section
 */
export function extraTarget(comps, kind) {
  const l = list(comps);
  const marked = l.find((c) => readMarker(c.props)?.kind === kind && PROP_OF[kind] in (c.props || {}));
  if (marked) return { type: marked.type, id: marked.props.id, existing: true };
  const own = kind === 'gallery' ? l.find((c) => c.type === 'ImageGallery' && !readMarker(c.props))
    : kind === 'faqs' ? (l.find((c) => c.type === 'FaqSection' && !readMarker(c.props)) || l.find((c) => c.type === 'FaqCard' && !readMarker(c.props)))
      : kind === 'contact' ? l.find((c) => c.type === 'ContactDetails' && !readMarker(c.props))
        : l.find((c) => c.type === 'ProfileCards' && c.props?.role === 'offers' && !readMarker(c.props));
  if (own) return { type: own.type, id: own.props.id, existing: true };
  return { type: kind === 'gallery' ? 'ImageGallery' : kind === 'faqs' ? 'FaqSection' : kind === 'contact' ? 'ContactDetails' : 'ProfileCards', id: null, existing: false };
}

/** The component a new section is created as (props are the ones its Puck fields edit). */
export function newExtraBlock(kind, id, rows, extra, marker, sel = {}) {
  if (kind === 'gallery') return { type: 'ImageGallery', props: { id, title: 'Gallery', images: rows, layout: ['grid', 'carousel', 'masonry'].includes(sel.layout) ? sel.layout : 'grid', lightbox: 'yes', ...extra, [AUTO_KEY]: marker } };
  if (kind === 'contact') return { type: 'ContactDetails', props: { id, title: 'Contact us', name: extra?.name || '', protect: sel.protect === 'yes' ? 'yes' : 'no', items: rows, total: extra?.total ?? rows.length, [AUTO_KEY]: marker } };
  if (kind === 'faqs') return { type: 'FaqSection', props: { id, title: 'Frequently asked questions', items: rows, ...extra, [AUTO_KEY]: marker } };
  return { type: 'ProfileCards', props: { id, role: 'offers', title: 'Current offers', text: '', items: rows, ...extra, [AUTO_KEY]: marker } };
}
export const EXTRA_BLOCK_ANCHORS = ANCHORS;
export const extraBlockId = (kind) => ({ gallery: 'ig-gallery', faqs: 'fq-faqs', offers: 'pc-offers', contact: 'cd-contact' }[kind]);

// ---------------------------------------------------------------------------------------------------------------
// the picker, apply, undo and refresh

const findIn = (puck, id) => allComponents(puck).find((c) => c.props?.id === id) || null;
const uniqueId = (puck, base) => { let id = base; let n = 2; while (findIn(puck, id)) { id = `${base}-${n}`; n += 1; } return id; };

/** What the owner sees in the picker for one kind (same shape as catalogSections.catalogOverview rows, plus `note`, `maxLimit` and, for pictures, `thumb` and `layout`). */
export function extraOverview(view, puck, kind, selections = {}, { now = Date.now(), prefer } = {}) {
  const comps = allComponents(puck);
  const cands = approvedExtra(view, kind, { comps, now, prefer });
  const target = extraTarget(comps, kind);
  const holder = target.id ? findIn(puck, target.id) : null;
  const remembered = holder ? selectionFromMarker(holder.props) : null;
  const sel = selections[kind] || remembered || {};
  const r = selectExtra(cands, kind, sel);
  const mk = readMarker(holder?.props);
  const caps = EXTRA_CAPS[kind];
  const enough = r.shown.length >= caps.min;
  const state = !cands.length || !enough ? 'none' : !holder ? 'new' : !mk || mk.kind !== kind ? 'unmarked' : extraStillAuto(holder.props) ? 'auto' : 'edited';
  const rowsFor = (c) => (kind === 'contact' ? { price: CONTACT_GROUP_LABEL[c.group] || '', hasPicture: false, hasDescription: true } : kind === 'gallery' ? { price: CATEGORY_WORD[c.asset.category] || 'picture', hasPicture: true, hasDescription: !!c.words, thumb: c.src } : kind === 'faqs' ? { price: '', hasPicture: false, hasDescription: true } : { price: priceText(c.raw) || (c.raw.endsAt ? `until ${c.raw.endsAt}` : 'no end date published'), hasPicture: !!pictureOf(view, c.raw, 'offers'), hasDescription: !!plainText(c.raw.description || c.raw.terms, 10) });
  return {
    kind, label: EXTRA_LABEL[kind], total: cands.length, target, state, selection: sel, mode: r.mode, limit: r.limit, maxLimit: caps.max, minItems: caps.min,
    layout: kind === 'gallery' ? (sel.layout || holder?.props?.layout || 'grid') : undefined,
    ...(kind === 'contact' ? { protect: (sel.protect ?? holder?.props?.protect) === 'yes', senderNote: CONTACT_SENDER_NOTE } : {}),
    note: !enough && cands.length ? `A gallery needs at least ${caps.min} approved pictures.` : skippedNote(view, kind, now),
    items: cands.map((c) => ({ id: c.id, name: plainText(c.name, 100), ...rowsFor(c), shown: r.shown.some((x) => x.id === c.id), pinned: r.pinned.includes(c.id) })),
    shownIds: r.shown.map((c) => c.id), hiddenCount: Math.max(0, cands.length - r.shown.length),
  };
}

/** Write one kind into its section. Returns { data, applied, reason?, change } (reason: 'edited' | 'unmarked' need `confirmed: true`; 'no-items'; 'too-few'). */
export function applyExtra(puck, view, kind, sel = {}, { now = Date.now(), confirmed = false, prefer } = {}) {
  const comps = allComponents(puck);
  const target = extraTarget(comps, kind);
  const holder = target.id ? findIn(puck, target.id) : null;
  const sec = buildExtra(view, kind, { ...(selectionFromMarker(holder?.props) || {}), ...sel }, { comps, now, prefer });
  if (!sec.rows.length) return { data: puck, applied: false, reason: sec.total && !sec.enough ? 'too-few' : 'no-items', previous: puck };
  if (holder && !confirmed) {
    const mk = readMarker(holder.props);
    if (mk && mk.kind === kind && !extraStillAuto(holder.props)) return { data: puck, applied: false, reason: 'edited', previous: puck };
    if ((!mk || mk.kind !== kind) && list(holder.props[sec.prop]).length) return { data: puck, applied: false, reason: 'unmarked', previous: puck };
  }
  const data = clone(puck);
  const layout = kind === 'gallery' && ['grid', 'carousel', 'masonry'].includes(sel.layout) ? sel.layout : null;
  let id; let inserted = false; let old;
  if (holder) {
    const h = findIn(data, holder.props.id); id = h.props.id;
    old = { rows: clone(h.props[sec.prop]), marker: clone(h.props[AUTO_KEY]), total: h.props.total, layout: h.props.layout, name: h.props.name, protect: h.props.protect };
    h.props[sec.prop] = sec.rows; h.props[AUTO_KEY] = sec.marker; h.props.total = sec.extra.total;
    if (kind === 'contact') { h.props.name = sec.extra.name; if (sel.protect === 'yes' || sel.protect === 'no') h.props.protect = sel.protect; }
    if (layout) h.props.layout = layout;
  } else {
    id = uniqueId(data, extraBlockId(kind)); inserted = true;
    const block = newExtraBlock(kind, id, sec.rows, sec.extra, sec.marker, { layout, protect: sel.protect });
    data.content = Array.isArray(data.content) ? data.content : [];
    const at = data.content.findIndex((c) => ANCHORS.includes(c?.type));
    data.content.splice(at < 0 ? data.content.length : at, 0, block);
  }
  return { data, applied: true, previous: puck, change: { kind: 'extra', section: kind, id, inserted, old, sig: sec.marker.sig, label: `${EXTRA_LABEL[kind]} section`, shown: sec.shown, total: sec.total, names: sec.names, mode: sec.mode } };
}

/** Undo one change. A section edited by hand since is left alone (restored:false). */
export function undoExtra(puck, change) {
  if (!change || change.kind !== 'extra') return { data: puck, restored: false };
  const holder = findIn(puck, change.id);
  const prop = PROP_OF[change.section];
  if (!holder || rowsSig(change.section, holder.props[prop]) !== change.sig) return { data: puck, restored: false };
  const data = clone(puck);
  if (change.inserted) { data.content = (data.content || []).filter((c) => c?.props?.id !== change.id); return { data, restored: true }; }
  const h = findIn(data, change.id);
  h.props[prop] = change.old?.rows ?? [];
  if (change.old?.marker) h.props[AUTO_KEY] = change.old.marker; else delete h.props[AUTO_KEY];
  if (change.old?.total === undefined) delete h.props.total; else h.props.total = change.old.total;
  if (change.section === 'gallery') { if (change.old?.layout === undefined) delete h.props.layout; else h.props.layout = change.old.layout; }
  if (change.section === 'contact') { if (change.old?.name === undefined) delete h.props.name; else h.props.name = change.old.name; if (change.old?.protect === undefined) delete h.props.protect; else h.props.protect = change.old.protect; }
  return { data, restored: true };
}

/**
 * "Refresh from approved profile" for these kinds: every section still marked auto-filled is rebuilt from what is approved NOW (and, for offers, live now);
 * a section the owner edited by hand is kept unless named in `confirmIds`.
 * @returns {{puck:object, refreshed:object[], kept:object[], unchanged:object[], emptied:object[], changes:object[]}}
 */
export function refreshExtra(puck, view, { now = Date.now(), confirmIds = [], prefer } = {}) {
  const out = { refreshed: [], kept: [], unchanged: [], emptied: [], changes: [] };
  let cur = puck;
  allComponents(puck).filter((c) => SECTION_KINDS.includes(readMarker(c.props)?.kind)).forEach((c) => {
    const id = c.props.id; const mk = readMarker(c.props); const kind = mk.kind; const prop = PROP_OF[kind];
    const now0 = findIn(cur, id); if (!now0) return;
    const label = `${EXTRA_LABEL[kind]} section`;
    if (!extraStillAuto(now0.props) && !confirmIds.includes(id)) { out.kept.push({ id, kind, label, why: 'You changed this section by hand; it was left as it is.' }); return; }
    const sec = buildExtra(view, kind, selectionFromMarker(now0.props) || {}, { comps: allComponents(cur), now, prefer });
    const data = clone(cur); const h = findIn(data, id);
    const old = { rows: clone(h.props[prop]), marker: clone(h.props[AUTO_KEY]), total: h.props.total, layout: h.props.layout, name: h.props.name, protect: h.props.protect };
    if (!sec.rows.length) {
      if (!list(now0.props[prop]).length) { out.unchanged.push({ id, kind, label }); return; }
      h.props[prop] = []; h.props[AUTO_KEY] = { ...mk, ids: [], sig: rowsSig(kind, []) }; h.props.total = 0;
      if (kind === 'contact') h.props.name = '';
      cur = data;
      out.emptied.push({ id, kind, label, why: kind === 'offers' ? 'No approved offer is running now, so the section is empty and the page hides it. Approve a live offer again, or delete the section.' : kind === 'contact' ? 'None of its contact details are approved any more, so the section is empty and the page hides it. Approve a detail again, or delete the section.' : 'None of its items are approved any more, so the section is empty. Approve items again, or delete the section.' });
      out.changes.push({ kind: 'extra', section: kind, id, inserted: false, old, sig: rowsSig(kind, []), label, shown: 0, total: sec.total, names: [] });
      return;
    }
    if (sec.marker.sig === mk.sig && rowsSig(kind, now0.props[prop]) === sec.marker.sig && Number(now0.props.total || 0) === sec.extra.total && (kind !== 'contact' || String(now0.props.name || '') === sec.extra.name)) { out.unchanged.push({ id, kind, label }); return; }
    h.props[prop] = sec.rows; h.props[AUTO_KEY] = sec.marker; h.props.total = sec.extra.total;
    if (kind === 'contact') h.props.name = sec.extra.name;
    cur = data;
    out.refreshed.push({ id, kind, label, shown: sec.shown, total: sec.total, names: sec.names });
    out.changes.push({ kind: 'extra', section: kind, id, inserted: false, old, sig: sec.marker.sig, label, shown: sec.shown, total: sec.total, names: sec.names });
  });
  return { puck: cur, ...out };
}

// ---------------------------------------------------------------------------------------------------------------
// FAQPage structured data

const ldSafe = (json) => json.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** The questions and answers the page shows word for word that come from approved FAQs: sections still exactly as filled (a hand-edited one is not the approved text any more). */
export function approvedFaqRows(data) {
  const rows = []; const seen = new Set();
  allComponents(data).forEach((c) => {
    if (c.type !== 'FaqSection' && c.type !== 'FaqCard') return;
    const mk = readMarker(c.props);
    if (!mk || mk.kind !== 'faqs' || !extraStillAuto(c.props)) return;
    list(c.props.items).forEach((f) => {
      const q = plainText(f?.q, 200); const a = plainText(f?.a, 600); const k = norm(q);
      if (q && a && !seen.has(k) && rows.length < EXTRA_CAPS.faqs.max) { seen.add(k); rows.push({ q, a }); }
    });
  });
  return rows;
}

/**
 * FAQPage JSON-LD for the page as it is drawn (pass the data after hidden sections are removed). '' when no approved FAQ is shown. The text is exactly the visible text;
 * `<`, `>`, `&` and line separators are escaped so no answer can end the script element.
 */
export function faqJsonLd(data) {
  const rows = approvedFaqRows(data);
  if (!rows.length) return '';
  return ldSafe(JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: rows.map((r) => ({ '@type': 'Question', name: r.q, acceptedAnswer: { '@type': 'Answer', text: r.a } })) }));
}

/** LocalBusiness JSON-LD for the contact section as drawn (contactSections.contactJsonLdFor); '' when no automatically filled contact section shows a telephone, email or address. */
export const contactJsonLd = (data) => contactJsonLdFor(data, { allComponents, readMarker, isStillAuto: extraStillAuto });
