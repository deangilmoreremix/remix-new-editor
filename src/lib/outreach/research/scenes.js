// apps/video-outreach/src/lib/outreach/research/scenes.js
//
// Per-prospect pictures for the video scenes and the video page. Every picture here was CHOSEN by the user on the research card, or was suggested by
// its category and then accepted by the user clicking "Prepare pictures" (which only fills empty slots and can be changed or cleared one by one).
// Nothing here fetches anything: the values are addresses of pictures the prospect's own site already published.
import { safeUrl } from './profile.js';
import { samePage } from './pictures.js';

/** slot -> the link value the video and the page read it from. */
export const SLOTS = Object.freeze([
  { key: 'opening', token: 'firstFrameUrl', label: 'Opening frame', categories: ['brand'] },
  { key: 'closing', token: 'lastFrameUrl', label: 'Closing frame', categories: ['logo'] },
  { key: 'product', token: 'productImageUrl', label: 'Product', categories: ['product'] },
  { key: 'service', token: 'serviceImageUrl', label: 'Service', categories: ['service', 'completed_work'] },
  { key: 'location', token: 'locationImageUrl', label: 'Location', categories: ['storefront', 'office', 'branded_vehicle'] },
  { key: 'pagebg', token: 'pageBackgroundUrl', label: 'Page background', categories: ['storefront', 'office', 'brand'] },
]);
export const slotKey = (slot) => `slot_${slot}`;
const HEX = /^#[0-9a-f]{6}$/i;
const https = (u) => { const s = safeUrl(u); return s && /^https:\/\//i.test(s) ? s : ''; };

/** The slot -> picture address map the user chose for this prospect (only safe https addresses). */
export function chosenSlots(rec) {
  const o = rec?.overrides || {}; const out = {};
  for (const s of SLOTS) { const u = https(o[slotKey(s.key)]); if (u) out[s.key] = u; }
  return out;
}

/**
 * The link values for one prospect: the pictures they chose, their logo (only the one the user approved) and their colour (typed or approved).
 * Nothing else. An empty object when nothing was chosen.
 */
export function sceneValues(rec, { logo = '' } = {}) {
  const out = {}; const slots = chosenSlots(rec);
  for (const s of SLOTS) if (slots[s.key]) out[s.token] = slots[s.key];
  const l = https(logo); if (l) out.logoUrl = l;
  const c = String(rec?.overrides?.color || '').trim(); if (HEX.test(c)) out.brandColor = c.toLowerCase();
  return out;
}

/**
 * Suggest a picture for each EMPTY slot from the asset categories the scan labelled. Never replaces a chosen picture, never uses a rejected one,
 * and each picture is used for one slot only. Returns { slot: address }; the caller writes it only when the user asked.
 */
export function suggestSlots(rec, profile) {
  const have = chosenSlots(rec); const bad = new Set(rec?.rejectedAssets || []); const used = new Set(Object.values(have));
  const out = {};
  for (const s of SLOTS) {
    if (have[s.key]) continue;
    const fits = (profile?.assets || []).filter((x) => s.categories.includes(x.category) && https(x.url) && !bad.has(x.url) && !used.has(x.url));
    // A location picture follows the branch you picked: the one found on that branch's own page comes first, otherwise the first found.
    const branch = s.key === 'location' ? profile?.locations?.[Math.max(0, Number.isInteger(+rec?.overrides?.branch) ? +rec.overrides.branch : 0)] : null;
    const a = (branch && fits.find((x) => samePage(x.sourceUrl, branch.sourceUrl))) || fits[0];
    if (a) { out[s.key] = a.url; used.add(a.url); }
  }
  return out;
}
