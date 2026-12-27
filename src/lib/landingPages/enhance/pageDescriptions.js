/**
 * VP-016 Automatic Page Descriptions: body-copy candidates for the page's EXISTING description boxes (the hero paragraph, the about text, a products or
 * services section intro) and for the search / sharing fields (search title, meta description, social title and description), written from owner-approved
 * facts only. Deterministic and free: fixed formulas, no model, no network.
 *
 *   descriptionCandidates(profile, doc, { objective, now, prefer }) -> { slots, order, held, note }
 *   planDescription(doc, slot, candidate, { baseline, lastApplied }) -> { path, old, next, userTyped, ... }
 *   applyDescription(doc, slot, candidate, opts) -> { doc, applied, reason?, change, previous }     one reviewable, undoable change
 *   undoDescription(doc, change) -> { doc, restored }
 *   refreshDescriptions(doc, profile, opts)  re-writes only the boxes still marked as written automatically (and still holding that text)
 *   lengthCheck(text, { min, max })          the visible check for a meta description (50 to 160)
 *
 * `doc` is { puck, publish }: the page's Puck data and its `config.publish` (where the design keeps its search and sharing fields).
 *
 * Rules, all enforced here and covered by tests:
 *  - Facts come from approvedView(profile): the approved description (a verbatim excerpt cut on a sentence boundary to the box's limit), approved service and
 *    product names, the primary approved location, years in business ONLY when the site published them (and the owner approved them), a LIVE offer.
 *    An unapproved fact is never read.
 *  - Every candidate says where its words came from ("About text of joes.example/about") and which formula made it.
 *  - Never a superlative, ranking, guarantee, invented scarcity (the same word list as the headlines): a sentence of the owner's description that has one is
 *    left out of the excerpt and listed in `held` with the reason. No number appears that is not in a source fact.
 *  - Text that is a customer's words (a sentence that is, or sits inside, a testimonial found on the site) is never copied into a description.
 *  - Markup and {{token}} markers are removed; lengths count what a person sees; very long, empty and non-Latin text are handled (CJK full stops end sentences).
 *  - Applying writes only into a box the design already has, is a single change that can be undone, and never replaces text the person typed (anything that is
 *    neither the design's own starting text nor a description this module wrote) unless `confirmed: true`. Links are never touched.
 *  - A box written here is marked (`autoFilledText` on its section, `publish.autoText` for the search fields) with a fingerprint of what was written, so a refresh
 *    knows whether it is still automatic or was edited since.
 */
import { approvedView } from './approvedView.js';
import { getAt, findComponent, componentsOf } from './profilePatch.js';
import { choosePrimary } from './locations.js';
import { offerIsLive } from './factUtils.js';
import { hasClaim, glyphLen, clamp, clean, tidy, tidyName, fitText, sentencesOf, joinSentences } from './textFit.js';
import { isUserTyped } from './pageHeadlines.js';
import { sectionSig } from './catalogItems.js';
import { AUTO_TEXT_KEY } from './profileBlocks.js';

export const META_RANGE = Object.freeze({ min: 50, max: 160 });
export const SEO_FIELDS = Object.freeze({
  seoTitle: { label: 'Search title', limit: 70, min: 0 },
  metaDescription: { label: 'Search description (meta)', limit: META_RANGE.max, min: META_RANGE.min },
  ogTitle: { label: 'Social card title', limit: 70, min: 0 },
  ogDescription: { label: 'Social card description', limit: 200, min: META_RANGE.min },
});
const ROLE_LABEL = Object.freeze({ products: 'Products', services: 'Services', team: 'Team', events: 'Events', ratings: 'Ratings', offers: 'Offers', locations: 'Locations' });
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const textSig = (t) => sectionSig([{ title: tidy(clean(t, 1200)) }]);

/** The visible check for a length-bounded field. */
export function lengthCheck(text, { min = 0, max = 160 } = {}) {
  const n = glyphLen(tidy(clean(text, 1200)));
  if (!n) return { state: 'empty', length: 0, ok: false, message: min ? `Empty. Aim for ${min} to ${max} characters.` : 'Empty.' };
  if (n < min) return { state: 'short', length: n, ok: false, message: `${n} characters: a bit short. Aim for ${min} to ${max}.` };
  if (n > max) return { state: 'long', length: n, ok: false, message: `${n} characters: too long, search engines cut it at ${max}.` };
  return { state: 'ok', length: n, ok: true, message: min ? `${n} characters: good (${min} to ${max}).` : `${n} of ${max} characters.` };
}

