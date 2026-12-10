/** Layer geometry: transforms, hit-testing, handles, resize/rotate maths (pure). */

const D2R = Math.PI / 180;

export const HANDLES = {
  tl: [-1, -1], t: [0, -1], tr: [1, -1], r: [1, 0], br: [1, 1], b: [0, 1], bl: [-1, 1], l: [-1, 0],
};
export const HANDLE_CURSORS = {
  tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize', t: 'ns-resize', b: 'ns-resize', l: 'ew-resize', r: 'ew-resize',
};

export function rotatePoint(x, y, deg) {
  const c = Math.cos(deg * D2R); const s = Math.sin(deg * D2R);
  return { x: x * c - y * s, y: x * s + y * c };
}

/** Canvas point -> position relative to the layer centre in the layer's un-rotated frame. */
export function toLocal(layer, px, py) {
  return rotatePoint(px - layer.x, py - layer.y, -(layer.rotation || 0));
}

/** Layer-local (centre origin, un-rotated) -> canvas point. */
export function fromLocal(layer, lx, ly) {
  const r = rotatePoint(lx, ly, layer.rotation || 0);
  return { x: layer.x + r.x, y: layer.y + r.y };
}

export function layerCorners(layer) {
  const hw = layer.w / 2; const hh = layer.h / 2;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => fromLocal(layer, x, y));
}

