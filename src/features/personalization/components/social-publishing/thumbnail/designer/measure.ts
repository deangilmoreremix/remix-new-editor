/** A text measure backed by an off-screen canvas. Kept apart from the designer's other helpers so the thumbnail engine can be bundled without them. */
import type { Measure } from './model';
import { makeCanvas } from '../../../../../../lib/thumbnailCore/canvas.js';

let measureCtx: CanvasRenderingContext2D | null | undefined; // a page canvas, or an OffscreenCanvas inside a worker
/** A text measure backed by an off-screen canvas; falls back to a rough per-character width when canvas is unavailable. */
export function makeMeasure(): Measure {
  return (text, font) => {
    if (measureCtx === undefined) {
      try { measureCtx = makeCanvas(1, 1).getContext('2d') as CanvasRenderingContext2D | null; } catch { measureCtx = null; }
    }
    if (measureCtx) {
      measureCtx.font = font;
      return measureCtx.measureText(text).width;
    }
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
    return text.length * size * 0.55;
  };
}
