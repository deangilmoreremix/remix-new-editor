/**
 * Free Image Editing Engine — the edits that run entirely in the browser:
 * no API key, no credits, no upload. Edit Studio uses it for the tools below
 * instead of the paid MuAPI models.
 *
 *   remove-background   on-device AI (BG0 / BiRefNet)
 *   blur-background     on-device AI cut-out over a blurred copy of the photo
 *   remove-object       on-device AI inpainting (LaMa, paint over what to remove)
 *   upscale             Fast (canvas sharp resize) or AI detail (Swin2SR x2; 4x = two passes)
 *   reframe             canvas (blurred background, black bars, or crop)
 *   add-watermark       canvas
 *   apply-lut           pixels (built-in looks or a .cube file)
 *   remove-metadata     canvas re-save without EXIF/GPS
 */
import { overlayImage } from './pixels.js';
import { loadBlob, blobToBitmap, canvasToBlob, hasTransparency, pickOutputType, reframeBitmap, watermarkBitmap, quickUpscaleBitmap, bitmapToPixels, pixelsToCanvas, pixelsHaveAlpha, maskFromBlob, FreeEditError } from './canvasOps.js';
import { FREE_ENGINE_TOOLS, FREE_ENGINE_SLUGS, getFreeEngineTool, defaultValues, runPixelTool } from './tools.js';
import { parseFactor, parseMethod, checkUpscaleSize, FILL_MODES, UPSCALE_METHODS } from './geometry.js';

const n = (v, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };

export { FreeEditError, FILL_MODES, UPSCALE_METHODS, FREE_ENGINE_TOOLS, getFreeEngineTool };

/** Tools that have a free on-device version (Edit Studio tool slugs). */
export const FREE_EDIT_TOOLS = Object.freeze(['remove-background', 'blur-background', 'remove-object', 'upscale', 'reframe', 'add-watermark', 'replace-background', ...FREE_ENGINE_SLUGS]);
export const isFreeEditTool = (slug) => FREE_EDIT_TOOLS.includes(slug);

// ── pixel tools: run in a Worker, fall back to the main thread ────────────
let pixelWorker = null;
let pixelSeq = 0;
const pixelWaiting = new Map();

function getPixelWorker() {
  if (pixelWorker) return pixelWorker;
  pixelWorker = new Worker(new URL('./engine.worker.js', import.meta.url), { type: 'module' });
  pixelWorker.onmessage = ({ data }) => {
    const w = pixelWaiting.get(data.id);
    if (!w) return;
    pixelWaiting.delete(data.id);
    if (data.error) w.reject(new FreeEditError(data.error, 'failed')); else w.resolve({ data: data.data, width: data.width, height: data.height });
  };
  pixelWorker.onerror = () => {
    for (const w of pixelWaiting.values()) w.reject(Object.assign(new Error('worker'), { workerFailed: true }));
    pixelWaiting.clear();
    pixelWorker = null;
  };
  return pixelWorker;
}

/** Run a pure pixel tool off the main thread (or on it if no Worker is available). */
export async function runPixelsAsync(slug, pixels, values, signal) {
  if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
  if (typeof Worker === 'undefined') return runPixelTool(slug, pixels, values);
  try {
    const id = ++pixelSeq;
    const w = getPixelWorker();
    const copy = new Uint8ClampedArray(pixels.data); // keep the caller's copy; the worker takes this one
    const done = new Promise((resolve, reject) => { pixelWaiting.set(id, { resolve, reject }); });
    const onAbort = () => { pixelWorker?.terminate(); pixelWorker = null; for (const x of pixelWaiting.values()) x.reject(new FreeEditError('Cancelled.', 'cancelled')); pixelWaiting.clear(); };
    signal?.addEventListener('abort', onAbort, { once: true });
    w.postMessage({ id, slug, values, width: pixels.width, height: pixels.height, data: copy }, [copy.buffer]);
    try { return await done; } finally { signal?.removeEventListener('abort', onAbort); }
  } catch (err) {
    if (err?.code === 'cancelled' || err instanceof FreeEditError) throw err;
    return runPixelTool(slug, pixels, values); // Worker unavailable: slower, but it works
  }
}

