/**
 * Free Image Editing Engine — the edits that run entirely in the browser:
 * no API key, no credits, no upload. Edit Studio uses it for the tools below
 * instead of the paid MuAPI models.
 *
 *   remove-background   on-device AI (BG0 / BiRefNet)
 *   upscale             Fast (canvas sharp resize) or AI detail (Swin2SR x2; 4x = two passes)
 *   reframe             canvas (blurred background, black bars, or crop)
 *   add-watermark       canvas
 */
import { loadBlob, blobToBitmap, canvasToBlob, hasTransparency, pickOutputType, reframeBitmap, watermarkBitmap, quickUpscaleBitmap, FreeEditError } from './canvasOps.js';
import { parseFactor, parseMethod, checkUpscaleSize, FILL_MODES, UPSCALE_METHODS } from './geometry.js';

export { FreeEditError, FILL_MODES, UPSCALE_METHODS };

/** Tools that have a free on-device version (Edit Studio tool slugs). */
export const FREE_EDIT_TOOLS = Object.freeze(['remove-background', 'upscale', 'reframe', 'add-watermark']);
export const isFreeEditTool = (slug) => FREE_EDIT_TOOLS.includes(slug);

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
export async function runFreeEdit(slug, { sourceUrl, secondaryUrl, values = {}, onProgress, signal } = {}) {
  if (!isFreeEditTool(slug)) throw new FreeEditError(`"${slug}" has no free version.`, 'unsupported');
  const source = await loadBlob(sourceUrl);
  if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');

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
