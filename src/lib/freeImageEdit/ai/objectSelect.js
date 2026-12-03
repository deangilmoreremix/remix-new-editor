/**
 * Click-to-select: MediaPipe InteractiveSegmenter (the `Legacy` class of tasks-vision 1.x, which is the one that
 * takes a bare .tflite such as magic_touch; the newer class wants an encoder bundle) with Google's `magic_touch`
 * model (Apache-2.0, float32, 6,227,884 bytes). It runs on the user's device;
 * the model is downloaded once from Google's public MediaPipe bucket and cached
 * in the browser. The segmenter stays loaded between clicks.
 *
 * The model takes ONE positive click per call. Several clicks are combined here:
 * every "include" click selects its object and the selections are merged; an
 * "exclude" click removes the object found under it; when that object is the very
 * thing being selected (the model cannot split it), the colour region around the
 * click is removed instead (a plain colour flood fill, not the model).
 */
import { FreeEditError, blobToBitmap, bitmapToPixels, pixelsToCanvas, canvasToBlob } from '../canvasOps.js';
import { fetchModelBytes } from './modelCache.js';
import { loadMediaPipe } from './mediapipeRuntime.js';
import { resizeSoftMask, keepSelectedParts, maskBounds, cutoutPixels, normaliseMask, floodRegion } from './objectMath.js';

export const OBJECT_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';
export const OBJECT_MODEL_BYTES = 6_227_884;
const MAX_SIDE = 1024; // the model works at about 512 px: bigger inputs only cost time

let segmenterPromise = null;

async function getSegmenter(onProgress, signal) {
  if (segmenterPromise) return segmenterPromise;
  segmenterPromise = (async () => {
    const [{ vision, fileset }, bytes] = await Promise.all([
      loadMediaPipe(),
      fetchModelBytes(OBJECT_MODEL_URL, OBJECT_MODEL_BYTES, { label: 'object-selection model', signal, onProgress: (f) => onProgress?.({ stage: 'downloading', progress: f * 0.9, message: `Downloading the object-selection model (first time only, about 6 MB)… ${Math.round(f * 100)}%` }) }),
    ]);
    onProgress?.({ stage: 'loading', progress: 0.92, message: 'Starting the selection model…' });
    return vision.InteractiveSegmenterLegacy.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: bytes, delegate: 'CPU' },
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })();
  segmenterPromise.catch(() => { segmenterPromise = null; });
  return segmenterPromise;
}

// The decoded, downscaled picture is kept for the next click on the same blob.
let prepared = null;
async function prepare(blob) {
  if (prepared?.blob === blob) return prepared;
  const bitmap = await blobToBitmap(blob);
  const { width, height } = bitmap;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const sw = Math.max(1, Math.round(width * scale)); const sh = Math.max(1, Math.round(height * scale));
  const canvas = typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: sw, height: sh }) : new OffscreenCanvas(sw, sh);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, sw, sh);
  bitmap.close?.();
  prepared = { blob, canvas, width, height, sw, sh };
  return prepared;
}

/** One click -> soft foreground confidence (Float32Array sw*sh) of the object under it. */
function segmentClick(segmenter, canvas, sw, sh, nx, ny) {
  const result = segmenter.segment(canvas, { keypoint: { x: nx, y: ny } });
  try {
    const masks = result.confidenceMasks || [];
    if (!masks.length) throw new FreeEditError('The selection model returned no mask.', 'model');
    const cx = Math.min(sw - 1, Math.max(0, Math.round(nx * sw))); const cy = Math.min(sh - 1, Math.max(0, Math.round(ny * sh)));
    let best = null; let bestVal = -1;
    for (const m of masks) {
      const f = m.getAsFloat32Array();
      const v = f[cy * m.width + cx];
      if (v > bestVal) { bestVal = v; best = { f: Float32Array.from(f), w: m.width, h: m.height }; } // the mask that says "selected" at the click
    }
    return best;
  } finally { result.close(); }
}

/**
 * Select the object under one or more clicks.
 *
 * @param {Blob} blob the picture
 * @param {object} opts
 * @param {number} [opts.x] click, in pixels of the picture (with `y`)
 * @param {number} [opts.y]
 * @param {{x:number,y:number,include?:boolean}[]} [opts.points] several clicks; `include:false` removes what is under it
 * @param {AbortSignal} [opts.signal]
 * @param {Function} [opts.onProgress]
 * @returns {Promise<{ mask: Uint8Array, width: number, height: number, bounds: object, coverage: number, colourExcludes: number }>}
 */
