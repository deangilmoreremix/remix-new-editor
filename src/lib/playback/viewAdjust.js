/**
 * Viewing-only adjustments (Improve Picture, Zoom & View). Pure functions that
 * turn settings into CSS strings. Nothing here touches the media, the
 * composition or any export: it is a presentation layer on the viewer surface.
 */
import { clamp } from './playbackCore.js';

/* ---------------- Improve Picture ---------------- */

export const PICTURE_DEFAULTS = Object.freeze({
  brightness: 100, contrast: 100, saturation: 100, hue: 0, warmth: 0, sepia: 0, grayscale: 0, blur: 0,
});

export const PICTURE_CONTROLS = [
  { key: 'brightness', label: 'Brightness', min: 50, max: 150, unit: '%' },
  { key: 'contrast', label: 'Contrast', min: 50, max: 150, unit: '%' },
  { key: 'saturation', label: 'Saturation', min: 0, max: 200, unit: '%' },
  { key: 'hue', label: 'Hue', min: -180, max: 180, unit: '°' },
  { key: 'warmth', label: 'Warmth', min: -100, max: 100, unit: '' },
  { key: 'sepia', label: 'Sepia', min: 0, max: 100, unit: '%' },
  { key: 'grayscale', label: 'Grayscale', min: 0, max: 100, unit: '%' },
  { key: 'blur', label: 'Blur', min: 0, max: 10, unit: 'px' },
];

const preset = (label, over) => Object.freeze({ label, values: Object.freeze({ ...PICTURE_DEFAULTS, ...over }) });

export const PICTURE_PRESETS = {
  original: preset('Original', {}),
  brighter: preset('Brighter', { brightness: 118, contrast: 104 }),
  moreColor: preset('More Color', { saturation: 135 }),
  highContrast: preset('High Contrast', { contrast: 130, brightness: 98 }),
  warm: preset('Warm', { warmth: 45, saturation: 108 }),
  cool: preset('Cool', { warmth: -45, saturation: 104 }),
  cinema: preset('Cinema', { contrast: 118, saturation: 88, brightness: 94, warmth: 12 }),
  vintage: preset('Vintage', { sepia: 45, contrast: 92, saturation: 85, brightness: 105 }),
  blackWhite: preset('Black & White', { grayscale: 100, contrast: 110 }),
  night: preset('Night Viewing', { brightness: 130, contrast: 108, saturation: 90, warmth: 20 }),
  soft: preset('Soft', { blur: 0.6, contrast: 92, brightness: 104 }),
  vivid: preset('Vivid', { saturation: 150, contrast: 115 }),
};

const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Keep every value inside its slider range; unknown keys are dropped. */
export function normalizePicture(raw) {
  const out = { ...PICTURE_DEFAULTS };
  PICTURE_CONTROLS.forEach(({ key, min, max }) => { out[key] = clamp(num(raw?.[key], PICTURE_DEFAULTS[key]), min, max); });
  return out;
}

export const isPictureDefault = (adj) => PICTURE_CONTROLS.every(({ key }) => normalizePicture(adj)[key] === PICTURE_DEFAULTS[key]);
export const activePictureCount = (adj) => PICTURE_CONTROLS.filter(({ key }) => normalizePicture(adj)[key] !== PICTURE_DEFAULTS[key]).length;

/** Which preset (if any) the current values equal exactly. */
export function matchingPreset(adj) {
  const n = normalizePicture(adj);
  return Object.entries(PICTURE_PRESETS).find(([, p]) => PICTURE_CONTROLS.every(({ key }) => p.values[key] === n[key]))?.[0] || null;
}

/**
 * CSS filter string. Warmth is an approximation (sepia tint + small hue shift);
 * it is not a true white-balance control.
 */
export function buildFilter(adj) {
  const a = normalizePicture(adj);
  if (isPictureDefault(a)) return 'none';
  const parts = [];
  if (a.brightness !== 100) parts.push(`brightness(${a.brightness}%)`);
  if (a.contrast !== 100) parts.push(`contrast(${a.contrast}%)`);
  if (a.saturation !== 100) parts.push(`saturate(${a.saturation}%)`);
  const warmSepia = Math.abs(a.warmth) * 0.002;
  const sepia = clamp(a.sepia / 100 + (a.warmth > 0 ? warmSepia : 0), 0, 1);
  if (sepia > 0) parts.push(`sepia(${Math.round(sepia * 100) / 100})`);
  const hue = a.hue + (a.warmth > 0 ? -a.warmth * 0.1 : a.warmth * -0.3); // warm leans orange, cool leans blue
  if (hue !== 0) parts.push(`hue-rotate(${Math.round(hue * 10) / 10}deg)`);
  if (a.grayscale > 0) parts.push(`grayscale(${a.grayscale}%)`);
  if (a.blur > 0) parts.push(`blur(${a.blur}px)`);
  return parts.join(' ');
}