// ---------------------------------------------------------------------------------------------------------------
// where the words may go

const pathParts = (path) => String(path).split('#');
/** Read a box: "id#prop" in the page, or "publish#field". */
export function readPath(doc, path) {
  const [id, rest] = pathParts(path);
  if (id === 'publish') return doc?.publish && typeof doc.publish === 'object' ? doc.publish[rest] : undefined;
  return getAt(doc?.puck, path);
}
function writePath(doc, path, value) {
  const [id, rest] = pathParts(path);
  if (id === 'publish') { doc.publish = { ...(doc.publish || {}), [rest]: value }; return true; }
  const holder = findComponent(doc.puck, id);
  if (!holder?.props || !rest) return false;
  holder.props[rest] = value;
  return true;
}
/** The fingerprint a box was marked with when this module wrote it, or ''. */
function markerOf(doc, path) {
  const [id, rest] = pathParts(path);
  if (id === 'publish') return String(doc?.publish?.autoText?.[rest] || '');
  return String(findComponent(doc?.puck, id)?.props?.[AUTO_TEXT_KEY]?.[rest]?.sig || '');
}
function setMarker(doc, path, sig, cid, lim) {
  const [id, rest] = pathParts(path);
  if (id === 'publish') {
    const next = { ...(doc.publish?.autoText || {}) };
    if (sig) next[rest] = sig; else delete next[rest];
    const pub = { ...(doc.publish || {}) }; if (Object.keys(next).length) pub.autoText = next; else delete pub.autoText;
    doc.publish = pub; return;
  }
  const holder = findComponent(doc.puck, id);
  if (!holder?.props) return;
  const marks = { ...(holder.props[AUTO_TEXT_KEY] || {}) };
  if (sig) marks[rest] = { sig, cid: cid || '', ...(lim ? { lim } : {}) }; else delete marks[rest];
  if (Object.keys(marks).length) holder.props[AUTO_TEXT_KEY] = marks; else delete holder.props[AUTO_TEXT_KEY];
}

/** The description boxes this page already has, with the limit its own text implies. */
export function descriptionSlots(doc) {
  const puck = doc?.puck; const out = [];
  const comps = componentsOf(puck);
  const len = (v) => glyphLen(tidy(clean(v, 700)));
  const hero = comps.find((c) => c.type === 'Hero' && typeof c.props?.subhead === 'string');
  if (hero) out.push({ key: 'hero', label: 'Hero paragraph', box: 'Hero description', path: `${hero.props.id}#subhead`, limit: clamp(Math.round(len(hero.props.subhead) * 1.4), 90, 200), min: 0, where: 'page' });
  const about = comps.find((c) => c.type === 'TextBlock' && typeof c.props?.text === 'string');
  if (about) out.push({ key: 'about', label: 'About text', box: 'Text block', path: `${about.props.id}#text`, limit: clamp(Math.round(len(about.props.text) * 1.3), 240, 500), min: 0, where: 'page' });
  comps.filter((c) => c.type === 'ProfileCards' && c.props?.id).forEach((c) => out.push({ key: `intro:${c.props.id}`, label: `${ROLE_LABEL[c.props.role] || 'Cards'} section intro`, box: `${ROLE_LABEL[c.props.role] || 'Cards'} section`, role: c.props.role, path: `${c.props.id}#text`, limit: 160, min: 0, where: 'page' }));
  if (doc?.publish && typeof doc.publish === 'object') Object.entries(SEO_FIELDS).forEach(([field, f]) => out.push({ key: field, label: f.label, box: f.label, path: `publish#${field}`, limit: f.limit, min: f.min, where: 'seo' }));
  // A box this module wrote keeps the limit it was written with, so a refresh gives the same text instead of growing the box each time.
  return out.map((s) => { const cur = readPath(doc, s.path); const mark = s.where === 'page' ? findComponent(puck, s.path.split('#')[0])?.props?.[AUTO_TEXT_KEY]?.[s.path.split('#')[1]] : null; const keep = mark && mark.sig === textSig(cur) && Number(mark.lim) > 0 ? Number(mark.lim) : 0; return { ...s, ...(keep ? { limit: keep } : {}), current: clean(cur, 700) }; });
}

// ---------------------------------------------------------------------------------------------------------------
// facts