export function layerBounds(layer) {
  const c = layerCorners(layer);
  const xs = c.map((p) => p.x); const ys = c.map((p) => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** How far a layer's drop shadow reaches beyond its box, per side (px; 0 when it has none). */
export function shadowExtent(layer) {
  const sh = layer && layer.shadow;
  if (!sh || !sh.enabled) return { left: 0, right: 0, top: 0, bottom: 0 };
  const b = Math.max(0, sh.blur || 0); const ox = sh.offsetX || 0; const oy = sh.offsetY || 0;
  return { left: Math.max(0, b - ox), right: Math.max(0, b + ox), top: Math.max(0, b - oy), bottom: Math.max(0, b + oy) };
}

export function hitLayer(layer, px, py, pad = 0) {
  const l = toLocal(layer, px, py);
  return Math.abs(l.x) <= layer.w / 2 + pad && Math.abs(l.y) <= layer.h / 2 + pad;
}

/** Top-most visible, unlocked layer under the point (layers are bottom -> top). */
export function pickLayer(layers, px, py) {
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    const l = layers[i];
    if (l.visible && !l.locked && hitLayer(l, px, py)) return l;
  }
  return null;
}

/** Handle positions in canvas coordinates; `rotOffset` is the rotate-knob distance in canvas px. */
export function handlePoints(layer, rotOffset = 30) {
  const out = {};
  Object.entries(HANDLES).forEach(([k, [hx, hy]]) => { out[k] = fromLocal(layer, (hx * layer.w) / 2, (hy * layer.h) / 2); });
  out.rot = fromLocal(layer, 0, -layer.h / 2 - rotOffset);
  return out;
}

/** Which handle (or 'rot') is within `radius` canvas px of the point. */
export function hitHandle(layer, px, py, radius, rotOffset = 30) {
  const pts = handlePoints(layer, rotOffset);
  let best = null; let bestD = radius;
  Object.entries(pts).forEach(([k, p]) => {
    const d = Math.hypot(p.x - px, p.y - py);
    if (d <= bestD) { best = k; bestD = d; }
  });
  return best;
}

/**
 * Resize an axis-aligned box centred on the origin by dragging `handle` to the local point.
 * The opposite edge/corner stays fixed (or the centre with `fromCenter`).
 * Returns the new size and how far the centre moved (in the same local frame).
 */
export function resizeBox(box, handle, point, { keepAspect = false, fromCenter = false, minSize = 4 } = {}) {
  const [hx, hy] = HANDLES[handle];
  const aspect = box.w / box.h || 1;
  let w = box.w; let h = box.h;
  const ax = fromCenter ? 0 : (-hx * box.w) / 2;
  const ay = fromCenter ? 0 : (-hy * box.h) / 2;
  if (fromCenter) {
    if (hx !== 0) w = Math.abs(point.x) * 2;
    if (hy !== 0) h = Math.abs(point.y) * 2;
  } else {
    if (hx !== 0) w = Math.abs(point.x - ax);
    if (hy !== 0) h = Math.abs(point.y - ay);
  }
  if (keepAspect) {
    if (hx !== 0 && hy !== 0) {
      const f = Math.max(w / box.w, h / box.h);
      w = box.w * f; h = box.h * f;
    } else if (hx !== 0) h = w / aspect;
    else w = h * aspect;
  }
  w = Math.max(minSize, w); h = Math.max(minSize, h);
  if (keepAspect) { // re-impose the ratio after clamping
    if (w / h > aspect) w = h * aspect; else h = w / aspect;
  }
  let dx = 0; let dy = 0;
  if (!fromCenter) {
    dx = hx !== 0 ? ax + (hx * w) / 2 : 0;
    dy = hy !== 0 ? ay + (hy * h) / 2 : 0;
  }
  return { w, h, dx, dy };
}

/** Resize a layer by a handle drag. Returns a patch { x, y, w, h }. */
export function resizeLayer(layer, handle, canvasPt, opts = {}) {
  const local = toLocal(layer, canvasPt.x, canvasPt.y);
  const r = resizeBox({ w: layer.w, h: layer.h }, handle, local, opts);
  const c = fromLocal(layer, r.dx, r.dy);
  return { x: c.x, y: c.y, w: r.w, h: r.h };
}

/** Rotation (degrees) that points the rotate knob at the pointer. */
export function rotationFromPoint(layer, canvasPt, snapDeg = 0) {
  let deg = Math.atan2(canvasPt.y - layer.y, canvasPt.x - layer.x) / D2R + 90;
  deg = ((deg + 540) % 360) - 180;
  if (snapDeg > 0) deg = Math.round(deg / snapDeg) * snapDeg;
  return Math.round(deg * 100) / 100;
}

/** Map a canvas point to pixel coordinates of a raster that is stretched over the layer box. */
export function canvasToRasterPx(layer, px, py, rasterW, rasterH) {
  const l = toLocal(layer, px, py);
  const lx = layer.flipX ? -l.x : l.x;
  const ly = layer.flipY ? -l.y : l.y;
  return { x: ((lx + layer.w / 2) / layer.w) * rasterW, y: ((ly + layer.h / 2) / layer.h) * rasterH };
}

/** Snap a moving layer centre to the canvas centre lines; returns {x,y,guideX,guideY}. */
export function snapToCanvasCenter(x, y, canvasW, canvasH, threshold) {
  const gx = Math.abs(x - canvasW / 2) <= threshold;
  const gy = Math.abs(y - canvasH / 2) <= threshold;
  return { x: gx ? canvasW / 2 : x, y: gy ? canvasH / 2 : y, guideX: gx, guideY: gy };
}

/** Place a layer box on one of nine canvas anchors with a margin. */
export function anchorPosition(layer, anchor, canvasW, canvasH, margin = 0) {
  const [v, h] = String(anchor).split('-'); // e.g. 'top-left', 'center-center'
  const bw = layer.w; const bh = layer.h;
  const x = h === 'left' ? margin + bw / 2 : h === 'right' ? canvasW - margin - bw / 2 : canvasW / 2;
  const y = v === 'top' ? margin + bh / 2 : v === 'bottom' ? canvasH - margin - bh / 2 : canvasH / 2;
  return { x, y };
}

// ── crop rectangles ───────────────────────────────────────────────────────

export const CROP_ASPECTS = ['Free', 'Original', '1:1', '4:5', '3:4', '4:3', '3:2', '16:9', '9:16'];

/** Numeric w/h for an aspect label, or null for Free. */
export function aspectValue(label, w, h) {
  if (label === 'Free' || !label) return null;
  if (label === 'Original') return w / h;
  const m = /^(\d+):(\d+)$/.exec(label);
  return m ? Number(m[1]) / Number(m[2]) : null;
}

/** Largest rect of the given aspect centred inside `rect` (or `rect` unchanged for Free). */
export function fitRectToAspect(rect, aspect) {
  if (!aspect) return { ...rect };
  let w = rect.w; let h = w / aspect;
  if (h > rect.h) { h = rect.h; w = h * aspect; }
  return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h };
}

export function clampRect(rect, bounds) {
  const w = Math.min(rect.w, bounds.w); const h = Math.min(rect.h, bounds.h);
  return { x: Math.min(Math.max(rect.x, bounds.x), bounds.x + bounds.w - w), y: Math.min(Math.max(rect.y, bounds.y), bounds.y + bounds.h - h), w, h };
}

/** Cover-fit crop (fractions of the source) so a w x h source fills a cw x ch cell. */
export function coverCrop(srcW, srcH, cellW, cellH, focusX = 0.5, focusY = 0.5) {
  const sa = srcW / srcH; const ca = cellW / cellH;
  let w = 1; let h = 1;
  if (sa > ca) w = ca / sa; else h = sa / ca;
  return { x: (1 - w) * focusX, y: (1 - h) * focusY, w, h };
}
