// src/lib/thumbnailCore/canvas.js
//
// Canvas plumbing shared by every thumbnail renderer (Video Outreach, the Thumbnail Designer, bulk, the render worker).
// Works with a normal <canvas> on the page and with OffscreenCanvas inside a Web Worker, so the same drawing code runs in both.

/** True when this browser can draw on an OffscreenCanvas (needed to render inside a worker). */
export const hasOffscreenCanvas = () => typeof OffscreenCanvas === 'function';

/** True when a page (not a worker) is running this code. */
export const hasDom = () => typeof document !== 'undefined' && typeof document.createElement === 'function';

/**
 * A drawing surface of w × h. A <canvas> where there is a page, an OffscreenCanvas in a worker.
 * `offscreen: true` asks for an OffscreenCanvas on a page too (when the browser has one).
 */
export function makeCanvas(width, height, { offscreen = false } = {}) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if ((offscreen || !hasDom()) && hasOffscreenCanvas()) return new OffscreenCanvas(w, h);
  if (!hasDom()) throw new Error('Drawing is not supported here.');
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** The 2D context of a surface, or an error that says so in plain words. */
export function get2d(canvas, options) {
  const ctx = canvas.getContext('2d', options);
  if (!ctx) throw new Error('Drawing is not supported in this browser.');
  return ctx;
}

/**
 * The surface as an image file. Resolves null when the browser cannot make that type (the caller then tries another),
 * so the same function serves a <canvas> and an OffscreenCanvas.
 */
export function canvasToBlob(canvas, type = 'image/png', quality) {
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type, quality }).catch(() => null);
  return new Promise((resolve) => { try { canvas.toBlob((b) => resolve(b || null), type, quality); } catch { resolve(null); } });
}

/** Same as canvasToBlob, but a failure is an error with `message`. */
export async function canvasToBlobOrThrow(canvas, type, quality, message = 'Could not make the thumbnail.') {
  const blob = await canvasToBlob(canvas, type, quality);
  if (!blob) throw new Error(message);
  return blob;
}
