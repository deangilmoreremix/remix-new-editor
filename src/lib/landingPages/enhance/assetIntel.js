/**
 * Shared asset intelligence (VP-024, 027) and colours measured from pictures (VP-025).
 *
 * Pure functions first (testable without a browser), then one browser helper that reads pixels with the native
 * createImageBitmap + canvas APIs. Nothing here uploads, fetches through our servers, or changes a page:
 *
 *   dHash / hamming / groupNearDuplicates   perceptual "same picture" detection (difference hash, 64 bit, hand written)
 *   analysePixels(rgba, w, h)               transparency, mean luminance, palette, hash and aspect of one picture
 *   rankAssetsForRole(assets, role, ctx)    best pictures for a placement role, with the reasons
 *   cropToAspect(w, h, aspect, focal)       the part of a picture to keep for a placement
 *   suggestBrandColours(analyses)           brand colour candidates found in the logo and pictures
 *   measureImage / measureAssets            browser: load a picture the way the page does and analyse it
 *
 * Rights are never decided here: a rejected or broken picture is only ever ranked last and marked unusable, and
 * `rights` adds a small bonus, so the existing approval gate (businessProfile.publishable) stays the only gate.
 */

const HEX = '0123456789abcdef';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const toHex2 = (n) => HEX[(n >> 4) & 15] + HEX[n & 15];
const rgbHex = (r, g, b) => `#${toHex2(Math.round(r))}${toHex2(Math.round(g))}${toHex2(Math.round(b))}`;

// ---------------------------------------------------------------------------------------------------------------
// perceptual hash

const HASH_COLS = 9;
const HASH_ROWS = 8;

/** A grid of mean luminance values (0..255) from RGBA pixels; transparent pixels count as white (how a page shows them). */
function grayGrid(rgba, w, h, cols, rows) {
  const grid = [];
  for (let cy = 0; cy < rows; cy += 1) {
    const y0 = Math.floor((cy * h) / rows); const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * h) / rows));
    for (let cx = 0; cx < cols; cx += 1) {
      const x0 = Math.floor((cx * w) / cols); const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * w) / cols));
      let sum = 0; let n = 0;
      for (let y = y0; y < y1 && y < h; y += 1) {
        for (let x = x0; x < x1 && x < w; x += 1) {
          const i = (y * w + x) * 4; const a = rgba[i + 3] / 255;
          const r = rgba[i] * a + 255 * (1 - a); const g = rgba[i + 1] * a + 255 * (1 - a); const b = rgba[i + 2] * a + 255 * (1 - a);
          sum += 0.299 * r + 0.587 * g + 0.114 * b; n += 1;
        }
      }
      grid.push(n ? sum / n : 255);
    }
  }
  return grid;
}

/**
 * Difference hash: 8 rows of 8 "is this cell brighter than the one to its right" bits, as 16 hex characters. Survives resizing,
 * re-compression and small colour changes, so the same photo at two sizes gets (almost) the same hash.
 * @param {ArrayLike<number>} rgba @param {number} w @param {number} h
 * @returns {string} 16 hex characters, or '' when the picture has no pixels
 */
export function dHash(rgba, w, h) {
  if (!rgba || !(w > 0) || !(h > 0) || rgba.length < w * h * 4) return '';
  const g = grayGrid(rgba, w, h, HASH_COLS, HASH_ROWS);
  let out = '';
  for (let row = 0; row < HASH_ROWS; row += 1) {
    let nibble = 0; let bits = 0;
    for (let col = 0; col < HASH_COLS - 1; col += 1) {
      nibble = (nibble << 1) | (g[row * HASH_COLS + col] > g[row * HASH_COLS + col + 1] ? 1 : 0);
      bits += 1;
      if (bits === 4) { out += HEX[nibble]; nibble = 0; bits = 0; }
    }
  }
  return out;
}

