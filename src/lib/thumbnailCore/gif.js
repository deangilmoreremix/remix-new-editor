// src/lib/thumbnailCore/gif.js
//
// The one GIF encoder front door for Video Outreach, the Thumbnail Designer, bulk and previews.
// gifenc does the work (gifEncode.js); it runs in a Web Worker (gif.worker.js) when it can, else here.
import { encodeGifBytes } from './gifEncode.js';

export const GIF_W = 600;
export const GIF_H = 338;
// Email apps struggle with big GIFs: above this the GIF is made again with fewer frames, then fewer colours.
export const GIF_MAX_BYTES = 1.5 * 1024 * 1024;
export const GIF_SECONDS = 3;
export const GIF_FPS = 12;

let gifWorker = null;
async function gifClient() {
  if (gifWorker !== null) return gifWorker;
  try {
    if (typeof Worker !== 'function') throw new Error('no workers');
    const { createWorkerClient } = await import('../editor/ml/mlClient.js');
    gifWorker = createWorkerClient(() => new Worker(new URL('./gif.worker.js', import.meta.url), { type: 'module' }));
  } catch { gifWorker = false; }
  return gifWorker;
}
/** Test hook: use (or stop using) a worker client. */
export function _setGifWorker(client) { gifWorker = client; }

/**
 * Encode RGBA frames as an animated GIF that loops forever (gifenc, a palette per frame). If it is bigger than
 * `maxBytes` it is made again at 8 frames a second, then with 128 colours, so email apps can show it.
 * Runs in a worker where possible, else here; `signal` stops it.
 */
export async function encodeGif(frames, width, height, fps = GIF_FPS, { maxBytes = GIF_MAX_BYTES, signal, colors = 256 } = {}) {
  const client = await gifClient();
  if (client) {
    try {
      // Frames are copied (not transferred) so the inline fallback below still has them.
      const bytes = await client.run('gif', { frames, width, height, fps, maxBytes, colors }, { signal });
      return new Blob([bytes], { type: 'image/gif' });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      gifWorker = false; // the worker failed (e.g. a strict content policy): encode here from now on
    }
  }
  const bytes = await encodeGifBytes(frames, width, height, fps, { maxBytes, colors });
  return new Blob([bytes], { type: 'image/gif' });
}
