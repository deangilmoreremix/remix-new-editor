/**
 * Download a model file once and keep it in the browser's Cache Storage
 * (the same cache inpaint.worker.js uses), so later runs start immediately.
 * Nothing is uploaded; the file is checked against its exact published size.
 */
import { FreeEditError } from '../canvasOps.js';

export const MODEL_CACHE_NAME = 'free-image-edit-models-v1';

/**
 * @param {string} url
 * @param {number} expectedBytes   exact size of the file (a mismatch is an error)
 * @param {{ label?: string, onProgress?: (fraction:number)=>void, signal?: AbortSignal }} [opts]
 * @returns {Promise<Uint8Array>}
 */
export async function fetchModelBytes(url, expectedBytes, { label = 'model', onProgress, signal } = {}) {
  const cache = typeof caches !== 'undefined' ? await caches.open(MODEL_CACHE_NAME).catch(() => null) : null;
  const hit = cache ? await cache.match(url).catch(() => null) : null;
  if (hit) {
    const buf = new Uint8Array(await hit.arrayBuffer());
    if (buf.length === expectedBytes) return buf;
    await cache.delete(url).catch(() => {});
  }
  let res;
  try { res = await fetch(url, { signal }); } catch (err) {
    if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
    throw new FreeEditError(`The ${label} could not be downloaded. Check your connection and try again.`, 'model');
  }
  if (!res.ok || !res.body) throw new FreeEditError(`The ${label} could not be downloaded (HTTP ${res.status}).`, 'model');
  const reader = res.body.getReader();
  const buf = new Uint8Array(expectedBytes);
  let got = 0;
  for (;;) {
    let chunk;
    try { chunk = await reader.read(); } catch (err) {
      if (signal?.aborted) throw new FreeEditError('Cancelled.', 'cancelled');
      throw new FreeEditError(`The ${label} download was interrupted. Please try again.`, 'model');
    }
    const { done, value } = chunk;
    if (done) break;
    if (got + value.length > expectedBytes) throw new FreeEditError(`The ${label} download was larger than expected.`, 'model');
    buf.set(value, got); got += value.length;
    onProgress?.(got / expectedBytes);
  }
  if (got !== expectedBytes) throw new FreeEditError(`The ${label} download was incomplete. Please try again.`, 'model');
  if (cache) cache.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return buf;
}
