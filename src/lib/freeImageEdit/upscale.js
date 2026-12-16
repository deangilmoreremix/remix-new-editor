/**
 * Free on-device AI upscaling (2x / 4x). Swin2SR runs in a Worker, tile by tile,
 * so a big picture never freezes the page. 4x is the 2x model run twice.
 * Transparency is kept: the model sees colour only; the alpha channel is
 * enlarged separately and put back.
 */
import { planTiles, checkUpscaleSize } from './geometry.js';
import { makeCanvas, canvasToBlob, blobToBitmap, hasTransparency, pickOutputType, FreeEditError } from './canvasOps.js';

const TILE = 128;
const OVERLAP = 16;

let worker = null;
let seq = 0;
const pending = new Map();
let onModelProgress = null;
let readyPromise = null;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./upscale.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') { onModelProgress?.(data.progress); return; }
    if (data.type === 'ready') { pending.get('ready')?.resolve(); pending.delete('ready'); return; }
    const entry = pending.get(data.id ?? 'ready');
    if (!entry) return;
    pending.delete(data.id ?? 'ready');
    if (data.type === 'error') entry.reject(new FreeEditError(`Upscaling failed: ${data.message}`, 'model'));
    else entry.resolve(data);
  };
  worker.onerror = (e) => {
    const err = new FreeEditError(`The upscaler could not start (${e.message || 'worker error'}).`, 'model');
    for (const p of pending.values()) p.reject(err);
    pending.clear();
    worker = null;
    readyPromise = null;
  };
  return worker;
}

function ensureReady() {
  if (readyPromise) return readyPromise;
  const w = getWorker();
  readyPromise = new Promise((resolve, reject) => {
    pending.set('ready', { resolve, reject });
    w.postMessage({ type: 'load' });
  });
  readyPromise.catch(() => { readyPromise = null; });
  return readyPromise;
}

function runTile(tileCanvas, signal) {
  if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
  const g = tileCanvas.getContext('2d', { willReadFrequently: true });
  const img = g.getImageData(0, 0, tileCanvas.width, tileCanvas.height);
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ type: 'tile', id, width: img.width, height: img.height, data: img.data }, [img.data.buffer]);
  });
}

/** Pad a tile canvas up to a multiple of 8 (the model's window), repeating the last row/column. */
function padTo8(canvas) {
  const w = Math.ceil(canvas.width / 8) * 8;
  const h = Math.ceil(canvas.height / 8) * 8;
  if (w === canvas.width && h === canvas.height) return canvas;
  const out = makeCanvas(w, h);
  const g = out.getContext('2d');
  g.drawImage(canvas, 0, 0);
  if (w > canvas.width) g.drawImage(canvas, canvas.width - 1, 0, 1, canvas.height, canvas.width, 0, w - canvas.width, canvas.height);
  if (h > canvas.height) g.drawImage(out, 0, canvas.height - 1, w, 1, 0, canvas.height, w, h - canvas.height);
  return out;
}

/** One 2x pass over a canvas. Returns a new canvas twice the size. */
async function upscalePass(source, { onTile, signal }) {
  const tiles = planTiles(source.width, source.height, { tile: TILE, overlap: OVERLAP });
  const out = makeCanvas(source.width * 2, source.height * 2);
  const og = out.getContext('2d');
  let done = 0;
  for (const t of tiles) {
    const tc = makeCanvas(t.pw, t.ph);
    tc.getContext('2d').drawImage(source, t.px, t.py, t.pw, t.ph, 0, 0, t.pw, t.ph);
    const padded = padTo8(tc);
    const res = await runTile(padded, signal);
    const tileOut = makeCanvas(res.width, res.height);
    const tg = tileOut.getContext('2d');
    const rgba = tg.createImageData(res.width, res.height);
    for (let i = 0, j = 0; i < res.data.length; i += 3, j += 4) {
      rgba.data[j] = res.data[i]; rgba.data[j + 1] = res.data[i + 1]; rgba.data[j + 2] = res.data[i + 2]; rgba.data[j + 3] = 255;
    }
    tg.putImageData(rgba, 0, 0);
    // Keep only this tile's core; the overlap is context for the model.
    og.drawImage(tileOut, (t.x - t.px) * 2, (t.y - t.py) * 2, t.w * 2, t.h * 2, t.x * 2, t.y * 2, t.w * 2, t.h * 2);
    done += 1;
    onTile?.(done / tiles.length);
  }
  return out;
}

/**
 * @param {Blob} blob
 * @param {{ factor?: 2|4, onProgress?: (p:{stage:string, progress:number, message:string})=>void, signal?: AbortSignal }} [opts]
 */
export async function upscaleBlob(blob, { factor = 2, onProgress, signal } = {}) {
  const bitmap = await blobToBitmap(blob);
  const tooBig = checkUpscaleSize(bitmap.width, bitmap.height, factor, 'ai');
  if (tooBig) throw new FreeEditError(tooBig, 'too-large');

  const passes = factor === 4 ? 2 : 1;
  const transparent = hasTransparency(bitmap);
  const say = (stage, progress, message) => onProgress?.({ stage, progress, message });

  say('preparing', 0, 'Loading the AI upscaler (first time only, about 7 MB)…');
  onModelProgress = (p) => say('downloading', p * 0.2, `Downloading the upscaler… ${Math.round(p * 100)}%`);
  await ensureReady();
  onModelProgress = null;

  let canvas = makeCanvas(bitmap.width, bitmap.height);
  // The model sees colour only; any transparency is put back after upscaling.
  canvas.getContext('2d').drawImage(bitmap, 0, 0);

  for (let pass = 0; pass < passes; pass += 1) {
    canvas = await upscalePass(canvas, {
      signal,
      onTile: (frac) => say('processing', 0.2 + 0.8 * ((pass + frac) / passes), passes > 1 ? `Upscaling… pass ${pass + 1} of ${passes}` : 'Upscaling…'),
    });
  }

  if (transparent) {
    // Put the original transparency back, enlarged smoothly.
    const alpha = makeCanvas(canvas.width, canvas.height);
    const ag = alpha.getContext('2d');
    ag.imageSmoothingQuality = 'high';
    ag.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const g = canvas.getContext('2d');
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(alpha, 0, 0);
    g.globalCompositeOperation = 'source-over';
  }

  say('finishing', 1, 'Saving…');
  const type = pickOutputType(blob.type, transparent);
  const out = await canvasToBlob(canvas, type, 0.95);
  return { blob: out, width: canvas.width, height: canvas.height, type };
}

/** Stop the worker (frees the model's memory). */
export function disposeUpscaler() {
  worker?.terminate();
  worker = null;
  readyPromise = null;
  pending.clear();
}
