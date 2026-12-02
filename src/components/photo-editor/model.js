/**
 * Layer model + pure reducers. State is plain JSON:
 *   { canvas:{width,height,background,transparent}, layers:[bottom..top], selectedId }
 * Raster data (photos, masks, paint) never lives in the state; layers refer to
 * it by `assetId`, which keeps history snapshots tiny and serialisable.
 */
import { coverCrop, hitLayer } from './geometry.js';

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
    selection: null, // { width, height, data: Uint8Array } in canvas space (see selection.js); treated as immutable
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
  parentId: null, // id of the group this layer lives in (null = top level)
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

/** A folder: draws its children (layers whose parentId is this id) as one unit. */
export function createGroupLayer(props = {}) {
  return baseLayer('group', { name: 'Group', collapsed: false, blend: 'pass', ...props });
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
  const gone = subtreeIds(state.layers, id);
  const layers = state.layers.filter((l) => !gone.has(l.id));
  const selectedId = gone.has(state.selectedId) ? (layers[Math.min(i, layers.length - 1)]?.id ?? null) : state.selectedId;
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

/** Move a layer by `delta` positions among its siblings (+1 = up one in the stack). */
export function moveLayer(state, id, delta) {
  const i = indexOfLayer(state, id);
  if (i < 0) return state;
  const parent = state.layers[i].parentId || null;
  const sibs = [];
  state.layers.forEach((l, k) => { if ((l.parentId || null) === parent) sibs.push(k); });
  const pos = sibs.indexOf(i);
  const to = Math.max(0, Math.min(sibs.length - 1, pos + delta));
  if (to === pos) return state;
  return reorderLayer(state, id, sibs[to]);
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
  if (src.type !== 'group') { copy.x += 24; copy.y += 24; }
  if (copy.effects) copy.effects = copy.effects.map((e) => ({ ...e, id: makeId('fx') }));
  const extra = [];
  if (src.type === 'group') {
    // deep copy of the subtree: children are re-parented to the new group
    const walk = (oldParent, newParent) => {
      state.layers.filter((l) => l.parentId === oldParent).forEach((c) => {
        const cc = JSON.parse(JSON.stringify(c));
        cc.id = makeId(); cc.parentId = newParent;
        if (cc.effects) cc.effects = cc.effects.map((e) => ({ ...e, id: makeId('fx') }));
        extra.push(cc);
        if (c.type === 'group') walk(c.id, cc.id);
      });
    };
    walk(src.id, newId);
  }
  const layers = state.layers.slice();
  layers.splice(i + 1, 0, copy, ...extra);
  return { ...state, layers, selectedId: newId };
}

/** Array index of the sibling just below `index` (same parent), or -1. */
export function siblingBelowIndex(layers, index) {
  const parent = layers[index]?.parentId || null;
  for (let k = index - 1; k >= 0; k -= 1) if ((layers[k].parentId || null) === parent) return k;
  return -1;
}

/** Is `belowId` still the sibling directly under `topId`? (A merge must not run if a layer slipped in between them.) */
export function stillAdjacent(state, topId, belowId) {
  const i = indexOfLayer(state, topId);
  const bi = i < 0 ? -1 : siblingBelowIndex(state.layers, i);
  return bi >= 0 && state.layers[bi].id === belowId;
}

/** Replace a layer and the sibling below it with one merged (already rasterised) layer. */
export function mergeDown(state, id, merged) {
  const i = indexOfLayer(state, id);
  const bi = i < 0 ? -1 : siblingBelowIndex(state.layers, i);
  if (bi < 0) return state;
  const layers = state.layers.filter((_, k) => k !== i && k !== bi);
  layers.splice(bi, 0, { ...merged, parentId: state.layers[i].parentId || null });
  return { ...state, layers, selectedId: merged.id };
}

export const canMergeDown = (state, id) => { const i = indexOfLayer(state, id); return i >= 0 && siblingBelowIndex(state.layers, i) >= 0 && state.layers[i].type !== 'group' && state.layers[siblingBelowIndex(state.layers, i)].type !== 'group'; };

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
  const resized = canvas.width !== state.canvas.width || canvas.height !== state.canvas.height;
  return { ...state, canvas, ...(resized ? { selection: null } : {}) };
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
  return { ...state, canvas: { ...state.canvas, width: W, height: H }, layers, selection: null };
}

