/** The stage: zoom/pan viewport, scene preview, selection handles and all pointer tools. */
import { h } from './dom.js';
import { pickLayer, hitHandle, handlePoints, fromLocal, resizeLayer, resizeBox, rotationFromPoint, snapToCanvasCenter, HANDLES, HANDLE_CURSORS, aspectValue, fitRectToAspect, layerCorners } from './geometry.js';
import { selectedLayer } from './model.js';
import { BRUSH_TOOLS, SHAPE_TOOLS } from './uiState.js';
import { newCanvas } from './assets.js';
import { rasterSizeFor } from './masks.js';
import { RasterStroke } from './brush.js';
import { canvasToRasterPx } from './geometry.js';
import { boxToSourceFraction } from './retouch.js';

const MIN_ZOOM = 0.02; const MAX_ZOOM = 32;

export function createStage(editor, ui) {
  const el = h('div', { class: 'pe-stage' });
  const view = h('canvas', { class: 'pe-view', tabindex: '0' });
  el.append(view);
  const ctx = view.getContext('2d');
  const scene = document.createElement('canvas');
  const beforeCv = document.createElement('canvas');
  let cssW = 0; let cssH = 0; let dpr = 1;
  let sceneScale = 0; let sceneDirty = true; let beforeScale = 0; let beforeDirty = true;
  let raf = 0; let fitPending = true; let spaceDown = false;
  let drag = null;
  let lastDims = { w: 0, h: 0 };
  const pointers = new Map();
  let pinch = null;
  const checker = (() => { const c = document.createElement('canvas'); c.width = 24; c.height = 24; const g = c.getContext('2d'); g.fillStyle = '#d8d8dc'; g.fillRect(0, 0, 24, 24); g.fillStyle = '#b4b4ba'; g.fillRect(0, 0, 12, 12); g.fillRect(12, 12, 12, 12); return c; })();

  const V = () => ui.view;
  const toCanvas = (sx, sy) => ({ x: (sx - V().ox) / V().zoom, y: (sy - V().oy) / V().zoom });
  const evPos = (e) => { const r = view.getBoundingClientRect(); return { sx: e.clientX - r.left, sy: e.clientY - r.top }; };
  const evCanvas = (e) => { const { sx, sy } = evPos(e); return toCanvas(sx, sy); };

  function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
  function markScene() { sceneDirty = true; beforeDirty = true; schedule(); }

  function fit() {
    const { width: W, height: H } = editor.state.canvas;
    if (!cssW || !cssH) { fitPending = true; return; }
    const pad = cssW < 500 ? 12 : 28;
    const z = Math.max(MIN_ZOOM, Math.min(8, Math.min((cssW - pad * 2) / W, (cssH - pad * 2) / H)));
    ui.view = { zoom: z, ox: (cssW - W * z) / 2, oy: (cssH - H * z) / 2 };
    fitPending = false;
    ui.emit('view');
    schedule();
  }
  function zoomAt(factor, sx = cssW / 2, sy = cssH / 2, absolute = false) {
    const v = V(); const c = toCanvas(sx, sy);
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, absolute ? factor : v.zoom * factor));
    ui.view = { zoom: z, ox: sx - c.x * z, oy: sy - c.y * z };
    ui.emit('view'); schedule();
  }

  const ro = new window.ResizeObserver(() => {
    const r = el.getBoundingClientRect();
    cssW = r.width; cssH = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
    view.width = Math.max(1, Math.round(cssW * dpr)); view.height = Math.max(1, Math.round(cssH * dpr));
    if (fitPending && cssW > 0) fit(); if (raf) { cancelAnimationFrame(raf); raf = 0; } draw();
  });
  ro.observe(el);

  // ── drawing ────────────────────────────────────────────────────────────
  function draw() {
    if (!cssW) return;
    const st = editor.state; const { width: W, height: H } = st.canvas;
    const { zoom, ox, oy } = V();
    let s = Math.max(0.05, Math.min(2, zoom * dpr)); s = Math.min(s, 4096 / Math.max(W, H));
    if (sceneDirty || !sceneScale || Math.abs(Math.log(s / sceneScale)) > 0.3) { editor.render(scene, s); sceneScale = s; sceneDirty = false; }
    const cmp = ui.compare;
    const wantBefore = cmp.mode !== 'off' && editor.baseline;
    if (wantBefore && (beforeDirty || !beforeScale || Math.abs(Math.log(s / beforeScale)) > 0.3)) {
      editor.render(beforeCv, s, { ...editor.baseline, canvas: st.canvas }, true); beforeScale = s; beforeDirty = false;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = '#101012'; ctx.fillRect(0, 0, cssW, cssH);
    const dw = W * zoom; const dh = H * zoom;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 24; ctx.fillStyle = '#000'; ctx.fillRect(ox, oy, dw, dh);
    ctx.restore();
    if (st.canvas.transparent) {
      ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, dw, dh); ctx.clip();
      ctx.fillStyle = ctx.createPattern(checker, 'repeat'); ctx.translate(ox, oy); ctx.fillRect(0, 0, dw, dh); ctx.restore();
    }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (wantBefore && cmp.mode === 'hold') ctx.drawImage(beforeCv, ox, oy, dw, dh);
    else if (wantBefore && cmp.mode === 'split') {
      const sx = ox + dw * cmp.pos;
      ctx.drawImage(scene, ox, oy, dw, dh);
      ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, sx - ox, dh); ctx.clip();
      if (st.canvas.transparent) { ctx.fillStyle = ctx.createPattern(checker, 'repeat'); ctx.translate(ox, oy); ctx.fillRect(0, 0, dw, dh); ctx.translate(-ox, -oy); }
      ctx.drawImage(beforeCv, ox, oy, dw, dh); ctx.restore();
      ctx.strokeStyle = '#d9ff00'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx, oy); ctx.lineTo(sx, oy + dh); ctx.stroke();
      ctx.fillStyle = '#d9ff00'; ctx.beginPath(); ctx.arc(sx, oy + dh / 2, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0a0a0a'; ctx.font = '600 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↔', sx, oy + dh / 2);
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(ox + 6, oy + 6, 52, 18); ctx.fillRect(ox + dw - 52, oy + 6, 46, 18);
      ctx.fillStyle = '#fff'; ctx.font = '11px sans-serif'; ctx.fillText('Before', ox + 32, oy + 15); ctx.fillText('After', ox + dw - 29, oy + 15);
    } else ctx.drawImage(scene, ox, oy, dw, dh);
    drawOverlay(st);
  }

  const sp = (p) => ({ x: V().ox + p.x * V().zoom, y: V().oy + p.y * V().zoom });

  function drawOverlay(st) {
    const sel = selectedLayer(st);
    if (ui.tool === 'move' && sel && sel.visible && ui.compare.mode !== 'hold') {
      const c = layerCorners(sel).map(sp);
      ctx.strokeStyle = sel.locked ? '#a1a1aa' : '#d9ff00'; ctx.lineWidth = 1.5; ctx.setLineDash(sel.locked ? [4, 3] : []);
      ctx.beginPath(); c.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      if (!sel.locked) {
        const hp = handlePoints(sel, 34 / V().zoom);
        const top = sp(fromLocal(sel, 0, -sel.h / 2));
        const rot = sp(hp.rot);
        ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(rot.x, rot.y); ctx.stroke();
        Object.entries(hp).forEach(([k, p]) => {
          const q = sp(p);
          ctx.fillStyle = k === 'rot' ? '#d9ff00' : '#fff'; ctx.strokeStyle = '#0a0a0a'; ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (k === 'rot') ctx.arc(q.x, q.y, 6, 0, Math.PI * 2); else ctx.rect(q.x - 5, q.y - 5, 10, 10);
          ctx.fill(); ctx.stroke();
        });
      }
    }
    if (ui.guides.x || ui.guides.y) {
      const { width: W, height: H } = st.canvas;
      ctx.strokeStyle = '#ff2d9b'; ctx.lineWidth = 1; ctx.setLineDash([5, 4]);
      if (ui.guides.x) { const a = sp({ x: W / 2, y: 0 }); const b = sp({ x: W / 2, y: H }); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      if (ui.guides.y) { const a = sp({ x: 0, y: H / 2 }); const b = sp({ x: W, y: H / 2 }); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    if (ui.tool === 'crop' && ui.crop.rect) drawCrop(st);
    if (ui.tool === 'remove') drawRemoveMask(st);
    if (ui.hover && (BRUSH_TOOLS.includes(ui.tool) || ui.tool === 'remove') && !drag) {
      const o = ui.tool === 'brush' ? ui.brush : ui.tool === 'eraser' ? ui.eraser : ui.tool === 'remove' ? ui.remove : ui.mask;
      const q = sp(ui.hover);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1.5, (o.size / 2) * V().zoom), 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(1.5, (o.size / 2) * V().zoom) + 1, 0, Math.PI * 2); ctx.stroke();
    }
    if (ui.shapePreview) drawShapePreview(ui.shapePreview);
  }

  function drawRemoveMask(st) {
    const m = ui.remove.mask; const sel = selectedLayer(st);
    if (!m || !sel || m.layerId !== sel.id) return;
    const cv = m.live || m.canvas; const c = sp({ x: sel.x, y: sel.y }); const z = V().zoom;
    const cr = sel.crop || { x: 0, y: 0, w: 1, h: 1 };
    const dw = sel.w / cr.w; const dh = sel.h / cr.h;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(((sel.rotation || 0) * Math.PI) / 180); ctx.scale(z * (sel.flipX ? -1 : 1), z * (sel.flipY ? -1 : 1));
    ctx.beginPath(); ctx.rect(-sel.w / 2, -sel.h / 2, sel.w, sel.h); ctx.clip();
    ctx.globalAlpha = 0.6; ctx.drawImage(cv, -sel.w / 2 - cr.x * dw, -sel.h / 2 - cr.y * dh, dw, dh);
    ctx.restore();
  }

  function startRemove() {
    const sel = selectedLayer(editor.state);
    if (!sel || sel.type !== 'image') { editor.toast('Select a photo layer, then paint over the object to remove.'); return null; }
    if (sel.locked) { editor.toast('This layer is locked.'); return null; }
    if (ui.job) { editor.toast('A job is running; cancel it first.'); return null; }
    const src = editor.sourceSize(sel.id); if (!src) return null;
    let m = ui.remove.mask;
    if (!m || m.layerId !== sel.id) { const r = rasterSizeFor(src.width, src.height, 1280); m = { layerId: sel.id, canvas: newCanvas(r.width, r.height) }; ui.remove.mask = m; }
    const mw = m.canvas.width; const mh = m.canvas.height; const cr = sel.crop || { w: 1 };
    const toRaster = (pt) => { const q = canvasToRasterPx(sel, pt.x, pt.y, 1, 1); const f = boxToSourceFraction(q.x, q.y, sel.crop); return { x: f.x * mw, y: f.y * mh }; };
    const stroke = new RasterStroke(m.canvas, { size: Math.max(1, (ui.remove.size * mw * cr.w) / sel.w), hardness: 0.9, opacity: 1, color: '#ff2d55', erase: ui.remove.mode === 'erase' });
    m.live = stroke.work;
    return { first: true, stroke, toRaster,
      down(p) { stroke.begin(toRaster(p)); },
      move(p) { stroke.move(toRaster(p)); },
      up() { m.canvas = stroke.work; m.live = null; ui.emit('remove'); } };
  }

  function drawShapePreview({ kind, p0, p1 }) {
    const a = sp(p0); const b = sp(p1);
    ctx.save(); ctx.strokeStyle = '#d9ff00'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    if (kind === 'line' || kind === 'arrow' || kind === 'highlighter') { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    else if (kind === 'ellipse') { ctx.beginPath(); ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2); ctx.stroke(); }
    else ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    ctx.restore();
  }

  function cropScreen() { const r = ui.crop.rect; const a = sp({ x: r.x, y: r.y }); return { x: a.x, y: a.y, w: r.w * V().zoom, h: r.h * V().zoom }; }
  function drawCrop(st) {
    const r = cropScreen();
    const ox = V().ox; const oy = V().oy; const dw = st.canvas.width * V().zoom; const dh = st.canvas.height * V().zoom;
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fillRect(ox, oy, dw, r.y - oy); ctx.fillRect(ox, r.y + r.h, dw, oy + dh - r.y - r.h);
    ctx.fillRect(ox, r.y, r.x - ox, r.h); ctx.fillRect(r.x + r.w, r.y, ox + dw - r.x - r.w, r.h);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 1; i < 3; i += 1) { ctx.moveTo(r.x + (r.w * i) / 3, r.y); ctx.lineTo(r.x + (r.w * i) / 3, r.y + r.h); ctx.moveTo(r.x, r.y + (r.h * i) / 3); ctx.lineTo(r.x + r.w, r.y + (r.h * i) / 3); }
    ctx.stroke();
    ctx.fillStyle = '#d9ff00';
    Object.values(HANDLES).forEach(([hx, hy]) => { ctx.fillRect(r.x + ((hx + 1) / 2) * r.w - 5, r.y + ((hy + 1) / 2) * r.h - 5, 10, 10); });
  }

  // ── pointer tools ──────────────────────────────────────────────────────
  const hitR = () => (window.matchMedia?.('(pointer:coarse)').matches ? 18 : 11) / V().zoom;

  function moveDrag(layer, p0) {
    const start = { x: layer.x, y: layer.y }; let moved = false;
    return {
      move(p, e) {
        let dx = p.x - p0.x; let dy = p.y - p0.y;
        if (!moved && Math.hypot(dx, dy) * V().zoom < 3) return;
        moved = true;
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        let x = start.x + dx; let y = start.y + dy;
        if (ui.snap && !e.altKey) {
          const sn = snapToCanvasCenter(x, y, editor.state.canvas.width, editor.state.canvas.height, 8 / V().zoom);
          x = sn.x; y = sn.y; ui.guides = { x: sn.guideX, y: sn.guideY };
        } else ui.guides = { x: false, y: false };
        editor.updateLayer(layer.id, { x, y }, { key: `move:${layer.id}` });
      },
      up() { ui.guides = { x: false, y: false }; schedule(); },
    };
  }

  function resizeDrag(layer, handle) {
    const start = { ...layer };
    return {
      move(p, e) {
        const isText = layer.type === 'text';
        const corner = handle.length === 2;
        const keepAspect = isText || (corner && !e.shiftKey) || (!corner && layer.type === 'image' && false);
        const patch = resizeLayer(start, handle, p, { keepAspect, fromCenter: e.altKey });
        if (isText) editor.updateLayer(layer.id, { x: patch.x, y: patch.y, fontSize: Math.max(6, start.fontSize * (patch.w / start.w)) }, { key: `resize:${layer.id}` });
        else editor.updateLayer(layer.id, patch, { key: `resize:${layer.id}` });
      },
    };
  }

  function rotateDrag(layer) {
    return { move(p, e) { editor.updateLayer(layer.id, { rotation: rotationFromPoint(layer, p, e.shiftKey ? 15 : 0) }, { key: `rot:${layer.id}` }); } };
  }

  function startMoveTool(p) {
    const st = editor.state; const sel = selectedLayer(st);
    if (sel && sel.visible && !sel.locked) {
      const hs = hitHandle(sel, p.x, p.y, hitR(), 34 / V().zoom);
      if (hs === 'rot') return rotateDrag(sel);
      if (hs) return resizeDrag(sel, hs);
    }
    const hit = pickLayer(st.layers, p.x, p.y);
    if (!hit) { editor.selectLayer(null); return null; }
    editor.selectLayer(hit.id);
    return moveDrag(hit, p);
  }

  function startBrush(p) {
    const st = editor.state; let sel = selectedLayer(st);
    const tool = ui.tool;
    let target = 'paint'; let erase = false; let o;
    if (tool === 'brush') { o = ui.brush; if (!sel || sel.kind !== 'paint') { editor.addPaintLayer(); sel = selectedLayer(editor.state); } }
    else if (tool === 'eraser') { o = ui.eraser; erase = true; if (!sel) { editor.toast('Select a layer to erase from.'); return null; } if (sel.kind !== 'paint') target = 'mask'; }
    else { o = ui.mask; target = 'mask'; erase = ui.mask.mode === 'hide'; if (!sel) { editor.toast('Select a layer to paint its mask.'); return null; } }
    if (sel.locked) { editor.toast('This layer is locked.'); return null; }
    if (!sel.visible) { editor.toast('This layer is hidden.'); return null; }
    const stroke = editor.beginStroke(sel.id, target, { size: o.size, hardness: o.hardness, opacity: o.opacity, color: ui.brush.color, erase });
    if (!stroke) return null;
    stroke.down(p);
    return { move: (q) => stroke.move(q), up: () => stroke.up(), cancel: () => stroke.cancel() };
  }

  function startShape(kind, p0) {
    ui.shapePreview = { kind, p0, p1: p0 };
    return {
      move(p, e) {
        let q = p;
        if (e.shiftKey && kind !== 'line' && kind !== 'arrow' && kind !== 'highlighter') { const d = Math.max(Math.abs(p.x - p0.x), Math.abs(p.y - p0.y)); q = { x: p0.x + Math.sign(p.x - p0.x || 1) * d, y: p0.y + Math.sign(p.y - p0.y || 1) * d }; }
        ui.shapePreview = { kind, p0, p1: q }; schedule();
      },
      up() {
        const pv = ui.shapePreview; ui.shapePreview = null;
        const { p0: a, p1: b } = pv;
        const W = editor.state.canvas.width; const H = editor.state.canvas.height;
        const style = { fill: ui.shape.fill, fillEnabled: ui.shape.fillEnabled, stroke: ui.shape.stroke, strokeEnabled: ui.shape.strokeEnabled, strokeWidth: ui.shape.strokeWidth };
        const linear = kind === 'line' || kind === 'arrow' || kind === 'highlighter';
        const tiny = Math.hypot(b.x - a.x, b.y - a.y) * V().zoom < 8;
        let box; const extra = linear ? { stroke: kind === 'highlighter' ? '#ffe600' : ui.shape.stroke, ...(kind === 'highlighter' ? {} : { strokeWidth: ui.shape.strokeWidth }) } : style;
        if (tiny) {
          const sz = Math.round(Math.min(W, H) * 0.22);
          box = linear ? { x: a.x, y: a.y, w: sz, h: Math.max(2, Math.round(sz * 0.4)) } : { x: a.x, y: a.y, w: sz, h: kind === 'rounded' || kind === 'rect' ? Math.round(sz * 0.7) : sz };
          if (linear) { extra.p1 = [0, 1]; extra.p2 = [1, 0]; }
        } else {
          box = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
          if (linear) { box.h = Math.max(box.h, 2); extra.p1 = [a.x <= b.x ? 0 : 1, a.y <= b.y ? 0 : 1]; extra.p2 = [1 - extra.p1[0], 1 - extra.p1[1]]; }
        }
        editor.addShape(kind, box, extra);
        schedule();
      },
      cancel() { ui.shapePreview = null; schedule(); },
    };
  }

  function startText(p) {
    const st = editor.state;
    const hit = pickLayer(st.layers, p.x, p.y);
    if (hit && hit.type === 'text') { editor.selectLayer(hit.id); ui.setTool('move'); ui.emit('edit-text'); return null; }
    editor.addText({ x: p.x, y: p.y, font: ui.text.font, color: ui.text.color, bold: ui.text.bold });
    ui.setTool('move');
    ui.emit('edit-text');
    return null;
  }

  // crop
  function initCrop() {
    const { width: W, height: H } = editor.state.canvas;
    const asp = aspectValue(ui.crop.aspect, W, H);
    ui.crop.rect = fitRectToAspect({ x: 0, y: 0, w: W, h: H }, asp);
    ui.emit('crop'); schedule();
  }
  function constrain(rect, aspect) {
    const { width: W, height: H } = editor.state.canvas;
    let { x, y, w, h } = rect;
    if (aspect) { const f = Math.min(1, W / w, H / h); w *= f; h *= f; } else { w = Math.min(w, W); h = Math.min(h, H); }
    w = Math.max(8, w); h = Math.max(8, h);
    x = Math.min(Math.max(0, x), W - w); y = Math.min(Math.max(0, y), H - h);
    return { x, y, w, h };
  }
  function startCrop(p) {
    const r = ui.crop.rect; if (!r) return null;
    const asp = aspectValue(ui.crop.aspect, editor.state.canvas.width, editor.state.canvas.height);
    const rad = hitR();
    const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    let handle = null;
    Object.entries(HANDLES).forEach(([k, [hx, hy]]) => { if (Math.hypot(c.x + (hx * r.w) / 2 - p.x, c.y + (hy * r.h) / 2 - p.y) <= rad) handle = k; });
    if (handle) {
      const start = { ...r };
      return { move(q, e) {
        const local = { x: q.x - (start.x + start.w / 2), y: q.y - (start.y + start.h / 2) };
        const res = resizeBox({ w: start.w, h: start.h }, handle, local, { keepAspect: !!asp || (e.shiftKey && handle.length === 2), minSize: 8 });
        ui.crop.rect = constrain({ x: start.x + start.w / 2 + res.dx - res.w / 2, y: start.y + start.h / 2 + res.dy - res.h / 2, w: res.w, h: res.h }, asp || e.shiftKey);
        ui.emit('crop'); schedule();
      } };
    }
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
      const start = { ...r };
      return { move(q) { ui.crop.rect = constrain({ ...start, x: start.x + q.x - p.x, y: start.y + q.y - p.y }, null); ui.emit('crop'); schedule(); } };
    }
    const { width: W, height: H } = editor.state.canvas;
    const clampV = (v, m) => Math.min(Math.max(v, 0), m);
    return { move(q, e) {
      const x0 = clampV(p.x, W); const y0 = clampV(p.y, H);
      let w = clampV(q.x, W) - x0; let hh = clampV(q.y, H) - y0;
      if (asp) hh = (Math.abs(w) / asp) * (hh < 0 ? -1 : 1);
      else if (e.shiftKey) { const d = Math.max(Math.abs(w), Math.abs(hh)); w = Math.sign(w || 1) * d; hh = Math.sign(hh || 1) * d; }
      ui.crop.rect = constrain({ x: Math.min(x0, x0 + w), y: Math.min(y0, y0 + hh), w: Math.max(8, Math.abs(w)), h: Math.max(8, Math.abs(hh)) }, asp);
      ui.emit('crop'); schedule();
    } };
  }

  function startPan(e) {
    const s0 = { sx: e.clientX, sy: e.clientY, ox: V().ox, oy: V().oy };
    return { raw: true, move(_p, ev) { ui.view = { ...V(), ox: s0.ox + ev.clientX - s0.sx, oy: s0.oy + ev.clientY - s0.sy }; ui.emit('view'); schedule(); } };
  }

  function onDown(e) {
    view.focus({ preventScroll: true });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      drag?.cancel?.(); drag = null;
      const [a, b] = [...pointers.values()];
      const r = view.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - r.left; const cy2 = (a.y + b.y) / 2 - r.top;
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: V().zoom, cp: toCanvas(cx, cy2) };
      return;
    }
    if (pointers.size > 2) return;
    view.setPointerCapture?.(e.pointerId);
    const p = evCanvas(e);
    if (e.button === 1 || e.button === 2 || spaceDown || ui.tool === 'hand') { drag = startPan(e); return; }
    if (ui.compare.mode === 'split' && editor.baseline) {
      const { sx } = evPos(e); const line = V().ox + editor.state.canvas.width * V().zoom * ui.compare.pos;
      if (Math.abs(sx - line) < 16) {
        drag = { move(_q, ev) { const r = view.getBoundingClientRect(); ui.compare.pos = Math.min(1, Math.max(0, (ev.clientX - r.left - V().ox) / (editor.state.canvas.width * V().zoom))); ui.emit('compare'); schedule(); } };
        return;
      }
    }
    if (ui.tool === 'move') drag = startMoveTool(p);
    else if (BRUSH_TOOLS.includes(ui.tool)) drag = startBrush(p);
    else if (SHAPE_TOOLS.includes(ui.tool)) drag = startShape(ui.tool, p);
    else if (ui.tool === 'remove') { drag = startRemove(); drag?.down(p); }
    else if (ui.tool === 'text') drag = startText(p);
    else if (ui.tool === 'crop') drag = startCrop(p);
    schedule();
  }

  function onMove(e) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const r = view.getBoundingClientRect();
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, pinch.zoom * (d / pinch.d)));
      const cx = (a.x + b.x) / 2 - r.left; const cy2 = (a.y + b.y) / 2 - r.top;
      ui.view = { zoom: z, ox: cx - pinch.cp.x * z, oy: cy2 - pinch.cp.y * z };
      ui.emit('view'); schedule();
      return;
    }
    const p = evCanvas(e);
    if (drag) { drag.move(p, e); schedule(); return; }
    ui.hover = p;
    updateCursor(p);
    if (BRUSH_TOOLS.includes(ui.tool) || ui.tool === 'remove') schedule();
  }

  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag) { const d = drag; drag = null; d.up?.(evCanvas(e), e); schedule(); }
  }

  function updateCursor(p) {
    let c = 'default';
    if (spaceDown || ui.tool === 'hand') c = 'grab';
    else if (ui.tool === 'move') {
      const sel = selectedLayer(editor.state);
      const hs = sel && !sel.locked && sel.visible ? hitHandle(sel, p.x, p.y, hitR(), 34 / V().zoom) : null;
      if (hs === 'rot') c = 'crosshair'; else if (hs) c = HANDLE_CURSORS[hs]; else c = pickLayer(editor.state.layers, p.x, p.y) ? 'move' : 'default';
    } else if (ui.tool === 'text') c = 'text';
    else if (ui.tool === 'crop') c = 'crosshair';
    else if (BRUSH_TOOLS.includes(ui.tool) || ui.tool === 'remove') c = 'none';
    else c = 'crosshair';
    view.style.cursor = c;
  }

  view.addEventListener('pointerdown', onDown);
  view.addEventListener('pointermove', onMove);
  view.addEventListener('pointerup', onUp);
  view.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); pinch = null; if (drag) { drag.cancel?.(); drag = null; } });
  view.addEventListener('pointerleave', () => { ui.hover = null; if (!drag) schedule(); });
  view.addEventListener('contextmenu', (e) => e.preventDefault());
  view.addEventListener('dblclick', (e) => {
    if (ui.tool !== 'move') return;
    const hit = pickLayer(editor.state.layers, ...Object.values(evCanvas(e)));
    if (hit?.type === 'text') ui.emit('edit-text');
  });
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    const { sx, sy } = evPos(e);
    zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), sx, sy);
  }, { passive: false });

  const offs = [
    editor.on('render', markScene),
    editor.on('state', () => {
      const c = editor.state.canvas;
      if (c.width !== lastDims.w || c.height !== lastDims.h) { const first = lastDims.w === 0; lastDims = { w: c.width, h: c.height }; if (!first) fit(); }
      schedule();
    }),
    ui.on((t) => { if (t === 'tool' && ui.tool === 'crop') initCrop(); if (t === 'tool' || t === 'compare' || t === 'redraw') { beforeDirty = true; schedule(); } }),
  ];

  return {
    el, fit, zoomAt, schedule, markScene,
    setSpace(v) { spaceDown = v; updateCursor(ui.hover || { x: 0, y: 0 }); },
    zoomBy: (f) => zoomAt(f),
    zoom100: () => zoomAt(1, cssW / 2, cssH / 2, true),
    initCrop,
    applyCrop() {
      const r = ui.crop.rect; if (!r) return;
      editor.cropCanvas(r); ui.crop.rect = null; ui.setTool('move'); fit();
    },
    destroy() { ro.disconnect(); offs.forEach((f) => f()); cancelAnimationFrame(raf); },
  };
}
