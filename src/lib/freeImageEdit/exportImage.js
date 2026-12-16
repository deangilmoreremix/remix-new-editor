/**
 * Free image editing — saving: format conversion, compression to a quality or
 * a target size, and raster → SVG. Runs in the browser; nothing is uploaded.
 */
import { makeCanvas, canvasToBlob, pixelsToCanvas, FreeEditError } from './canvasOps.js';
import { resizeImage } from './transforms.js';

export const FORMAT_TYPES = { JPEG: 'image/jpeg', PNG: 'image/png', WebP: 'image/webp', AVIF: 'image/avif' };
export const FORMAT_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg' };
export const extForType = (type) => FORMAT_EXT[type] || 'png';

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** "120 KB → 45 KB (63% smaller)" */
export function describeSavings(beforeBytes, afterBytes) {
  const pct = beforeBytes ? Math.round((1 - afterBytes / beforeBytes) * 100) : 0;
  const tail = pct > 0 ? `${pct}% smaller` : pct < 0 ? `${-pct}% larger` : 'same size';
  return `${formatBytes(beforeBytes)} → ${formatBytes(afterBytes)} (${tail})`;
}

/** Fill any see-through areas with a solid colour (JPEG has no transparency). */
function flatten(canvas, background) {
  const out = makeCanvas(canvas.width, canvas.height);
  const g = out.getContext('2d');
  g.fillStyle = background;
  g.fillRect(0, 0, out.width, out.height);
  g.drawImage(canvas, 0, 0);
  return out;
}

/**
 * Encode a canvas. If the browser cannot make the wanted format (AVIF is the
 * usual one) it falls back to WebP and says so in `note`.
 * Returns { blob, type, quality, note }.
 */
export async function encodeCanvas(canvas, { format = 'JPEG', quality = 82, targetKB = 0, background = 'White' } = {}) {
  let type = FORMAT_TYPES[format] || 'image/jpeg';
  let note = '';
  const src = type === 'image/jpeg' ? flatten(canvas, background === 'Black' ? '#000' : '#fff') : canvas;
  const lossy = type !== 'image/png';
  const encode = async (q) => {
    const blob = await canvasToBlob(src, type, q / 100);
    if (blob.type && blob.type !== type) {
      if (type === 'image/avif') { type = 'image/webp'; note = 'Your browser cannot make AVIF files, so this is a WebP.'; return encode(q); }
      throw new FreeEditError('Your browser could not make that file type. Try JPEG or PNG.', 'encode');
    }
    return blob;
  };
  let q = Math.min(100, Math.max(1, quality));
  let blob = await encode(q);
  if (lossy && targetKB > 0 && blob.size > targetKB * 1024) {
    let lo = 5; let hi = q; let best = null;
    for (let i = 0; i < 7; i += 1) {
      const mid = Math.round((lo + hi) / 2);
      const b = await encode(mid);
      if (b.size <= targetKB * 1024) { best = { blob: b, q: mid }; lo = mid + 1; } else hi = mid - 1;
      if (lo > hi) break;
    }
    if (best) { blob = best.blob; q = best.q; } else { blob = await encode(5); q = 5; note = `${note} It could not get under ${targetKB} KB without shrinking the picture.`.trim(); }
  }
  return { blob, type, quality: q, note };
}

/** Optionally shrink the longest side to `maxEdge` px before saving. */
export function limitLongestSide(pixels, maxEdge) {
  const m = Math.max(pixels.width, pixels.height);
  if (!(maxEdge > 0) || m <= maxEdge) return pixels;
  const k = maxEdge / m;
  return resizeImage(pixels, Math.round(pixels.width * k), Math.round(pixels.height * k));
}

/**
 * Raster → SVG with imagetracerjs (Unlicense). Works on a down-scaled copy
 * (`maxEdge`) so it stays fast; the SVG scales to any size anyway.
 */
export async function vectorizePixels(pixels, { colors = 8, detail = 5, smooth = 1, maxEdge = 640 } = {}) {
  const small = limitLongestSide(pixels, maxEdge);
  const mod = await import('imagetracerjs');
  const tracer = mod.default || mod;
  const d = Math.min(10, Math.max(1, detail));
  const svg = tracer.imagedataToSVG({ data: small.data, width: small.width, height: small.height }, {
    numberofcolors: Math.round(colors), colorsampling: 2, pathomit: Math.round(14 - d), ltres: 0.5 + (10 - d) * 0.25, qtres: 0.5 + (10 - d) * 0.25,
    blurradius: Math.min(5, Math.max(0, Math.round(smooth))), blurdelta: 20, strokewidth: 0, scale: 1, viewbox: true, desc: false,
  });
  return { svg, width: small.width, height: small.height };
}

export { pixelsToCanvas };