export async function selectObjectAt(blob, { x, y, points, signal, onProgress } = {}) {
  const clicks = (points?.length ? points : [{ x, y, include: true }]).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (!clicks.length) throw new FreeEditError('Click on the object you want to select.', 'no-point');
  const img = await prepare(blob);
  for (const p of clicks) if (p.x < 0 || p.y < 0 || p.x >= img.width || p.y >= img.height) throw new FreeEditError('That click is outside the picture.', 'bad-point');
  let segmenter;
  try { segmenter = await getSegmenter(onProgress, signal); } catch (err) {
    if (err instanceof FreeEditError) throw err;
    throw new FreeEditError(`The selection model could not start: ${err?.message || err}`, 'model');
  }
  if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
  onProgress?.({ stage: 'processing', progress: 0.95, message: 'Selecting…' });

  const { w: sw, h: sh } = { w: img.sw, h: img.sh };
  const grab = (p) => segmentClick(segmenter, img.canvas, sw, sh, p.x / img.width, p.y / img.height);
  const includes = clicks.filter((p) => p.include !== false);
  const excludes = clicks.filter((p) => p.include === false);
  if (!includes.length) throw new FreeEditError('Click on the object you want to select first.', 'no-point');

  let merged = null; let mw = sw; let mh = sh;
  for (const p of includes) {
    const m = grab(p); mw = m.w; mh = m.h;
    if (!merged) merged = Float32Array.from(m.f); else for (let i = 0; i < merged.length; i += 1) merged[i] = Math.max(merged[i], m.f[i]);
  }
  let colourExcludes = 0;
  for (const p of excludes) {
    const m = grab(p);
    const insideInclude = includes.some((q) => { const ix = Math.min(m.w - 1, Math.round((q.x / img.width) * m.w)); const iy = Math.min(m.h - 1, Math.round((q.y / img.height) * m.h)); return m.f[iy * m.w + ix] >= 0.5; });
    if (insideInclude) { // the model's object under this click is the one being selected: fall back to the colour region around the click
      const px = img.pixels || (img.pixels = (() => { const g = img.canvas.getContext('2d', { willReadFrequently: true }); const id = g.getImageData(0, 0, sw, sh); return { data: id.data, width: sw, height: sh }; })());
      const region = floodRegion(px, { x: (p.x / img.width) * sw, y: (p.y / img.height) * sh }, { within: merged });
      for (let i = 0; i < merged.length; i += 1) if (region[i]) merged[i] = 0;
      colourExcludes += 1; continue;
    }
    for (let i = 0; i < merged.length; i += 1) if (m.f[i] >= 0.5) merged[i] = 0;
  }

  let mask = resizeSoftMask(merged, mw, mh, img.width, img.height, 0.5);
  mask = keepSelectedParts(mask, img.width, img.height, includes);
  const bounds = maskBounds(mask, img.width, img.height);
  if (!bounds) throw new FreeEditError('Nothing could be selected at that spot. Try clicking in the middle of the object.', 'empty');
  let count = 0; for (let i = 0; i < mask.length; i += 1) count += mask[i];
  return { mask, width: img.width, height: img.height, bounds, coverage: count / mask.length, colourExcludes };
}

/**
 * Transparent PNG of the selected object.
 * @param {Blob} blob the picture
 * @param {Uint8Array|{mask:Uint8Array,width:number,height:number}} mask
 * @param {{ feather?: number, grow?: number, crop?: boolean }} [opts]
 */
export async function maskToCutout(blob, mask, { feather = 1, grow = 0, crop = false } = {}) {
  const bitmap = await blobToBitmap(blob);
  const pixels = bitmapToPixels(bitmap);
  bitmap.close?.();
  normaliseMask(mask, { width: pixels.width, height: pixels.height });
  const cut = cutoutPixels(pixels, mask, { feather, grow, crop });
  const out = await canvasToBlob(pixelsToCanvas(cut), 'image/png');
  return { blob: out, width: cut.width, height: cut.height, type: 'image/png' };
}

/** Free the model's memory (it is cached in browser storage, so the next click reloads it quickly). */
export function disposeObjectSelector() {
  segmenterPromise?.then((s) => s.close()).catch(() => {});
  segmenterPromise = null; prepared = null;
}