const labelOfPage = (url) => { try { const u = new URL(url); return `${u.host.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`; } catch { return ''; } };
const normText = (v) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Years in business: only a year or a phrase the site published AND the owner approved (a fact the profile does not have is never worked out). */
function yearsPhrase(biz) {
  const raw = tidy(clean(biz?.yearsInBusiness?.value ?? biz?.founded?.value ?? biz?.foundingYear?.value ?? '', 60));
  if (!raw) return '';
  const y = /^(1[89]\d\d|20\d\d)$/.exec(raw);
  if (y) return Number(y[1]) <= new Date().getFullYear() ? `Since ${y[1]}` : '';
  return /^\d{1,3}\+?\s*years?(\s+in\s+business)?$/i.test(raw) ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
}

/** What the approved profile can say, in one place. */
export function descriptionFacts(profile, { now = Date.now(), prefer } = {}) {
  let view = null;
  try { view = approvedView(profile); } catch { view = null; }
  const v = view || {}; const biz = v.business || {};
  const name = tidyName(biz.name?.value);
  const tagline = tidy(clean(biz.tagline?.value, 200));
  const descFact = biz.description || null;
  const fromTestimonial = descFact && /testimonial|review|quote/i.test(`${descFact.method || ''} ${descFact.kind || ''}`);
  const rawSentences = descFact && !fromTestimonial ? sentencesOf(descFact.value) : [];
  // Customer words found on the site (approved or not) are never copied into a description.
  const quotes = (Array.isArray(profile?.testimonials) ? profile.testimonials : []).map((q) => normText(q?.quote)).filter((q) => q.length >= 12);
  const held = []; const sentences = [];
  rawSentences.forEach((s) => {
    const n = normText(s);
    const claim = hasClaim(s);
    if (claim) { held.push({ text: s, reason: `Left out: it uses "${claim}", a claim that is not backed by your data.` }); return; }
    if (n.length >= 12 && quotes.some((q) => q.includes(n) || n.includes(q))) { held.push({ text: s, reason: 'Left out: this is a customer’s own words (a testimonial), not text about the business.' }); return; }
    sentences.push(s);
  });
  const names = (list, n) => (Array.isArray(list) ? list : []).map((s) => tidy(clean(s?.name, 80))).filter(Boolean).filter((x, i, all) => all.findIndex((y) => normText(y) === normText(x)) === i).slice(0, n);
  const services = names(v.services, 6); const products = names(v.products, 6);
  let loc = null; try { const r = choosePrimary(v.locations || [], prefer || {}); loc = r.primary || r.ordered[0] || null; } catch { loc = null; }
  const city = tidy(clean(loc?.city, 60));
  const offer = (v.offers || []).filter((o) => { try { return offerIsLive(o, now); } catch { return false; } }).map((o) => ({ o, text: tidy(clean(o?.name, 100)) })).find((x) => x.text);
  const src = descFact?.sourceUrl ? labelOfPage(descFact.sourceUrl) : '';
  const from = descFact ? (descFact.method === 'manual' ? 'About text you typed' : src ? `About text of ${src}` : 'Approved description') : '';
  return { name, tagline, sentences, held, services, products, city, years: yearsPhrase(biz), offer, from, hasDescription: sentences.length > 0, any: !!(name || tagline || sentences.length || services.length || products.length || offer) };
}

// ---------------------------------------------------------------------------------------------------------------
// candidates

const cand = (slot, id, text, formula, from, extra = {}) => ({ slot, id, text, formula, from, sourceKind: 'fact', ...extra });
const dot = ' · ';
/** Whole sentences that fit `limit`; the first one is cut at a word boundary when even it is too long. */
function excerpt(sentences, limit) {
  if (!sentences.length || limit < 10) return { text: '', shortened: false };
  let out = ''; let used = 0;
  for (const s of sentences) { const next = joinSentences([out, s]); if (glyphLen(next) > limit) break; out = next; used += 1; }
  if (out) return { text: out, shortened: used < sentences.length };
  return fitText(sentences[0], limit);
}
const place = (f) => (f.city ? f.city : '');
const offering = (f) => (f.services.length ? f.services : f.products);
const joinList = (a, n = 4) => a.slice(0, n).join(', ');

