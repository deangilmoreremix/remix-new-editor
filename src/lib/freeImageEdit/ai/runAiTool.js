/**
 * Runs the 'ai' registry tools for runFreeEdit(): portrait-retouch, select-object,
 * background-studio. Loaded on demand so the models and MediaPipe only load when used.
 */
import { FreeEditError, blobToBitmap, bitmapToPixels, pixelsToCanvas, canvasToBlob, pickOutputType, loadBlob } from '../canvasOps.js';
import { defaultValues } from '../tools.js';
import { SELECT_OUTPUTS } from './aiTools.js';

const n = (v, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const withUrl = (r) => ({ ...r, note: r.note || '', url: URL.createObjectURL(r.blob) });

export async function runAiTool(tool, { source, secondaryUrl, values, onProgress, signal }) {
  const v = { ...defaultValues(tool), ...values };
  if (tool.slug === 'portrait-retouch') {
    const { retouchPortraitBlob } = await import('./portraitRetouch.js');
    return withUrl(await retouchPortraitBlob(source, v, { onProgress, signal }));
  }
  if (tool.slug === 'background-studio') {
    const secondaryBlob = secondaryUrl ? await loadBlob(secondaryUrl) : null;
    const { replaceBackgroundBlob } = await import('./backgroundStudio.js');
    return withUrl(await replaceBackgroundBlob(source, v, { secondaryBlob, onProgress, signal }));
  }
  if (tool.slug === 'select-object') {
    const bmp = await blobToBitmap(source);
    const width = bmp.width; const height = bmp.height; bmp.close?.();
    const x = Math.min(width - 1, Math.max(0, Math.round((n(v.x, 50) / 100) * width)));
    const y = Math.min(height - 1, Math.max(0, Math.round((n(v.y, 50) / 100) * height)));
    const { selectObjectAt, maskToCutout } = await import('./objectSelect.js');
    const sel = await selectObjectAt(source, { x, y, signal, onProgress });
    const mode = SELECT_OUTPUTS.includes(v.output) ? v.output : SELECT_OUTPUTS[0];
    if (mode === SELECT_OUTPUTS[2]) {
      const { highlightSelection } = await import('./objectMath.js');
      const b2 = await blobToBitmap(source); const px = bitmapToPixels(b2); b2.close?.();
      const type = pickOutputType(source.type, false);
      const blob = await canvasToBlob(pixelsToCanvas(highlightSelection(px, sel)), type, 0.95);
      return withUrl({ blob, width, height, type, note: `Selected ${(sel.coverage * 100).toFixed(1)}% of the picture.` });
    }
    const res = await maskToCutout(source, sel, { feather: n(v.feather, 1), grow: n(v.grow, 0), crop: mode === SELECT_OUTPUTS[1] });
    return withUrl({ ...res, note: `Selected ${(sel.coverage * 100).toFixed(1)}% of the picture.` });
  }
  throw new FreeEditError(`"${tool.slug}" has no on-device version.`, 'unsupported');
}
