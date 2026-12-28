/**
 * Task 05: the customer chooses WHICH approved product or service a page promotes (and which video plays), instead of "the first discovered one".
 *
 *   sanitizeFeatured(raw)                         { kind:'products'|'services', id, video? } or null (absent = the page behaves as before)
 *   featuredCandidates(profile)                   the approved products / services that may be chosen, and the approved videos (picker lists)
 *   resolveFeatured(view, choice, { now })        what the choice puts on the hero: headline, text, price chip, picture, primary button; null when not choosable
 *   applyFeatured(puck, profile, choice, opts)    writes it to the page's first Hero, and returns { puck, changed, kept }
 *
 * Rules: an unapproved, rejected, broken or unknown item cannot be chosen (the profile is read through approvedView); an offer that has ended is never shown;
 * the button link is the item's own approved purchase / booking / page link, else the approved profile booking or contact link, always https (or mailto:/tel:) and
 * through the safe-address check; nothing is invented. The hero remembers what it wrote in `props.featuredFilled` ({ kind, id, written:{prop:value} }) so a later
 * change of choice rewrites only what the choice wrote and never a field the customer edited by hand. A sender's own button (non-empty address) is never replaced.
 * Pure; no network.
 */
import { approvedView } from './approvedView.js';
import { approvedCatalog, catalogCard } from './catalogItems.js';
import { approvedProfileVideos } from './profileVideos.js';
import { safeProfileUrl, sanitizeFeatured } from './savedProfile.js';
export { sanitizeFeatured };
import { plainText, httpsLink, contactLink } from './profileBlocks.js';
import { componentsOf, findComponent } from './profilePatch.js';

export const FEATURED_KEY = 'featuredFilled';
const DESIGN_PLAYER_ANCHOR = '#video';
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));

/** What the pickers may offer: approved items only (unapproved ones are not in the lists at all). */
export function featuredCandidates(profile, { now = Date.now() } = {}) {
  const view = approvedView(profile);
  const items = (kind) => approvedCatalog(view, kind).map((s) => ({ id: s.id, name: catalogCard(view, kind, s, { now }).title }));
  return { products: items('products'), services: items('services'), videos: approvedProfileVideos(profile).map((v) => ({ id: v.id, name: v.name, useUrl: v.useUrl })) };
}

const digits = (v) => String(v ?? '').replace(/[\s().-]/g, '');
/** The approved profile's own booking, then contact / quote link (an https address, or the business's approved phone as tel:). '' when there is none. */
function profileLink(view) {
  const ok = (c) => safeProfileUrl(c?.url) && httpsLink(c.url);
  const by = (intents) => (view?.ctas || []).find((c) => intents.includes(c.intent) && ok(c));
  const b = by(['booking']); if (b) return { url: b.url, label: plainText(b.text, 30) || 'Book online' };
  const c = by(['contact', 'quote']); if (c) return { url: c.url, label: plainText(c.text, 30) || 'Contact us' };
  const tel = digits(view?.business?.phone?.value ?? view?.business?.phone);
  const link = /^\+?\d{5,15}$/.test(tel) ? contactLink(`tel:${tel}`) : '';
  return link ? { url: link, label: 'Call us' } : { url: '', label: '' };
}