/** Raw (not yet fitted) candidates per slot. `ex` marks a candidate built from the description excerpt (it is shortened on sentence boundaries). */
function formulasFor(slot, f, { objective } = {}) {
  void objective;
  const list = offering(f); const L = joinList(list); const place1 = place(f);
  const out = [];
  const about = f.from;
  const push = (id, text, formula, from, extra) => { if (tidy(text)) out.push(cand(slot.key, id, text, formula, from, extra)); };
  if (slot.where === 'seo') {
    if (slot.key === 'seoTitle' || slot.key === 'ogTitle') {
      const p = slot.key === 'seoTitle' ? 's' : 'g';
      if (f.name && place1) push(`${p}-name-place`, `${f.name} — ${place1}`, '{business} — {city}', 'Business name and approved location');
      if (f.name && list[0]) push(`${p}-name-service`, `${f.name} — ${list[0]}`, '{business} — {service or product}', `Business name and approved "${list[0]}"`);
      if (f.name && f.tagline) push(`${p}-name-tagline`, `${f.name} | ${f.tagline}`, '{business} | {tagline}', 'Business name and approved tagline');
      if (f.name) push(`${p}-name`, f.name, '{business}', 'Business name');
      return out;
    }
    // metaDescription / ogDescription: pieces are joined until the text is long enough, then cut to the limit.
    const pre = slot.key === 'metaDescription' ? 'm' : 'o';
    if (f.sentences.length) {
      push(`${pre}-description`, `${f.name ? `${f.name}: ` : ''}${joinSentences(f.sentences)}`, '{business}: {approved description, whole sentences}', about, { ex: true, sentences: f.sentences, prefix: f.name ? `${f.name}: ` : '' });
      push(`${pre}-description-only`, joinSentences(f.sentences), '{approved description, whole sentences}', about, { ex: true, sentences: f.sentences, prefix: '' });
    }
    if ([f.name, f.tagline, L, place1, f.years].some(Boolean)) push(`${pre}-facts`, [f.name, f.tagline, `${L}${L && place1 ? ' in ' : ''}${L ? place1 : ''}`.trim() || place1, f.years].filter(Boolean).join(dot), '{business} · {tagline} · {services} in {city} · {years}', 'Business name, tagline, approved services or products and location');
    if (f.offer) push(`${pre}-offer`, [f.name, f.offer.text, f.sentences[0]].filter(Boolean).join(dot), '{business} · {live offer} · {first sentence}', `Live offer "${f.offer.text}" and approved description`, { itemIds: [f.offer.o.id].filter(Boolean) });
    return out;
  }
  if (slot.key === 'hero' || slot.key === 'about' || slot.role) {
    if (f.sentences.length) push('d-excerpt', joinSentences(f.sentences), '{approved description}: whole sentences that fit', about, { ex: true, sentences: f.sentences, prefix: '' });
    if (slot.key === 'about' && f.tagline && f.sentences.length) push('d-tagline', joinSentences(f.sentences), '{tagline}. {approved description}', `${about} and approved tagline`, { ex: true, sentences: f.sentences, prefix: `${f.tagline.replace(/[.。]+$/u, '')}. ` });
    if (list.length && (slot.key !== 'about' || !f.sentences.length)) push('d-offering', `${L}${place1 ? `${dot}${place1}` : ''}`, '{service}, {service}, … · {city}', `Approved ${f.services.length ? 'services' : 'products'}${place1 ? ' and location' : ''}`);
    if (f.name && list.length) push('d-name-offering', `${f.name}: ${L}${place1 ? `${dot}${place1}` : ''}`, '{business}: {service}, … · {city}', `Business name and approved ${f.services.length ? 'services' : 'products'}`);
    if (f.sentences.length && list.length && slot.key !== 'hero') push('d-excerpt-offering', joinSentences(f.sentences), '{approved description} {service}, … · {city}', `${about} and approved ${f.services.length ? 'services' : 'products'}`, { ex: true, sentences: f.sentences, prefix: '', suffix: ` ${L}${place1 ? `${dot}${place1}` : ''}` });
    if (f.years && (list.length || f.name)) push('d-years', `${f.years}${dot}${list.length ? L : f.name}`, '{years in business as published} · {service}, …', 'Years in business as published on your site (approved)');
    if (f.offer) push('d-offer', f.sentences.length ? f.sentences[0] : f.name, '{first sentence} · {live offer}', `Live offer "${f.offer.text}"`, { suffix: `${dot}${f.offer.text}`, itemIds: [f.offer.o.id].filter(Boolean) });
    if (slot.role && f.name && !list.length && f.sentences.length === 0) push('d-name', f.name, '{business}', 'Business name');
  }
  return out;
}

