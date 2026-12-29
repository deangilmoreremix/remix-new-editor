// Sentiment through Transformers.js (Apache-2.0) with ONNX Runtime Web (MIT), on the CPU (WebAssembly, one thread: no cross-origin isolation needed).
// Loaded only when a person presses the download button, as its own file. The model comes from the one host the operator named, pinned to the revision in the allowlist.
import { env, pipeline } from '@huggingface/transformers';

export async function load(model, { host, wasmBase, onProgress }) {
  env.allowLocalModels = false; env.allowRemoteModels = true; env.useBrowserCache = true;
  env.remoteHost = `${String(host).replace(/\/+$/, '')}/`; // The revision is written into the path itself: the library's own revision option is not applied to every file it asks for (a second config request went to `main`).
  if (!/^[a-f0-9]{40}$/.test(String(model.revision))) throw new Error('The model has no pinned revision.');
  env.remotePathTemplate = `{model}/resolve/${model.revision}/`;
  const w = env.backends.onnx.wasm; w.numThreads = 1; w.proxy = false;
  // Absolute addresses: ONNX Runtime only imports its loader script directly when it can see that it is on this origin; a relative path makes it wrap the script in a blob: URL,
  // which the page's content-security policy (script-src 'self') refuses.
  // useWasmCache is the library's own switch that wraps the loader script in a blob: URL (so it can cache it); off, the script is imported from this origin as it is.
  env.useWasmCache = false;
  const abs = new URL(wasmBase, self.location.href).href;
  w.wasmPaths = { mjs: `${abs}ort-wasm-simd-threaded.mjs`, wasm: `${abs}ort-wasm-simd-threaded.wasm` };
  const files = new Map();
  const pipe = await pipeline('text-classification', model.repo, {
    revision: model.revision, dtype: model.dtype || 'q8', device: 'wasm',
    progress_callback: (p) => {
      if (!p || !onProgress) return;
      if (p.status === 'progress' && p.file && Number(p.total) > 0) files.set(p.file, { loaded: Number(p.loaded) || 0, total: Number(p.total) });
      let loaded = 0; let total = 0; for (const f of files.values()) { loaded += f.loaded; total += f.total; }
      onProgress({ fraction: total ? Math.min(1, loaded / total) : null, loaded, total, text: p.file ? `${p.status || 'loading'} ${p.file}` : String(p.status || '') });
    },
  });
  return {
    async classify(text) { const out = await pipe(text, { top_k: 1 }); return Array.isArray(out) ? out[0] : out; },
    async dispose() { try { await pipe.dispose(); } catch { /* already gone */ } },
  };
}
