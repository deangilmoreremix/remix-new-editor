// src/lib/outreach/localLlm.js
//
// The glue between "Write with a model on this device" and the app's local-AI runtime (src/cinegen/lib/local-ai: one module worker running
// Transformers.js, an IndexedDB model cache, a per-model consent store and a download manager with progress, cancel and delete).
// Nothing in this file downloads anything by itself: the download starts only from the person's click in the panel.
// The only network requests are to huggingface.co (the model files) and cdn.jsdelivr.net (the ONNX Runtime WebAssembly files); nothing uses credits.
export const LOCAL_MODEL_ID = 'smollm2-360m-instruct';

/** The runtime singletons (cache, consent, worker client, manager). Loaded on first use so Video Outreach does not load the model code up front. */
export async function localRuntime() {
  const [{ localAi }, catalog, client] = await Promise.all([
    import('../../cinegen/lib/local-ai/runtime'),
    import('../../cinegen/lib/local-ai/catalog'),
    import('../../cinegen/lib/local-ai/worker-client'),
  ]);
  return { rt: localAi(), model: catalog.modelById(LOCAL_MODEL_ID), catalog, refOf: client.refOf };
}

const MB = 1024 * 1024;
const sizeText = (bytes) => `${Math.round(bytes / MB)} MB`;

/**
 * Can this device run the model well enough, and what do we tell the person? Pure over the capabilities the local-AI runtime reports.
 * - no WebAssembly or no browser storage: cannot run it at all
 * - under 4 GB of reported memory: too little, use templates
 * - no WebGPU, or a WebGPU adapter without `shader-f16` (the model's WebGPU file is fp16: on such an adapter it runs but returns nothing): it would run
 *   on the processor; works but slow, so the built-in templates are the default and the person may try the model anyway
 * @returns {{ mode:'model'|'templates', canTry:boolean, backend:'webgpu'|'wasm'|null, bytes:number, message:string }}
 */
export function assessDevice(caps, { deviceMemory = null } = {}, model = null) {
  const bytes = (backend) => (model?.sizeBytes?.[backend] ?? 0);
  if (!caps?.hasWasm || !caps?.hasIndexedDb) {
    return { mode: 'templates', canTry: false, backend: null, bytes: 0, message: 'This browser cannot run a model on this device (it needs WebAssembly and browser storage). The built-in templates are used instead.' };
  }
  const gpu = !!caps.hasWebGpu && caps.hasShaderF16 !== false;
  if (deviceMemory && deviceMemory < 4) {
    return { mode: 'templates', canTry: true, backend: gpu ? 'webgpu' : 'wasm', bytes: bytes(gpu ? 'webgpu' : 'wasm'), message: `This device reports about ${deviceMemory} GB of memory, which is too little to run a model comfortably. The built-in templates are used instead.` };
  }
  if (!caps.hasWebGpu || caps.hasShaderF16 === false) {
    return { mode: 'templates', canTry: true, backend: 'wasm', bytes: bytes('wasm'), message: `${caps.hasWebGpu ? 'This device\'s graphics adapter cannot run the model (it lacks 16-bit shader support)' : 'This browser has no WebGPU'}, so a model would run on the processor and can take half a minute or more per draft (download about ${sizeText(bytes('wasm'))}). The built-in templates are used unless you choose to try the model.` };
  }
  return { mode: 'model', canTry: true, backend: 'webgpu', bytes: bytes('webgpu'), message: '' };
}

/**
 * `generate(messages, { signal, maxNewTokens }) -> text` for writeLocalDraft. Refuses (ConsentRequiredError) unless the model is installed:
 * writing never downloads implicitly.
 */
export function makeGenerator({ rt, model, refOf }) {
  return async (messages, { signal, maxNewTokens = 120, variant = 0 } = {}) => {
    rt.manager.requireInstalled(model.id);
    const backend = rt.manager.state(model.id)?.backend || 'wasm';
    const r = await rt.client.request({ type: 'generate', model: refOf(model, backend), messages, maxNewTokens, variant }, { signal });
    return r.text;
  };
}
