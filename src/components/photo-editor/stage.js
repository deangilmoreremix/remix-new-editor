/** The stage: zoom/pan viewport, scene preview, selection handles and all pointer tools. */
import { h } from './dom.js';
import { hitHandle, handlePoints, fromLocal, resizeLayer, resizeBox, rotationFromPoint, snapToCanvasCenter, HANDLES, HANDLE_CURSORS, aspectValue, fitRectToAspect, layerCorners } from './geometry.js';
import { selectedLayer, pickLeaf, isGroup, groupBounds, effectivelyLocked, subtreeIds } from './model.js';
import { BRUSH_TOOLS, SHAPE_TOOLS, brushOptions, RETOUCH_TOOL } from './uiState.js';
import { layerBounds } from './geometry.js';
import { rectMask, ellipseMask, polygonMask, edgeMap } from './selection.js';
import { newCanvas } from './assets.js';
import { rasterSizeFor } from './masks.js';
import { RasterStroke } from './brush.js';
import { canvasToRasterPx } from './geometry.js';
import { makeRasterMapper } from './rasterMap.js';
import { boxToSourceFraction, retouchBlockedReason } from './retouch.js';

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
    if (ui.tool === 'move' && sel && !isGroup(sel) && sel.visible && ui.compare.mode !== 'hold') {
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
    if (ui.tool === 'move' && sel && isGroup(sel) && ui.compare.mode !== 'hold') {
      const gb = groupBounds(st, sel.id, layerBounds);
      if (gb) {
        const a = sp({ x: gb.x, y: gb.y }); const b = sp({ x: gb.x + gb.w, y: gb.y + gb.h });
        ctx.strokeStyle = '#d9ff00'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.setLineDash([]);
      }
    }
    drawSelection(st);
    const bo = brushOptions(ui);
    if (ui.hover && bo && !drag) {
      const q = sp(ui.hover); const rr = Math.max(1.5, (bo.size / 2) * V().zoom);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(q.x, q.y, rr + 1, 0, Math.PI * 2); ctx.stroke();
    }
    if (ui.tool === RETOUCH_TOOL) drawCloneSource();
    if (ui.shapePreview) drawShapePreview(ui.shapePreview);
  }


  // ── selection overlay (marching ants) ──────────────────────────────────
  const ants = { sel: null, cv: null };
  const antsA = document.createElement('canvas'); const antsB = document.createElement('canvas');
  const antsPattern = (() => {
    const c = document.createElement('canvas'); c.width = 8; c.height = 8; const g = c.getContext('2d');
    for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) { g.fillStyle = (x + y) % 8 < 4 ? '#000' : '#fff'; g.fillRect(x, y, 1, 1); }
    return c;
  })();
  let antsTimer = 0; let antsPhase = 0;
  function selectionCanvas(sel) {
    if (ants.sel === sel) return ants.cv;
    const c = document.createElement('canvas'); c.width = sel.width; c.height = sel.height;
    const g = c.getContext('2d'); const img = g.createImageData(sel.width, sel.height);
    for (let i = 0; i < sel.data.length; i += 1) img.data[i * 4 + 3] = sel.data[i] >= 128 ? 255 : 0;
    g.putImageData(img, 0, 0);
    ants.sel = sel; ants.cv = c;
    return c;
  }
  function drawAnts(st) {
    const sel = st.selection; if (!sel) return;
    const W = view.width; const H = view.height;
    [antsA, antsB].forEach((c) => { if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } });
    const a = antsA.getContext('2d'); const b = antsB.getContext('2d');
    const dw = st.canvas.width * V().zoom * dpr; const dh = st.canvas.height * V().zoom * dpr;
    const x0 = V().ox * dpr; const y0 = V().oy * dpr;
    [a, b].forEach((g) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.imageSmoothingEnabled = dw / sel.width < 1; });
    const cvSel = selectionCanvas(sel);
    a.drawImage(cvSel, x0, y0, dw, dh);
    b.drawImage(cvSel, x0, y0, dw, dh);
    const k = Math.max(1, Math.round(dpr));
    b.globalCompositeOperation = 'destination-in';
    [[k, 0], [-k, 0], [0, k], [0, -k]].forEach(([dx, dy]) => b.drawImage(antsA, dx, dy));
    a.globalCompositeOperation = 'destination-out'; a.drawImage(antsB, 0, 0);
    a.globalCompositeOperation = 'source-in';
    const pat = a.createPattern(antsPattern, 'repeat');
    pat.setTransform(new window.DOMMatrix().translate(antsPhase, antsPhase));
    a.fillStyle = pat; a.fillRect(0, 0, W, H);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(antsA, 0, 0); ctx.restore();
  }
  function drawSelection(st) {
    drawAnts(st);
    const pv = ui.selPreview; const poly = ui.poly;
    ctx.save(); ctx.lineWidth = 1;
    const stroke = () => { ctx.strokeStyle = '#000'; ctx.setLineDash([]); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.setLineDash([5, 5]); ctx.stroke(); };
    if (pv) {
      const A = sp(pv.p0); const B = sp(pv.p1);
      ctx.beginPath();
      if (pv.shape === 'rect') ctx.rect(Math.min(A.x, B.x), Math.min(A.y, B.y), Math.abs(B.x - A.x), Math.abs(B.y - A.y));
      else if (pv.shape === 'ellipse') ctx.ellipse((A.x + B.x) / 2, (A.y + B.y) / 2, Math.abs(B.x - A.x) / 2, Math.abs(B.y - A.y) / 2, 0, 0, Math.PI * 2);
      else { (pv.points || []).forEach((q, i) => { const c = sp(q); if (i) ctx.lineTo(c.x, c.y); else ctx.moveTo(c.x, c.y); }); }
      stroke();
    }
    if (poly && poly.points.length) {
      ctx.beginPath();
      poly.points.forEach((q, i) => { const c = sp(q); if (i) ctx.lineTo(c.x, c.y); else ctx.moveTo(c.x, c.y); });
      if (ui.hover) { const c = sp(ui.hover); ctx.lineTo(c.x, c.y); }
      stroke();
      const f = sp(poly.points[0]);
      ctx.setLineDash([]); ctx.fillStyle = '#d9ff00'; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(f.x, f.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  function startAnts() {
    if (antsTimer) return;
    antsTimer = setInterval(() => { antsPhase = (antsPhase + 1) % 8; schedule(); }, 110);
  }
  function syncAnts() {
    if (editor.state.selection) startAnts(); else if (antsTimer) { clearInterval(antsTimer); antsTimer = 0; }
  }
  function drawCloneSource() {
    const r = ui.retouch;
    if (!['clone', 'heal'].includes(r.mode)) return;
    const mark = (pt, live) => {
      const q = sp(pt); const rr = Math.max(3, (r.size / 2) * V().zoom);
      ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = live ? 'rgba(217,255,0,.95)' : '#d9ff00'; ctx.setLineDash(live ? [4, 3] : []);
      ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, Math.PI * 2); ctx.moveTo(q.x - 7, q.y); ctx.lineTo(q.x + 7, q.y); ctx.moveTo(q.x, q.y - 7); ctx.lineTo(q.x, q.y + 7); ctx.stroke();
      ctx.restore();
    };
    if (r.sourceHover) mark(r.sourceHover, true);
    else if (r.source) mark(r.source, false);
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
    if (sel && !isGroup(sel) && sel.visible && !sel.locked) {
      const hs = hitHandle(sel, p.x, p.y, hitR(), 34 / V().zoom);
      if (hs === 'rot') return rotateDrag(sel);
      if (hs) return resizeDrag(sel, hs);
    }
    const hit = pickLeaf(st.layers, p.x, p.y);
    if (sel && isGroup(sel) && !effectivelyLocked(st.layers, sel) && hit && subtreeIds(st.layers, sel.id).has(hit.id)) return moveGroupDrag(sel, p);
    if (!hit) { editor.selectLayer(null); return null; }
    editor.selectLayer(hit.id);
    return moveDrag(hit, p);
  }

  function moveGroupDrag(group, p0) {
    let last = p0; let moved = false;
    return {
      move(p) {
        if (!moved && Math.hypot(p.x - p0.x, p.y - p0.y) * V().zoom < 3) return;
        moved = true;
        editor.moveGroup(group.id, p.x - last.x, p.y - last.y, { key: `gmove:${group.id}` });
        last = p;
      },
    };
  }

  // ── retouch brushes ──
  function startRetouch(p, e) {
    const r = ui.retouch;
    const needsSource = r.mode === 'clone' || r.mode === 'heal';
    if (needsSource && (e.altKey || r.settingSource)) {
      r.source = { x: p.x, y: p.y }; r.offset = null; r.settingSource = false; r.sourceHover = null;
      ui.emit('retouch'); editor.toast('Source set. Now paint where you want the copy.'); return null;
    }
    if (needsSource && !r.source) { editor.toast('Alt/Option-click to set the source point first (or press "Set source" and click).'); return null; }
    const layer = editor.retouchTarget(); if (!layer) return null;
    const blocked = retouchBlockedReason(layer);
    if (blocked) { editor.toast(blocked); return null; }
    const stroke = editor.beginRetouch(layer.id, {
      tool: r.mode, size: r.size, hardness: r.hardness, opacity: r.opacity, strength: r.strength, range: r.range, color: r.color, tolerance: r.tolerance,
      source: needsSource ? r.source : null, offset: needsSource && r.aligned ? r.offset : null,
      onOffset: (d) => { if (r.aligned) r.offset = d; },
    });
    if (!stroke) return null;
    stroke.down(p);
    return {
      move(q) { stroke.move(q); if (needsSource) { const o = r.aligned ? r.offset : { x: r.source.x - p.x, y: r.source.y - p.y }; if (o) r.sourceHover = { x: q.x + o.x, y: q.y + o.y }; } },
      up() { stroke.up(); r.sourceHover = null; ui.emit('retouch'); },
      cancel() { stroke.cancel(); r.sourceHover = null; },
    };
  }

  // ── selections ──
  function selMode(e, base) { return e.shiftKey && e.altKey ? 'intersect' : e.shiftKey ? 'add' : e.altKey ? 'subtract' : base; }
  function toMask(shape, p0, p1, points) {
    const sp0 = editor.selectionSpace(); const k = sp0.scale;
    if (shape === 'rect') return rectMask(sp0.width, sp0.height, p0.x * k, p0.y * k, p1.x * k, p1.y * k);
    if (shape === 'ellipse') return ellipseMask(sp0.width, sp0.height, p0.x * k, p0.y * k, p1.x * k, p1.y * k);
    return polygonMask(sp0.width, sp0.height, points.map((q) => ({ x: q.x * k, y: q.y * k })));
  }
  function startSelect(p, e) {
    const shape = ui.select.shape; const mode = selMode(e, ui.select.mode);
    if (shape === 'poly') {
      if (!ui.poly) ui.poly = { points: [p], mode };
      else {
        const f = ui.poly.points[0];
        if (ui.poly.points.length >= 3 && Math.hypot(p.x - f.x, p.y - f.y) <= hitR() * 1.3) { finishPolygon(); return null; }
        ui.poly.points.push(p);
      }
      return null;
    }
    ui.selPreview = { shape, p0: p, p1: p, points: [p] };
    return {
      move(q) {
        if (shape === 'lasso') { ui.selPreview.points.push(q); ui.selPreview.p1 = q; return; }
        ui.selPreview.p1 = q;
      },
      up() {
        const pv = ui.selPreview; ui.selPreview = null;
        if (!pv) return;
        const tiny = shape === 'lasso' ? pv.points.length < 4 : Math.hypot(pv.p1.x - pv.p0.x, pv.p1.y - pv.p0.y) * V().zoom < 3;
        if (tiny) { if (mode === 'replace') editor.selectNone(); return; }
        if (shape === 'lasso' && pv.points.length < 3) return;
        editor.combineSelection(toMask(shape, pv.p0, pv.p1, pv.points), mode);
      },
      cancel() { ui.selPreview = null; },
    };
  }
  function finishPolygon() {
    const pl = ui.poly; ui.poly = null;
    if (!pl || pl.points.length < 3) { schedule(); return false; }
    editor.combineSelection(toMask('poly', null, null, pl.points), pl.mode);
    schedule(); return true;
  }
  function cancelPolygon() { if (ui.poly) { ui.poly = null; schedule(); return true; } return false; }
  function startWand(p, e) {
    const w = ui.wand;
    const ok = editor.magicWand(p, { tolerance: w.tolerance, contiguous: w.contiguous, layerOnly: !w.sampleAll, mode: selMode(e, w.mode) });
    if (!ok && selMode(e, w.mode) === 'replace') editor.selectNone();
    return null;
  }

  /** Cut Out Object: a click on the photo adds an on-device "select object" effect at that spot. */
  function startPickObject(p) {
    const l = selectedLayer(editor.state);
    if (!l || l.type !== 'image') { editor.toast('Select a photo layer first, then click the object.'); return null; }
    if (l.locked) { editor.toast('This layer is locked.'); return null; }
    const sz = editor.sourceSize(l.id);
    if (!sz) return null;
    // crop-aware (a collage cell shows only part of the photo)
    const r = makeRasterMapper(l, sz.width, sz.height).toRaster(p.x, p.y);
    if (r.x < 0 || r.y < 0 || r.x >= sz.width || r.y >= sz.height) { editor.toast('Click on the photo itself.'); return null; }
    const round1 = (v) => Math.round(v * 10) / 10;
    editor.addEffect(l.id, 'select-object', { x: round1((r.x / sz.width) * 100), y: round1((r.y / sz.height) * 100) });
    editor.toast('Finding the object… the first time this downloads a small model (about 6 MB).');
    return null;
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
    const hit = pickLeaf(st.layers, p.x, p.y);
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
    else if (ui.tool === RETOUCH_TOOL) drag = startRetouch(p, e);
    else if (ui.tool === 'select') drag = startSelect(p, e);
    else if (ui.tool === 'wand') drag = startWand(p, e);
    else if (ui.tool === 'pickobject') drag = startPickObject(p);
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
    if (ui.tool === RETOUCH_TOOL) {
      const r = ui.retouch;
      r.sourceHover = r.aligned && r.offset && r.source ? { x: p.x + r.offset.x, y: p.y + r.offset.y } : null;
    }
    if (brushOptions(ui) || ui.poly) schedule();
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
      const hs = sel && !isGroup(sel) && !sel.locked && sel.visible ? hitHandle(sel, p.x, p.y, hitR(), 34 / V().zoom) : null;
      if (hs === 'rot') c = 'crosshair'; else if (hs) c = HANDLE_CURSORS[hs]; else c = pickLeaf(editor.state.layers, p.x, p.y) ? 'move' : 'default';
    } else if (ui.tool === 'text') c = 'text';
    else if (ui.tool === 'crop') c = 'crosshair';
    else if (brushOptions(ui)) c = 'none';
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
    if (ui.tool === 'select' && ui.select.shape === 'poly') { if (ui.poly && ui.poly.points.length > 3) ui.poly.points.pop(); finishPolygon(); return; }
    if (ui.tool !== 'move') return;
    const hit = pickLeaf(editor.state.layers, ...Object.values(evCanvas(e)));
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
      syncAnts(); schedule();
    }),
    ui.on((t) => { if (t === 'tool' && ui.tool === 'crop') initCrop(); if (t === 'tool' || t === 'compare' || t === 'redraw') { beforeDirty = true; schedule(); } }),
  ];

  return {
    el, fit, zoomAt, schedule, markScene, finishPolygon, cancelPolygon,
    setSpace(v) { spaceDown = v; updateCursor(ui.hover || { x: 0, y: 0 }); },
    zoomBy: (f) => zoomAt(f),
    zoom100: () => zoomAt(1, cssW / 2, cssH / 2, true),
    initCrop,
    applyCrop() {
      const r = ui.crop.rect; if (!r) return;
      editor.cropCanvas(r); ui.crop.rect = null; ui.setTool('move'); fit();
    },
    destroy() { ro.disconnect(); offs.forEach((f) => f()); cancelAnimationFrame(raf); clearInterval(antsTimer); },
  };
}
