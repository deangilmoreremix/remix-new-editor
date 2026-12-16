/**
 * Background Studio: cut the subject out with the on-device background-removal
 * model (removeBackgroundBlob), then put it on a transparent / solid / gradient /
 * blurred / your-own-picture background with edge refinement. See backgroundMath.js.
 */
import { FreeEditError, blobToBitmap, bitmapToPixels, pixelsToCanvas, canvasToBlob, pickOutputType, makeCanvas } from '../canvasOps.js';
import { removeBackgroundBlob } from '../removeBackground.js';
import { alphaOf, replaceBackgroundPixels } from './backgroundMath.js';

/** Decode the cut-out and make sure it is the photo's size. */
async function cutoutAlpha(cutBlob, width, height) {
  const bmp = await blobToBitmap(cutBlob);
  let pixels;
  if (bmp.width === width && bmp.height === height) pixels = bitmapToPixels(bmp);
  else {
    const c = makeCanvas(width, height); const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0, width, height);
    const id = g.getImageData(0, 0, width, height); pixels = { data: id.data, width, height };
  }
  bmp.close?.();
  return alphaOf(pixels);
}

/**
 * @param {Blob} source the photo
 * @param {object} values   mode, color, color2, angle, blurAmount, feather, edgeShift, defringe, keepLighting
 * @param {{ secondaryBlob?: Blob, onProgress?: Function, signal?: AbortSignal }} [opts]
 */
export async function replaceBackgroundBlob(source, values = {}, { secondaryBlob, onProgress, signal } = {}) {
  if (values.mode === 'Your image' && !secondaryBlob) throw new FreeEditError('Upload the background picture first.', 'no-secondary');
  const cut = await removeBackgroundBlob(source, { onProgress, signal });
  const bmp = await blobToBitmap(source);
  const pixels = bitmapToPixels(bmp);
  bmp.close?.();
  const alpha = await cutoutAlpha(cut.blob, pixels.width, pixels.height);
  let bgImage = null;
  if (values.mode === 'Your image') { const b = await blobToBitmap(secondaryBlob); bgImage = bitmapToPixels(b); b.close?.(); }
  onProgress?.({ stage: 'processing', progress: 0.95, message: 'Placing the subject…' });
  const out = replaceBackgroundPixels(pixels, alpha, values, bgImage);
  const type = values.mode === 'Transparent' ? 'image/png' : pickOutputType(source.type, false);
  const blob = await canvasToBlob(pixelsToCanvas(out), type, 0.95);
  return { blob, width: out.width, height: out.height, type };
}
