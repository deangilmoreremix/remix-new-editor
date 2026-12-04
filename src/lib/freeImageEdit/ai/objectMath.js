/**
 * Pure helpers around a selection mask (Uint8Array, width*height, 1 = selected):
 * clean-up, grow/shrink/feather (same approach as ../inpaintMath.js), cut-out and
 * preview. No DOM and no model, so they are unit-tested directly.
 */
import { dilateMask, featherMask, maskBounds } from '../inpaintMath.js';
import { cloneImage, parseColor } from '../pixels.js';
import { labelComponents } from './fieldMath.js';

export { maskBounds };

/** Accept either a bare mask or the `{ mask, width, height }` that selectObjectAt returns. */
export function normaliseMask(maskOrResult, opts = {}) {
  const mask = maskOrResult?.mask || maskOrResult;
  const width = opts.width ?? maskOrResult?.width; const height = opts.height ?? maskOrResult?.height;
  if (!mask || !width || !height || mask.length !== width * height) throw new Error('The selection does not match the picture size.');
  return { mask, width, height };
}

/** Shrink a binary mask by `radius` px (the opposite of dilateMask). */
export function erodeMask(mask, width, height, radius) {
  const inv = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i += 1) inv[i] = mask[i] ? 0 : 1;
  const grown = dilateMask(inv, width, height, radius);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i += 1) out[i] = grown[i] ? 0 : 1;
  return out;
}

/**
 * Grow (grow > 0) or shrink (grow < 0) the selection in px, then soften its edge by `feather` px.
 * Returns the soft alpha as Uint8ClampedArray 0..255.
 */
export function refineMask(maskOrResult, { width, height, feather = 0, grow = 0 } = {}) {
  const m = normaliseMask(maskOrResult, { width, height });
  let mask = m.mask;
  if (grow > 0) mask = dilateMask(mask, m.width, m.height, grow);
  else if (grow < 0) mask = erodeMask(mask, m.width, m.height, -grow);
  const soft = featherMask(mask, m.width, m.height, feather);
  const out = new Uint8ClampedArray(soft.length);
  for (let i = 0; i < soft.length; i += 1) out[i] = Math.round(soft[i] * 255);
  return out;
}

/** Keep only the parts of the selection that touch one of `points` (falls back to the largest part). */
export function keepSelectedParts(mask, width, height, points) {
  const comps = labelComponents(mask, width, height);
  if (comps.length <= 1) return mask;
  const labelOf = new Int32Array(mask.length).fill(-1);
  comps.forEach((c, k) => { for (const p of c.pixels) labelOf[p] = k; });
  const keep = new Set();
  for (const p of points) {
    const px = Math.min(width - 1, Math.max(0, Math.round(p.x))); const py = Math.min(height - 1, Math.max(0, Math.round(p.y)));
    if (labelOf[py * width + px] >= 0) keep.add(labelOf[py * width + px]);
  }
  if (!keep.size) { let best = 0; comps.forEach((c, k) => { if (c.pixels.length > comps[best].pixels.length) best = k; }); keep.add(best); }
  const out = new Uint8Array(mask.length);
  for (const k of keep) for (const p of comps[k].pixels) out[p] = 1;
  return out;
}

/** Bilinear-resize a soft 0..1 mask and threshold it into a 0/1 mask of the target size. */
export function resizeSoftMask(soft, sw, sh, w, h, threshold = 0.5) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / h - 0.5)); const y0 = Math.floor(fy); const y1 = Math.min(sh - 1, y0 + 1); const ty = fy - y0;
    for (let x = 0; x < w; x += 1) {
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / w - 0.5)); const x0 = Math.floor(fx); const x1 = Math.min(sw - 1, x0 + 1); const tx = fx - x0;
      const v = (soft[y0 * sw + x0] * (1 - tx) + soft[y0 * sw + x1] * tx) * (1 - ty) + (soft[y1 * sw + x0] * (1 - tx) + soft[y1 * sw + x1] * tx) * ty;
      out[y * w + x] = v >= threshold ? 1 : 0;
    }
  }
  return out;
}

/** Multiply a picture's alpha by `alpha` (0..255). Returns a new picture; colours are untouched. */
export function applyAlpha(img, alpha) {
  if (alpha.length !== img.width * img.height) throw new Error('The selection does not match the picture size.');
  const out = cloneImage(img); const o = out.data;
  for (let i = 0; i < alpha.length; i += 1) o[i * 4 + 3] = Math.round((o[i * 4 + 3] * alpha[i]) / 255);
  return out;
}