async function runEngineTool(tool, { source, values, onProgress, signal }) {
  const say = (progress, message) => onProgress?.({ stage: 'processing', progress, message });
  if (tool.slug === 'remove-metadata') {
    const { removeMetadataBlob } = await import('./metadata.js');
    const v0 = { ...defaultValues(tool), ...values };
    say(0.1, 'Cleaning…');
    const res = await removeMetadataBlob(source, { format: v0.format, quality: n(v0.quality, 92) });
    return { ...res, url: URL.createObjectURL(res.blob) };
  }
  const bitmap = await blobToBitmap(source);
  const pixels = bitmapToPixels(bitmap);
  bitmap.close?.();
  const v = { ...defaultValues(tool), ...values };
  say(0.1, 'Working…');
  let canvas; let type; let note = '';
  if (tool.kind === 'pixels') {
    const out = await runPixelsAsync(tool.slug, pixels, v, signal);
    canvas = pixelsToCanvas(out);
    type = pickOutputType(source.type, pixelsHaveAlpha(out));
  } else if (tool.slug === 'add-text') {
    const { drawText } = await import('./textOverlay.js');
    canvas = drawText(pixelsToCanvas(pixels), { text: v.text, font: v.font, size: n(v.size), color: v.color, opacity: n(v.opacity, 100), position: v.position, bold: v.bold, italic: v.italic, outline: n(v.outline), outlineColor: v.outlineColor, shadow: v.shadow, curve: n(v.curve) });
    type = pickOutputType(source.type, pixelsHaveAlpha(pixels));
  } else if (tool.slug === 'compress-convert') {
    const { encodeCanvas, limitLongestSide, describeSavings } = await import('./exportImage.js');
    const sized = limitLongestSide(pixels, n(v.maxEdge));
    const enc = await encodeCanvas(pixelsToCanvas(sized), { format: v.format, quality: n(v.quality, 82), targetKB: n(v.targetKB), background: v.background });
    note = `${describeSavings(source.size, enc.blob.size)}${enc.note ? ` — ${enc.note}` : ''}`;
    return { blob: enc.blob, width: sized.width, height: sized.height, type: enc.type, note, url: URL.createObjectURL(enc.blob) };
  } else if (tool.slug === 'vectorize') {
    const { vectorizePixels } = await import('./exportImage.js');
    const res = await vectorizePixels(pixels, { colors: n(v.colors, 8), detail: n(v.detail, 5), smooth: n(v.smooth, 1), maxEdge: n(v.maxEdge, 640) });
    const blob = new Blob([res.svg], { type: 'image/svg+xml' });
    return { blob, width: res.width, height: res.height, type: 'image/svg+xml', note: `SVG file, ${(blob.size / 1024).toFixed(0)} KB — it scales to any size.`, url: URL.createObjectURL(blob) };
  } else {
    throw new FreeEditError(`"${tool.slug}" has no on-device version.`, 'unsupported');
  }
  const blob = await canvasToBlob(canvas, type, 0.95);
  return { blob, width: canvas.width, height: canvas.height, type, note, url: URL.createObjectURL(blob) };
}

/**
 * Run a free edit.
 *
 * @param {string} slug              one of FREE_EDIT_TOOLS
 * @param {object} args
 * @param {string} args.sourceUrl    the picture (blob:, data: or https: URL)
 * @param {string} [args.secondaryUrl] the watermark/logo for add-watermark
 * @param {object} [args.values]     the tool's control values
 * @param {Function} [args.onProgress] ({stage, progress 0..1, message})
 * @param {AbortSignal} [args.signal]
 * @returns {Promise<{ blob: Blob, url: string, width: number, height: number, type: string }>}
 */
