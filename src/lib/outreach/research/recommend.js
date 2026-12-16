// apps/video-outreach/src/lib/outreach/research/recommend.js
//
// Choosing what to show: ranked asset recommendations, logo and colour choices, background options and thumbnail inputs, from researched assets.
// (VO-B02..B04, VO-V01..V07, VO-V11..V13, VO-T01..T06, VO-C04)
//
// Rules: a recommendation is only a suggestion with a stated reason, and the user's own choice always wins and is never overwritten; a rejected asset is
// never offered again; an offer page is offered only with a freshness warning; a composition made from brand assets uses no AI.
import { safeUrl, cleanText } from './profile.js';

const FIT = {
  product: { product: 1, completed_work: 0.5, brand: 0.3 },
  service: { service: 1, completed_work: 0.6, team: 0.3 },
  location: { storefront: 1, office: 0.8, branded_vehicle: 0.5 },
  brand: { logo: 1, brand: 0.9 },
  team: { team: 1, person: 0.8 },
};
export const PITCHES = Object.freeze(Object.keys(FIT));
const norm = (n) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.5);

/**
 * Rank assets for a pitch. The user's own pick (`manual`) is first and marked as theirs; rejected assets are removed; the rest are ordered by fit to the
 * pitch, then image quality and relevance. `reasons` says why, in words. Image size is not part of the data, so `sizeChecked` is false.
 */
export function rankAssets(assets, { pitch = 'brand', rejected = [], manual = null } = {}) {
  const bad = new Set((rejected || []).map(String));
  const fit = FIT[pitch] || FIT.brand;
  const scored = (assets || []).filter((a) => a?.url && !bad.has(a.url)).map((a) => {
    const f = fit[a.category] ?? 0;
    const score = Math.round((0.5 * f + 0.35 * norm(a.qualityScore) + 0.15 * norm(a.relevanceScore)) * 1000) / 1000;
    const reasons = [];
    if (f >= 1) reasons.push(`Shows the ${a.category.replace('_', ' ')} for a ${pitch} pitch`);
    else if (f > 0) reasons.push(`Related to a ${pitch} pitch (${a.category.replace('_', ' ')})`);
    else reasons.push(`Not a ${pitch} image (${a.category.replace('_', ' ')})`);
    if (Number.isFinite(a.qualityScore)) reasons.push(a.qualityScore >= 0.7 ? 'Good image quality' : 'Lower image quality');
    if (a.isSiteLogo) reasons.push('The site’s own logo');
    return { ...a, score, reasons, sizeChecked: false, recommended: false, chosenByUser: false };
  }).sort((x, y) => y.score - x.score || String(x.id).localeCompare(String(y.id)));
  if (scored.length && scored[0].score > 0.25 && !manual) scored[0].recommended = true;
  if (manual) {
    const i = scored.findIndex((a) => a.id === manual || a.url === manual);
    if (i >= 0) { const [m] = scored.splice(i, 1); scored.unshift({ ...m, chosenByUser: true, recommended: false, reasons: ['Your choice', ...m.reasons] }); }
  }
  return scored;
}

/** Logo and alternative variants, the site's own logo first. The user's selection survives (it is a url they picked). */
export function logoChoices(profile, { selected = '', rejected = [] } = {}) {
  const bad = new Set(rejected);
  const fromAssets = (profile?.assets || []).filter((a) => a.category === 'logo' && !bad.has(a.url));
  const fromBrand = (profile?.brand?.logos || []).map((f) => ({ id: `brand:${f.value.url}`, url: f.value.url, sourceUrl: f.sourceUrl, category: 'logo', variant: true })).filter((a) => !bad.has(a.url));
  const seen = new Set(); const out = [];
  for (const a of [...fromAssets.sort((x, y) => Number(!!y.isSiteLogo) - Number(!!x.isSiteLogo) || norm(y.qualityScore) - norm(x.qualityScore)), ...fromBrand]) { if (a.url && !seen.has(a.url)) { seen.add(a.url); out.push(a); } }
  return out.map((a, i) => ({ ...a, selected: selected ? a.url === selected : false, recommended: !selected && i === 0 }));
}

// ---------------------------------------------------------------- colour
const hex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim()); return m ? `#${m[1].toLowerCase()}` : ''; };
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(hex(a) || '#000000'), lum(hex(b) || '#ffffff')].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
/** Black or white text, whichever reads better on this background. */
export const readableText = (bg) => (contrast(bg, '#ffffff') >= contrast(bg, '#000000') ? '#ffffff' : '#000000');

/**
 * Colours for a prospect. Colours the site publishes are "explicit" only when they came with a source; they are never presented as chosen by the business
 * beyond that. A colour the user typed wins. The text colour is picked for readability against the chosen background.
 */
export function brandColors(profile, { manual = '' } = {}) {
  const found = (profile?.brand?.colors || []).map((f) => ({ hex: hex(f.value), sourceUrl: f.sourceUrl, explicit: !f.inferred })).filter((c) => c.hex);
  const unique = found.filter((c, i) => found.findIndex((d) => d.hex === c.hex) === i);
  const primary = hex(manual) || unique[0]?.hex || '';
  return { primary, source: hex(manual) ? 'you' : unique[0] ? 'website' : '', palette: unique, text: primary ? readableText(primary) : '', contrast: primary ? contrast(primary, readableText(primary)) : 0 };
}

// ---------------------------------------------------------------- backgrounds
/**
 * Background options for a prospect, with a recommended one for the pitch and a reason. The homepage is always an option when there is a website.
 * An offer page is offered only with a warning (offers can be out of date). Nothing is captured here; the user previews and approves a choice.
 */
