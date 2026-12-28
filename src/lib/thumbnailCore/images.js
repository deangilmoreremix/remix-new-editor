// src/lib/thumbnailCore/images.js
//
// Picture loading for thumbnails, the one version both Video Outreach and the Thumbnail Designer use.
// A picture is only returned when it is safe to export: data:/blob: addresses load directly, other addresses load with
// CORS, then as bytes (a direct fetch, then the app's same-origin download route, which is how a prospect's logo or
// website picture from a site that sends no CORS headers still loads); a picture that cannot be read as bytes is refused
// (never drawn and then failing at export).

import { loadImageBlob } from '../../features/personalization/shared/personalization/backgroundRemoval/loadImageBlob';

const decode = (src, crossOrigin) => new Promise((resolve, reject) => {
  const img = new Image();
  if (crossOrigin) img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('The picture could not be loaded.'));
  img.src = src;
});

export const NOT_EDITABLE_MESSAGE = 'This picture is hosted somewhere that does not allow editing it. Download it and upload it as a photo instead.';

/**
 * @param {string} src
 * @param {{ message?: string }} [opts] message: what to say when the picture cannot be used (callers that show it to people pass their own).
 * @returns {Promise<HTMLImageElement>}
 */
export async function loadImage(src, { message = NOT_EDITABLE_MESSAGE } = {}) {
  const s = String(src || '');
  if (!s) throw new Error(message);
  if (s.startsWith('data:') || s.startsWith('blob:')) {
    try { return await decode(s, false); } catch { throw new Error(message); }
  }
  try {
    return await decode(s, true);
  } catch {
    try {
      const blob = await loadImageBlob(s);
      if (!blob.type.startsWith('image/')) throw new Error('not an image');
      return await decode(URL.createObjectURL(blob), false);
    } catch {
      throw new Error(message);
    }
  }
}

/**
 * A picture as an ImageBitmap: decoded once, cheap to draw again and to hand to a worker.
 * Falls back to the picture itself where ImageBitmap is not available.
 */
export async function toBitmap(img) {
  if (typeof createImageBitmap !== 'function') return img;
  try { return await createImageBitmap(img); } catch { return img; }
}

/** Frees what toBitmap made (a no-op for anything else). */
export const releaseBitmap = (b) => { try { if (b && typeof b.close === 'function') b.close(); } catch { /* already released */ } };

/**
 * A small load cache: the same address is fetched and decoded once while it is in use, so a campaign of many contacts
 * that share a logo or background does not load it again for each one. A failure is never kept.
 */
export function createImageCache(load = loadImage, limit = 24) {
  const map = new Map();
  return {
    get(src) {
      if (map.has(src)) { const p = map.get(src); map.delete(src); map.set(src, p); return p; }
      const p = Promise.resolve().then(() => load(src)).catch((err) => { map.delete(src); throw err; });
      map.set(src, p);
      while (map.size > limit) map.delete(map.keys().next().value);
      return p;
    },
    clear() { map.clear(); },
    get size() { return map.size; },
  };
}

/** Natural size of anything drawable (image, bitmap, canvas, video frame). */
export const naturalSize = (img) => ({ w: (img.naturalWidth ?? img.videoWidth ?? img.width) || 1, h: (img.naturalHeight ?? img.videoHeight ?? img.height) || 1 });