/** Crop the canvas to a rectangle (canvas px); layers keep their pixels, only the window moves. */
export function cropCanvas(state, rect) {
  const x = Math.round(rect.x); const y = Math.round(rect.y);
  const w = clampSize(rect.w); const h = clampSize(rect.h);
  const layers = state.layers.map((l) => ({ ...l, x: l.x - x, y: l.y - y }));
  return { ...state, canvas: { ...state.canvas, width: w, height: h }, layers, selection: null };
}

/** Rotate the whole picture by 90 degrees (dir 1 = clockwise, -1 = anticlockwise). */
export function rotateCanvas90(state, dir = 1) {
  const { width: W, height: H } = state.canvas;
  const layers = state.layers.map((l) => {
    const nx = dir > 0 ? H - l.y : l.y;
    const ny = dir > 0 ? l.x : W - l.x;
    return { ...l, x: nx, y: ny, rotation: normDeg((l.rotation || 0) + (dir > 0 ? 90 : -90)) };
  });
  return { ...state, canvas: { ...state.canvas, width: H, height: W }, layers, selection: null };
}

/** Mirror the whole picture ('h' = left/right, 'v' = top/bottom). */
export function flipCanvas(state, axis = 'h') {
  const { width: W, height: H } = state.canvas;
  const layers = state.layers.map((l) => (axis === 'h'
    ? { ...l, x: W - l.x, rotation: normDeg(-(l.rotation || 0)), flipX: !l.flipX }
    : { ...l, y: H - l.y, rotation: normDeg(-(l.rotation || 0)), flipY: !l.flipY }));
  return { ...state, layers, selection: null };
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

// ── selection ────────────────────────────────────────────────────────────
/** Replace (or clear with null) the active selection. */
export function setSelection(state, mask) {
  return state.selection === (mask || null) ? state : { ...state, selection: mask || null };
}

// ── groups ───────────────────────────────────────────────────────────────
export const isGroup = (l) => !!l && l.type === 'group';

/** Ids of `id` and everything nested under it. */
export function subtreeIds(layers, id) {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    layers.forEach((l) => { if (l.parentId && out.has(l.parentId) && !out.has(l.id)) { out.add(l.id); grew = true; } });
  }
  return out;
}

export const childrenOf = (layers, parentId) => layers.filter((l) => (l.parentId || null) === (parentId || null));

/** Ids of the group chain above a layer (nearest first). */
export function ancestorIds(layers, id) {
  const by = new Map(layers.map((l) => [l.id, l]));
  const out = []; let cur = by.get(id);
  while (cur && cur.parentId && by.has(cur.parentId) && !out.includes(cur.parentId)) { out.push(cur.parentId); cur = by.get(cur.parentId); }
  return out;
}

/** Nesting depth (0 = top level). */
export const depthOf = (layers, id) => ancestorIds(layers, id).length;

const chain = (layers, l) => [l, ...ancestorIds(layers, l.id).map((a) => layers.find((x) => x.id === a))].filter(Boolean);
/** Visible only if the layer and every group above it are visible. */
export const effectivelyVisible = (layers, l) => chain(layers, l).every((x) => x.visible);
/** Locked if the layer or any group above it is locked. */
export const effectivelyLocked = (layers, l) => chain(layers, l).some((x) => x.locked);

/**
 * Wrap layers in a new group. The group takes the place (z-order) of the topmost wrapped layer and
 * lives in that layer's parent. Ids that are already inside another selected layer's group are
 * skipped (the whole group moves). Returns `state` unchanged when nothing can be grouped.
 */
export function groupLayers(state, ids, groupId = makeId('g'), name) {
  const set = new Set(ids.filter((id) => indexOfLayer(state, id) >= 0));
  // drop ids whose ancestor is also being grouped (they travel with the ancestor)
  const top = [...set].filter((id) => !ancestorIds(state.layers, id).some((a) => set.has(a)));
  if (!top.length) return state;
  const topmost = top.reduce((a, b) => (indexOfLayer(state, a) > indexOfLayer(state, b) ? a : b));
  const parentId = findLayer(state, topmost).parentId || null;
  const moved = state.layers.filter((l) => top.includes(l.id));
  const slot = state.layers.slice(0, indexOfLayer(state, topmost)).filter((l) => !top.includes(l.id)).length;
  const rest = state.layers.filter((l) => !top.includes(l.id));
  const group = createGroupLayer({ id: groupId, name: name || nextName(state, 'Group'), parentId });
  const layers = rest.slice(0, slot).concat(moved.map((l) => ({ ...l, parentId: groupId })), [group], rest.slice(slot));
  return { ...state, layers, selectedId: groupId };
}

