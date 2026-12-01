/**
 * Free image editing — canvas operations. Everything here runs in the browser
 * on the user's own device: no API key, no upload, no credits.
 */
import { planReframe, planWatermark } from './geometry.js';

/** A friendly Error whose message is safe to show to the user. */
export class FreeEditError extends Error {
  constructor(message, code = 'failed') {
    super(message);
    this.name = 'FreeEditError';
    this.code = code;
  }
}

export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export async function canvasToBlob(canvas, type = 'image/png', quality = 0.95) {
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new FreeEditError('Could not save the result.'))), type, quality));
}

/** Read any image URL (blob:, data:, https:) into a Blob. */
export async function loadBlob(url) {
  if (!url) throw new FreeEditError('There is no image to edit.', 'no-source');
  try {
    const res = await fetch(url);
    if (!res.ok) throw new FreeEditError(`The image could not be loaded (HTTP ${res.status}).`, 'load');
    return await res.blob();
  } catch (err) {
    if (err instanceof FreeEditError) throw err;
    // A cross-origin image whose server does not allow it surfaces as a bare TypeError.
    throw new FreeEditError('This image could not be read in the browser (the site hosting it does not allow it). Download it and upload the file instead.', 'blocked');
  }
}

export async function blobToBitmap(blob) {
  try {
    return await createImageBitmap(blob);
  } catch {
    // PSD / TIFF / HEIC: not something the browser decodes by itself. Only tried after the normal path failed.
    try {
      const { decodeAnyImage } = await import('./importFormats.js');
      const decoded = await decodeAnyImage(blob);
      return typeof decoded.close === 'function' ? decoded : await createImageBitmap(decoded);
    } catch (err) {
      if (err instanceof FreeEditError && err.code !== 'unsupported-format') throw err;
    }
    throw new FreeEditError('This file is not an image the browser can open. Try a JPG, PNG or WebP.', 'decode');
  }
}

/** Does the bitmap have any see-through pixels? */
export function hasTransparency(bitmap) {
  const c = makeCanvas(bitmap.width, bitmap.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0);
  const { data } = g.getImageData(0, 0, bitmap.width, bitmap.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

/** Output format for an edited picture: keep transparency, otherwise keep JPEG as JPEG. */
export function pickOutputType(sourceType, transparent) {
  if (transparent) return 'image/png';
  return /jpe?g/i.test(sourceType || '') ? 'image/jpeg' : 'image/png';
}

/** Reframe to a new aspect ratio (see planReframe for the fill modes). */
export async function reframeBitmap(bitmap, { aspect_ratio = '1:1', fill = 'blur' } = {}) {
  const plan = planReframe(bitmap.width, bitmap.height, aspect_ratio, fill);
  const canvas = makeCanvas(plan.outW, plan.outH);
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  if (fill === 'color') {
    g.fillStyle = '#000';
    g.fillRect(0, 0, plan.outW, plan.outH);
  } else if (plan.cover) {
    // Blur a small copy of the picture, then enlarge it: cheap and smooth.
    const small = makeCanvas(Math.max(1, Math.round(plan.outW / 16)), Math.max(1, Math.round(plan.outH / 16)));
    const sg = small.getContext('2d');
    sg.drawImage(bitmap, 0, 0, small.width, small.height);
    g.drawImage(small, plan.cover.dx, plan.cover.dy, plan.cover.dw, plan.cover.dh);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 0, plan.outW, plan.outH);
  }
  const d = plan.draw;
  g.drawImage(bitmap, d.sx, d.sy, d.sw, d.sh, d.dx, d.dy, d.dw, d.dh);
  return { canvas, width: plan.outW, height: plan.outH, transparent: false };
}

/** Put a logo/watermark over a picture. */
export async function watermarkBitmap(base, mark, options = {}) {
  const p = planWatermark(base.width, base.height, mark.width, mark.height, options);
  const canvas = makeCanvas(base.width, base.height);
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(base, 0, 0);
  g.globalAlpha = p.alpha;
  g.drawImage(mark, p.x, p.y, p.w, p.h);
  g.globalAlpha = 1;
  return { canvas, width: base.width, height: base.height, transparent: false };
}

/**
 * Mild unsharp mask on RGB (alpha untouched): out = in + amount * (in - blur3x3).
 * Brings back some crispness after a smooth enlargement.
 */
export function sharpenImageData(img, amount = 0.6) {
  const { width: w, height: h, data } = img;
  const src = new Uint8ClampedArray(data);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            sum += src[(yy * w + xx) * 4 + c];
            n += 1;
          }
        }
        const v = src[i + c];
        data[i + c] = v + amount * (v - sum / n);
      }
    }
  }
  return img;
}

/**
 * Fast upscale (2x or 4x): smooth enlargement in 2x steps, then a light
 * sharpen. Instant, any size within the output cap, no model download.
 */
export async function quickUpscaleBitmap(bitmap, factor = 2) {
  let current = bitmap;
  let w = bitmap.width;
  let h = bitmap.height;
  for (let step = 0; step < Math.log2(factor); step += 1) {
    w *= 2;
    h *= 2;
    const next = makeCanvas(w, h);
    const g = next.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(current, 0, 0, w, h);
    current = next;
  }
  const g = current.getContext('2d', { willReadFrequently: true });
  g.putImageData(sharpenImageData(g.getImageData(0, 0, w, h)), 0, 0);
  return { canvas: current, width: w, height: h };
}

// ── bridge between canvas/bitmaps and the pure pixel engine ───────────────

/** Read a bitmap into a `{ data, width, height }` picture the pixel engine understands. */
export function bitmapToPixels(bitmap) {
  const c = makeCanvas(bitmap.width, bitmap.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0);
  const img = g.getImageData(0, 0, bitmap.width, bitmap.height);
  return { data: img.data, width: img.width, height: img.height };
}

/** Draw a pixel-engine picture onto a new canvas. */
export function pixelsToCanvas(pixels) {
  const c = makeCanvas(pixels.width, pixels.height);
  const g = c.getContext('2d');
  const img = g.createImageData(pixels.width, pixels.height);
  img.data.set(pixels.data);
  g.putImageData(img, 0, 0);
  return c;
}

/** Does the pixel picture have any see-through pixels? */
export function pixelsHaveAlpha(pixels) {
  for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] < 255) return true;
  return false;
}

/**
 * Read a black/white mask picture (white = selected) into a 0/1 array of
 * width*height, resizing it to the photo if the sizes differ.
 */
export async function maskFromBlob(maskBlob, width, height) {
  const bmp = await blobToBitmap(maskBlob);
  const c = makeCanvas(width, height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(bmp, 0, 0, width, height);
  bmp.close?.();
  const { data } = g.getImageData(0, 0, width, height);
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4 + 3] > 8 && (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3 > 127 ? 1 : 0;
  return mask;
}
