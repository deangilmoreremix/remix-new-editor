/**
 * The editor controller: owns the document state, undo history, raster assets and the effect runner,
 * and exposes every operation the UI needs. No DOM beyond canvases.
 */
import * as M from './model.js';
import { createHistory } from './history.js';
import { createAssetStore, decodeImageBlob, newCanvas, cloneCanvas, assetToPayload, dataUrlToBlob, sourceHasAlpha } from './assets.js';
import { createEffectsRunner, effectsKey, effectDefaults } from './effectsRunner.js';
import { renderScene, measureText } from './compositor.js';
import { layoutText } from './textLayout.js';
import { serializeProject, parseProject } from './project.js';
import { computeCells, getTemplate } from './collage.js';
import { rasterSizeFor, MASK_CAP, PAINT_CAP } from './masks.js';
import { layerBounds, anchorPosition, canvasToRasterPx, shadowExtent } from './geometry.js';
import { RasterStroke } from './brush.js';
import { encodeCanvas } from '../../lib/freeImageEdit/exportImage.js';
import { loadBlob } from '../../lib/freeImageEdit/canvasOps.js';
import { saveAutosave } from './persist.js';
import { RetouchStroke } from './retouchStroke.js';
import { retouchBlockedReason } from './retouch.js';
import { lerpPixel } from './retouchBrushes.js';
import { makeRasterMapper } from './rasterMap.js';
import { maskSizeFor, rectMask, combineMasks, invertMask, featherMask, growMask, shrinkMask, maskIsEmpty, floodSelect, sampleMask, maskBox } from './selection.js';
import { hexToRgb } from './blend.js';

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
  let explicitCanvas = false; // the user chose a canvas size; a first photo then fits into it instead of resizing it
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

  function makePaintLayer(s) {
    const { width: W, height: H } = s.canvas;
    const r = rasterSizeFor(W, H, PAINT_CAP);
    const assetId = assets.put({ kind: 'raster', source: newCanvas(r.width, r.height), width: r.width, height: r.height });
    const layer = M.createImageLayer({ name: M.nextName(s, 'Paint'), kind: 'paint', assetId, nat: { w: r.width, h: r.height }, x: W / 2, y: H / 2, w: W, h: H });
    return { state: M.addLayer(s, layer), layer };
  }

  /** Copy a layer's raster, let `fn(imageData, mapper)` edit it, and store the result as a new asset (or null). */
  function rewriteRaster(layer, fn) {
    const a = assets.get(layer.assetId);
    if (!a) return null;
    const c = newCanvas(a.width, a.height);
    const g = c.getContext('2d');
    g.drawImage(a.source, 0, 0);
    const img = g.getImageData(0, 0, c.width, c.height);
    if (fn(img, makeRasterMapper(layer, c.width, c.height)) === false) return null;
    g.putImageData(img, 0, 0);
    return assets.put({ kind: a.kind === 'image' ? 'image' : 'raster', source: c, width: c.width, height: c.height, mime: 'image/png' });
  }

  const selWeight = (sel, cw, x, y) => (sel ? sampleMask(sel, x * (sel.width / cw), y * (sel.width / cw)) : 1);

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
      if (first && !explicitCanvas) {
        // a picture with see-through pixels keeps them: start a transparent document instead of an opaque white one
        const alpha = blob.type !== 'image/jpeg' && sourceHasAlpha(a.source);
        s = M.setCanvas(s, { width: a.width, height: a.height, ...(alpha ? { transparent: true } : {}) });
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
      const { state, layer } = makePaintLayer(history.present);
      commit(state);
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


    // ── selection ────────────────────────────────────────────────────────
    get selection() { return history.present.selection; },
    /** Size/scale of selection masks for the current canvas. */
    selectionSpace() { return maskSizeFor(history.present.canvas.width, history.present.canvas.height); },
    /** Selection weight 0..1 at a canvas point (1 everywhere when nothing is selected). */
    selectionWeight(x, y) { return selWeight(history.present.selection, history.present.canvas.width, x, y); },
    setSelection(mask) { commit(M.setSelection(history.present, mask && !maskIsEmpty(mask) ? mask : null)); },
    /** Combine a new shape (selection space) with the current selection. mode: replace | add | subtract | intersect */
    combineSelection(shape, mode = 'replace') { api.setSelection(combineMasks(history.present.selection, shape, mode)); },
    selectAll() { const sp = api.selectionSpace(); api.setSelection(rectMask(sp.width, sp.height, 0, 0, sp.width, sp.height)); },
    selectNone() { if (history.present.selection) commit(M.setSelection(history.present, null)); },
    invertSelection() {
      const cur = history.present.selection;
      if (!cur) { api.selectAll(); return; }
      api.setSelection(invertMask(cur));
    },
    /** kind: feather | grow | shrink; `amount` in canvas px. */
    modifySelection(kind, amount) {
      const cur = history.present.selection;
      if (!cur) { api.toast('Make a selection first.'); return; }
      const r = amount * api.selectionSpace().scale;
      api.setSelection(kind === 'feather' ? featherMask(cur, r) : kind === 'grow' ? growMask(cur, r) : shrinkMask(cur, r));
    },
    /** Pixels the magic wand reads: the whole composite, or just the selected layer, at selection resolution. */
    wandPicture(layerOnly = false) {
      const st = history.present; const sp = api.selectionSpace();
      const c = newCanvas(sp.width, sp.height);
      let state = st;
      if (layerOnly) {
        const l = M.selectedLayer(st);
        if (!l || l.type === 'group') return null;
        state = { ...st, canvas: { ...st.canvas, transparent: true }, layers: [{ ...l, parentId: null, visible: true, clip: false, opacity: 1, blend: 'normal', shadow: { ...l.shadow, enabled: false } }] };
      }
      renderScene(c, state, env, { scale: sp.scale });
      return c.getContext('2d').getImageData(0, 0, c.width, c.height);
    },
    magicWand(pt, { tolerance = 32, contiguous = true, layerOnly = false, mode = 'replace' } = {}) {
      const pic = api.wandPicture(layerOnly);
      if (!pic) { api.toast('Select a layer to sample, or sample all layers.'); return false; }
      const sc = api.selectionSpace().scale;
      const m = floodSelect(pic, pt.x * sc, pt.y * sc, tolerance, { contiguous });
      if (maskIsEmpty(m)) return false;
      api.combineSelection(m, mode);
      return true;
    },
    /** Bounding box of the selection in canvas px, or null. */
    selectionBounds() {
      const sel = history.present.selection; const b = sel && maskBox(sel);
      if (!b) return null;
      const f = history.present.canvas.width / sel.width;
      return { x: b.x0 * f, y: b.y0 * f, w: (b.x1 - b.x0) * f, h: (b.y1 - b.y0) * f };
    },

    /**
     * Fill the selection on the selected photo/paint layer (a new paint layer when the selected one has no
     * pixels to paint on). spec: { color, color2?, angle?, opacity? }; with color2 the fill is a linear gradient
     * across the selection's bounding box. One undo step.
     */
    fillSelection(spec = {}) {
      let s = history.present;
      const sel = s.selection; const box = api.selectionBounds();
      if (!sel || !box) { api.toast('Make a selection first.'); return false; }
      let l = M.selectedLayer(s);
      if (l && l.locked) { api.toast('This layer is locked.'); return false; }
      if (!l || l.type !== 'image') { const made = makePaintLayer(s); s = made.state; l = made.layer; }
      const fillBlocked = retouchBlockedReason(l);
      if (fillBlocked) { api.toast(fillBlocked.replace('Retouch paints', 'Filling paints')); return false; }
      const c1 = hexToRgb(spec.color || '#000000'); const c2 = spec.color2 ? hexToRgb(spec.color2) : null;
      const ang = ((spec.angle ?? 90) * Math.PI) / 180; const dx = Math.cos(ang); const dy = Math.sin(ang);
      const cx0 = box.x + box.w / 2; const cy0 = box.y + box.h / 2;
      const half = (Math.abs(dx) * box.w + Math.abs(dy) * box.h) / 2 || 1;
      const opacity = spec.opacity ?? 1; const cw = s.canvas.width;
      const assetId = rewriteRaster(l, (img, map) => {
        for (let y = 0; y < img.height; y += 1) {
          for (let x = 0; x < img.width; x += 1) {
            const p = map.toCanvas(x + 0.5, y + 0.5);
            if (p.x < box.x - 1 || p.y < box.y - 1 || p.x > box.x + box.w + 1 || p.y > box.y + box.h + 1) continue;
            const w = selWeight(sel, cw, p.x, p.y) * opacity;
            if (w <= 0) continue;
            let col = c1;
            if (c2) { const t = Math.min(1, Math.max(0, ((p.x - cx0) * dx + (p.y - cy0) * dy) / (2 * half) + 0.5)); col = [0, 1, 2].map((k) => c1[k] + (c2[k] - c1[k]) * t); }
            lerpPixel(img.data, (y * img.width + x) * 4, col[0], col[1], col[2], 255, w);
          }
        }
      });
      if (!assetId) return false;
      commit(M.updateLayer(s, l.id, { assetId }));
      return true;
    },

    /** Erase the selected pixels of the selected layer (photo/paint: pixels; others: hidden by their mask). */
    deleteSelection() {
      const s = history.present;
      const sel = s.selection; const l = M.selectedLayer(s);
      if (!sel) { api.toast('Make a selection first.'); return false; }
      if (!l || l.type === 'group') { api.toast('Select a layer first.'); return false; }
      if (l.locked) { api.toast('This layer is locked.'); return false; }
      if (l.type !== 'image') return api.selectionToMask(l.id, { mode: 'subtract' });
      const delBlocked = retouchBlockedReason(l);
      if (delBlocked) { api.toast(delBlocked.replace('Retouch paints', 'Deleting erases')); return false; }
      const cw = s.canvas.width;
      const assetId = rewriteRaster(l, (img, map) => {
        for (let y = 0; y < img.height; y += 1) {
          for (let x = 0; x < img.width; x += 1) {
            const p = map.toCanvas(x + 0.5, y + 0.5);
            const w = selWeight(sel, cw, p.x, p.y);
            if (w > 0) img.data[(y * img.width + x) * 4 + 3] *= 1 - w;
          }
        }
      });
      if (!assetId) return false;
      commit(M.updateLayer(s, l.id, { assetId }));
      return true;
    },

    /**
     * Use the selection as the layer's alpha mask. mode: replace | intersect (multiply with the current mask)
     * | subtract (hide the selected area). This is also how adjustments/effects get limited to a region.
     */
    selectionToMask(layerId, { mode = 'replace' } = {}) {
      const s = history.present; const sel = s.selection; const l = M.findLayer(s, layerId);
      if (!sel) { api.toast('Make a selection first.'); return false; }
      if (!l || l.type === 'group') return false;
      const r = rasterSizeFor(l.w, l.h, MASK_CAP);
      const c = newCanvas(r.width, r.height); const g = c.getContext('2d');
      const old = l.mask && assets.get(l.mask.assetId);
      let oldData = null;
      if (old) { const oc = newCanvas(r.width, r.height); oc.getContext('2d').drawImage(old.source, 0, 0, r.width, r.height); oldData = oc.getContext('2d').getImageData(0, 0, r.width, r.height).data; }
      const img = g.createImageData(r.width, r.height);
      const map = makeRasterMapper(l, r.width, r.height, false); const cw = s.canvas.width;
      for (let y = 0; y < r.height; y += 1) {
        for (let x = 0; x < r.width; x += 1) {
          const p = map.toCanvas(x + 0.5, y + 0.5);
          const w = selWeight(sel, cw, p.x, p.y);
          const prev = oldData ? oldData[(y * r.width + x) * 4 + 3] / 255 : 1;
          const a = mode === 'subtract' ? prev * (1 - w) : mode === 'intersect' ? prev * w : w;
          const i = (y * r.width + x) * 4;
          img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = Math.round(a * 255);
        }
      }
      g.putImageData(img, 0, 0);
      const assetId = assets.put({ kind: 'raster', source: c, width: c.width, height: c.height });
      commit(M.updateLayer(s, layerId, { mask: { assetId, invert: false, enabled: true } }));
      return true;
    },

    // ── retouch brushes ──────────────────────────────────────────────────
    /** Can the selected layer be retouched? Returns the layer or null (with a toast). */
    retouchTarget() {
      const l = M.selectedLayer(history.present);
      if (!l || l.type !== 'image') { api.toast('Select a photo or paint layer to retouch.'); return null; }
      if (M.effectivelyLocked(history.present.layers, l)) { api.toast('This layer is locked.'); return null; }
      if (!M.effectivelyVisible(history.present.layers, l)) { api.toast('This layer is hidden.'); return null; }
      const a = assets.get(l.assetId);
      if (!a) return null;
      if (a.width * a.height > 36e6) { api.toast('This picture is too large to retouch on this device.'); return null; }
      return l;
    },
    /**
     * Start a retouch stroke on a photo/paint layer's own pixels (selection-aware).
     * opts: { tool, size (canvas px), hardness, opacity, strength, range, color:'#hex', tolerance,
     *         source:{x,y} (canvas, clone/heal), offset:{x,y}|null (canvas delta kept for aligned mode),
     *         onOffset(delta) }
     */
    beginRetouch(layerId, opts) {
      const l = M.findLayer(history.present, layerId);
      const a = l && assets.get(l.assetId);
      if (!a || l.type !== 'image') return null;
      const work = newCanvas(a.width, a.height);
      const g = work.getContext('2d');
      g.drawImage(a.source, 0, 0);
      const img = g.getImageData(0, 0, work.width, work.height);
      const map = makeRasterMapper(l, work.width, work.height);
      const sel = history.present.selection; const cw = history.present.canvas.width;
      const weight = sel ? (x, y) => { const p = map.toCanvas(x + 0.5, y + 0.5); return selWeight(sel, cw, p.x, p.y); } : null;
      live = { layerId, kind: 'paint', canvas: work };
      let stroke = null; let changed = false;
      const flush = () => {
        const d = stroke?.takeDirty();
        if (d) { g.putImageData(img, 0, 0, d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); changed = true; emit('render'); }
      };
      return {
        layerId, mapper: map,
        down(pt) {
          let offsetX = 0; let offsetY = 0;
          if (opts.source) {
            const src = opts.offset ? { x: pt.x + opts.offset.x, y: pt.y + opts.offset.y } : opts.source;
            const rp = map.toRaster(pt.x, pt.y); const rs = map.toRaster(src.x, src.y);
            offsetX = rs.x - rp.x; offsetY = rs.y - rp.y;
            opts.onOffset?.({ x: src.x - pt.x, y: src.y - pt.y });
          }
          stroke = new RetouchStroke(img, { ...opts, color: hexToRgb(opts.color || '#ff0000'), size: Math.max(1, opts.size * map.scale), offsetX, offsetY, weight });
          const q = map.toRaster(pt.x, pt.y); stroke.begin(q); flush();
        },
        move(pt) { if (!stroke) return; const q = map.toRaster(pt.x, pt.y); stroke.move(q); flush(); },
        up() {
          live = null;
          if (!changed) { emit('render'); return; }
          const assetId = assets.put({ kind: a.kind === 'image' ? 'image' : 'raster', source: work, width: work.width, height: work.height, mime: 'image/png' });
          commit(M.updateLayer(history.present, layerId, { assetId }));
        },
        cancel() { live = null; emit('render'); },
      };
    },

    // ── groups ───────────────────────────────────────────────────────────
    groupLayers(ids) {
      const list = ids && ids.length ? ids : [history.present.selectedId].filter(Boolean);
      if (!list.length) { api.toast('Select one or more layers to group.'); return null; }
      const next = M.groupLayers(history.present, list);
      if (next === history.present) return null;
      commit(next);
      return next.selectedId;
    },
    ungroup(id) { commit(M.ungroupLayer(history.present, id)); },
    placeLayer(id, targetId, where) { commit(M.placeLayer(history.present, id, targetId, where)); },
    moveGroup(id, dx, dy, opts = {}) { commit(M.moveGroup(history.present, id, dx, dy), opts); },

    // ── canvas ───────────────────────────────────────────────────────────
    setCanvas(patch, opts) { if (patch && (patch.width !== undefined || patch.height !== undefined)) explicitCanvas = true; commit(M.setCanvas(history.present, patch), opts); },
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
      const bi = i < 0 ? -1 : M.siblingBelowIndex(s.layers, i);
      if (bi < 0) return false;
      const top = s.layers[i]; const below = s.layers[bi];
      if (top.type === 'group' || below.type === 'group') { api.toast('Groups cannot be merged; ungroup first.'); return false; }
      // include any drop shadow that reaches outside the layer's box, so merging does not crop it
      const withShadow = (l) => { const b = layerBounds(l); const e = shadowExtent(l); return { x: b.x - e.left, y: b.y - e.top, w: b.w + e.left + e.right, h: b.h + e.top + e.bottom }; };
      const bt = withShadow(top); const bb = withShadow(below);
      const x0 = Math.max(0, Math.min(bt.x, bb.x)); const y0 = Math.max(0, Math.min(bt.y, bb.y));
      const x1 = Math.min(s.canvas.width, Math.max(bt.x + bt.w, bb.x + bb.w)); const y1 = Math.min(s.canvas.height, Math.max(bt.y + bt.h, bb.y + bb.h));
      const rw = Math.max(1, x1 - x0); const rh = Math.max(1, y1 - y0);
      const r = rasterSizeFor(rw, rh, 4096);
      const sc = r.width / rw;
      const full = new Map();
      for (const l of [below, top]) if (l.type === 'image') full.set(l.id, await runner.renderFull(l));
      // Clipping: when the lower layer is itself clipped to a base beneath it, neither layer can clip to the other
      // while rasterising (that would hide pixels); the merged layer then keeps clipping to that same base.
      const keepClip = !!below.clip;
      const tmpState = {
        canvas: { width: rw, height: rh, background: '#000', transparent: true },
        layers: [{ ...below, parentId: null, clip: false, x: below.x - x0, y: below.y - y0 }, { ...top, parentId: null, clip: keepClip ? false : top.clip, x: top.x - x0, y: top.y - y0 }],
      };
      const out = newCanvas(r.width, r.height);
      renderScene(out, tmpState, { getSource: (l) => full.get(l.id) || null, getMask: maskFor, measure: measureText }, { scale: sc });
      const assetId = assets.put({ kind: 'raster', source: out, width: out.width, height: out.height });
      const merged = M.createImageLayer({ name: below.name, kind: 'merged', assetId, nat: { w: out.width, h: out.height }, x: x0 + rw / 2, y: y0 + rh / 2, w: rw, h: rh, clip: keepClip });
      // Rendering can take a while (effect stacks, AI effects) and the editor stays usable meanwhile: apply the merge to the
      // document as it is now, and only if the two layers are still the ones that were rendered.
      const now = history.present;
      const same = (a, b) => !!b && JSON.stringify({ ...a, nat: 0 }) === JSON.stringify({ ...b, nat: 0 });
      if (!same(top, M.findLayer(now, top.id)) || !same(below, M.findLayer(now, below.id))) { api.toast('The layers changed while merging. Nothing was merged; try again.'); return false; }
      // a layer inserted or moved between the two while rendering would be deleted by the merge: they must still be neighbours
      if (!M.stillAdjacent(now, id, below.id)) { api.toast('The layers changed while merging. Nothing was merged; try again.'); return false; }
      commit(M.mergeDown(now, id, merged));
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
      // The preview may not have caught up with a size-changing effect that was just added. Size each photo's box from
      // the full-resolution result (as the preview does once it finishes), so the export is right either way.
      const fixed = { ...s, layers: s.layers.map((l) => {
        const r = full.get(l.id);
        if (!r || !l.nat || !(l.nat.w > 0) || !(l.nat.h > 0) || !(r.width > 0) || !(r.height > 0)) return l;
        if (Math.abs(r.width - l.nat.w) <= 1 && Math.abs(r.height - l.nat.h) <= 1) return l;
        return { ...l, nat: { w: r.width, h: r.height }, w: l.w * (r.width / l.nat.w), h: l.h * (r.height / l.nat.h) };
      }) };
      const c = document.createElement('canvas');
      renderScene(c, fixed, { getSource: (l) => full.get(l.id) || null, getMask: (l) => (l.mask ? assets.get(l.mask.assetId)?.source || null : null), measure: measureText }, { scale });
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
      explicitCanvas = false;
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
