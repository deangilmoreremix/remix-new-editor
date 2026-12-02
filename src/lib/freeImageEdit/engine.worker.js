/**
 * Module worker: runs the pure pixel tools (tools.js) off the main thread so a
 * heavy filter on a big photo never freezes the page.
 *
 * in:  { id, slug, values, width, height, data: Uint8ClampedArray (RGBA) }
 * out: { id, width, height, data } | { id, error }
 */
import { runPixelTool } from './tools.js';

self.onmessage = ({ data }) => {
  try {
    const out = runPixelTool(data.slug, { data: data.data, width: data.width, height: data.height }, data.values);
    self.postMessage({ id: data.id, width: out.width, height: out.height, data: out.data }, [out.data.buffer]);
  } catch (err) {
    self.postMessage({ id: data.id, error: err?.message || String(err) });
  }
};
