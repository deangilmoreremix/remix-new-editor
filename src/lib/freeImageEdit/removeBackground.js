/**
 * Free on-device background removal. This is the existing BG0 (BiRefNet,
 * Apache-2.0) client already used by the Asset Finder, so the model, worker
 * and caching are shared. Result: a transparent PNG.
 */
import { makeCanvas, canvasToBlob, blobToBitmap, FreeEditError } from './canvasOps.js';

const SUPPORTED = ['image/png', 'image/jpeg', 'image/webp'];

/** BG0 only reads PNG/JPEG/WebP: convert anything else (GIF, AVIF, …) first. */
async function asSupported(blob) {
  if (SUPPORTED.includes(blob.type)) return blob;
  const bitmap = await blobToBitmap(blob);
  const c = makeCanvas(bitmap.width, bitmap.height);
  c.getContext('2d').drawImage(bitmap, 0, 0);
  return canvasToBlob(c, 'image/png');
}

/**
 * @param {Blob} blob
 * @param {{ onProgress?: Function, signal?: AbortSignal }} [opts]
 */
export async function removeBackgroundBlob(blob, { onProgress, signal } = {}) {
  const { removeAssetBackground, BackgroundRemovalFailure } = await import(
    '../../features/personalization/shared/personalization/backgroundRemoval/backgroundRemovalClient.ts'
  );
  const input = await asSupported(blob);
  try {
    const out = await removeAssetBackground(input, {
      quality: 'fast',
      signal,
      onProgress: (p) => onProgress?.({ stage: p.stage, progress: p.progress, message: p.message }),
    });
    return { blob: out.blob, width: out.width, height: out.height, type: 'image/png' };
  } catch (err) {
    if (err instanceof BackgroundRemovalFailure) throw new FreeEditError(err.message, err.code || 'model');
    throw err;
  }
}
