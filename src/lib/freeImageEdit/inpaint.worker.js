/**
 * Module worker: free on-device object removal with LaMa (Apache-2.0, ONNX,
 * via onnxruntime-web, WASM). The ~208 MB model is downloaded once from
 * Hugging Face (pinned revision, size-checked) and kept in the browser's
 * Cache Storage, so later runs start immediately. Nothing is uploaded.
 *
 * in:  { type: 'run', id, rgb: Float32Array (3×512×512, 0..1), mask: Float32Array (512×512, 0/1) }
 *      { type: 'dispose' }
 * out: { type: 'progress', id, stage: 'download'|'load'|'run', progress }
 *      { type: 'result', id, data: Float32Array (3×512×512, 0..255) }
 *      { type: 'error', id, message }
 */
import * as ort from 'onnxruntime-web/wasm';
import ortWasmUrl from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';

const REVISION = 'c3c0c9e468934d62e79c329e35d82dd09ff8c444';
const MODEL_URL = `https://huggingface.co/Carve/LaMa-ONNX/resolve/${REVISION}/lama_fp32.onnx`;
const MODEL_BYTES = 208_044_816;
const CACHE_NAME = 'free-image-edit-models-v1';

ort.env.logLevel = 'error';
ort.env.wasm.wasmPaths = { wasm: new URL(ortWasmUrl, self.location.href).href };
ort.env.wasm.numThreads = 1; // multi-threading needs cross-origin isolation, which this site does not enable

let session = null;

async function fetchModel(id) {
  const cache = typeof caches !== 'undefined' ? await caches.open(CACHE_NAME).catch(() => null) : null;
  const hit = cache ? await cache.match(MODEL_URL).catch(() => null) : null;
  if (hit) {
    const buf = new Uint8Array(await hit.arrayBuffer());
    if (buf.length === MODEL_BYTES) return buf;
    await cache.delete(MODEL_URL).catch(() => {});
  }
  const res = await fetch(MODEL_URL);
  if (!res.ok || !res.body) throw new Error(`The object-removal model could not be downloaded (HTTP ${res.status}).`);
  const reader = res.body.getReader();
  const buf = new Uint8Array(MODEL_BYTES);
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > MODEL_BYTES) throw new Error('The object-removal model download was larger than expected.');
    buf.set(value, got); got += value.length;
    self.postMessage({ type: 'progress', id, stage: 'download', progress: got / MODEL_BYTES });
  }
  if (got !== MODEL_BYTES) throw new Error('The object-removal model download was incomplete. Please try again.');
  if (cache) cache.put(MODEL_URL, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return buf;
}

async function load(id) {
  if (session) return session;
  session = (async () => {
    const buf = await fetchModel(id);
    self.postMessage({ type: 'progress', id, stage: 'load', progress: 0 });
    return ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
  })();
  session.catch(() => { session = null; });
  return session;
}

self.onmessage = async ({ data }) => {
  if (data?.type === 'dispose') { session = null; return; }
  if (data?.type !== 'run') return;
  const { id } = data;
  try {
    const s = await load(id);
    self.postMessage({ type: 'progress', id, stage: 'run', progress: 0 });
    const out = await s.run({
      image: new ort.Tensor('float32', data.rgb, [1, 3, 512, 512]),
      mask: new ort.Tensor('float32', data.mask, [1, 1, 512, 512]),
    });
    const result = out[Object.keys(out)[0]].data;
    self.postMessage({ type: 'result', id, data: result }, [result.buffer]);
  } catch (err) {
    self.postMessage({ type: 'error', id, message: err?.message || String(err) });
  }
};
