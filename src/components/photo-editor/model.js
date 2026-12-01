/**
 * Layer model + pure reducers. State is plain JSON:
 *   { canvas:{width,height,background,transparent}, layers:[bottom..top], selectedId }
 * Raster data (photos, masks, paint) never lives in the state; layers refer to
 * it by `assetId`, which keeps history snapshots tiny and serialisable.
 */
import { coverCrop } from './geometry.js';

let counter = 0;
export function makeId(prefix = 'l') {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const MAX_CANVAS = 8192;
export const MIN_CANVAS = 16;

export function createState(width = 1080, height = 1080) {
  return {
    canvas: { width, height, background: '#ffffff', transparent: false },
    layers: [],
    selectedId: null,
  };
}

const baseLayer = (type, props = {}) => ({
  id: props.id || makeId(),
  type,
  name: props.name || type,
  visible: true,
  locked: false,
  opacity: 1,
  blend: 'normal',
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  rotation: 0,
  flipX: false,
  flipY: false,
  shadow: { enabled: false, color: '#000000', blur: 24, offsetX: 8, offsetY: 12, opacity: 0.5 },
  border: { enabled: false, color: '#ffffff', width: 10 },
  mask: null, // { assetId, invert, enabled }
  clip: false,
  ...props,
});

export function createImageLayer(props = {}) {
  const nat = props.nat || { w: props.w || 100, h: props.h || 100 };
  return baseLayer('image', {
    name: 'Image', assetId: null, kind: 'photo', effects: [], crop: null, radius: 0, ...props, nat, w: props.w || nat.w, h: props.h || nat.h,
  });
}

export function createTextLayer(props = {}) {
  return baseLayer('text', {
    name: 'Text', text: 'Your text', font: 'Sans-serif', fontSize: 96, color: '#ffffff', bold: true, italic: false, align: 'center',
    outlineWidth: 0, outlineColor: '#000000', curve: 0, lineHeight: 1.2, ...props,
  });
}

export const SHAPES = ['rect', 'rounded', 'ellipse', 'line', 'arrow', 'highlighter'];

export function createShapeLayer(props = {}) {
  const shape = props.shape || 'rect';
  const linear = shape === 'line' || shape === 'arrow' || shape === 'highlighter';
  const hl = shape === 'highlighter';
  return baseLayer('shape', {
    name: shape === 'rounded' ? 'Rounded rectangle' : shape[0].toUpperCase() + shape.slice(1),
    shape, fill: '#d9ff00', fillEnabled: !linear, stroke: hl ? '#ffe600' : '#ffffff', strokeEnabled: linear || false, strokeWidth: hl ? 36 : 8,
    radius: 40, p1: [0, 0], p2: [1, 1], ...(hl ? { opacity: 0.55, blend: 'multiply' } : {}), ...props,
  });
}

export function createGradientLayer(props = {}) {
  return baseLayer('gradient', {
    name: 'Gradient',
    gradient: { kind: 'linear', angle: 135, radius: 1, cx: 0.5, cy: 0.5, stops: [{ offset: 0, color: '#ff6a00', alpha: 1 }, { offset: 1, color: '#ee0979', alpha: 1 }] },
    opacity: 0.5, ...props,
  });
}

// ── lookups ──────────────────────────────────────────────────────────────
export const findLayer = (state, id) => state.layers.find((l) => l.id === id) || null;
export const indexOfLayer = (state, id) => state.layers.findIndex((l) => l.id === id);
export const selectedLayer = (state) => findLayer(state, state.selectedId);

export function nextName(state, base) {
  const used = new Set(state.layers.map((l) => l.name));
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base} ${i}`)) i += 1;
  return `${base} ${i}`;
}

// ── reducers (all return a NEW state) ────────────────────────────────────
export function addLayer(state, layer, index) {
  const at = index === undefined ? state.layers.length : Math.max(0, Math.min(state.layers.length, index));
  const layers = state.layers.slice();
  layers.splice(at, 0, { ...layer, name: layer.name || nextName(state, layer.type) });
  return { ...state, layers, selectedId: layer.id };
}

export function removeLayer(state, id) {
  const i = indexOfLayer(state, id);
  if (i < 0) return state;
  const layers = state.layers.filter((l) => l.id !== id);
  const selectedId = state.selectedId === id ? (layers[Math.min(i, layers.length - 1)]?.id ?? null) : state.selectedId;
  return { ...state, layers, selectedId };
}

export function updateLayer(state, id, patch) {
  let changed = false;
  const layers = state.layers.map((l) => {
    if (l.id !== id) return l;
    const p = typeof patch === 'function' ? patch(l) : patch;
    if (!p) return l;
    changed = true;
    return { ...l, ...p };
  });
  return changed ? { ...state, layers } : state;
}

export const selectLayer = (state, id) => (state.selectedId === id ? state : { ...state, selectedId: id });

/** Move a layer by `delta` positions (+1 = up one in the stack). */
export function moveLayer(state, id, delta) {
  const i = indexOfLayer(state, id);
  if (i < 0) return state;
  return reorderLayer(state, id, i + delta);
}

export function reorderLayer(state, id, toIndex) {
  const i = indexOfLayer(state, id);
  if (i < 0) return state;
  const to = Math.max(0, Math.min(state.layers.length - 1, toIndex));
  if (to === i) return state;
  const layers = state.layers.slice();
  const [item] = layers.splice(i, 1);
  layers.splice(to, 0, item);
  return { ...state, layers };
}

export function duplicateLayer(state, id, newId = makeId()) {
  const i = indexOfLayer(state, id);
  if (i < 0) return state;
  const src = state.layers[i];
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = newId;
  copy.name = nextName(state, `${src.name} copy`);
  copy.x += 24; copy.y += 24;
  if (copy.effects) copy.effects = copy.effects.map((e) => ({ ...e, id: makeId('fx') }));
  const layers = state.layers.slice();
  layers.splice(i + 1, 0, copy);
  return { ...state, layers, selectedId: newId };
}

/** Replace a layer and the one below it with one merged (already rasterised) layer. */
export function mergeDown(state, id, merged) {
  const i = indexOfLayer(state, id);
  if (i < 1) return state;
  const layers = state.layers.slice();
  layers.splice(i - 1, 2, merged);
  return { ...state, layers, selectedId: merged.id };
}

export const canMergeDown = (state, id) => indexOfLayer(state, id) > 0;

/** The layer a clipped layer clips to: the nearest non-clipped layer beneath it. */
export function clipBaseOf(layers, index) {
  for (let i = index - 1; i >= 0; i -= 1) if (!layers[i].clip) return layers[i];
  return null;
}

// ── effect stack ─────────────────────────────────────────────────────────
export function addEffect(state, layerId, slug, values = {}, id = makeId('fx')) {
  return updateLayer(state, layerId, (l) => ({ effects: [...(l.effects || []), { id, slug, values: { ...values }, enabled: true }] }));
}
export function updateEffect(state, layerId, effectId, patch) {
  return updateLayer(state, layerId, (l) => ({
    effects: (l.effects || []).map((e) => (e.id === effectId ? { ...e, ...patch, values: patch.values ? { ...e.values, ...patch.values } : e.values } : e)),
  }));
}
export function removeEffect(state, layerId, effectId) {
  return updateLayer(state, layerId, (l) => ({ effects: (l.effects || []).filter((e) => e.id !== effectId) }));
}
export function moveEffect(state, layerId, effectId, delta) {
  return updateLayer(state, layerId, (l) => {
    const fx = (l.effects || []).slice();
    const i = fx.findIndex((e) => e.id === effectId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= fx.length) return null;
    const [it] = fx.splice(i, 1);
    fx.splice(j, 0, it);
    return { effects: fx };
  });
}

// ── canvas-level operations ──────────────────────────────────────────────
const clampSize = (n) => Math.max(MIN_CANVAS, Math.min(MAX_CANVAS, Math.round(Number(n) || MIN_CANVAS)));

export function setCanvas(state, patch) {
  const canvas = { ...state.canvas, ...patch };
  if (patch.width !== undefined) canvas.width = clampSize(patch.width);
  if (patch.height !== undefined) canvas.height = clampSize(patch.height);
  return { ...state, canvas };
}

/** Change the canvas size. 'center' keeps layers' size and re-centres them; 'scale' fits them in proportionally. */
export function resizeCanvas(state, width, height, mode = 'center') {
  const W = clampSize(width); const H = clampSize(height);
  const { width: ow, height: oh } = state.canvas;
  const f = mode === 'scale' ? Math.min(W / ow, H / oh) : 1;
  const offX = (W - ow * f) / 2; const offY = (H - oh * f) / 2;
  const layers = state.layers.map((l) => ({
    ...l, x: l.x * f + offX, y: l.y * f + offY, w: l.w * f, h: l.h * f,
    ...(l.type === 'text' ? { fontSize: l.fontSize * f } : {}),
  }));
  return { ...state, canvas: { ...state.canvas, width: W, height: H }, layers };
}

/** Crop the canvas to a rectangle (canvas px); layers keep their pixels, only the window moves. */
export function cropCanvas(state, rect) {
  const x = Math.round(rect.x); const y = Math.round(rect.y);
  const w = clampSize(rect.w); const h = clampSize(rect.h);
  const layers = state.layers.map((l) => ({ ...l, x: l.x - x, y: l.y - y }));
  return { ...state, canvas: { ...state.canvas, width: w, height: h }, layers };
}

/** Rotate the whole picture by 90 degrees (dir 1 = clockwise, -1 = anticlockwise). */
export function rotateCanvas90(state, dir = 1) {
  const { width: W, height: H } = state.canvas;
  const layers = state.layers.map((l) => {
    const nx = dir > 0 ? H - l.y : l.y;
    const ny = dir > 0 ? l.x : W - l.x;
    return { ...l, x: nx, y: ny, rotation: normDeg((l.rotation || 0) + (dir > 0 ? 90 : -90)) };
  });
  return { ...state, canvas: { ...state.canvas, width: H, height: W }, layers };
}

/** Mirror the whole picture ('h' = left/right, 'v' = top/bottom). */
export function flipCanvas(state, axis = 'h') {
  const { width: W, height: H } = state.canvas;
  const layers = state.layers.map((l) => (axis === 'h'
    ? { ...l, x: W - l.x, rotation: normDeg(-(l.rotation || 0)), flipX: !l.flipX }
    : { ...l, y: H - l.y, rotation: normDeg(-(l.rotation || 0)), flipY: !l.flipY }));
  return { ...state, layers };
}

export function normDeg(d) {
  const r = ((d + 180) % 360 + 360) % 360 - 180;
  return r === -180 ? 180 : r;
}

// ── collage ──────────────────────────────────────────────────────────────
/**
 * Put image layers into collage cells. Each layer is covered-fit into its cell by
 * cropping the source (so nothing is stretched), then positioned and given the corner radius.
 * `cells` and `layerIds` are matched in order; extra layers are left alone.
 */
export function applyCollageToLayers(state, layerIds, cells, { radius = 0, polaroid = false } = {}) {
  let next = state;
  cells.forEach((cell, i) => {
    const id = layerIds[i];
    const l = id && findLayer(next, id);
    if (!l) return;
    const nat = l.nat || { w: cell.w, h: cell.h };
    const crop = coverCrop(nat.w, nat.h, cell.w, cell.h);
    next = updateLayer(next, id, {
      x: cell.x + cell.w / 2, y: cell.y + cell.h / 2, w: cell.w, h: cell.h, rotation: cell.rotation || 0, flipX: false, flipY: false,
      crop, radius: polaroid ? 0 : radius, visible: true,
      border: polaroid ? { enabled: true, color: '#ffffff', width: Math.max(6, Math.round(Math.min(cell.w, cell.h) * 0.06)) } : { ...l.border, enabled: false },
      shadow: polaroid ? { enabled: true, color: '#000000', blur: 18, offsetX: 4, offsetY: 8, opacity: 0.35 } : l.shadow,
    });
  });
  return next;
}

/** Remove the crop of a layer so it shows the whole picture again at its natural aspect. */
export function clearCrop(state, id) {
  return updateLayer(state, id, (l) => {
    if (!l.crop) return null;
    const nat = l.nat || { w: l.w, h: l.h };
    const f = Math.min(l.w / nat.w, l.h / nat.h) || 1;
    return { crop: null, w: nat.w * f, h: nat.h * f };
  });
}

/** All asset ids a state refers to (photos, paint, masks). */
export function referencedAssets(state) {
  const ids = new Set();
  state.layers.forEach((l) => {
    if (l.assetId) ids.add(l.assetId);
    if (l.mask?.assetId) ids.add(l.mask.assetId);
  });
  return ids;
}

/**
 * Patch for swapping a photo layer's pixels (object removal, upscale, background blur). The on-canvas
 * size (w, h, x, y) is left alone, so a picture that got N times more pixels does not get N times bigger;
 * only `nat` (the layer's natural pixel size) grows by the same ratio.
 */
export function replacePixelsPatch(layer, oldDims, newDims, assetId) {
  const fx = newDims.w / oldDims.w; const fy = newDims.h / oldDims.h;
  const nat = layer.nat || { w: oldDims.w, h: oldDims.h };
  return { assetId, nat: { w: Math.round(nat.w * fx), h: Math.round(nat.h * fy) } };
}