export async function runFreeEdit(slug, { sourceUrl, secondaryUrl, maskBlob, values = {}, onProgress, signal } = {}) {
  if (!isFreeEditTool(slug)) throw new FreeEditError(`"${slug}" has no free version.`, 'unsupported');
  const source = await loadBlob(sourceUrl);
  if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
  const engineTool = getFreeEngineTool(slug === 'replace-background' ? 'background-studio' : slug);
  if (engineTool?.kind === 'ai') { const { runAiTool } = await import('./ai/runAiTool.js'); return runAiTool(engineTool, { source, secondaryUrl, values, onProgress, signal }); }
  if (engineTool) return runEngineTool(engineTool, { source, values, onProgress, signal });

  if (slug === 'blur-background') {
    // Keep the subject sharp, blur everything else: cut the subject out (on-device AI), blur the original, lay the cut-out back on top.
    const { removeBackgroundBlob } = await import('./removeBackground.js');
    const cut = await removeBackgroundBlob(source, { onProgress, signal });
    const [origBmp, cutBmp] = await Promise.all([blobToBitmap(source), blobToBitmap(cut.blob)]);
    const base = bitmapToPixels(origBmp); const top = bitmapToPixels(cutBmp);
    origBmp.close?.(); cutBmp.close?.();
    const blurred = await runPixelsAsync('blur-sharpen', base, { type: 'Gaussian blur', amount: n(values.amount, 40) }, signal);
    const merged = overlayImage(blurred, top);
    const type = pickOutputType(source.type, false);
    const blob = await canvasToBlob(pixelsToCanvas(merged), type, 0.95);
    return { blob, width: merged.width, height: merged.height, type, note: '', url: URL.createObjectURL(blob) };
  }

  if (slug === 'remove-object') {
    // `maskBlob`: the painted mask (white = remove); or an uploaded mask picture in `secondaryUrl`.
    const maskSource = maskBlob || (secondaryUrl ? await loadBlob(secondaryUrl) : null);
    if (!maskSource) throw new FreeEditError('Paint over the object you want removed first.', 'no-mask');
    const probe = await blobToBitmap(source);
    const mask = await maskFromBlob(maskSource, probe.width, probe.height);
    probe.close?.();
    const { removePainted } = await import('./inpaint.js');
    const res = await removePainted(source, mask, { onProgress, signal });
    return { ...res, url: URL.createObjectURL(res.blob) };
  }

  let out;
  if (slug === 'remove-background') {
    const { removeBackgroundBlob } = await import('./removeBackground.js');
    out = await removeBackgroundBlob(source, { onProgress, signal });
  } else if (slug === 'upscale' && parseMethod(values.method) === 'ai') {
    const { upscaleBlob } = await import('./upscale.js');
    out = await upscaleBlob(source, { factor: parseFactor(values.scale), onProgress, signal });
  } else if (slug === 'upscale') {
    const factor = parseFactor(values.scale);
    const bitmap = await blobToBitmap(source);
    const tooBig = checkUpscaleSize(bitmap.width, bitmap.height, factor, 'quick');
    if (tooBig) throw new FreeEditError(tooBig, 'too-large');
    const result = await quickUpscaleBitmap(bitmap, factor);
    const type = pickOutputType(source.type, hasTransparency(bitmap));
    out = { blob: await canvasToBlob(result.canvas, type, 0.95), width: result.width, height: result.height, type };
    bitmap.close?.();
  } else {
    const bitmap = await blobToBitmap(source);
    let result;
    if (slug === 'reframe') {
      const fill = FILL_MODES.find((f) => f.value === values.fill || f.label === values.fill)?.value || 'blur';
      result = await reframeBitmap(bitmap, { aspect_ratio: values.aspect_ratio, fill });
    } else {
      if (!secondaryUrl) throw new FreeEditError('Upload the watermark or logo image first.', 'no-secondary');
      const mark = await blobToBitmap(await loadBlob(secondaryUrl));
      result = await watermarkBitmap(bitmap, mark, { position: values.position, opacity: values.opacity, scale: values.scale });
      mark.close?.();
    }
    const type = pickOutputType(source.type, hasTransparency(bitmap));
    out = { blob: await canvasToBlob(result.canvas, type, 0.95), width: result.width, height: result.height, type };
    bitmap.close?.();
  }
  return { ...out, url: URL.createObjectURL(out.blob) };
}
