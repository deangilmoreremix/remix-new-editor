/**
 * Free image editing — geometry. Crop, resize, rotate, flip, straighten, skew,
 * perspective, rounded corners, borders and shadows. Pure functions on
 * `{ data, width, height }` pictures (see pixels.js); each returns a NEW image.
 */
import { createImage, cloneImage, warpImage, sampleBilinear, parseColor, gaussianBlur } from './pixels.js';
import { parseRatio } from './geometry.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rad = (deg) => (deg * Math.PI) / 180;

// ── crop ───────────────────────────────────────────────────────────────────

/** Copy a rectangle (pixels) out of the picture. The rectangle is clamped to the picture. */
export function cropImage(img, { x = 0, y = 0, width = img.width, height = img.height } = {}) {
  const x0 = clamp(Math.round(x), 0, img.width - 1); const y0 = clamp(Math.round(y), 0, img.height - 1);
  const w = clamp(Math.round(width), 1, img.width - x0); const h = clamp(Math.round(height), 1, img.height - y0);
  const out = createImage(w, h);
  for (let row = 0; row < h; row += 1) {
    const s = ((y0 + row) * img.width + x0) * 4;
    out.data.set(img.data.subarray(s, s + w * 4), row * w * 4);
  }
  return out;
}

/**
 * The crop rectangle for an aspect ratio ("16:9", or "original"), zoomed in by
 * `zoom` % (100 = largest possible) and centred on `focusX/focusY` (0..100 %).
 */
export function planCrop(width, height, ratio = 'original', { zoom = 100, focusX = 50, focusY = 50 } = {}) {
  let target = width / height;
  if (ratio && !/^orig/i.test(ratio)) { const r = parseRatio(ratio); target = r.w / r.h; }
  let cw = width; let ch = height;
  if (width / height > target) cw = height * target; else ch = width / target;
  const z = Math.max(100, Number(zoom) || 100) / 100;
  cw /= z; ch /= z;
  const x = clamp(((focusX / 100) * width) - cw / 2, 0, width - cw);
  const y = clamp(((focusY / 100) * height) - ch / 2, 0, height - ch);
  return { x, y, width: cw, height: ch };
}

// ── resize ─────────────────────────────────────────────────────────────────

function halve(img) {
  const w = Math.max(1, img.width >> 1); const h = Math.max(1, img.height >> 1);
  const out = createImage(w, h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const x1 = Math.min(img.width - 1, x * 2 + 1); const y1 = Math.min(img.height - 1, y * 2 + 1);
    for (let c = 0; c < 4; c += 1) {
      out.data[(y * w + x) * 4 + c] = (img.data[(y * 2 * img.width + x * 2) * 4 + c] + img.data[(y * 2 * img.width + x1) * 4 + c]
        + img.data[(y1 * img.width + x * 2) * 4 + c] + img.data[(y1 * img.width + x1) * 4 + c]) / 4;
    }
  }
  return out;
}

/** Resize to width×height. Big reductions average pixels first so detail is not lost to aliasing. */
export function resizeImage(img, width, height) {
  const w = Math.max(1, Math.round(width)); const h = Math.max(1, Math.round(height));
  if (w === img.width && h === img.height) return cloneImage(img);
  let src = img;
  while (src.width / 2 >= w && src.height / 2 >= h && src.width > 1 && src.height > 1) src = halve(src);
  const out = createImage(w, h); const px = [0, 0, 0, 0];
  const sx = src.width / w; const sy = src.height / h;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    sampleBilinear(src, (x + 0.5) * sx - 0.5, (y + 0.5) * sy - 0.5, px);
    const i = (y * w + x) * 4; out.data[i] = px[0]; out.data[i + 1] = px[1]; out.data[i + 2] = px[2]; out.data[i + 3] = px[3];
  }
  return out;
}

/**
 * The size for a resize request.
 * mode: 'percent' (value=% of original), 'edge' (longest side = value px),
 * 'exact' (width/height; if only one is given or `keepAspect`, the other follows).
 */