export function backgroundOptions(profile, { pitch = 'brand', rejected = [], manual = null, now = Date.now() } = {}) {
  const home = profile?.website || '';
  const opts = [];
  if (home) opts.push({ id: 'home', kind: 'homepage', label: 'Homepage', url: home, reason: 'Their own homepage' });
  const pageUrls = (kind) => (profile?.pages || []).filter((p) => p.value.kind === kind).map((p) => p.value.url);
  const add = (id, kind, label, urls, reason, warn) => { for (const u of [...new Set(urls)].slice(0, 3)) if (safeUrl(u)) opts.push({ id: `${id}:${u}`, kind, label, url: u, reason, ...(warn ? { warning: warn } : {}) }); };
  add('product', 'product-page', 'Product page', [...(profile?.products || []).map((p) => p.sourceUrl), ...pageUrls('products')], 'A page for something they sell');
  add('service', 'service-page', 'Service page', [...(profile?.services || []).map((p) => p.sourceUrl), ...pageUrls('services')], 'A page for something they offer');
  const liveOffers = (profile?.offers || []).filter((o) => !o.value.expiresAt || Date.parse(o.value.expiresAt) > now);
  add('offer', 'offer-page', 'Offer page', [...liveOffers.map((o) => o.sourceUrl), ...pageUrls('offers')], 'A page with a published promotion', 'Check the offer is still running before using this; offers go out of date.');
  for (const a of rankAssets((profile?.assets || []).filter((x) => ['storefront', 'office', 'branded_vehicle'].includes(x.category)), { pitch: 'location', rejected })) opts.push({ id: `location:${a.id}`, kind: 'location-image', label: 'Location photo', url: a.url, assetId: a.id, reason: a.reasons[0] });
  opts.push({ id: 'brand-card', kind: 'brand-composition', label: 'Brand card', reason: 'Their logo and colours on a clean background, made in your browser (no AI)', ...(profile?.brand?.logos?.length || (profile?.assets || []).some((a) => a.category === 'logo') ? {} : { warning: 'No logo was found, so this card will show their name only.' }) });
  const want = { product: 'product-page', service: 'service-page', location: 'location-image', brand: 'brand-composition', team: 'homepage' }[pitch] || 'homepage';
  const pick = (manual && opts.find((o) => o.id === manual)) || opts.find((o) => o.kind === want) || opts.find((o) => o.kind === 'homepage') || opts[0] || null;
  return opts.map((o) => ({ ...o, recommended: !manual && pick?.id === o.id, chosenByUser: !!manual && pick?.id === o.id }));
}

/** The scene for the brand card, as data a canvas or the existing compositor draws. Text is always the readable colour; the logo keeps its proportions. */
export function brandCard({ name, logoUrl = '', colors, message = '' }) {
  const bg = colors?.primary || '#1f2937';
  return { kind: 'brand-card', background: bg, text: readableText(bg), name: cleanText(name, 60), message: cleanText(message, 90), logo: safeUrl(logoUrl) ? { url: safeUrl(logoUrl), fit: 'contain' } : null, ai: false };
}

// ---------------------------------------------------------------- thumbnails and headlines
/** Fit a headline into a layout: shorten at a word boundary and pick a smaller size for longer text, so long names never overflow. */
export function fitHeadline(text, { maxChars = 48, sizes = [64, 52, 44, 36] } = {}) {
  const t = cleanText(text, 300); const len = t.length;
  const size = len <= 18 ? sizes[0] : len <= 28 ? sizes[1] : len <= 38 ? sizes[2] : sizes[3];
  if (len <= maxChars) return { text: t, size, shortened: false };
  const cut = t.slice(0, maxChars - 1); const at = cut.lastIndexOf(' ');
  return { text: `${(at > maxChars * 0.5 ? cut.slice(0, at) : cut).trim()}…`, size: sizes[sizes.length - 1], shortened: true };
}

/**
 * Everything one prospect's thumbnail needs, from approved research. Each layer falls back (no logo -> name only; no product image -> none) and says so.
 * The existing thumbnail renderer draws it; this only supplies the inputs.
 */
export function thumbnailInputs(contact, rec, profile, { template = '{{company}}', pitch = 'brand' } = {}) {
  const o = rec?.overrides || {}; const a = rec?.approved || {};
  const name = cleanText(o.businessName || a.businessName || contact?.company, 80);
  const colors = brandColors(profile, { manual: o.color || '' });
  const logos = logoChoices(profile, { selected: o.logo || a.logo || '', rejected: rec?.rejectedAssets });
  const logo = logos.find((l) => l.selected) || logos[0] || null;
  const chosen = rankAssets(profile?.assets || [], { pitch, rejected: rec?.rejectedAssets, manual: o.image || a.image || null })[0] || null;
  const image = chosen && chosen.category !== 'logo' ? chosen : null;
  const headline = fitHeadline(String(template).replace(/\{\{\s*company\s*\}\}/gi, name));
  const notes = [];
  if (!logo) notes.push('No logo found: the business name is used instead.');
  if (!image) notes.push('No suitable image found: the thumbnail uses the brand card.');
  if (headline.shortened) notes.push('The name was shortened to fit.');
  return { name, headline, colors, logo: logo ? { url: logo.url, fit: 'contain' } : null, image: image ? { url: image.url, assetId: image.id } : null, notes, contactId: String(contact?.id ?? '') };
}