/** Fit a raw candidate to the slot: an excerpt candidate is cut on sentence boundaries, anything else at a word boundary. */
function fitCandidate(c, limit) {
  if (c.ex) {
    const room = limit - glyphLen(c.prefix || '') - glyphLen(c.suffix || '');
    const e = excerpt(c.sentences, room);
    const text = tidy(`${c.prefix || ''}${e.text}${c.suffix || ''}`);
    return { text: e.text ? text : '', shortened: e.shortened };
  }
  const withSuffix = `${c.text}${c.suffix || ''}`;
  const r = fitText(withSuffix, limit);
  return r;
}

/**
 * @param {object} profile the reviewed business profile
 * @param {{puck:object, publish?:object}} doc  the page's Puck data and publish settings
 * @param {{objective?:string, now?:number, prefer?:object}} [opts]
 * @returns {{slots:Record<string,{key:string,label:string,box:string,path:string,where:string,limit:number,min:number,current:string,candidates:object[]}>, order:string[], held:object[], note:string, facts:object}}
 */
export function descriptionCandidates(profile, doc, { objective = 'leads', now = Date.now(), prefer } = {}) {
  const f = descriptionFacts(profile, { now, prefer });
  const boxes = descriptionSlots(doc);
  const slots = {}; const order = []; const held = f.held.map((h) => ({ slot: 'description', id: 'held-sentence', text: h.text, from: f.from, reason: h.reason }));
  const srcDigits = new Set(`${f.name} ${f.tagline} ${joinSentences(f.sentences)} ${f.services.join(' ')} ${f.products.join(' ')} ${f.city} ${f.years} ${f.offer?.text || ''}`.match(/\d+/g) || []);
  boxes.forEach((box) => {
    const seen = new Set(); const list = [];
    for (const c of formulasFor(box, f, { objective })) {
      const fitted = fitCandidate(c, box.limit);
      const text = tidy(fitted.text);
      if (!text) continue;
      const claim = hasClaim(text);
      if (claim) { held.push({ slot: box.key, id: c.id, text, from: c.from, reason: `Left out: it uses "${claim}", a claim that is not backed by your data.` }); continue; }
      if ((text.match(/\d+/g) || []).some((n) => !srcDigits.has(n))) continue;   // defensive: a number that is in no source fact is never allowed
      const check = lengthCheck(text, { min: box.min, max: box.limit });
      if (box.min && check.state === 'short') { held.push({ slot: box.key, id: c.id, text, from: c.from, reason: `Left out: ${check.length} characters is too short for the ${box.label.toLowerCase()} (at least ${box.min}). Approve more details to get a longer one.` }); continue; }
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const { sentences: _s, prefix: _p, suffix: _x, ex: _e, ...rest } = c; void _s; void _p; void _x; void _e;
      list.push({ ...rest, text, shortened: !!fitted.shortened, length: glyphLen(text), limit: box.limit, min: box.min, fits: check.state !== 'long', check });
      if (list.length >= 5) break;
    }
    slots[box.key] = { ...box, candidates: list }; order.push(box.key);
  });
  const note = !f.any ? 'Approve your business name, a description or a service to get description ideas. Nothing is made up without facts.' : !(f.sentences.length || f.services.length || f.products.length) ? 'Only the business name is approved so far. Approve the description or a service for fuller ideas.' : '';
  return { slots, order, held, note, facts: { name: f.name, city: f.city, hasDescription: f.hasDescription } };
}

// ---------------------------------------------------------------------------------------------------------------
// plan / apply / undo

/** Is the text in this box something the person typed? Not: empty, the design's own starting text, the last candidate applied, or what this module marked. */
export function isTypedText(doc, path, { baseline, lastApplied = '' } = {}) {
  const cur = readPath(doc, path);
  if (!tidy(clean(cur, 700))) return false;
  const marked = markerOf(doc, path);
  if (marked && marked === textSig(cur)) return false;   // we wrote it and nobody changed it since (survives a save and a reload)
  const base = baseline === undefined ? undefined : readPath(baseline, path);
  if (baseline === undefined && !lastApplied) return !!tidy(clean(cur, 700));   // nothing to compare with: treat existing text as the owner's
  return isUserTyped(cur, { baseline: base ?? '', lastApplied });
}

export function planDescription(doc, slotKey, candidate, { baseline, lastApplied = '' } = {}) {
  const box = descriptionSlots(doc).find((s) => s.key === slotKey);
  if (!box || !candidate?.text) return null;
  const old = readPath(doc, box.path);
  const next = tidy(clean(candidate.text, 700));
  return { slot: slotKey, path: box.path, box: box.box, label: box.label, old: old ?? '', next, userTyped: isTypedText(doc, box.path, { baseline, lastApplied }), from: candidate.from, formula: candidate.formula, cid: candidate.id, check: lengthCheck(next, { min: box.min, max: box.limit }), limit: box.limit, min: box.min };
}