export function planResize(srcW, srcH, { mode = 'percent', percent = 100, edge = 1080, width = 0, height = 0, keepAspect = true, noUpscale = false } = {}) {
  let w; let h;
  if (mode === 'edge') { const k = edge / Math.max(srcW, srcH); w = srcW * k; h = srcH * k; }
  else if (mode === 'exact') {
    if (width > 0 && height > 0 && !keepAspect) { w = width; h = height; }
    else if (width > 0 && height > 0) { const k = Math.min(width / srcW, height / srcH); w = srcW * k; h = srcH * k; }
    else if (width > 0) { w = width; h = (srcH * width) / srcW; }
    else if (height > 0) { h = height; w = (srcW * height) / srcH; }
    else { w = srcW; h = srcH; }
  } else { const k = Math.max(1, percent) / 100; w = srcW * k; h = srcH * k; }
  if (noUpscale && (w > srcW || h > srcH)) { w = srcW; h = srcH; }
  return { width: clamp(Math.round(w), 1, 16384), height: clamp(Math.round(h), 1, 16384) };
}

// ── rotate, flip ───────────────────────────────────────────────────────────

export function flipImage(img, { horizontal = false, vertical = false } = {}) {
  if (!horizontal && !vertical) return cloneImage(img);
  const { width: w, height: h } = img; const out = createImage(w, h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const sx = horizontal ? w - 1 - x : x; const sy = vertical ? h - 1 - y : y;
    const s = (sy * w + sx) * 4; const d = (y * w + x) * 4;
    out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2]; out.data[d + 3] = img.data[s + 3];
  }
  return out;
}

function rotate90(img, turns) {
  const t = ((turns % 4) + 4) % 4;
  if (t === 0) return cloneImage(img);
  const { width: w, height: h } = img;
  const out = t === 2 ? createImage(w, h) : createImage(h, w);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    let nx; let ny;
    if (t === 1) { nx = h - 1 - y; ny = x; } else if (t === 2) { nx = w - 1 - x; ny = h - 1 - y; } else { nx = y; ny = w - 1 - x; }
    const s = (y * w + x) * 4; const d = (ny * out.width + nx) * 4;
    out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2]; out.data[d + 3] = img.data[s + 3];
  }
  return out;
}

/**
 * Rotate by any angle (degrees, clockwise). Multiples of 90 are lossless.
 * expand: grow the canvas so nothing is cut off (the corners become transparent);
 * otherwise the canvas keeps its size.
 */
export function rotateImage(img, degrees = 0, { expand = true } = {}) {
  const deg = ((degrees % 360) + 360) % 360;
  if (deg % 90 === 0) return rotate90(img, deg / 90);
  const a = rad(deg); const cos = Math.cos(a); const sin = Math.sin(a);
  const { width: w, height: h } = img;
  const outW = expand ? Math.ceil(Math.abs(w * cos) + Math.abs(h * sin)) : w;
  const outH = expand ? Math.ceil(Math.abs(w * sin) + Math.abs(h * cos)) : h;
  const cx = w / 2; const cy = h / 2; const ox = outW / 2; const oy = outH / 2;
  return warpImage(img, (x, y) => {
    const dx = x + 0.5 - ox; const dy = y + 0.5 - oy; // inverse rotation
    return [cx + dx * cos + dy * sin - 0.5, cy - dx * sin + dy * cos - 0.5];
  }, outW, outH);
}

/** Largest-area axis-aligned rectangle (centred) that fits inside a w×h picture rotated by `degrees`. */
export function largestInscribedRect(w, h, degrees) {
  const a = Math.abs(rad(((degrees % 180) + 180) % 180)); const ang = a > Math.PI / 2 ? Math.PI - a : a;
  if (ang < 1e-9) return { width: w, height: h };
  // The closed form below holds up to 45°. Past that, a w×h picture turned by θ is the same shape as an
  // h×w picture turned by 90°−θ, so solve that one instead.
  if (ang > Math.PI / 4) return largestInscribedRect(h, w, 90 - (ang * 180) / Math.PI);
  const sin = Math.sin(ang); const cos = Math.cos(ang);
  const widthIsLonger = w >= h; const sideLong = widthIsLonger ? w : h; const sideShort = widthIsLonger ? h : w;
  let wr; let hr;
  if (sideShort <= 2 * sin * cos * sideLong || Math.abs(sin - cos) < 1e-10) {
    const x = 0.5 * sideShort; wr = widthIsLonger ? x / sin : x / cos; hr = widthIsLonger ? x / cos : x / sin;
  } else {
    const cos2 = cos * cos - sin * sin; wr = (w * cos - h * sin) / cos2; hr = (h * cos - w * sin) / cos2;
  }
  return { width: Math.max(1, Math.floor(wr)), height: Math.max(1, Math.floor(hr)) };
}

