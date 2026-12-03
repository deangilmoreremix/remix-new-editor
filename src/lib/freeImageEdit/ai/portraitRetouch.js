/**
 * Portrait retouch: find the faces (MediaPipe FaceLandmarker), then smooth skin,
 * fix blemishes, brighten eyes, whiten teeth, fix red-eye, light the face and
 * apply lip/cheek colour, each inside its own landmark mask (see faceMath.js and
 * retouchMath.js). Never returns the original unchanged when no face is found:
 * it throws a FreeEditError instead.
 */
import { FreeEditError, blobToBitmap, bitmapToPixels, pixelsToCanvas, canvasToBlob, pickOutputType, pixelsHaveAlpha } from '../canvasOps.js';
import { detectFaces } from './faceLandmarker.js';
import { retouchFaces } from './retouchMath.js';

const n = (v, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const on = (v, d = false) => (v === undefined || v === null ? d : v === true || v === 'true');

/** Map the registry control values to retouchFaces() options. */
export function retouchOptionsFromValues(v = {}) {
  return {
    smoothing: n(v.smoothing, 45), textureKeep: n(v.textureKeep, 35), blemish: n(v.blemish, 50), eyes: n(v.eyes, 25), teeth: n(v.teeth, 30),
    redEye: n(v.redEye, 40), lighting: n(v.lighting, 15),
    lipAmount: on(v.makeup, false) ? n(v.lipAmount, 40) : 0, lipColor: v.lipColor || '#c2185b',
    blushAmount: on(v.makeup, false) ? n(v.blushAmount, 30) : 0, blushColor: v.blushColor || '#e57373',
  };
}

export async function retouchPortraitBlob(source, values = {}, { onProgress, signal } = {}) {
  const bitmap = await blobToBitmap(source);
  const pixels = bitmapToPixels(bitmap);
  onProgress?.({ stage: 'preparing', progress: 0.02, message: 'Looking for faces…' });
  let faces;
  try { faces = await detectFaces(bitmap, pixels.width, pixels.height, { onProgress, signal }); } finally { bitmap.close?.(); }
  if (!faces.length) throw new FreeEditError('No face found in this photo. Try a picture where the face is clearly visible, well lit and facing the camera.', 'no-face');
  const used = on(values.onlyLargest, false) ? faces.slice(0, 1) : faces;
  onProgress?.({ stage: 'processing', progress: 0.95, message: `Retouching ${used.length} face${used.length > 1 ? 's' : ''}…` });
  const { image, report } = retouchFaces(pixels, used, retouchOptionsFromValues(values));
  const type = pickOutputType(source.type, pixelsHaveAlpha(image));
  const blob = await canvasToBlob(pixelsToCanvas(image), type, 0.95);
  const spots = report.reduce((s, r) => s + r.spots, 0);
  return { blob, width: image.width, height: image.height, type, faces: used.length, note: `${used.length} face${used.length > 1 ? 's' : ''} retouched${spots ? `, ${spots} blemish${spots > 1 ? 'es' : ''} fixed` : ''}.` };
}
