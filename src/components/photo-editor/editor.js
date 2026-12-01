/**
 * The editor controller: owns the document state, undo history, raster assets and the effect runner,
 * and exposes every operation the UI needs. No DOM beyond canvases.
 */
import * as M from './model.js';
import { createHistory } from './history.js';
import { createAssetStore, decodeImageBlob, newCanvas, cloneCanvas, assetToPayload, dataUrlToBlob } from './assets.js';
import { createEffectsRunner, effectsKey, effectDefaults } from './effectsRunner.js';
import { renderScene, measureText } from './compositor.js';
import { layoutText } from './textLayout.js';
import { serializeProject, parseProject } from './project.js';
import { computeCells, getTemplate } from './collage.js';
import { rasterSizeFor, MASK_CAP, PAINT_CAP } from './masks.js';
import { layerBounds, anchorPosition, canvasToRasterPx } from './geometry.js';
import { RasterStroke } from './brush.js';
import { encodeCanvas } from '../../lib/freeImageEdit/exportImage.js';
import { loadBlob } from '../../lib/freeImageEdit/canvasOps.js';
import { saveAutosave } from './persist.js';

const TEXT_KEYS = ['text', 'font', 'fontSize', 'bold', 'italic', 'align', 'outlineWidth', 'curve', 'lineHeight'];

