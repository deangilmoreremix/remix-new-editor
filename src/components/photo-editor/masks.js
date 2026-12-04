/** Mask helpers (pure maths on RGBA arrays + sizing). Masks are canvases whose ALPHA is visibility. */

export const MASK_CAP = 1280;
export const PAINT_CAP = 1600;

/** Raster size (integer px) for a box, longest side capped. */
export function rasterSizeFor(w, h, cap = MASK_CAP) {
  const f = Math.min(1, cap / Math.max(w, h, 1));
  return { width: Math.max(1, Math.round(w * f)), height: Math.max(1, Math.round(h * f)) };
}

/** Invert the alpha channel of RGBA data in place and return it. */
export function invertMaskData(data) {
  for (let i = 3; i < data.length; i += 4) data[i] = 255 - data[i];
  return data;
}

/** Multiply the alpha of `data` by the alpha of `mask` (same size), optionally inverted. */
export function applyMaskData(data, mask, invert = false) {
  for (let i = 3; i < data.length; i += 4) {
    const m = invert ? 255 - mask[i] : mask[i];
    data[i] = Math.round((data[i] * m) / 255);
  }
  return data;
}

/** Share of a mask that is visible (0..1), for UI hints and tests. */
export function maskCoverage(data) {
  let s = 0; let n = 0;
  for (let i = 3; i < data.length; i += 4) { s += data[i]; n += 1; }
  return n ? s / n / 255 : 0;
}
