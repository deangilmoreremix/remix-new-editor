/** Project file (de)serialisation. Assets are embedded as data URLs so a file is self-contained. */
import { createState, createImageLayer, createTextLayer, createShapeLayer, createGradientLayer, MAX_CANVAS, MIN_CANVAS } from './model.js';
import { BLEND_MODES } from './blend.js';

export const PROJECT_FORMAT = 'smartvid-photo-project';
export const PROJECT_VERSION = 1;

export class ProjectError extends Error {}

/** @param assets { [assetId]: { dataUrl, width, height, kind } } */
export function serializeProject(state, assets, meta = {}) {
  const used = {};
  const refs = new Set();
  state.layers.forEach((l) => { if (l.assetId) refs.add(l.assetId); if (l.mask?.assetId) refs.add(l.mask.assetId); });
  refs.forEach((id) => { if (assets[id]) used[id] = assets[id]; });
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    savedAt: meta.savedAt || new Date().toISOString(),
    title: meta.title || '',
    canvas: { ...state.canvas },
    layers: JSON.parse(JSON.stringify(state.layers)),
    selectedId: state.selectedId,
    assets: used,
  };
}

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

const FACTORIES = { image: createImageLayer, text: createTextLayer, shape: createShapeLayer, gradient: createGradientLayer };

export function sanitizeLayer(raw) {
  if (!raw || typeof raw !== 'object' || !FACTORIES[raw.type]) return null;
  const base = FACTORIES[raw.type]({ id: String(raw.id || '') || undefined });
  const l = { ...base, ...raw, shadow: { ...base.shadow, ...(raw.shadow || {}) }, border: { ...base.border, ...(raw.border || {}) } };
  ['x', 'y', 'w', 'h', 'rotation', 'opacity'].forEach((k) => { l[k] = num(l[k], base[k]); });
  l.opacity = Math.min(1, Math.max(0, l.opacity));
  l.w = Math.max(1, l.w); l.h = Math.max(1, l.h);
  if (!BLEND_MODES.some((b) => b.id === l.blend)) l.blend = 'normal';
  l.visible = l.visible !== false; l.locked = !!l.locked; l.clip = !!l.clip;
  l.flipX = !!l.flipX; l.flipY = !!l.flipY;
  if (l.type === 'image') l.effects = (Array.isArray(l.effects) ? l.effects : []).filter((e) => e && e.slug).map((e) => ({ id: e.id || `fx_${Math.random().toString(36).slice(2)}`, slug: e.slug, values: e.values || {}, enabled: e.enabled !== false }));
  if (l.mask && !l.mask.assetId) l.mask = null;
  return l;
}

/** Validate and normalise a project (object or JSON string). Returns { state, assets, meta }. */
export function parseProject(input) {
  let json = input;
  if (typeof input === 'string') {
    try { json = JSON.parse(input); } catch { throw new ProjectError('This is not a valid project file.'); }
  }
  if (!json || json.format !== PROJECT_FORMAT) throw new ProjectError('This file is not a photo editor project.');
  if (num(json.version, 0) > PROJECT_VERSION) throw new ProjectError('This project was saved by a newer version of the editor.');
  const c = json.canvas || {};
  const state = createState(Math.min(MAX_CANVAS, Math.max(MIN_CANVAS, num(c.width, 1080))), Math.min(MAX_CANVAS, Math.max(MIN_CANVAS, num(c.height, 1080))));
  state.canvas.background = c.background || '#ffffff';
  state.canvas.transparent = !!c.transparent;
  state.layers = (Array.isArray(json.layers) ? json.layers : []).map(sanitizeLayer).filter(Boolean);
  state.selectedId = state.layers.some((l) => l.id === json.selectedId) ? json.selectedId : (state.layers[state.layers.length - 1]?.id ?? null);
  const assets = {};
  Object.entries(json.assets || {}).forEach(([id, a]) => {
    if (a && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:')) assets[id] = { dataUrl: a.dataUrl, width: num(a.width, 0), height: num(a.height, 0), kind: a.kind || 'image' };
  });
  const missing = state.layers.find((l) => (l.assetId && !assets[l.assetId]) || (l.mask && !assets[l.mask.assetId]));
  if (missing) throw new ProjectError(`The project is missing the picture data for "${missing.name}".`);
  return { state, assets, meta: { title: json.title || '', savedAt: json.savedAt || '' } };
}