/**
 * Write one candidate into its existing box. Refuses (reason 'typed') when the person typed the current text and `confirmed` is not true.
 * @param {{puck:object, publish?:object}} doc
 * @returns {{doc:object, applied:boolean, reason?:string, change?:object, previous:object}}
 */
export function applyDescription(doc, slotKey, candidate, { baseline, lastApplied = '', confirmed = false } = {}) {
  const plan = planDescription(doc, slotKey, candidate, { baseline, lastApplied });
  if (!plan) return { doc, applied: false, reason: 'no-box', previous: doc };
  if (plan.userTyped && !confirmed) return { doc, applied: false, reason: 'typed', change: plan, previous: doc };
  if (plan.min && plan.check.state === 'short') return { doc, applied: false, reason: 'short', change: plan, previous: doc };
  const next = clone(doc);
  if (!writePath(next, plan.path, plan.next)) return { doc, applied: false, reason: 'no-box', previous: doc };
  const oldMark = markerOf(doc, plan.path);
  setMarker(next, plan.path, textSig(plan.next), plan.cid, plan.limit);
  return { doc: next, applied: true, change: { kind: 'text', slot: slotKey, path: plan.path, old: plan.old, next: plan.next, from: plan.from, cid: plan.cid, oldMark, label: plan.label }, previous: doc };
}

/** Put the old text (and the old marker) back. If the box was edited again after applying, it is left alone (restored:false). */
export function undoDescription(doc, change) {
  if (!change || change.kind !== 'text') return { doc, restored: false };
  if (tidy(clean(readPath(doc, change.path), 700)) !== tidy(clean(change.next, 700))) return { doc, restored: false };
  const next = clone(doc);
  if (!writePath(next, change.path, change.old)) return { doc, restored: false };
  setMarker(next, change.path, change.oldMark || '', '');
  return { doc: next, restored: true };
}

/**
 * Re-write the boxes that were written automatically and still hold exactly that text. A box edited by hand since is kept (listed in `kept`; pass its path
 * in `confirmPaths` to replace it anyway). A box whose formula no longer has a candidate is left as it is (`gone`).
 * @returns {{doc:object, refreshed:object[], kept:object[], unchanged:object[], gone:object[], changes:object[]}}
 */
export function refreshDescriptions(doc, profile, { now = Date.now(), objective = 'leads', prefer, confirmPaths = [] } = {}) {
  const res = descriptionCandidates(profile, doc, { objective, now, prefer });
  let cur = doc; const out = { refreshed: [], kept: [], unchanged: [], gone: [], changes: [] };
  Object.values(res.slots).forEach((slot) => {
    if (slot.where === 'seo') return;   // the search and sharing fields are protected by their marker but asked for again by hand (they keep no formula id)
    const marked = markerOf(cur, slot.path);
    if (!marked) return;   // never written automatically: not ours to refresh
    const text = readPath(cur, slot.path);
    const mine = marked === textSig(text);
    if (!mine && !confirmPaths.includes(slot.path)) { out.kept.push({ slot: slot.key, path: slot.path, label: slot.label, why: 'You changed this text by hand; it was left as it is.' }); return; }
    const cid = String(findComponentMark(cur, slot.path) || '');
    const c = slot.candidates.find((x) => x.id === cid);
    if (!c) { out.gone.push({ slot: slot.key, path: slot.path, label: slot.label, why: 'Nothing in your approved details gives this wording any more; it was left as it is.' }); return; }
    if (tidy(clean(text, 700)) === c.text) { out.unchanged.push({ slot: slot.key, path: slot.path, label: slot.label }); return; }
    const r = applyDescription(cur, slot.key, c, { confirmed: true });
    if (!r.applied) return;
    cur = r.doc; out.refreshed.push({ slot: slot.key, path: slot.path, label: slot.label, old: r.change.old, next: r.change.next, from: c.from }); out.changes.push(r.change);
  });
  return { doc: cur, ...out };
}
function findComponentMark(doc, path) {
  const [id, rest] = pathParts(path);
  return findComponent(doc?.puck, id)?.props?.[AUTO_TEXT_KEY]?.[rest]?.cid || '';
}
