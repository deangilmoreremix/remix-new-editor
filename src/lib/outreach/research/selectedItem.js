// apps/video-outreach/src/lib/outreach/research/selectedItem.js
//
// VO-05: the product or service a prospect's video is ABOUT. Choosing one on the research card approves that one item together with the details its own
// page published (description, price as printed, the item's page, where the page lets a shopper buy or book, its picture). Those details then fill the
// {{productDescription}}, {{productPrice}}, {{productLink}}, {{serviceDescription}}, {{servicePrice}} and {{bookingLink}} tokens.
//
// Rules (the same ones as the rest of the research card):
//   - Nothing is used until the user chooses the item. Choosing it is the approval; the details are copied WITH their source page and the time they were read,
//     so a later rescan cannot silently change what a script says (a changed price is shown, and takes a new choice to accept).
//   - Only details the page published are copied. Nothing is calculated, completed or invented. A detail the page did not publish is simply absent.
//   - A price older than a day is left out unless the user typed it (TTL_MS.prices). A name the user typed that differs from the chosen item's name
//     disconnects the item (its details are never put against another name).
//   - Links are https and never carry a secret in the address. A purchase or booking link is the PROSPECT'S own; it is text for a script, never the sender's
//     call-to-action destination (that stays the sender's own link).
// Pure: no network, no storage, no clock unless passed in.
import { safeUrl, cleanText, TTL_MS } from './profile.js';
import { approve } from './state.js';

export const ITEM_KINDS = Object.freeze(['product', 'service']);
/** The new tokens, and which chosen-item detail each one carries. */
export const ITEM_TOKENS = Object.freeze({
  productdescription: ['product', 'description'], productprice: ['product', 'price'], productlink: ['product', 'link'],
  servicedescription: ['service', 'description'], serviceprice: ['service', 'price'], bookinglink: ['service', 'bookingLink'],
});
export const ITEM_TOKEN_LABELS = Object.freeze({
  productdescription: 'what the chosen product is', productprice: 'the chosen product’s published price', productlink: 'where their site sells the chosen product',
  servicedescription: 'what the chosen service is', serviceprice: 'the chosen service’s published price', bookinglink: 'where their site lets people book the chosen service',
});