/** @returns {null | {kind,id,headline,subhead,chip,image,imageAlt,button:{label,url}|null,offerUntil:string,offerFrom:string}} */
export function resolveFeatured(view, choice, { now = Date.now() } = {}) {
  const ch = sanitizeFeatured(choice);
  if (!view || !ch?.id) return null;
  const item = approvedCatalog(view, ch.kind).find((s) => s.id === ch.id);   // approved, not rejected / broken: else it cannot be chosen
  if (!item) return null;
  const card = catalogCard(view, ch.kind, item, { now });   // price as published, approved + rights-cleared picture, approved link, a live offer's badge only
  const link = card.url && safeProfileUrl(card.url) ? { url: card.url, label: card.linkLabel || 'Learn more' } : profileLink(view);
  return {
    kind: ch.kind, id: ch.id, headline: card.title, subhead: card.text,
    chipBase: card.meta || '',
    chip: [card.meta, card.offerMeta].filter(Boolean).join(' · '),
    image: card.image && safeProfileUrl(card.image) ? card.image : '', imageAlt: card.imageAlt || '',
    button: link.url ? { label: link.label, url: link.url, style: 'primary' } : null,
    offerFrom: card.validFrom || '', offerUntil: card.validUntil || '',
  };
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const blank = (v) => v == null || (Array.isArray(v) ? !v.length : String(v).trim() === '');

/**
 * Write the choice onto the page's first Hero. A field is (re)written only when it is empty or still holds exactly what an earlier choice wrote; a field the customer
 * typed over is kept. With no valid choice the fields an earlier choice wrote (and nobody edited) are taken back out.
 * @returns {{ puck:object, changed:string[], kept:string[], applied:boolean }}
 */
export function applyFeatured(puck, profile, choice, { now = Date.now() } = {}) {
  const none = { puck, changed: [], kept: [], applied: false };
  const hero = componentsOf(puck).find((c) => c.type === 'Hero');
  if (!hero) return none;
  const view = approvedView(profile);
  const r = view ? resolveFeatured(view, choice, { now }) : null;
  const marker = hero.props[FEATURED_KEY] && typeof hero.props[FEATURED_KEY] === 'object' ? hero.props[FEATURED_KEY] : null;
  const written = marker?.written || {};
  if (!r && !marker) return none;
  const data = clone(puck); const h = findComponent(data, hero.props.id); const p = h.props;
  const changed = []; const kept = []; const nextWritten = {};
  const want = r ? {
    headline: r.headline, subhead: r.subhead, chip: r.chip, slotImage: r.image,
    buttons: r.button ? [r.button, ...(Array.isArray(p.buttons) ? p.buttons.slice(1) : [])] : undefined,
  } : {};
  ['headline', 'subhead', 'chip', 'slotImage', 'buttons'].forEach((k) => {
    const cur = p[k];
    const mine = k in written && same(cur, written[k]);   // still exactly what the earlier choice wrote
    let target = want[k];
    if (k === 'buttons') {
      // The sender's own first button (an address already there) is never replaced; only an empty or earlier generated one.
      const first = Array.isArray(cur) ? cur[0] : null;
      // The design's own starter button points at the in-page player ('#video'); that is a placeholder, not an address the sender chose.
      const free = !first || !String(first.url || '').trim() || mine || (!marker && String(first.url).trim() === DESIGN_PLAYER_ANCHOR);
      if (!free) { if (r?.button) kept.push(k); return; }
      if (!r || !r.button) { if (mine) { const rest = Array.isArray(cur) ? cur.slice(1) : []; if (rest.length) p.buttons = rest; else delete p.buttons; changed.push(k); } return; }
      target = [r.button, ...(Array.isArray(cur) ? cur.slice(1) : [])];
      const w = [r.button, ...(Array.isArray(cur) ? cur.slice(1) : [])];
      if (!same(cur, w)) { p.buttons = w; changed.push(k); }
      nextWritten[k] = w; return;
    }
    const free = blank(cur) || mine || !marker;   // first choice on a fresh page: the design's own words give way; afterwards only what the choice wrote
    if (!r) { if (mine) { p[k] = ''; changed.push(k); } else if (!blank(cur) && k in written) kept.push(k); return; }
    if (!target) { if (mine) { p[k] = ''; changed.push(k); } return; }   // the new item has none of it: take the old item's value out rather than leave it
    if (!free) { kept.push(k); return; }
    if (!same(cur, target)) { p[k] = target; changed.push(k); }
    nextWritten[k] = target;
  });
  if (r) p[FEATURED_KEY] = { kind: r.kind, id: r.id, written: nextWritten, chipBase: r.chipBase, ...(r.offerUntil ? { offerUntil: r.offerUntil } : {}), ...(r.offerFrom ? { offerFrom: r.offerFrom } : {}) };
  else delete p[FEATURED_KEY];
  return { puck: data, changed, kept, applied: !!r };
}

/** The featured video: only the customer's own library video ('' / 'library': nothing changes) or an APPROVED discovered video's player address. null when not choosable. */
export function featuredVideoSource(profile, choice) {
  const ch = sanitizeFeatured(choice);
  if (!ch?.video || ch.video === 'library') return null;
  const v = approvedProfileVideos(profile).find((x) => x.id === ch.video);
  return v && v.playable ? v.useUrl : null;
}

/** Put the featured video in the page's player when the customer picked a discovered one (replacing only the player's own address, once chosen). */
export function applyFeaturedVideo(puck, profile, choice) {
  const src = featuredVideoSource(profile, choice);
  if (!src) return { puck, applied: false };
  const player = componentsOf(puck).find((c) => c.props && (c.type === 'Hero' || /Video/.test(c.type) || Object.prototype.hasOwnProperty.call(c.props, 'slotVideo')));
  if (!player) return { puck, applied: false };
  const data = clone(puck); findComponent(data, player.props.id).props.slotVideo = src;
  return { puck: data, applied: true };
}
