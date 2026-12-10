// src/lib/outreach/research/pictures.js
//
// Helpers for choosing pictures from what the scan found. The scan labels each picture with a category (product, service, storefront and so on);
// these helpers show that label plainly, pair a picture with the product or service found on the same page, and say what a logo's file type can do.
// Nothing here fetches or changes anything.
import { safeUrl } from './profile.js';

const https = (u) => { const s = safeUrl(u); return s && /^https:\/\//i.test(s) ? s : ''; };

const LABELS = { product: 'Product picture', service: 'Service picture', completed_work: 'Service picture (completed work)', storefront: 'Storefront', office: 'Office', branded_vehicle: 'Branded vehicle', brand: 'Brand picture', logo: 'Logo' };
export const categoryLabel = (c) => LABELS[c] || String(c || 'picture').replace(/_/g, ' ');

const KIND_CATEGORIES = Object.freeze({ product: ['product'], service: ['service', 'completed_work'] });

/** The same page, ignoring a trailing slash, a #fragment and upper/lower case. */
export const samePage = (a, b) => {
  const f = (u) => { try { const x = new URL(String(u)); return `${x.origin}${x.pathname}`.replace(/\/+$/, '').toLowerCase(); } catch { return ''; } };
  const x = f(a); return !!x && x === f(b);
};

/** Pictures the scan labelled for this kind ('product' or 'service'), best first. Rejected pictures and unsafe addresses are never offered. */
export function picturesFor(profile, rec, kind) {
  const cats = KIND_CATEGORIES[kind] || []; const bad = new Set(rec?.rejectedAssets || []);
  const score = (a) => (Number.isFinite(a.relevanceScore) ? a.relevanceScore : 0) + (Number.isFinite(a.qualityScore) ? a.qualityScore : 0);
  return (profile?.assets || []).filter((a) => cats.includes(a.category) && https(a.url) && !bad.has(a.url)).sort((a, b) => score(b) - score(a));
}

/** The product or service the scan found on the same page as this picture, or null. { kind, name } */
export function itemForPicture(profile, asset) {
  if (!asset?.sourceUrl) return null;
  const hit = (list, kind, key) => { const f = (list || []).find((x) => samePage(x.sourceUrl, asset.sourceUrl) && String(x.value?.[key] || '').trim()); return f ? { kind, name: String(f.value[key]).trim() } : null; };
  return hit(profile?.products, 'product', 'name') || hit(profile?.services, 'service', 'name');
}

/** The best picture found on the page where this named product or service was found, or ''. */
export function pictureForItem(profile, rec, kind, name) {
  const list = kind === 'product' ? profile?.products : profile?.services; const want = String(name || '').trim().toLowerCase();
  const item = (list || []).find((x) => String(x.value?.name || '').trim().toLowerCase() === want); if (!item) return '';
  const bad = new Set(rec?.rejectedAssets || []);
  const a = (profile?.assets || []).find((x) => samePage(x.sourceUrl, item.sourceUrl) && https(x.url) && !bad.has(x.url) && ['product', 'service', 'completed_work'].includes(x.category));
  return a ? a.url : '';
}

/** What a logo file type can do. A PNG, SVG, WebP or GIF *may* have a transparent background; a JPG never does. Nothing here opens the file. */
export function logoFormat(url) {
  const m = /\.(svg|png|webp|gif|jpe?g|ico)(?:$|[?#])/i.exec(String(url || ''));
  const format = m ? m[1].toLowerCase().replace('jpeg', 'jpg') : '';
  const mayBeTransparent = ['svg', 'png', 'webp', 'gif'].includes(format);
  const note = !format ? 'File type unknown' : mayBeTransparent ? `${format.toUpperCase()}: may have a transparent background` : `${format.toUpperCase()}: has a solid background`;
  return { format, mayBeTransparent, note };
}
