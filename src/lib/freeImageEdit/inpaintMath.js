/**
 * Free object removal — the pure maths around the LaMa inpainting model.
 *
 * LaMa takes a fixed 512×512 picture + mask and returns the picture with the
 * masked area filled in. A photo is rarely 512×512, so we cut a square window
 * around the painted area (with surrounding context), run the model on that,
 * and blend the result back into the ORIGINAL picture only where the mask was
 * painted (feathered), so the rest of the photo is never touched or resampled.
 *
 * Pictures are `{ data: RGBA Uint8ClampedArray, width, height }`; masks are a
 * `Uint8Array` of width*height (0 = keep, >0 = remove).
 */
import { sampleBilinear } from './pixels.js';

export const MODEL_SIZE = 512;

/** Bounding box of the painted pixels, or null when nothing is painted. */
export function maskBounds(mask, width, height) {
  let x0 = width; let y0 = height; let x1 = -1; let y1 = -1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (mask[y * width + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * The square window (in picture pixels, may hang over the edge) that holds the
 * painted area plus `context` × its size of surroundings on each side. Never
 * smaller than `minSize` so tiny scratches still get enough context.
 */
export function planInpaintWindow(bounds, { context = 0.6, minSize = 160 } = {}) {
  const side = Math.max(bounds.width, bounds.height);
  const size = Math.max(minSize, Math.round(side * (1 + context * 2)));
  const cx = (bounds.x0 + bounds.x1 + 1) / 2; const cy = (bounds.y0 + bounds.y1 + 1) / 2;
  return { x: Math.round(cx - size / 2), y: Math.round(cy - size / 2), size };
}

/** Grow the painted area by `radius` px (square structuring element, separable). */
export function dilateMask(mask, width, height, radius) {
  const r = Math.max(0, Math.round(radius));
  if (!r) return new Uint8Array(mask);
  const tmp = new Uint8Array(mask.length); const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    let hit = 0; for (let k = Math.max(0, x - r); k <= Math.min(width - 1, x + r); k += 1) if (mask[y * width + k]) { hit = 1; break; }
    tmp[y * width + x] = hit;
  }
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    let hit = 0; for (let k = Math.max(0, y - r); k <= Math.min(height - 1, y + r); k += 1) if (tmp[k * width + x]) { hit = 1; break; }
    out[y * width + x] = hit;
  }
  return out;
}

/** Soft 0..1 version of a binary mask (box blur of radius `r`, two passes). */
export function featherMask(mask, width, height, radius) {
  const r = Math.max(0, Math.round(radius));
  const a = Float32Array.from(mask, (v) => (v ? 1 : 0));
  if (!r) return a;
  const b = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let y = 0; y < height; y += 1) { let sum = 0; for (let k = -r; k <= r; k += 1) sum += a[y * width + Math.min(width - 1, Math.max(0, k))];
      for (let x = 0; x < width; x += 1) { b[y * width + x] = sum / (2 * r + 1); sum += a[y * width + Math.min(width - 1, x + r + 1)] - a[y * width + Math.max(0, x - r)]; } }
    for (let x = 0; x < width; x += 1) { let sum = 0; for (let k = -r; k <= r; k += 1) sum += b[Math.min(height - 1, Math.max(0, k)) * width + x];
      for (let y = 0; y < height; y += 1) { a[y * width + x] = sum / (2 * r + 1); sum += b[Math.min(height - 1, y + r + 1) * width + x] - b[Math.max(0, y - r) * width + x]; } }
  }
  return a; // each pass blurs a → b horizontally then b → a vertically, so the result is back in `a`
}

/**
 * Build the two model inputs for a window: the picture resampled to 512×512
 * as planar RGB floats in 0..1 (channel-first), and the mask as 0/1.
 * Parts of the window outside the picture repeat the nearest edge pixel and are never masked.
 */
export function buildModelInputs(img, mask, win, size = MODEL_SIZE) {
  const plane = size * size;
  const rgb = new Float32Array(plane * 3); const m = new Float32Array(plane);
  const k = win.size / size; const px = [0, 0, 0, 0];
  for (let v = 0; v < size; v += 1) for (let u = 0; u < size; u += 1) {
    const sx = win.x + (u + 0.5) * k - 0.5; const sy = win.y + (v + 0.5) * k - 0.5;
    sampleBilinear(img, sx, sy, px);
    const i = v * size + u; rgb[i] = px[0] / 255; rgb[plane + i] = px[1] / 255; rgb[2 * plane + i] = px[2] / 255;
    const mx = Math.round(sx); const my = Math.round(sy);
    if (mx >= 0 && my >= 0 && mx < img.width && my < img.height && mask[my * img.width + mx]) m[i] = 1;
  }
  return { rgb, mask: m };
}

/**
 * Blend the model output back into the original picture. `output` is planar
 * RGB at size×size with values 0..255 (LaMa's output scale) — pass `scale`
 * 255 for 0..1 outputs. Only pixels inside the feathered mask change.
 */
export function compositeInpaint(img, output, win, mask, { size = MODEL_SIZE, feather = 4, scale = 1, grow = 3 } = {}) {
  const out = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
  const grown = dilateMask(mask, img.width, img.height, grow);
  const soft = featherMask(grown, img.width, img.height, feather);
  const plane = size * size; const k = size / win.size;
  const x0 = Math.max(0, win.x); const y0 = Math.max(0, win.y);
  const x1 = Math.min(img.width, win.x + win.size); const y1 = Math.min(img.height, win.y + win.size);
  const ch = [0, 0, 0];
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
    const a = soft[y * img.width + x];
    if (a <= 0) continue;
    // bilinear sample of the model output
    const fx = Math.min(size - 1, Math.max(0, (x - win.x + 0.5) * k - 0.5)); const fy = Math.min(size - 1, Math.max(0, (y - win.y + 0.5) * k - 0.5));
    const ix = Math.floor(fx); const iy = Math.floor(fy); const jx = Math.min(size - 1, ix + 1); const jy = Math.min(size - 1, iy + 1); const tx = fx - ix; const ty = fy - iy;
    for (let c = 0; c < 3; c += 1) {
      const o = c * plane;
      ch[c] = ((output[o + iy * size + ix] * (1 - tx) + output[o + iy * size + jx] * tx) * (1 - ty) + (output[o + jy * size + ix] * (1 - tx) + output[o + jy * size + jx] * tx) * ty) * scale;
    }
    const i = (y * img.width + x) * 4;
    for (let c = 0; c < 3; c += 1) out.data[i + c] = img.data[i + c] * (1 - a) + ch[c] * a;
  }
  return out;
}

/** Convert a paint canvas/ImageData (any alpha > 0 = painted) into a binary mask. */
export function strokesToMask(rgba, width, height) {
  const m = new Uint8Array(width * height);
  for (let i = 0; i < m.length; i += 1) m[i] = rgba[i * 4 + 3] > 8 ? 1 : 0;
  return m;
}