/** Dissolve a group: its children move up one level, into the group's z-order slot. */
export function ungroupLayer(state, id) {
  const g = findLayer(state, id);
  if (!isGroup(g)) return state;
  const kids = state.layers.filter((l) => l.parentId === id);
  const idx = indexOfLayer(state, id);
  const before = state.layers.slice(0, idx).filter((l) => l.parentId !== id && l.id !== id).length;
  const rest = state.layers.filter((l) => l.parentId !== id && l.id !== id);
  const layers = rest.slice(0, before).concat(kids.map((l) => ({ ...l, parentId: g.parentId || null })), rest.slice(before));
  const selectedId = state.selectedId === id ? (kids[kids.length - 1]?.id ?? null) : state.selectedId;
  return { ...state, layers, selectedId };
}

/** True when `id` may become a child of `targetGroupId` (no cycles, target is a group). */
export function canNest(state, id, targetGroupId) {
  if (!targetGroupId) return indexOfLayer(state, id) >= 0;
  const t = findLayer(state, targetGroupId);
  if (!isGroup(t) || indexOfLayer(state, id) < 0) return false;
  return !subtreeIds(state.layers, id).has(targetGroupId);
}

/**
 * Move a layer next to / into another one (drag and drop in the layers panel).
 * where: 'above' | 'below' (sibling of target) | 'into' (top child of target group).
 */
export function placeLayer(state, id, targetId, where = 'above') {
  if (id === targetId) return state;
  const l = findLayer(state, id); const t = findLayer(state, targetId);
  if (!l || !t) return state;
  const parentId = where === 'into' ? t.id : (t.parentId || null);
  if (!canNest(state, id, parentId)) return state;
  const rest = state.layers.filter((x) => x.id !== id);
  let at;
  if (where === 'into') {
    const kidIdx = rest.map((x, k) => (x.parentId === t.id ? k : -1)).filter((k) => k >= 0);
    at = (kidIdx.length ? Math.max(...kidIdx) : rest.findIndex((x) => x.id === t.id)) + 1;
  } else {
    const ti = rest.findIndex((x) => x.id === t.id);
    at = where === 'above' ? ti + 1 : ti;
  }
  const layers = rest.slice(); layers.splice(at, 0, { ...l, parentId });
  return { ...state, layers, selectedId: id };
}

/** Translate every layer inside a group (any depth) by (dx, dy). */
export function moveGroup(state, id, dx, dy) {
  const ids = subtreeIds(state.layers, id);
  return { ...state, layers: state.layers.map((l) => (ids.has(l.id) && l.type !== 'group' ? { ...l, x: l.x + dx, y: l.y + dy } : l)) };
}

/** Rows for the layers panel, top of the stack first: [{ layer, depth }]. Collapsed groups hide their subtree. */
export function layerRows(state) {
  const rows = [];
  const walk = (parentId, depth) => {
    const kids = childrenOf(state.layers, parentId);
    for (let i = kids.length - 1; i >= 0; i -= 1) {
      const l = kids[i];
      rows.push({ layer: l, depth });
      if (isGroup(l) && !l.collapsed) walk(l.id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

/** Union bounds of a group's visible leaf layers, or null if empty (needs a layerBounds fn). */
export function groupBounds(state, id, boundsOf) {
  const ids = subtreeIds(state.layers, id);
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  state.layers.forEach((l) => {
    if (!ids.has(l.id) || l.type === 'group') return;
    const b = boundsOf(l);
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  });
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Leaf layers in drawing order (bottom to top), following the group tree. */
export function flattenOrder(layers) {
  const out = [];
  const walk = (parentId) => childrenOf(layers, parentId).forEach((l) => { if (l.type === 'group') walk(l.id); else out.push(l); });
  walk(null);
  return out;
}

/** Top-most visible, unlocked leaf layer under a canvas point (groups hide/lock their children). */
export function pickLeaf(layers, px, py) {
  const order = flattenOrder(layers);
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const l = order[i];
    if (effectivelyVisible(layers, l) && !effectivelyLocked(layers, l) && hitLayer(l, px, py)) return l;
  }
  return null;
}
