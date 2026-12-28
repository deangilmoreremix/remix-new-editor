// src/lib/outreach/thumbnailOverlay.js
//
// The editable layer on top of a thumbnail: text, shapes and pictures you place, move, resize and rotate yourself (components/outreach/
// ThumbnailOverlayEditor.js). It is drawn with the same Canvas code as the thumbnail, after the layout or the classic design, so what you
// see while editing is what the campaign renders. Pure helpers only (no DOM, no other imports than the two geometry helpers), so they
// are tested on their own. Positions are fractions of the picture (0..1), so the same layer fits the still and the GIF.
import { wrapLines, coverPlacement } from './thumbnailGeometry.js';

export const OVERLAY_MAX = 12;
export const OVERLAY_TYPES = Object.freeze(['text', 'shape', 'image']);
/** Where a picture item takes its picture from: the prospect's logo, a picture of their business you chose, their website, or your presenter. */
export const IMAGE_SOURCES = Object.freeze(['logo', 'picture', 'site', 'presenter']);
export const IMAGE_SOURCE_LABEL = Object.freeze({ logo: 'their logo', picture: 'a picture of their business', site: 'their website', presenter: 'your presenter' });

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (v, lo, hi, fallback) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback; };
const hex = (v, fallback) => (HEX.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : fallback);

let counter = 0;
/** A short id that is safe to store and to use as a DOM attribute value. */
export const newOverlayId = () => `o${Date.now().toString(36)}${(counter++ % 1296).toString(36)}`;

/** One item with every field in range. Returns null for anything that is not an item. */
export function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = OVERLAY_TYPES.includes(raw.type) ? raw.type : null;
  if (!type) return null;
  const w = clamp(raw.w, 0.03, 1, type === 'text' ? 0.5 : 0.25);
  const h = clamp(raw.h, 0.03, 1, type === 'text' ? 0.16 : 0.25);
  const id = /^[a-z0-9-]{1,24}$/i.test(String(raw.id || '')) ? String(raw.id) : newOverlayId();
  const item = {
    id, type,
    x: clamp(raw.x, 0, 1 - w, 0.1), y: clamp(raw.y, 0, 1 - h, 0.1), w, h,
    rotation: clamp(raw.rotation, -180, 180, 0),
    opacity: clamp(raw.opacity, 0.1, 1, 1),
  };
  if (type === 'text') {
    return { ...item, text: String(raw.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80), color: hex(raw.color, '#ffffff'), fill: HEX.test(String(raw.fill || '')) ? hex(raw.fill, '') : '', size: clamp(raw.size, 0.03, 0.3, 0.09), weight: Number(raw.weight) >= 800 ? 800 : 700, align: ['left', 'center', 'right'].includes(raw.align) ? raw.align : 'left', radius: clamp(raw.radius, 0, 0.5, 0.2) };
  }
  if (type === 'shape') {
    return { ...item, fill: hex(raw.fill, '#c6ff2e'), radius: clamp(raw.radius, 0, 0.5, 0.2) };
  }
  return { ...item, source: IMAGE_SOURCES.includes(raw.source) ? raw.source : 'logo', radius: clamp(raw.radius, 0, 0.5, 0.1) };
}

/** The saved layer: at most OVERLAY_MAX items, each in range, with unique ids. */
export function normalizeOverlay(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const it = normalizeItem(raw);
    if (!it) continue;
    if (seen.has(it.id)) it.id = newOverlayId();
    seen.add(it.id);
    out.push(it);
    if (out.length >= OVERLAY_MAX) break;
  }
  return out;
}

/** A new item with sensible defaults, placed near the middle. */
export function newItem(type, extra = {}) {
  const base = type === 'text'
    ? { type, text: 'Your words', x: 0.3, y: 0.42, w: 0.4, h: 0.16 }
    : type === 'shape' ? { type, x: 0.35, y: 0.4, w: 0.3, h: 0.16 }
      : { type: 'image', x: 0.7, y: 0.06, w: 0.24, h: 0.22 };
  return normalizeItem({ ...base, ...extra, id: newOverlayId() });
}