/** Level a tilted horizon: rotate by `degrees`, then crop away the empty corners. */
export function straightenImage(img, degrees = 0) {
  if (!degrees) return cloneImage(img);
  const rotated = rotateImage(img, degrees, { expand: true });
  const r = largestInscribedRect(img.width, img.height, degrees);
  return cropImage(rotated, { x: (rotated.width - r.width) / 2, y: (rotated.height - r.height) / 2, width: r.width, height: r.height });
}

// ── skew, perspective ──────────────────────────────────────────────────────

/** Shear the picture. skewX/skewY in degrees (±60). The canvas grows to hold the result. */
export function skewImage(img, { skewX = 0, skewY = 0 } = {}) {
  const tx = Math.tan(rad(clamp(skewX, -60, 60))); const ty = Math.tan(rad(clamp(skewY, -60, 60)));
  if (!tx && !ty) return cloneImage(img);
  const { width: w, height: h } = img;
  const outW = Math.ceil(w + Math.abs(tx) * h); const outH = Math.ceil(h + Math.abs(ty) * w);
  const offX = tx < 0 ? -tx * h : 0; const offY = ty < 0 ? -ty * w : 0;
  const det = 1 - tx * ty;
  return warpImage(img, (x, y) => {
    const X = x - offX; const Y = y - offY; // forward: X = x0 + tx*y0, Y = y0 + ty*x0
    return [(X - tx * Y) / det, (Y - ty * X) / det];
  }, outW, outH);
}

/** Solve for the 3×3 homography taking each src[i] to dst[i] (4 points each). */
export function homography(src, dst) {
  const A = []; const b = [];
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = src[i]; const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c += 1) {
    let piv = c; for (let r = c + 1; r < 8; r += 1) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]];
    if (Math.abs(A[c][c]) < 1e-12) throw new Error('These corners do not make a valid shape.');
    for (let r = 0; r < 8; r += 1) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k += 1) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Straighten a four-cornered area of the picture into a rectangle (perspective
 * correction). `quad` is [topLeft, topRight, bottomRight, bottomLeft] in source pixels.
 */
export function perspectiveImage(img, quad, outW = img.width, outH = img.height) {
  const dst = [[0, 0], [outW - 1, 0], [outW - 1, outH - 1], [0, outH - 1]];
  const H = homography(dst, quad); // output → source
  return warpImage(img, (x, y) => {
    const d = H[6] * x + H[7] * y + 1;
    return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d];
  }, outW, outH);
}

/**
 * Keystone correction: vertical > 0 pulls the top edge's corners in (fixes a
 * building photographed from below), horizontal > 0 pulls the left edge in.
 * Both -50..50 (% of the side). The result is the same size.
 */
export function keystoneImage(img, { vertical = 0, horizontal = 0 } = {}) {
  if (!vertical && !horizontal) return cloneImage(img);
  const { width: w, height: h } = img;
  const dx = (clamp(vertical, -50, 50) / 100) * w / 2; const dy = (clamp(horizontal, -50, 50) / 100) * h / 2;
  // Source area to stretch into the full frame.
  const quad = [[dx > 0 ? dx : 0, dy > 0 ? dy : 0], [w - 1 - (dx > 0 ? dx : 0), dy < 0 ? -dy : 0], [w - 1 - (dx < 0 ? -dx : 0), h - 1 - (dy < 0 ? -dy : 0)], [dx < 0 ? -dx : 0, h - 1 - (dy > 0 ? dy : 0)]];
  return perspectiveImage(img, quad, w, h);
}

// ── corners, borders, shadow ───────────────────────────────────────────────

/** Round the corners (radius as % of the shorter side; 50 = circle/pill). Outside becomes transparent. */
export function roundCorners(img, radiusPercent = 12) {
  const { width: w, height: h } = img; const out = cloneImage(img);
  const r = (clamp(radiusPercent, 0, 50) / 100) * Math.min(w, h);
  if (r < 0.5) return out;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const cx = x + 0.5 < r ? r : x + 0.5 > w - r ? w - r : null; const cy = y + 0.5 < r ? r : y + 0.5 > h - r ? h - r : null;
    if (cx === null || cy === null) continue;
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d > r + 0.5) out.data[(y * w + x) * 4 + 3] = 0;
    else if (d > r - 0.5) out.data[(y * w + x) * 4 + 3] *= r + 0.5 - d;
  }
  return out;
}