const POP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
/** Number of differing bits between two hashes (Infinity when either is not a 16-character hash). */
export function hamming(a, b) {
  if (!/^[0-9a-f]{16}$/.test(a || '') || !/^[0-9a-f]{16}$/.test(b || '')) return Infinity;
  let d = 0;
  for (let i = 0; i < 16; i += 1) d += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  return d;
}

export const NEAR_DUPLICATE_DISTANCE = 6;

/**
 * Groups of items whose pictures look the same. `items` = [{ id, hash }]. Only groups of two or more are returned, in input order.
 * @returns {string[][]} ids per group
 */
export function groupNearDuplicates(items, maxDistance = NEAR_DUPLICATE_DISTANCE) {
  const list = (items || []).filter((i) => i && i.id != null && /^[0-9a-f]{16}$/.test(i.hash || ''));
  const parent = list.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) if (hamming(list[i].hash, list[j].hash) <= maxDistance) parent[find(j)] = find(i);
  const groups = new Map();
  list.forEach((it, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(it.id); });
  return [...groups.values()].filter((g) => g.length > 1);
}

// ---------------------------------------------------------------------------------------------------------------
// reading pixels

export const aspectLabel = (w, h) => {
  if (!(w > 0) || !(h > 0)) return '';
  const a = w / h;
  if (Math.abs(a - 1) < 0.08) return 'square';
  if (a >= 1.6) return 'wide';
  if (a > 1.08) return 'landscape';
  if (a <= 0.7) return 'tall';
  return 'portrait';
};

/**
 * Measurements from RGBA pixels (a downscaled copy is enough). `width`/`height` in the result are the ORIGINAL size when given.
 * hasTransparency: a meaningful share of see-through pixels, or all four corners see-through (a cut-out). meanLuminance: 0 dark..1 light over
 * the visible pixels (what rankLogoVariants expects). palette: up to 6 colours by share of visible pixels; `neutral` = white, black or grey.
 */
export function analysePixels(rgba, w, h, { originalWidth = w, originalHeight = h } = {}) {
  if (!rgba || !(w > 0) || !(h > 0) || rgba.length < w * h * 4) return null;
  const total = w * h; let seeThrough = 0; let visible = 0; let lum = 0;
  const buckets = new Map();
  for (let p = 0; p < total; p += 1) {
    const i = p * 4; const a = rgba[i + 3];
    if (a < 250) seeThrough += 1;
    if (a < 128) continue;
    const r = rgba[i]; const g = rgba[i + 1]; const b = rgba[i + 2];
    visible += 1; lum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key);
    if (e) { e.n += 1; e.r += r; e.g += g; e.b += b; } else buckets.set(key, { n: 1, r, g, b });
  }
  const alphaAt = (x, y) => rgba[(y * w + x) * 4 + 3];
  const cornersClear = w > 1 && h > 1 && [alphaAt(0, 0), alphaAt(w - 1, 0), alphaAt(0, h - 1), alphaAt(w - 1, h - 1)].every((a) => a < 20);
  const palette = [...buckets.values()].sort((x, y) => y.n - x.n).slice(0, 12).map((e) => {
    const r = e.r / e.n; const g = e.g / e.n; const b = e.b / e.n;
    const max = Math.max(r, g, b); const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    return { hex: rgbHex(r, g, b), share: visible ? e.n / visible : 0, neutral: sat < 0.15 || (max > 245 && min > 235) || max < 28 };
  });
  return {
    width: originalWidth, height: originalHeight, aspect: originalHeight ? originalWidth / originalHeight : 0, aspectLabel: aspectLabel(originalWidth, originalHeight),
    hasTransparency: seeThrough / total >= 0.02 || cornersClear, cutout: cornersClear,
    meanLuminance: visible ? Math.round((lum / visible) * 1000) / 1000 : null,
    palette: palette.slice(0, 6).map((c) => ({ ...c, share: Math.round(c.share * 1000) / 1000 })),
    hash: dHash(rgba, w, h),
  };
}

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const colourDistance = (a, b) => { const [r1, g1, b1] = rgbOf(a); const [r2, g2, b2] = rgbOf(b); return Math.hypot(r1 - r2, g1 - g2, b1 - b2); };

