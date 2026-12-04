/**
 * Module worker for free on-device upscaling: Swin2SR lightweight x2 (Apache-2.0,
 * via Transformers.js), WASM, int8. Runs one tile at a time off the main thread.
 * Nothing leaves the device; the model (about 7 MB) is downloaded once and
 * cached by the browser.
 *
 * in:  { type: 'load' }
 *      { type: 'tile', id, width, height, data: Uint8ClampedArray (RGBA) }
 * out: { type: 'progress', progress }            model download, 0..1
 *      { type: 'ready' }
 *      { type: 'tile', id, width, height, data: Uint8ClampedArray (RGB) }   2x the input size
 *      { type: 'error', id?, message }
 */
import { pipeline, RawImage, env } from '@huggingface/transformers';

env.allowLocalModels = false;

const MODEL = 'Xenova/swin2SR-lightweight-x2-64';
let upscaler = null;

function load() {
  if (upscaler) return upscaler;
  const files = new Map();
  upscaler = pipeline('image-to-image', MODEL, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (e) => {
      if (e.status !== 'progress' || !e.total) return;
      files.set(e.file, [e.loaded, e.total]);
      const [l, t] = [...files.values()].reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
      self.postMessage({ type: 'progress', progress: t ? l / t : 0 });
    },
  });
  upscaler.catch(() => { upscaler = null; });
  return upscaler;
}

self.onmessage = async ({ data }) => {
  try {
    if (data?.type === 'load') {
      await load();
      self.postMessage({ type: 'ready' });
      return;
    }
    if (data?.type !== 'tile') return;
    const run = await load();
    const input = new RawImage(data.data, data.width, data.height, 4).rgb();
    const out = await run(input);
    const rgb = out.channels === 3 ? out : out.rgb();
    self.postMessage(
      { type: 'tile', id: data.id, width: rgb.width, height: rgb.height, data: rgb.data },
      [rgb.data.buffer],
    );
  } catch (err) {
    self.postMessage({ type: 'error', id: data?.id, message: err?.message || String(err) });
  }
};
