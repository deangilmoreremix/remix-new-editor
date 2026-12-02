/**
 * Retouch jobs that replace a photo layer's pixels with an engine result (undoable): remove object,
 * upscale, blur background. Plus the pure mask helpers.
 */
import { removePainted } from '../../lib/freeImageEdit/inpaint.js';
import { runFreeEdit } from '../../lib/freeImageEdit/index.js';

/**
 * Turn a painted raster's alpha plane (mw x mh, 0..255) into a Uint8Array of W*H where 1 = remove.
 * Nearest-neighbour sampling, so the mask lines up with the layer's own pixels.
 */
export function rasterToLayerMask(alpha, mw, mh, W, H, threshold = 64) {
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y += 1) {
    const sy = Math.min(mh - 1, Math.floor(((y + 0.5) * mh) / H));
    for (let x = 0; x < W; x += 1) {
      const sx = Math.min(mw - 1, Math.floor(((x + 0.5) * mw) / W));
      if (alpha[sy * mw + sx] > threshold) out[y * W + x] = 1;
    }
  }
  return out;
}

/** Extract the alpha plane from RGBA data. */
export function alphaPlane(rgba) {
  const a = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < a.length; i += 1) a[i] = rgba[i * 4 + 3];
  return a;
}

/** Map a layer-box point (u, v in 0..1 over the visible box) to source pixel fractions, honouring a crop. */
export function boxToSourceFraction(u, v, crop) {
  if (!crop) return { x: u, y: v };
  return { x: crop.x + u * crop.w, y: crop.y + v * crop.h };
}

export const UPSCALE_METHODS = { fast: 'Fast (sharp resize, instant)', ai: 'AI detail (slower, small photos)' };

/** Effects that change geometry, so a mask painted on the preview may not line up with the source. */
export const GEOMETRY_EFFECTS = ['crop-rotate', 'resize', 'skew-perspective', 'distort-warp', 'frames-corners'];
/** Why retouching must wait, or null. Retouch paints the original photo, so effects that move pixels around (flip, rotate, resize, skew, warp, frames) would put the stroke in the wrong place. */
export function retouchBlockedReason(layer) {
  return hasGeometryEffects(layer)
    ? 'This photo has effects that change its shape (crop & rotate, resize, skew, warp or frames). Retouch paints the original photo, so turn those effects off or merge them first.'
    : null;
}
export const hasGeometryEffects = (layer) => (layer.effects || []).some((e) => e.enabled !== false && GEOMETRY_EFFECTS.includes(e.slug));

/** Run an async job with progress text, cancel and visible errors. Only one at a time. */
export async function runJob(editor, ui, name, fn) {
  if (ui.job) { editor.toast('Another job is running. Cancel it or wait.'); return null; }
  const ctrl = new AbortController();
  ui.jobError = '';
  ui.job = { name, text: 'Starting…', progress: 0, ctrl };
  ui.emit('job');
  try {
    return await fn({
      signal: ctrl.signal,
      onProgress: (p) => { if (!ui.job) return; ui.job.text = p?.message || ui.job.text; if (typeof p?.progress === 'number') ui.job.progress = p.progress; ui.emit('job'); },
    });
  } catch (e) {
    if (e?.code === 'cancelled' || ctrl.signal.aborted) ui.jobError = 'Cancelled.';
    else { ui.jobError = e?.message || `${name} failed.`; editor.toast(ui.jobError, 'error'); }
    return null;
  } finally { ui.job = null; ui.emit('job'); }
}

export const cancelJob = (ui) => ui.job?.ctrl.abort();

/** The layer can be removed while a job runs; report that instead of leaving an unhandled rejection. */
async function safeReplace(editor, layerId, blob) {
  try { await editor.replaceLayerPixels(layerId, blob); return true; } catch (err) { editor.toast(err?.message || 'Could not apply the result.', 'error'); return false; }
}

export async function removeObject(editor, ui, layerId, mask) {
  const src = await editor.getSourceBlob(layerId);
  if (!src) return false;
  const out = await runJob(editor, ui, 'Remove object', ({ signal, onProgress }) => removePainted(src, mask, { signal, onProgress }));
  if (!out) return false;
  return safeReplace(editor, layerId, out.blob);
}

export async function engineReplace(editor, ui, layerId, name, slug, values) {
  const src = await editor.getSourceBlob(layerId);
  if (!src) return false;
  const url = URL.createObjectURL(src);
  try {
    const out = await runJob(editor, ui, name, ({ signal, onProgress }) => runFreeEdit(slug, { sourceUrl: url, values, signal, onProgress }));
    if (!out) return false;
    const ok = await safeReplace(editor, layerId, out.blob);
    if (out.url) URL.revokeObjectURL(out.url);
    return ok;
  } finally { URL.revokeObjectURL(url); }
}

export const upscaleLayer = (editor, ui, layerId, scale, method) => engineReplace(editor, ui, layerId, 'Upscale', 'upscale', { scale, method: UPSCALE_METHODS[method] || UPSCALE_METHODS.fast });
export const blurBackground = (editor, ui, layerId, amount) => engineReplace(editor, ui, layerId, 'Blur background', 'blur-background', { amount });