/**
 * Brand colour candidates from analysed pictures, logo first. Neutral colours (white, black, grey) and near-repeats are left out; each
 * entry says which picture it came from. A SUGGESTION only: the owner picks, and brand.pickPalette still checks contrast.
 * @param {{ id?:string, role?:'logo'|'picture', palette?:{hex:string,share:number,neutral?:boolean}[] }[]} analyses
 * @returns {{ hex:string, share:number, from:string, source:'logo'|'picture' }[]}
 */
export function suggestBrandColours(analyses, { max = 6, minShare = 0.02 } = {}) {
  const ordered = [...(analyses || [])].filter(Boolean).sort((a, b) => (a.role === 'logo' ? 0 : 1) - (b.role === 'logo' ? 0 : 1));
  const out = [];
  for (const an of ordered) {
    for (const c of an.palette || []) {
      if (!/^#[0-9a-f]{6}$/i.test(c.hex || '') || c.neutral || (c.share || 0) < minShare) continue;
      if (out.some((o) => colourDistance(o.hex, c.hex) < 60)) continue;
      out.push({ hex: c.hex.toLowerCase(), share: c.share, from: an.id || '', source: an.role === 'logo' ? 'logo' : 'picture' });
      if (out.length >= max) return out;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// ranking for a placement role

/**
 * What each placement wants. `minWidth`/`minHeight` are the smallest sizes that still look sharp at that placement; `aspect` is the
 * width/height ratio the slot is shaped like (a picture that differs is cropped with cropToAspect, never stretched).
 */
export const ASSET_ROLES = Object.freeze({
  hero: { label: 'Main picture', categories: ['hero', 'storefront', 'product', 'service', 'completed_work', 'brand', 'office', 'team', 'branded_vehicle'], minWidth: 1280, minHeight: 600, aspect: 16 / 9, useContext: true },
  gallery: { label: 'Gallery picture', categories: ['hero', 'product', 'service', 'completed_work', 'storefront', 'office', 'team', 'branded_vehicle', 'brand'], minWidth: 640, minHeight: 400, aspect: 4 / 3, useContext: true },
  product: { label: 'Product picture', categories: ['product'], minWidth: 640, minHeight: 640, aspect: 1, useContext: true },
  service: { label: 'Service picture', categories: ['service', 'completed_work'], minWidth: 640, minHeight: 400, aspect: 4 / 3, useContext: true },
  team: { label: 'Team picture', categories: ['team', 'person'], minWidth: 400, minHeight: 400, aspect: 1, useContext: false },
  logo: { label: 'Logo', categories: ['logo'], minWidth: 200, minHeight: 0, aspect: 0, useContext: false },
});
export const ASSET_ROLE_KEYS = Object.freeze(Object.keys(ASSET_ROLES));

const pageKey = (u) => { try { const x = new URL(String(u)); return `${x.origin}${x.pathname}`.replace(/\/+$/, '').toLowerCase(); } catch { return ''; } };
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);

/** The product or service found on the same page as the picture, or whose name is in the picture's own text. */
export function itemFor(asset, profile) {
  const page = pageKey(asset?.sourcePage || asset?.provenance?.sourceUrl);
  const text = ` ${String(`${asset?.alt || ''} ${asset?.context || ''}`).toLowerCase()} `;
  for (const [coll, kind] of [['products', 'product'], ['services', 'service']]) {
    for (const it of profile?.[coll] || []) {
      const name = String(it?.name || '').trim(); if (!name) continue;
      const itPage = pageKey(it.sourceUrl || it.provenance?.sourceUrl);
      if (page && itPage && page === itPage) return { kind, id: it.id, name, how: 'same-page' };
      const ws = words(name);
      if (ws.length && ws.every((w) => text.includes(w))) return { kind, id: it.id, name, how: 'named' };
    }
  }
  return null;
}

/** Where to cut a picture of `w`x`h` so it has `aspect` (width/height). `focal` = {x,y} as 0..1 fractions (centre by default). */
export function cropToAspect(w, h, aspect, focal) {
  if (!(w > 0) || !(h > 0) || !(aspect > 0)) return null;
  const fx = clamp(Number.isFinite(Number(focal?.x)) ? Number(focal.x) : 0.5, 0, 1);
  const fy = clamp(Number.isFinite(Number(focal?.y)) ? Number(focal.y) : 0.5, 0, 1);
  const cur = w / h;
  if (Math.abs(Math.log(cur / aspect)) < 0.02) return { sx: 0, sy: 0, sw: w, sh: h };
  if (cur > aspect) { const sw = Math.round(h * aspect); return { sx: Math.round(clamp(fx * w - sw / 2, 0, w - sw)), sy: 0, sw, sh: h }; }
  const sh = Math.round(w / aspect);
  return { sx: 0, sy: Math.round(clamp(fy * h - sh / 2, 0, h - sh)), sw: w, sh };
}

/**
 * Rank pictures for a placement. Scores add up: category fit and the scan's confidence (relevance), the product or service found beside the
 * picture (source context and association), size against what the role needs (resolution), and how close its shape is (aspect ratio).
 * Rejected or broken pictures come last and `usable:false`; near-duplicates (by `asset.hash` or `measured[id].hash`) come after the
 * best copy with `duplicateOf` set. Stable: equal scores keep their input order. Never mutates the input.
 * @param {object[]} assets profile assets ({ id, url, category, isSiteLogo, width, height, alt, context, sourcePage, provenance:{confidence}, rights, hash? })
 * @param {keyof ASSET_ROLES} role
 * @param {{ profile?: object, measured?: Record<string, {hash?:string,width?:number,height?:number,hasTransparency?:boolean}> }} [ctx]
 */
export function rankAssetsForRole(assets, role, { profile = null, measured = {} } = {}) {
  const spec = ASSET_ROLES[role] || ASSET_ROLES.gallery;
  const scored = (assets || []).filter(Boolean).map((a, order) => {
    const m = measured[a.id] || {};
    const width = Number(a.width) || Number(m.width) || 0; const height = Number(a.height) || Number(m.height) || 0;
    const reasons = []; const warnings = []; let score = 0;
    const unusable = !!(a.rejected || a.broken || a.rights === 'rejected');
    // relevance
    const isLogo = !!a.isSiteLogo || a.category === 'logo';
    if (role === 'logo' ? isLogo : !isLogo && spec.categories.includes(a.category)) { score += 3; reasons.push(`${a.category.replace(/_/g, ' ')}`); }
    else if (role !== 'logo' && isLogo) { score -= 5; warnings.push('This is a logo, not a photo.'); }
    else if (a.category === 'other' || !a.category) score += 0;
    else { score -= 1; }
    if (role === 'hero' && a.category === 'hero') { score += 1.5; reasons.push('marked as the main picture on the site'); }
    const conf = Number(a.provenance?.confidence ?? a.relevanceScore);
    if (Number.isFinite(conf)) score += clamp(conf > 1 ? conf / 100 : conf, 0, 1) * 2;
    // source context and product or service association
    let item = null;
    if (spec.useContext) { item = itemFor(a, profile); if (item) { score += item.how === 'same-page' ? 1.5 : 1; reasons.push(`${item.kind}: ${item.name}`); } }
    // resolution
    let ratio = null;
    if (width > 0 && height > 0) {
      ratio = Math.min(width / spec.minWidth, spec.minHeight ? height / spec.minHeight : Infinity);
      if (ratio >= 2) { score += 2.5; reasons.push('sharp'); } else if (ratio >= 1) { score += 2; reasons.push('big enough'); } else if (ratio >= 0.6) { score -= 1; warnings.push(`Small for this use (${width}x${height}); it may look soft.`); } else { score -= 3; warnings.push(`Too small for this use (${width}x${height}).`); }
    }
    // aspect ratio
    let crop = { needed: false, rect: null };
    if (spec.aspect && width > 0 && height > 0) {
      const dist = Math.abs(Math.log(width / height / spec.aspect));
      score += 2 * Math.max(0, 1 - dist / 0.7);
      if (dist > 0.15) { crop = { needed: true, rect: cropToAspect(width, height, spec.aspect) }; warnings.push(`Shaped ${aspectLabel(width, height)}; it will be cropped to fit.`); } else reasons.push('right shape');
    }
    // logos: see-through background reads on any page colour
    if (role === 'logo' && (a.hasTransparency || m.hasTransparency)) { score += 1.5; reasons.push('transparent background'); }
    if (['owned', 'licensed'].includes(a.rights)) score += 0.5;
    return { asset: a, id: a.id, score: Math.round(score * 100) / 100, reasons, warnings, usable: !unusable, item, crop, order, hash: a.hash || m.hash || '' };
  });
  const byScore = (x, y) => (Number(y.usable) - Number(x.usable)) || (y.score - x.score) || (x.order - y.order);
  scored.sort(byScore);
  // near-duplicates: keep the best-scoring copy in place, push the others behind it with a pointer to the copy that stays
  const groups = groupNearDuplicates(scored.map((s) => ({ id: s.id, hash: s.hash })));
  const dupOf = new Map();
  groups.forEach((g) => { const keep = scored.find((s) => g.includes(s.id)); g.forEach((id) => { if (id !== keep.id) dupOf.set(id, keep.id); }); });
  scored.forEach((s) => { if (dupOf.has(s.id)) { s.duplicateOf = dupOf.get(s.id); s.warnings.push('Looks the same as a better picture already ranked above it.'); } });
  const ranked = [...scored].sort((x, y) => (Number(y.usable) - Number(x.usable)) || (Number(!y.duplicateOf) - Number(!x.duplicateOf)) || (y.score - x.score) || (x.order - y.order));
  return ranked.map(({ order, ...rest }) => rest);
}

// ---------------------------------------------------------------------------------------------------------------
// browser: read a picture

export const MEASURE_EDGE = 64;
const cache = new Map();

/**
 * A picture loaded as an <img crossorigin="anonymous">: allowed by the page's image rules (https), and readable on a canvas only when its website sends the
 * permission header. null when it cannot load that way (the website does not allow it, or it is not a picture). Never throws.
 */
export function loadImageCors(url, { doc = globalThis.document, timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    try {
      if (!doc?.createElement || !/^https:\/\/[^\s"'<>()\\]+$/i.test(String(url || ''))) return resolve(null);
      const img = doc.createElement('img');
      const timer = setTimeout(() => resolve(null), timeoutMs);
      img.crossOrigin = 'anonymous';
      img.onload = () => { clearTimeout(timer); const w = img.naturalWidth || img.width || 0; const h = img.naturalHeight || img.height || 0; resolve(w && h ? Object.assign(img, { width: w, height: h }) : null); };
      img.onerror = () => { clearTimeout(timer); resolve(null); };
      img.src = url;
    } catch { resolve(null); }
  });
}

/** An SVG (or any picture createImageBitmap refused) as a drawable with a width and a height, or null. Needs a document; never throws. */
export async function svgBitmap(blob, win, doc) {
  try {
    if (!blob || !/svg/i.test(String(blob.type || '')) || !doc?.createElement || !win?.URL?.createObjectURL) return null;
    const url = win.URL.createObjectURL(blob);
    try {
      const img = doc.createElement('img');
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
      const w = img.naturalWidth || img.width || 300; const h = img.naturalHeight || img.height || 150;
      return Object.assign(img, { width: w, height: h });
    } finally { win.URL.revokeObjectURL?.(url); }
  } catch { return null; }
}

/**
 * Load a picture the way the browser would (https only) and analyse a 64px copy of it: transparency, brightness, palette, hash, aspect.
 * Uses fetch (CORS) + createImageBitmap + OffscreenCanvas (or a canvas element). A picture on another site that does not allow CORS
 * cannot be read: the result is `{ ok:false, reason:'cors' }` and nothing is guessed. Never throws; never calls our servers.
 * @param {Blob|string} source a File/Blob, or an https address
 * @returns {Promise<{ok:true}&ReturnType<typeof analysePixels>|{ok:false, reason:'blocked'|'cors'|'unsupported'|'error'}>}
 */
export async function measureImage(source, { win = globalThis.window, doc = globalThis.document, edge = MEASURE_EDGE, fetchImpl = globalThis.fetch } = {}) {
  try {
    let blob = source; let bitmap = null;
    if (typeof source === 'string') {
      if (!/^https:\/\/[^\s"'<>()\\]+$/i.test(source)) return { ok: false, reason: 'blocked' };
      if (cache.has(source)) return cache.get(source);
      try {
        const res = await fetchImpl(source, { mode: 'cors', credentials: 'omit' });
        if (!res.ok) return { ok: false, reason: 'error' };
        blob = await res.blob();
      } catch {
        // The app's own connection rules may not allow reading a picture from another website with fetch; a picture loaded as an image with the
        // permission request is allowed by the image rules, and is readable only when its website says other sites may read it.
        bitmap = await loadImageCors(source, { doc });
        if (!bitmap) return { ok: false, reason: 'cors' };
      }
    }
    if (!bitmap && (!win || typeof win.createImageBitmap !== 'function')) return { ok: false, reason: 'unsupported' };
    if (!bitmap) try { bitmap = await win.createImageBitmap(blob); } catch {
      // An SVG has no bitmap of its own in some browsers: draw it through an <img> from a local blob address instead (nothing is sent anywhere).
      bitmap = await svgBitmap(blob, win, doc);
      if (!bitmap) return { ok: false, reason: 'unsupported' };
    }
    const k = Math.min(1, edge / Math.max(bitmap.width, bitmap.height, 1));
    const w = Math.max(1, Math.round(bitmap.width * k)); const h = Math.max(1, Math.round(bitmap.height * k));
    const canvas = typeof win.OffscreenCanvas === 'function' ? new win.OffscreenCanvas(w, h) : Object.assign(doc.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { ok: false, reason: 'unsupported' };
    ctx.drawImage(bitmap, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const result = analysePixels(data, w, h, { originalWidth: bitmap.width, originalHeight: bitmap.height });
    bitmap.close?.();
    const out = result ? { ok: true, ...result } : { ok: false, reason: 'error' };
    if (typeof source === 'string' && out.ok) cache.set(source, out);
    return out;
  } catch { return { ok: false, reason: 'error' }; }
}

/** Measure a list of profile pictures with at most `limit` in flight. Returns id -> result. Videos and rejected pictures are skipped. */
export async function measureAssets(assets, { limit = 3, measure = measureImage } = {}) {
  const todo = (assets || []).filter((a) => a && a.type !== 'video' && !a.rejected && a.url);
  const out = {}; let i = 0;
  const worker = async () => { while (i < todo.length) { const a = todo[i]; i += 1; out[a.id] = await measure(a.previewUrl || a.url); } };
  await Promise.all(Array.from({ length: Math.min(limit, todo.length) }, worker));
  return out;
}

/**
 * Profile pictures with whatever this session has already measured laid over them (hash, transparency, brightness, palette, and the real
 * size when the scan did not report one). Nothing is stored with the profile: measurements live only as long as the page is open.
 */
export function withMeasurements(assets) {
  return (assets || []).map((a) => {
    const m = a && cache.get(a.previewUrl || a.url);
    return m?.ok ? { ...a, hash: m.hash, hasTransparency: m.hasTransparency, meanLuminance: m.meanLuminance, palette: m.palette, width: a.width || m.width, height: a.height || m.height } : a;
  });
}

/** Test hook: forget remembered measurements. */
export const _clearMeasureCache = () => cache.clear();