/** Move, resize or restyle one item by id (the others are untouched). A change that leaves the item invalid is clamped, never dropped. */
export function updateItem(list, id, patch) {
  return normalizeOverlay((list || []).map((it) => (it.id === id ? { ...it, ...patch } : it)));
}

/** Which of an item's needs are missing: a picture item with no picture to show is skipped (nothing is drawn), and says why. */
export function overlayMissing(item, images = {}) {
  if (item?.type !== 'image') return [];
  return images[item.source] ? [] : [item.source];
}

const dims = (img) => [img?.videoWidth || img?.naturalWidth || img?.width || 0, img?.videoHeight || img?.naturalHeight || img?.height || 0];

function roundRect(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y); ctx.arcTo(x + w, y, x + w, y + h, k); ctx.arcTo(x + w, y + h, x, y + h, k); ctx.arcTo(x, y + h, x, y, k); ctx.arcTo(x, y, x + w, y, k); ctx.closePath();
}

/**
 * Draw the layer on `ctx` (canvas of `width` x `height`).
 * @param {Array} items            the normalised layer
 * @param {object} o
 * @param {(text:string)=>string} o.resolveText   fills {{firstname}} etc. for the prospect (default: the text as typed)
 * @param {{logo?:any, picture?:any, site?:any, presenter?:any}} o.images   what each picture item can show
 * @param {string} o.fontFamily    the thumbnail's font, if one is chosen
 * @returns {{drawn:string[], skipped:{id:string, missing:string[]}[]}}
 */
export function drawOverlay(ctx, items, { width, height, resolveText = (t) => t, images = {}, fontFamily = '' } = {}) {
  const drawn = []; const skipped = [];
  for (const it of normalizeOverlay(items)) {
    const missing = overlayMissing(it, images);
    if (missing.length) { skipped.push({ id: it.id, missing }); continue; }
    const x = it.x * width; const y = it.y * height; const w = it.w * width; const h = it.h * height;
    ctx.save();
    ctx.globalAlpha = it.opacity;
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((it.rotation * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);                 // from here the box is (0, 0, w, h)
    const r = (it.radius || 0) * Math.min(w, h);
    if (it.type === 'shape') {
      ctx.fillStyle = it.fill; roundRect(ctx, 0, 0, w, h, r); ctx.fill();
    } else if (it.type === 'image') {
      const img = images[it.source]; const [iw, ih] = dims(img);
      if (iw && ih) {
        ctx.save(); roundRect(ctx, 0, 0, w, h, r); ctx.clip();
        const p = coverPlacement(iw, ih, 0, 0, w, h);
        ctx.drawImage(img, p.x, p.y, p.w, p.h);
        ctx.restore();
      }
    } else {
      if (it.fill) { ctx.fillStyle = it.fill; roundRect(ctx, 0, 0, w, h, r); ctx.fill(); }
      const text = String(resolveText(it.text) || '').trim();
      if (text) {
        const size = Math.max(8, Math.round(it.size * height));
        ctx.font = `${it.weight} ${size}px ${fontFamily ? `"${fontFamily}", ` : ''}Inter, system-ui, -apple-system, sans-serif`;
        ctx.textBaseline = 'top'; ctx.textAlign = it.align; ctx.fillStyle = it.color;
        const pad = it.fill ? Math.min(w, h) * 0.12 : 0;
        const lh = size * 1.18;
        const room = Math.max(1, Math.floor((h - pad * 2) / lh));
        const lines = wrapLines((t) => ctx.measureText(t).width, text, w - pad * 2, room);
        const total = lines.length * lh;
        const y0 = pad + Math.max(0, (h - pad * 2 - total) / 2);
        const ax = it.align === 'center' ? w / 2 : it.align === 'right' ? w - pad : pad;
        lines.forEach((l, i) => ctx.fillText(l, ax, y0 + i * lh));
      }
    }
    ctx.restore();
    drawn.push(it.id);
  }
  return { drawn, skipped };
}