/* ---------------- Zoom & View ---------------- */

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
export const ZOOM_STEPS = [1, 1.25, 1.5, 2, 3];
export const VIEW_DEFAULTS = Object.freeze({ zoom: 1, panX: 0, panY: 0, rotate: 0, flipH: false, flipV: false, fit: 'contain' });

export function normalizeView(raw) {
  return {
    zoom: clamp(num(raw?.zoom, 1), ZOOM_MIN, ZOOM_MAX),
    panX: num(raw?.panX, 0),
    panY: num(raw?.panY, 0),
    rotate: (((Math.round(num(raw?.rotate, 0) / 90) * 90) % 360) + 360) % 360,
    flipH: !!raw?.flipH,
    flipV: !!raw?.flipV,
    fit: raw?.fit === 'cover' ? 'cover' : 'contain',
  };
}

export const isViewDefault = (v) => {
  const n = normalizeView(v);
  return n.zoom === 1 && n.panX === 0 && n.panY === 0 && n.rotate === 0 && !n.flipH && !n.flipV && n.fit === 'contain';
};

/** Panning is only possible while zoomed, and never past the edge of the picture. */
export function clampPan(panX, panY, zoom, box) {
  const maxX = Math.max(0, ((box?.width || 0) * (zoom - 1)) / 2);
  const maxY = Math.max(0, ((box?.height || 0) * (zoom - 1)) / 2);
  return { panX: clamp(panX, -maxX, maxX), panY: clamp(panY, -maxY, maxY) };
}

/** A quarter-turn swaps width and height, so shrink the picture to stay inside the frame. */
export function rotationFit(rotate, box) {
  if (!box?.width || !box?.height || (Math.abs(rotate) / 90) % 2 !== 1) return 1;
  return Math.min(box.width / box.height, box.height / box.width);
}

export function buildTransform(view, box) {
  const v = normalizeView(view);
  const { panX, panY } = clampPan(v.panX, v.panY, v.zoom, box);
  const scale = Math.round(v.zoom * rotationFit(v.rotate, box) * 10000) / 10000;
  const flips = `${v.flipH ? ' scaleX(-1)' : ''}${v.flipV ? ' scaleY(-1)' : ''}`;
  if (isViewDefault(v)) return 'none';
  return `translate(${Math.round(panX)}px, ${Math.round(panY)}px) scale(${scale}) rotate(${v.rotate}deg)${flips}`;
}

export const nextZoomStep = (zoom, dir) => {
  const steps = ZOOM_STEPS.concat(ZOOM_MAX);
  if (dir > 0) return steps.find((s) => s > zoom + 0.001) ?? ZOOM_MAX;
  return [...steps].reverse().find((s) => s < zoom - 0.001) ?? ZOOM_MIN;
};

/** Zoom that shows one video pixel per screen pixel ("Actual size"), if that is a magnification. */
export function actualSizeZoom(videoWidth, videoHeight, box) {
  if (!videoWidth || !videoHeight || !box?.width || !box?.height) return null;
  const shown = Math.min(box.width / videoWidth, box.height / videoHeight); // contain scale
  return clamp(1 / shown, ZOOM_MIN, ZOOM_MAX);
}

export const pinchZoom = (startZoom, startDistance, distance) =>
  startDistance > 0 ? clamp(startZoom * (distance / startDistance), ZOOM_MIN, ZOOM_MAX) : startZoom;

/* ---------------- optional local persistence (picture only, explicit opt-in) ---------------- */

const PICTURE_KEY = 'sv.playback.picture.v1';
const pictureKey = (userId) => `${PICTURE_KEY}:${userId || 'anon'}`;
const store = (s) => { try { return s || globalThis.localStorage || null; } catch { return null; } };

export function loadPicture(userId, storage) {
  const s = store(storage);
  try { const raw = JSON.parse(s?.getItem(pictureKey(userId)) || 'null'); return raw ? normalizePicture(raw) : null; } catch { return null; }
}
export function savePicture(userId, adj, storage) {
  try { store(storage)?.setItem(pictureKey(userId), JSON.stringify(normalizePicture(adj))); } catch { /* convenience only */ }
}
export function clearPicture(userId, storage) {
  try { store(storage)?.removeItem(pictureKey(userId)); } catch { /* ignore */ }
}