/** Crop a picture to a box ({x0,y0,width,height}) with optional padding. */
export function cropToBounds(img, bounds, pad = 0) {
  const x0 = Math.max(0, bounds.x0 - pad); const y0 = Math.max(0, bounds.y0 - pad);
  const x1 = Math.min(img.width, bounds.x0 + bounds.width + pad); const y1 = Math.min(img.height, bounds.y0 + bounds.height + pad);
  const w = x1 - x0; const h = y1 - y0; const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) out.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4);
  return { data: out, width: w, height: h };
}

/** Transparent cut-out of the selected object (pure part of maskToCutout). */
export function cutoutPixels(img, maskOrResult, { feather = 1, grow = 0, crop = false } = {}) {
  const m = normaliseMask(maskOrResult, { width: img.width, height: img.height });
  const alpha = refineMask(m, { feather, grow });
  const cut = applyAlpha(img, alpha);
  if (!crop) return cut;
  const b = maskBounds(m.mask, m.width, m.height);
  return b ? cropToBounds(cut, b, Math.ceil(feather) + Math.max(0, grow)) : cut;
}

/** Preview: tint the selection and draw an outline, dim the rest. */
export function highlightSelection(img, maskOrResult, { color = '#2dd4bf', dim = 0.35 } = {}) {
  const m = normaliseMask(maskOrResult, { width: img.width, height: img.height });
  const [cr, cg, cb] = parseColor(color, [45, 212, 191]);
  const out = cloneImage(img); const o = out.data; const { width: w, height: h } = img;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = y * w + x; const p = i * 4; const sel = m.mask[i];
    const edge = sel && (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !m.mask[i - 1] || !m.mask[i + 1] || !m.mask[i - w] || !m.mask[i + w]);
    if (edge) { o[p] = cr; o[p + 1] = cg; o[p + 2] = cb; } else if (sel) { o[p] = o[p] * 0.7 + cr * 0.3; o[p + 1] = o[p + 1] * 0.7 + cg * 0.3; o[p + 2] = o[p + 2] * 0.7 + cb * 0.3; } else { o[p] *= 1 - dim; o[p + 1] *= 1 - dim; o[p + 2] *= 1 - dim; }
  }
  return out;
}

/**
 * Colour-region flood fill from a seed (4-connected): grows over pixels that are close to the
 * seed's colour AND change smoothly step by step, so an edge stops it. Used to refine a selection
 * when the model's own answer under a "remove" click is the whole object.
 * `within` (optional Float32/Uint8 array): only grow where within[i] > 0.5.
 * Returns a Uint8Array region mask.
 */
export function floodRegion(img, seed, { step = 8, dist = 48, within = null } = {}) {
  const { width: w, height: h, data } = img;
  const sx = Math.min(w - 1, Math.max(0, Math.round(seed.x))); const sy = Math.min(h - 1, Math.max(0, Math.round(seed.y)));
  const mean = [0, 0, 0]; let cnt = 0;
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    const x = Math.min(w - 1, Math.max(0, sx + dx)); const y = Math.min(h - 1, Math.max(0, sy + dy));
    for (let c = 0; c < 3; c += 1) mean[c] += data[(y * w + x) * 4 + c]; cnt += 1;
  }
  for (let c = 0; c < 3; c += 1) mean[c] /= cnt;
  const out = new Uint8Array(w * h); const stack = [sy * w + sx]; out[sy * w + sx] = 1;
  const d2 = (i, ref) => { const dr = data[i * 4] - ref[0]; const dg = data[i * 4 + 1] - ref[1]; const db = data[i * 4 + 2] - ref[2]; return Math.sqrt(dr * dr + dg * dg + db * db); };
  const cur = [0, 0, 0];
  while (stack.length) {
    const p = stack.pop(); const x = p % w; const y = (p - x) / w;
    cur[0] = data[p * 4]; cur[1] = data[p * 4 + 1]; cur[2] = data[p * 4 + 2];
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx;
      if (out[q] || (within && within[q] <= 0.5)) continue;
      if (d2(q, cur) <= step && d2(q, mean) <= dist) { out[q] = 1; stack.push(q); }
    }
  }
  return out;
}