export function createEditor({ title = 'Photo', autosave = true } = {}) {
  const assets = createAssetStore();
  const history = createHistory(M.createState(1080, 1080), { limit: 100 });
  const listeners = { state: [], render: [], busy: [], toast: [] };
  const emit = (t, p) => listeners[t].forEach((fn) => fn(p));
  const payloadCache = new Map();
  let baseline = null;
  let live = null; // { layerId, kind: 'mask'|'paint', canvas }
  let autosaveTimer = null;
  let firstImageSize = null;
  let disposed = false;

  const runner = createEffectsRunner({
    assets,
    onUpdate: () => { if (reconcile()) emit('state', { silent: true }); emit('render'); },
    onBusy: (b) => emit('busy', b),
    onError: (id, msg) => { emit('toast', { kind: 'error', message: `Effect failed: ${msg}` }); emit('state', { silent: true }); emit('render'); },
    onProgress: (id, p) => emit('busy', { progress: p }),
  });

  // ── environment for the compositor ─────────────────────────────────────
  const sourceFor = (layer, strict) => {
    if (live && live.layerId === layer.id && live.kind === 'paint') return live.canvas;
    const a = assets.get(layer.assetId);
    if (!a) return null;
    if (effectsKey(layer)) {
      const c = strict ? runner.getStrict(layer) : runner.get(layer);
      if (c) return c;
    }
    return assets.proxy(layer.assetId);
  };
  const maskFor = (layer) => {
    if (live && live.layerId === layer.id && live.kind === 'mask') return live.canvas;
    return layer.mask ? assets.get(layer.mask.assetId)?.source || null : null;
  };
  const env = { getSource: (l) => sourceFor(l, false), getMask: maskFor, measure: measureText };
  const baselineEnv = { getSource: (l) => sourceFor(l, true), getMask: maskFor, measure: measureText };

  // ── core state plumbing ────────────────────────────────────────────────
  function reconcile() {
    let s = history.present; let changed = false;
    s.layers.forEach((l) => {
      if (l.type !== 'image' || !l.assetId) return;
      const a = assets.get(l.assetId);
      if (!a) return;
      let nat;
      if (!effectsKey(l)) nat = { w: a.width, h: a.height };
      else {
        const c = runner.getStrict(l);
        if (!c) return;
        const r = runner.ratio(l);
        nat = { w: Math.round(c.width / r), h: Math.round(c.height / r) };
      }
      if (Math.abs(nat.w - l.nat.w) > 1 || Math.abs(nat.h - l.nat.h) > 1) {
        s = M.updateLayer(s, l.id, { nat, w: l.w * (nat.w / l.nat.w), h: l.h * (nat.h / l.nat.h) });
        changed = true;
      }
    });
    if (changed) history.replace(s);
    return changed;
  }

  function afterChange(opts = {}) {
    const s = history.present;
    s.layers.forEach((l) => runner.request(l));
    reconcile();
    const keep = new Set();
    history.all().forEach((st) => M.referencedAssets(st).forEach((id) => keep.add(id)));
    if (baseline) M.referencedAssets(baseline).forEach((id) => keep.add(id));
    assets.gc(keep);
    runner.dropSources(keep);
    [...payloadCache.keys()].forEach((k) => { if (!keep.has(k)) payloadCache.delete(k); });
    emit('state', opts);
    emit('render');
    scheduleAutosave();
  }

  function commit(next, { key = null } = {}) {
    if (next === history.present) return;
    history.commit(next, { key });
    afterChange();
  }

  function scheduleAutosave() {
    if (!autosave || disposed) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(async () => {
      if (!history.present.layers.length) return;
      try { await saveAutosave(await exportProjectString()); } catch { /* ignore */ }
    }, 2500);
  }

  const api = {
    assets, runner, env,
    get state() { return history.present; },
    get canUndo() { return history.canUndo; },
    get canRedo() { return history.canRedo; },
    get baseline() { return baseline; },
    get title() { return title; },
    get firstImageSize() { return firstImageSize; },
    on(type, fn) { listeners[type].push(fn); return () => { listeners[type] = listeners[type].filter((f) => f !== fn); }; },
    toast(message, kind = 'info') { emit('toast', { kind, message }); },
    requestRender() { emit('render'); },
    commit,
    dispose() { disposed = true; clearTimeout(autosaveTimer); runner.dispose(); },

    // selection & history
    selectLayer(id) { const n = M.selectLayer(history.present, id); if (n !== history.present) { history.replace(n); emit('state', { silent: true }); emit('render'); } },
    undo() { if (history.canUndo) { history.undo(); live = null; afterChange(); } },
    redo() { if (history.canRedo) { history.redo(); live = null; afterChange(); } },
    setBaseline() { baseline = history.present; },

    // ── layers ───────────────────────────────────────────────────────────
    updateLayer(id, patch, opts = {}) {
      const s = history.present;
      const cur = M.findLayer(s, id);
      if (!cur) return;
      let p = typeof patch === 'function' ? patch(cur) : patch;
      if (!p) return;
      if (cur.type === 'text' && TEXT_KEYS.some((k) => k in p)) {
        const merged = { ...cur, ...p };
        const lay = layoutText(merged, measureText);
        p = { ...p, w: lay.width, h: lay.height };
      }
      commit(M.updateLayer(s, id, p), opts);
    },
    nested(id, field, patch, opts = {}) { api.updateLayer(id, (l) => ({ [field]: { ...l[field], ...patch } }), opts); },
    removeLayer(id) { commit(M.removeLayer(history.present, id)); runner.drop(id); },
    duplicateLayer(id) { commit(M.duplicateLayer(history.present, id)); },
    moveLayer(id, delta) { commit(M.moveLayer(history.present, id, delta)); },
    reorderLayer(id, to) { commit(M.reorderLayer(history.present, id, to)); },
    renameLayer(id, name) { api.updateLayer(id, { name: name || 'Layer' }); },

    /** Add a photo. The first photo in an empty project sets the canvas size to its pixels. */
    async addImageBlob(blob, { name, kind = 'photo', logo = false } = {}) {
      const a = await decodeImageBlob(blob);
      const assetId = assets.put(a);
      let s = history.present;
      const first = s.layers.length === 0 && !logo;
      if (first) {
        s = M.setCanvas(s, { width: a.width, height: a.height });
        firstImageSize = { width: s.canvas.width, height: s.canvas.height };
      }
      const { width: W, height: H } = s.canvas;
      let w = a.width; let h = a.height;
      if (logo) { const f = Math.min(1, (W * 0.22) / a.width); w *= f; h *= f; } else { const f = Math.min(W / a.width, H / a.height); w *= f; h *= f; }
      const layer = M.createImageLayer({ name: name || 'Image', assetId, kind, nat: { w: a.width, h: a.height }, x: W / 2, y: H / 2, w, h });
      if (logo) { Object.assign(layer, anchorPosition(layer, 'bottom-right', W, H, Math.round(W * 0.03))); layer.opacity = 0.9; }
      s = M.addLayer(s, { ...layer, name: M.nextName(s, layer.name) });
      commit(s);
      if (first) baseline = history.present;
      return layer.id;
    },
    async addImageFile(file, opts) { return api.addImageBlob(file, { name: (file.name || 'Image').replace(/\.[a-z0-9]+$/i, ''), ...opts }); },
    async addImageUrl(url, opts) { return api.addImageBlob(await loadBlob(url), opts); },

    addText(props = {}) {
      const s = history.present;
      const fs = Math.round(Math.min(s.canvas.width, s.canvas.height) * 0.09);
      const layer = M.createTextLayer({ fontSize: fs, x: s.canvas.width / 2, y: s.canvas.height / 2, ...props });
      const lay = layoutText(layer, measureText);
      layer.w = lay.width; layer.h = lay.height;
      commit(M.addLayer(s, { ...layer, name: M.nextName(s, 'Text') }));
      return layer.id;
    },

    /** `box` = { x, y, w, h } and optional p1/p2 for lines (fractions of the box). */
    addShape(shape, box, extra = {}) {
      const s = history.present;
      const { width: W, height: H } = s.canvas;
      const b = box || { x: W / 2, y: H / 2, w: Math.round(W * 0.3), h: Math.round(H * 0.2) };
      const layer = M.createShapeLayer({ shape, x: b.x, y: b.y, w: Math.max(2, b.w), h: Math.max(2, b.h), ...extra });
      commit(M.addLayer(s, layer));
      return layer.id;
    },

    addGradient(spec = {}) {
      const s = history.present;
      const base = M.createGradientLayer({ x: s.canvas.width / 2, y: s.canvas.height / 2, w: s.canvas.width, h: s.canvas.height });
      const layer = { ...base, gradient: { ...base.gradient, ...spec } };
      commit(M.addLayer(s, layer));
      return layer.id;
    },

    /** Empty transparent layer for the brush. */
    addPaintLayer() {
      const s = history.present;
      const { width: W, height: H } = s.canvas;
      const r = rasterSizeFor(W, H, PAINT_CAP);
      const assetId = assets.put({ kind: 'raster', source: newCanvas(r.width, r.height), width: r.width, height: r.height });
      const layer = M.createImageLayer({ name: M.nextName(s, 'Paint'), kind: 'paint', assetId, nat: { w: r.width, h: r.height }, x: W / 2, y: H / 2, w: W, h: H });
      commit(M.addLayer(s, layer));
      return layer.id;
    },

    // ── effects ──────────────────────────────────────────────────────────
    addEffect(layerId, slug, values = {}) { commit(M.addEffect(history.present, layerId, slug, { ...effectDefaults(slug), ...values })); },

    /** The layer's original photo (before effects, masks and transform) as a Blob. */
    async getSourceBlob(layerId) {
      const l = M.findLayer(history.present, layerId);
      const a = l && l.type === 'image' ? assets.get(l.assetId) : null;
      if (!a) return null;
      if (a.blob) return a.blob;
      const c = newCanvas(a.width, a.height); c.getContext('2d').drawImage(a.source, 0, 0);
      return new Promise((res) => c.toBlob(res, 'image/png'));
    },
    sourceSize(layerId) { const l = M.findLayer(history.present, layerId); const a = l && assets.get(l.assetId); return a ? { width: a.width, height: a.height } : null; },
    /** Swap a layer's pixels for a new picture (one undo step; the old asset stays in history). */
    async replaceLayerPixels(layerId, blob) {
      const a = await decodeImageBlob(blob);
      const l = M.findLayer(history.present, layerId);
      const old = l && assets.get(l.assetId);
      if (!old) throw new Error('The layer is gone.');
      const assetId = assets.put(a);
      commit(M.updateLayer(history.present, layerId, M.replacePixelsPatch(l, { w: old.width, h: old.height }, { w: a.width, h: a.height }, assetId)));
    },
    updateEffect(layerId, effectId, values, final = true) {
      commit(M.updateEffect(history.present, layerId, effectId, { values }), { key: `fx:${effectId}` });
      if (final) runner.request(M.findLayer(history.present, layerId), { immediate: true });
    },
    setEffectEnabled(layerId, effectId, enabled) { commit(M.updateEffect(history.present, layerId, effectId, { enabled })); },
    removeEffect(layerId, effectId) { commit(M.removeEffect(history.present, layerId, effectId)); },
    moveEffect(layerId, effectId, delta) { commit(M.moveEffect(history.present, layerId, effectId, delta)); },
    effectState(layer) { return { pending: runner.isPending(layer), error: runner.error(layer) }; },

    // ── masks & raster editing ───────────────────────────────────────────
    hasMask: (layer) => !!(layer.mask && assets.has(layer.mask.assetId)),
    addMask(layerId, { hidden = false } = {}) {
      const l = M.findLayer(history.present, layerId); if (!l) return;
      const r = rasterSizeFor(l.w, l.h, MASK_CAP);
      const c = newCanvas(r.width, r.height);
      if (!hidden) { const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
      const assetId = assets.put({ kind: 'raster', source: c, width: c.width, height: c.height });
      commit(M.updateLayer(history.present, layerId, { mask: { assetId, invert: false, enabled: true } }));
    },
    removeMask(layerId) { commit(M.updateLayer(history.present, layerId, { mask: null })); },
    setMaskEnabled(layerId, enabled) { api.nested(layerId, 'mask', { enabled }); },
    /** Invert = bake the inverted alpha into a new mask raster (so it stays undoable). */
    invertMask(layerId) {
      const l = M.findLayer(history.present, layerId);
      const src = l?.mask && assets.get(l.mask.assetId);
      if (!src) return;
      const c = newCanvas(src.width, src.height);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-out'; g.drawImage(src.source, 0, 0);
      const assetId = assets.put({ kind: 'raster', source: c, width: c.width, height: c.height });
      commit(M.updateLayer(history.present, layerId, { mask: { ...l.mask, assetId } }));
    },
    /** Start a brush/mask stroke. target 'paint' needs a paint layer; 'mask' works on any layer. */
    beginStroke(layerId, target, opts) {
      const l = M.findLayer(history.present, layerId);
      if (!l) return null;
      let base; let rw; let rh;
      if (target === 'paint') {
        const a = assets.get(l.assetId); base = a.source; rw = a.width; rh = a.height;
      } else if (l.mask && assets.has(l.mask.assetId)) {
        const a = assets.get(l.mask.assetId); base = a.source; rw = a.width; rh = a.height;
      } else {
        const r = rasterSizeFor(l.w, l.h, MASK_CAP);
        base = newCanvas(r.width, r.height);
        const g = base.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, base.width, base.height);
        rw = r.width; rh = r.height;
      }
      const toRaster = (pt) => canvasToRasterPx(l, pt.x, pt.y, rw, rh);
      const rasterSize = opts.size * (rw / l.w);
      const stroke = new RasterStroke(base, { ...opts, size: Math.max(1, rasterSize), color: target === 'mask' ? '#ffffff' : opts.color, erase: opts.erase });
      live = { layerId, kind: target, canvas: stroke.work };
      return {
        down(pt) { stroke.begin(toRaster(pt)); emit('render'); },
        move(pt) { stroke.move(toRaster(pt)); emit('render'); },
        up() {
          live = null;
          const assetId = assets.put({ kind: 'raster', source: stroke.work, width: stroke.work.width, height: stroke.work.height });
          const cur = history.present;
          commit(M.updateLayer(cur, layerId, target === 'paint' ? { assetId } : { mask: { assetId, invert: false, enabled: true } }));
        },
        cancel() { live = null; emit('render'); },
      };
    },

    // ── canvas ───────────────────────────────────────────────────────────
    setCanvas(patch, opts) { commit(M.setCanvas(history.present, patch), opts); },
    resizeCanvas(w, h, mode) { commit(M.resizeCanvas(history.present, w, h, mode)); },
    cropCanvas(rect) { commit(M.cropCanvas(history.present, rect)); },
    rotateCanvas(dir) { commit(M.rotateCanvas90(history.present, dir)); },
    flipCanvas(axis) { commit(M.flipCanvas(history.present, axis)); },

    // ── collage ──────────────────────────────────────────────────────────
    collageLayers() { return history.present.layers.filter((l) => l.type === 'image' && l.kind !== 'paint' && l.visible); },
    applyCollage({ templateId, gutter = 16, margin = 16, radius = 0, background, size }) {
      let s = history.present;
      if (size && size.w && size.h) s = M.setCanvas(s, { width: size.w, height: size.h });
      if (background) s = M.setCanvas(s, { background, transparent: false });
      const tpl = getTemplate(templateId);
      const cells = computeCells(templateId, s.canvas.width, s.canvas.height, { gutter, margin });
      const ids = s.layers.filter((l) => l.type === 'image' && l.kind !== 'paint' && l.visible).map((l) => l.id);
      s = M.applyCollageToLayers(s, ids, cells, { radius, polaroid: !!tpl.polaroid });
      commit(s, { key: 'collage' });
      return { cells: cells.length, images: ids.length };
    },

    // ── merge ────────────────────────────────────────────────────────────
    async mergeDown(id) {
      const s = history.present;
      const i = M.indexOfLayer(s, id);
      if (i < 1) return false;
      const top = s.layers[i]; const below = s.layers[i - 1];
      const bt = layerBounds(top); const bb = layerBounds(below);
      const x0 = Math.max(0, Math.min(bt.x, bb.x)); const y0 = Math.max(0, Math.min(bt.y, bb.y));
      const x1 = Math.min(s.canvas.width, Math.max(bt.x + bt.w, bb.x + bb.w)); const y1 = Math.min(s.canvas.height, Math.max(bt.y + bt.h, bb.y + bb.h));
      const rw = Math.max(1, x1 - x0); const rh = Math.max(1, y1 - y0);
      const r = rasterSizeFor(rw, rh, 4096);
      const sc = r.width / rw;
      const full = new Map();
      for (const l of [below, top]) if (l.type === 'image') full.set(l.id, await runner.renderFull(l));
      const tmpState = {
        canvas: { width: rw, height: rh, background: '#000', transparent: true },
        layers: [{ ...below, clip: false, x: below.x - x0, y: below.y - y0 }, { ...top, x: top.x - x0, y: top.y - y0 }],
      };
      const out = newCanvas(r.width, r.height);
      renderScene(out, tmpState, { getSource: (l) => full.get(l.id) || null, getMask: maskFor, measure: measureText }, { scale: sc });
      const assetId = assets.put({ kind: 'raster', source: out, width: out.width, height: out.height });
      const merged = M.createImageLayer({ name: below.name, kind: 'merged', assetId, nat: { w: out.width, h: out.height }, x: x0 + rw / 2, y: y0 + rh / 2, w: rw, h: rh });
      commit(M.mergeDown(s, id, merged));
      return true;
    },

    // ── rendering ────────────────────────────────────────────────────────
    render(canvas, scale, state = history.present, useBaseline = false) {
      return renderScene(canvas, state, useBaseline ? baselineEnv : env, { scale });
    },

    /** Full-resolution render of the document for export. */
    async renderExport({ scale = 1 } = {}) {
      const s = history.present;
      const full = new Map();
      for (const l of s.layers) {
        if (l.type !== 'image' || !l.visible) continue;
        full.set(l.id, await runner.renderFull(l));
      }
      const c = document.createElement('canvas');
      renderScene(c, s, { getSource: (l) => full.get(l.id) || null, getMask: (l) => (l.mask ? assets.get(l.mask.assetId)?.source || null : null), measure: measureText }, { scale });
      return c;
    },

    async exportImage({ format = 'PNG', quality = 90, scale = 1 } = {}) {
      const canvas = await api.renderExport({ scale });
      const transparent = history.present.canvas.transparent;
      const enc = await encodeCanvas(canvas, { format, quality, background: 'White' });
      return { blob: enc.blob, type: enc.type, width: canvas.width, height: canvas.height, note: enc.note || (transparent && format === 'JPEG' ? 'JPEG has no transparency; the background was filled white.' : '') };
    },

    // ── project files ────────────────────────────────────────────────────
    async exportProjectObject() {
      const s = history.present;
      const payloads = {};
      for (const id of M.referencedAssets(s)) {
        if (!payloadCache.has(id)) { const a = assets.get(id); if (a) payloadCache.set(id, await assetToPayload(a)); }
        if (payloadCache.has(id)) payloads[id] = payloadCache.get(id);
      }
      return serializeProject(s, payloads, { title });
    },
    async loadProject(input) {
      const { state, assets: pa } = parseProject(input);
      const ids = Object.keys(pa);
      for (const id of ids) {
        const blob = await dataUrlToBlob(pa[id].dataUrl);
        const a = await decodeImageBlob(blob);
        if (pa[id].kind === 'raster') {
          const c = newCanvas(a.width, a.height); c.getContext('2d').drawImage(a.source, 0, 0); a.source.close?.();
          assets.put({ kind: 'raster', source: c, width: c.width, height: c.height }, id);
        } else assets.put(a, id);
        payloadCache.set(id, pa[id]);
      }
      live = null;
      history.clear(state);
      baseline = state;
      firstImageSize = { width: state.canvas.width, height: state.canvas.height };
      state.layers.forEach((l) => runner.drop(l.id));
      afterChange();
    },
    isEmpty() { return history.present.layers.length === 0; },
    cloneCanvas,
  };

  async function exportProjectString() { return JSON.stringify(await api.exportProjectObject()); }
  api.exportProjectString = exportProjectString;
  return api;
}
