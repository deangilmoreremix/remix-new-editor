// apps/video-outreach/src/lib/outreach/scenes.js
//
// Pictures inside the video: an opening frame, a closing frame, product / service / location scenes and a brand overlay. Nothing new is drawn by
// the editor: each one is an ordinary timeline clip whose picture is a {{token}} filled in for each prospect (the same mechanism as the website
// background), so a prospect with no such picture simply does not get that clip. The pictures come from what the user chose on the research card.
import { PIP_SCALE, PIP_SPOTS } from './editTools.js';

/** key, the picture token each prospect's link carries, and a label. */
export const SCENE_KINDS = Object.freeze([
  { key: 'opening', token: 'firstFrameUrl', label: 'Opening frame' },
  { key: 'closing', token: 'lastFrameUrl', label: 'Closing frame' },
  { key: 'product', token: 'productImageUrl', label: 'Product scene' },
  { key: 'service', token: 'serviceImageUrl', label: 'Service scene' },
  { key: 'location', token: 'locationImageUrl', label: 'Location scene' },
]);
/** The corners for the brand overlay. Top right is left free for the player's own labels. */
export const OVERLAY_SPOTS = Object.freeze({ tl: { left: 3, top: 4 }, bl: { left: 3, top: 74 }, br: { left: 83, top: 74 } });

export const defaultScenes = () => ({
  opening: { on: false, seconds: 2 }, closing: { on: false, seconds: 3 },
  product: { on: false, start: 4, seconds: 4, mode: 'pip' }, service: { on: false, start: 8, seconds: 4, mode: 'pip' }, location: { on: false, start: 12, seconds: 4, mode: 'pip' },
  overlay: { on: false, position: 'bl', size: 14 },
});

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const round = (n) => Math.round(n * 100) / 100;

/** Any saved or typed value -> a safe scenes setting (unknown keys dropped, numbers clamped). */
export function normalizeScenes(s) {
  const d = defaultScenes(); const o = s && typeof s === 'object' ? s : {};
  const out = {};
  for (const k of ['opening', 'closing']) out[k] = { on: !!o[k]?.on, seconds: num(o[k]?.seconds, 0.5, 8, d[k].seconds) };
  for (const k of ['product', 'service', 'location']) out[k] = { on: !!o[k]?.on, start: num(o[k]?.start, 0, 600, d[k].start), seconds: num(o[k]?.seconds, 0.5, 30, d[k].seconds), mode: o[k]?.mode === 'full' ? 'full' : 'pip' };
  out.overlay = { on: !!o.overlay?.on, position: OVERLAY_SPOTS[o.overlay?.position] ? o.overlay.position : d.overlay.position, size: num(o.overlay?.size, 6, 30, d.overlay.size) };
  return out;
}

export const scenesActive = (s) => { const n = normalizeScenes(s); return n.opening.on || n.closing.on || n.product.on || n.service.on || n.location.on || n.overlay.on; };

/** The picture tokens each prospect's link has to carry for these scenes. */
export function sceneTokens(s) {
  const n = normalizeScenes(s);
  return [...SCENE_KINDS.filter((k) => n[k.key].on).map((k) => k.token), ...(n.overlay.on ? ['logoUrl'] : [])];
}

/**
 * The extra tracks for a video `T` seconds long. Windows are cut to the video; a scene that would start after the end is left out.
 * Opening and closing frames fill the screen; the others fill it ("full": a different background for a while) or sit in a corner ("pip").
 */
export function sceneTracks(s, T) {
  const n = normalizeScenes(s); const len = Number(T) > 0 ? Number(T) : 0; if (!len) return [];
  const pct = (c) => { const { start, end, ...rest } = c; return { ...rest, left: (start / len) * 100, width: ((Math.min(end, len) - start) / len) * 100 }; };
  const items = []; let corner = 0;
  const window = (k) => (k === 'opening' ? [0, Math.min(n.opening.seconds, len)] : k === 'closing' ? [Math.max(0, len - n.closing.seconds), len] : [n[k].start, Math.min(len, n[k].start + n[k].seconds)]);
  for (const kind of SCENE_KINDS) {
    if (!n[kind.key].on) continue;
    const [start, end] = window(kind.key); if (!(end - start >= 0.25) || start >= len) continue;
    const pip = n[kind.key].mode === 'pip' && !['opening', 'closing'].includes(kind.key);
    const spot = PIP_SPOTS[3 + (corner++ % 3)];
    items.push(pct({ id: `scene-${kind.key}`, start: round(start), end: round(end), type: 'image', src: `{{${kind.token}}}`, fit: 'cover', ...(pip ? { transform: { ...spot, scale: PIP_SCALE, rotation: 0 } } : {}) }));
  }
  const tracks = [];
  if (items.length) tracks.push({ id: 'track-scenes', type: 'video', name: 'Their pictures', muted: true, solo: false, items });
  if (n.overlay.on) {
    const at = OVERLAY_SPOTS[n.overlay.position];
    tracks.push({ id: 'track-brand-overlay', type: 'video', name: 'Their logo', muted: false, solo: false, items: [pct({
      id: 'scene-overlay', start: 0, end: len, type: 'overlay-personalized-image',
      addon: { src: '{{logoUrl}}', fallbackSrc: '', imageshape: 'portrait', fit: 'contain', plate: 'auto', cornerRadius: 0, title: '', rotation: 0, transition: 'popcorn-fade', geometry: { left: at.left, top: at.top, width: n.overlay.size, height: round(n.overlay.size * 16 / 9) }, opacity: 100, blendMode: 'normal' },
    })] });
  }
  return tracks;
}
