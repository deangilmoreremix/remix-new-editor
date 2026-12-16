/**
 * Free on-device object removal ("remove what I painted"). Cuts a window
 * around the painted area, runs LaMa on it in a Worker and blends the result
 * back into the original. See inpaintMath.js for the maths.
 */
import { FreeEditError, blobToBitmap, bitmapToPixels, pixelsToCanvas, canvasToBlob, pickOutputType, pixelsHaveAlpha } from './canvasOps.js';
import { maskBounds, planInpaintWindow, buildModelInputs, compositeInpaint, dilateMask, MODEL_SIZE } from './inpaintMath.js';

let worker = null;
let seq = 0;
const waiting = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./inpaint.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.id);
    if (!w) return;
    if (data.type === 'progress') { w.onProgress?.(data); return; }
    waiting.delete(data.id);
    if (data.type === 'error') w.reject(new FreeEditError(`Object removal failed: ${data.message}`, 'model'));
    else w.resolve(data.data);
  };
  worker.onerror = (e) => {
    const err = new FreeEditError(`The object-removal engine could not start (${e.message || 'worker error'}).`, 'model');
    for (const w of waiting.values()) w.reject(err);
    waiting.clear(); worker = null;
  };
  return worker;
}

function runModel(rgb, mask, { onProgress, signal }) {
  if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
  const id = ++seq;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject, onProgress });
    const onAbort = () => { worker?.terminate(); worker = null; for (const w of waiting.values()) w.reject(new FreeEditError('Cancelled.', 'cancelled')); waiting.clear(); };
    signal?.addEventListener('abort', onAbort, { once: true });
    getWorker().postMessage({ type: 'run', id, rgb, mask }, [rgb.buffer, mask.buffer]);
  });
}

/**
 * @param {Blob} blob   the picture
 * @param {Uint8Array} mask  width*height of the picture; >0 = remove
 * @param {{ onProgress?: Function, signal?: AbortSignal }} [opts]
 */
export async function removePainted(blob, mask, { onProgress, signal } = {}) {
  const bitmap = await blobToBitmap(blob);
  const pixels = bitmapToPixels(bitmap);
  bitmap.close?.();
  if (mask.length !== pixels.width * pixels.height) throw new FreeEditError('The painted area does not match the picture.', 'bad-mask');
  const bounds = maskBounds(mask, pixels.width, pixels.height);
  if (!bounds) throw new FreeEditError('Paint over the object you want removed first.', 'no-mask');

  const win = planInpaintWindow(bounds);
  // LaMa needs the mask to reach past the object's edge, or a ghost of the outline is left behind:
  // grow it by about 1.5 % of the model's view (more for bigger windows).
  const grown = dilateMask(mask, pixels.width, pixels.height, Math.max(4, Math.round((win.size / MODEL_SIZE) * 9)));
  const inputs = buildModelInputs(pixels, grown, win);
  const say = (stage, progress, message) => onProgress?.({ stage, progress, message });
  say('preparing', 0, 'Preparing…');
  const output = await runModel(inputs.rgb, inputs.mask, {
    signal,
    onProgress: (p) => {
      if (p.stage === 'download') say('downloading', 0.05 + p.progress * 0.55, `Downloading the object-removal model (first time only, about 200 MB)… ${Math.round(p.progress * 100)}%`);
      else if (p.stage === 'load') say('loading', 0.62, 'Starting the model…');
      else say('processing', 0.7, 'Removing the object… this takes up to a minute on a laptop.');
    },
  });
  const result = compositeInpaint(pixels, output, win, grown, { grow: 0 });
  say('finishing', 1, 'Saving…');
  const type = pickOutputType(blob.type, pixelsHaveAlpha(pixels));
  const out = await canvasToBlob(pixelsToCanvas(result), type, 0.95);
  return { blob: out, width: result.width, height: result.height, type };
}

/** Free the model's memory (it is kept in browser storage, so the next run reloads it quickly). */
export function disposeInpainter() {
  worker?.postMessage({ type: 'dispose' });
  worker?.terminate();
  worker = null;
  waiting.clear();
}
