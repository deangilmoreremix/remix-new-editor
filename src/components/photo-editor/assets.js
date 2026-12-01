/** Raster asset store: photos (immutable originals), masks and paint layers (copy-on-write). */
import { makeId } from './model.js';

export const PROXY_EDGE = 2400;
export const MAX_IMPORT_EDGE = 8192;

export const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

export function cloneCanvas(src) {
  const c = newCanvas(src.width, src.height);
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

export function createAssetStore() {
  const map = new Map();
  return {
    /** asset: { kind:'image'|'raster', source (ImageBitmap|canvas), width, height, blob?, mime? } */
    put(asset, id = makeId('a')) { map.set(id, { ...asset, id }); return id; },
    get: (id) => map.get(id) || null,
    has: (id) => map.has(id),
    size: () => map.size,
    /** Drop everything not in `keep` (a Set of ids). */
    gc(keep) { let n = 0; for (const id of [...map.keys()]) if (!keep.has(id)) { const a = map.get(id); a.source?.close?.(); map.delete(id); n += 1; } return n; },
    ids: () => [...map.keys()],
    /** Reduced-size drawable for fast previews (cached). */
    proxy(id) {
      const a = map.get(id);
      if (!a) return null;
      if (Math.max(a.width, a.height) <= PROXY_EDGE) return a.source;
      if (!a.proxyCanvas) {
        const f = PROXY_EDGE / Math.max(a.width, a.height);
        const c = newCanvas(a.width * f, a.height * f);
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.drawImage(a.source, 0, 0, c.width, c.height);
        a.proxyCanvas = c;
      }
      return a.proxyCanvas;
    },
  };
}

/** Decode a blob into an asset descriptor (applies EXIF orientation, caps absurd sizes). */
export async function decodeImageBlob(blob) {
  let bmp;
  try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { bmp = await createImageBitmap(blob); }
  const edge = Math.max(bmp.width, bmp.height);
  if (edge > MAX_IMPORT_EDGE) {
    const f = MAX_IMPORT_EDGE / edge;
    const c = newCanvas(bmp.width * f, bmp.height * f);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    return { kind: 'image', source: c, width: c.width, height: c.height, mime: 'image/png' };
  }
  return { kind: 'image', source: bmp, width: bmp.width, height: bmp.height, blob, mime: blob.type || 'image/png' };
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export const dataUrlToBlob = async (url) => (await fetch(url)).blob();

/** An asset as { dataUrl, width, height, kind } for project files. */
export async function assetToPayload(a) {
  if (a.blob && /^image\/(png|jpeg|webp)$/.test(a.blob.type)) return { dataUrl: await blobToDataUrl(a.blob), width: a.width, height: a.height, kind: a.kind };
  const canvas = a.source instanceof HTMLCanvasElement ? a.source : (() => { const c = newCanvas(a.width, a.height); c.getContext('2d').drawImage(a.source, 0, 0); return c; })();
  return { dataUrl: canvas.toDataURL('image/png'), width: a.width, height: a.height, kind: a.kind };
}