/** Make the picture a circle/oval (corner radius 50 %). */
export const circleCrop = (img) => roundCorners(img, 50);

/**
 * Add a border. style: 'solid' | 'double' | 'polaroid' (wide bottom).
 * width in px; color hex.
 */
export function addBorder(img, { width = 24, color = '#ffffff', style = 'solid', innerColor = '#000000' } = {}) {
  const bw = Math.max(0, Math.round(width));
  if (!bw) return cloneImage(img);
  const bottom = style === 'polaroid' ? Math.round(bw * 3.2) : bw;
  const outW = img.width + bw * 2; const outH = img.height + bw + bottom;
  const c = parseColor(color, [255, 255, 255]); const ic = parseColor(innerColor, [0, 0, 0]);
  const out = createImage(outW, outH, [c[0], c[1], c[2], 255]);
  if (style === 'double') {
    const line = Math.max(1, Math.round(bw / 6)); const inset = Math.round(bw / 2);
    for (let y = 0; y < outH; y += 1) for (let x = 0; x < outW; x += 1) {
      const dEdge = Math.min(x, y, outW - 1 - x, outH - 1 - y);
      if (dEdge >= inset && dEdge < inset + line) { const i = (y * outW + x) * 4; out.data[i] = ic[0]; out.data[i + 1] = ic[1]; out.data[i + 2] = ic[2]; }
    }
  }
  for (let y = 0; y < img.height; y += 1) {
    for (let x = 0; x < img.width; x += 1) {
      const s = (y * img.width + x) * 4; const d = ((y + bw) * outW + x + bw) * 4; const a = img.data[s + 3] / 255;
      for (let k = 0; k < 3; k += 1) out.data[d + k] = img.data[s + k] * a + out.data[d + k] * (1 - a);
      out.data[d + 3] = 255;
    }
  }
  return out;
}

/** Add a soft drop shadow behind the picture (grows the canvas to hold it). */
export function dropShadow(img, { blur = 16, offsetX = 8, offsetY = 12, color = '#000000', opacity = 50, background = null } = {}) {
  const b = Math.min(200, Math.max(0, Math.round(blur))); const ox = Math.round(offsetX); const oy = Math.round(offsetY);
  const pad = b * 2;
  const left = pad + Math.max(0, -ox); const top = pad + Math.max(0, -oy); const right = pad + Math.max(0, ox); const bottom = pad + Math.max(0, oy);
  const outW = img.width + left + right; const outH = img.height + top + bottom;
  const bg = background ? parseColor(background) : null;
  const shadow = createImage(outW, outH); const col = parseColor(color); const k = clamp(opacity, 0, 100) / 100;
  for (let y = 0; y < img.height; y += 1) for (let x = 0; x < img.width; x += 1) {
    const a = img.data[(y * img.width + x) * 4 + 3];
    const d = ((y + top + oy) * outW + x + left + ox) * 4;
    shadow.data[d] = col[0]; shadow.data[d + 1] = col[1]; shadow.data[d + 2] = col[2]; shadow.data[d + 3] = a * k;
  }
  const soft = b ? gaussianBlur(shadow, b) : shadow;
  const out = bg ? createImage(outW, outH, [bg[0], bg[1], bg[2], 255]) : createImage(outW, outH);
  for (let i = 0; i < out.data.length; i += 4) { // shadow over background
    const sa = soft.data[i + 3] / 255; const ba = out.data[i + 3] / 255; const oa = sa + ba * (1 - sa);
    for (let c = 0; c < 3; c += 1) out.data[i + c] = oa ? (soft.data[i + c] * sa + out.data[i + c] * ba * (1 - sa)) / oa : 0;
    out.data[i + 3] = oa * 255;
  }
  for (let y = 0; y < img.height; y += 1) for (let x = 0; x < img.width; x += 1) { // picture over shadow
    const s = (y * img.width + x) * 4; const d = ((y + top) * outW + x + left) * 4;
    const pa = img.data[s + 3] / 255; const ba = out.data[d + 3] / 255; const oa = pa + ba * (1 - pa);
    for (let c = 0; c < 3; c += 1) out.data[d + c] = oa ? (img.data[s + c] * pa + out.data[d + c] * ba * (1 - pa)) / oa : 0;
    out.data[d + 3] = oa * 255;
  }
  return out;
}