const SECRET_IN_URL = /[?&#](token|key|secret|sig|signature|auth|password|apikey|api_key|access_token)=/i;
const link = (u) => { const s = safeUrl(u); return s && /^https:\/\//i.test(s) && !SECRET_IN_URL.test(s) ? s : ''; };
const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const KEY = { product: 'products', service: 'services' };

/** A stable id for an item: its name, lowercased, so a rescan finds the same item again. */
export const itemIdOf = (name) => norm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** The items of one kind a prospect's profile offers for choosing, each with the page it was read from. */
export function itemChoices(profile, kind) {
  return ((profile || {})[KEY[kind]] || []).filter((f) => f?.value?.name).map((f) => {
    const v = f.value;
    return {
      id: itemIdOf(v.name), kind, name: v.name, description: v.description || '', price: v.price || '', imageUrl: link(v.imageUrl),
      // The page a shopper reaches to buy, or to book; a product's own page when it has no buy link. Never built from the name.
      link: kind === 'product' ? link(v.purchaseUrl) || link(v.itemUrl) : link(v.itemUrl), bookingLink: kind === 'service' ? link(v.bookingUrl) : '', purchaseLink: kind === 'product' ? link(v.purchaseUrl) : '',
      sourceUrl: f.sourceUrl, method: f.method, discoveredAt: f.discoveredAt,
    };
  }).filter((c, i, a) => c.id && a.findIndex((x) => x.id === c.id) === i);
}

/** What is stored when a choice is made: the details, the page and the time they were read. */
const snapshotOf = (c, now) => ({ id: c.id, name: c.name, description: cleanText(c.description, 300), price: cleanText(c.price, 60), link: c.link, bookingLink: c.bookingLink, imageUrl: c.imageUrl, sourceUrl: c.sourceUrl, method: c.method, readAt: c.discoveredAt || now, chosenAt: now });

/** The chosen item of a kind for a prospect (null when none, or when a typed name now points at something else). */
export function chosenItem(rec, kind) {
  const s = rec?.approved?.selected?.[kind];
  if (!s?.name) return null;
  const typed = String(rec?.overrides?.[kind] ?? '').trim();
  if (typed && norm(typed) !== norm(s.name)) return null; // the user wrote a different name: this item's details do not apply to it
  return s;
}

/** Choose an item (an approval). The name also becomes the approved {{product}} / {{service}}. A previous choice of the same kind is replaced. */
export function selectItem(research, contactId, kind, choice, { now = new Date().toISOString() } = {}) {
  const rec = research?.[String(contactId)];
  if (!rec || !ITEM_KINDS.includes(kind) || !choice?.name) return research;
  const selected = { ...(rec.approved?.selected || {}), [kind]: snapshotOf(choice, now) };
  return approve(research, contactId, { selected, [kind]: choice.name }, { now });
}

/** Take the choice back. The approved name stays only if the user did not clear it themselves: it is removed together with the item. */
export function clearItem(research, contactId, kind, { now = new Date().toISOString() } = {}) {
  const rec = research?.[String(contactId)];
  if (!rec?.approved?.selected?.[kind]) return research;
  const { [kind]: _gone, ...rest } = rec.approved.selected; void _gone;
  return approve(research, contactId, { selected: rest, [kind]: '' }, { now });
}

/** What changed on the page since the user chose it (a rescan found a different description, price or link). Nothing is applied: the user chooses again. */
export function itemDrift(rec, profile, kind) {
  const s = rec?.approved?.selected?.[kind]; if (!s) return null;
  const now = itemChoices(profile, kind).find((c) => c.id === s.id);
  if (!now) return { gone: true, changed: [] };
  const changed = ['description', 'price', 'link', 'bookingLink'].filter((k) => norm(cleanText(now[k], k === 'description' ? 300 : 200)) !== norm(s[k]));
  return changed.length ? { gone: false, changed } : null;
}

/**
 * The token values the chosen items supply, and why any are left out. Merged into researchValues. A price needs to be fresh (a day) or typed.
 * @returns {{ values:Record<string,string>, left:{token:string, reason:string}[] }}
 */
export function itemValues(rec, { now = Date.now() } = {}) {
  const values = {}; const left = [];
  const o = rec?.overrides || {};
  for (const [token, [kind, field]] of Object.entries(ITEM_TOKENS)) {
    const s = chosenItem(rec, kind);
    const typedPrice = field === 'price' ? String(o[`${kind}Price`] ?? '').trim() : '';
    if (typedPrice) { values[token] = typedPrice; continue; }
    if (!s) { left.push({ token, reason: `no ${kind} chosen` }); continue; }
    const v = String(s[field] ?? '').trim();
    if (!v) { left.push({ token, reason: `their page did not publish ${field === 'bookingLink' ? 'a booking link' : field === 'link' ? 'a buy link' : field === 'price' ? 'a price' : 'a description'} for this ${kind}` }); continue; }
    if (field === 'price') {
      const age = now - Date.parse(s.readAt);
      if (!Number.isFinite(age) || age < 0 || age > TTL_MS.prices) { left.push({ token, reason: 'the price was read more than a day ago; type it, or scan again and choose the item again' }); continue; }
    }
    values[token] = v;
  }
  return { values, left };
}

/** The page an item token's value came from (for the "where did this come from" line); '' for a typed price. */
export function itemTokenSource(rec, token) {
  const spec = ITEM_TOKENS[token]; if (!spec) return null;
  const s = chosenItem(rec, spec[0]); if (!s) return null;
  if (spec[1] === 'price' && String(rec?.overrides?.[`${spec[0]}Price`] ?? '').trim()) return { typed: true };
  return { typed: false, url: s.sourceUrl };
}

/** The picture of the chosen item (https) for the thumbnail / product frame: a suggestion only, the user still places it. '' when none. */
export const chosenItemImage = (rec, kind) => link(chosenItem(rec, kind)?.imageUrl);
