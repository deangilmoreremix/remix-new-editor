/**
 * Main-thread clients for the Timeline Editor's free, in-browser AI workers
 * (ml.worker.js: Transformers.js models; kokoro.worker.js: free voiceover).
 * Each request is matched to its reply by id. Cancelling terminates the worker
 * (the only way to stop a running inference); it is recreated on the next call
 * and models reload from the browser cache.
 */
import { LOCAL_MODELS } from './modelRegistry.js';
import { heavyGate } from './heavyGate.js';
export { heavyGate };

const abortError = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' });

/**
 * A worker that says nothing for this long (no result and no progress message, which model downloads and long jobs send) is stopped and
 * the call fails with a plain message, instead of leaving the window "working" for ever. Model downloads report progress, so they are
 * not cut off while they are moving.
 */
export const WORKER_STALL_MS = 5 * 60_000;
const stalledError = (ms) => Object.assign(new Error(`The local AI worker stopped responding for ${Math.round(ms / 60000) || '<1'} minute${ms >= 90000 ? 's' : ''}, so it was stopped. Try again, or choose a lighter model.`), { name: 'TimeoutError', code: 'worker-timeout' });

/** A small RPC client around a lazily created Worker. */
export function createWorkerClient(factory, { name = 'worker', gate = null } = {}) {
  let worker = null;
  let seq = 0;
  let make = factory;
  const pending = new Map();

  const failAll = (err) => {
    for (const job of pending.values()) { job.cleanup?.(); job.reject(err); }
    pending.clear();
  };

  function terminate() {
    if (worker) { worker.terminate?.(); worker = null; }
    failAll(abortError());
  }

  function getWorker() {
    if (worker) return worker;
    worker = make();
    worker.addEventListener('message', ({ data }) => {
      const job = pending.get(data?.id);
      if (!job) return;
      if (data.type === 'progress') { job.touch?.(); job.onProgress?.(data); return; }
      pending.delete(data.id);
      job.cleanup?.();
      if (data.type === 'error') {
        job.reject(new Error(data.message || 'Local AI failed'));
        // A failed model load can leave the ONNX runtime unusable for later
        // sessions; start a fresh worker for the next job (models reload
        // from the browser cache).
        if (!pending.size) { worker?.terminate?.(); worker = null; }
      } else job.resolve(data.result);
    });
    worker.addEventListener('error', (e) => {
      failAll(new Error(e?.message || 'Local AI worker failed'));
      worker?.terminate?.();
      worker = null;
    });
    return worker;
  }

  function run(task, input = {}, o = {}) {
    if (!gate) return runNow(task, input, o);
    if (o.signal?.aborted) return Promise.reject(abortError());
    return gate.acquire(api).then((release) => runNow(task, input, o).finally(release));
  }

  function runNow(task, input = {}, { transfer = [], onProgress, signal, stallMs = WORKER_STALL_MS } = {}) {
    if (signal?.aborted) return Promise.reject(abortError());
    const w = getWorker();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        pending.delete(id);
        reject(abortError());
        terminate();
      };
      let timer = null;
      const arm = () => { if (timer) clearTimeout(timer); if (stallMs > 0 && Number.isFinite(stallMs)) timer = setTimeout(() => { pending.delete(id); signal?.removeEventListener?.('abort', onAbort); reject(stalledError(stallMs)); terminate(); }, stallMs); };
      const cleanup = () => { if (timer) clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); };
      pending.set(id, { resolve, reject, onProgress, cleanup, touch: arm });
      arm();
      signal?.addEventListener?.('abort', onAbort, { once: true });
      w.postMessage({ id, task, input }, transfer);
    });
  }

  const api = {
    name,
    run,
    terminate,
    isLoaded: () => !!worker,
    release() { if (!pending.size && worker) { worker.terminate?.(); worker = null; } },
    /** Test hook: swap the Worker factory. */
    setFactory(fn) { terminate(); make = fn || factory; },
    get pendingCount() { return pending.size; },
  };
  return api;
}

const mlWorker = createWorkerClient(() => new Worker(new URL('./ml.worker.js', import.meta.url), { type: 'module' }));
const kokoroWorker = createWorkerClient(() => new Worker(new URL('./kokoro.worker.js', import.meta.url), { type: 'module' }), { name: 'kokoro', gate: heavyGate });
const piperWorker = createWorkerClient(() => new Worker(new URL('./piper.worker.js', import.meta.url), { type: 'module' }), { name: 'piper', gate: heavyGate });
// classic worker (not a module): the sherpa-onnx runtime is an Emscripten script loaded with importScripts
const sherpaWorker = createWorkerClient(() => new Worker(new URL('./sherpa.worker.js', import.meta.url)));
// classic worker too: the sherpa-onnx text-to-speech runtime (Kokoro multi-language and Piper voices)
const sherpaTtsWorker = createWorkerClient(() => new Worker(new URL('./sherpa-tts.worker.js', import.meta.url)), { name: 'sherpa-tts', gate: heavyGate });
const supertonicWorker = createWorkerClient(() => new Worker(new URL('./supertonic.worker.js', import.meta.url), { type: 'module' }), { name: 'supertonic', gate: heavyGate });
const phonemizerWorker = createWorkerClient(() => new Worker(new URL('./kokoroPhonemizer.worker.js', import.meta.url), { type: 'module' }));
const ctcAlignWorker = createWorkerClient(() => new Worker(new URL('./ctcAlign.worker.js', import.meta.url), { type: 'module' }));

/** Run one task in ml.worker.js. */
export const runLocalTask = (task, input, opts) => mlWorker.run(task, input, opts);
/** Run one task in kokoro.worker.js. */
export const runVoiceTask = (task, input, opts) => kokoroWorker.run(task, input, opts);

/** Run one task in supertonic.worker.js (free multilingual voice). */
export const runSupertonicTask = (task, input, opts) => supertonicWorker.run(task, input, opts);

/** Run one task in piper.worker.js (free Piper voices, 34 languages). */
export const runPiperTask = (task, input, opts) => piperWorker.run(task, input, opts);

/** Run one task in kokoroPhonemizer.worker.js (eSpeak NG phonemes for the non-English Kokoro voices). */
export const runPhonemizerTask = (task, input, opts) => phonemizerWorker.run(task, input, opts);

/** Run one task in ctcAlign.worker.js (forced alignment of a known script to speech). */
export const runCtcAlignTask = (task, input, opts) => ctcAlignWorker.run(task, input, opts);

/** Run one task in sherpa.worker.js (free speech detection and transcription, WebAssembly). */
export const runSherpaTask = (task, input, opts) => sherpaWorker.run(task, input, opts);

/** Run one task in sherpa-tts.worker.js (free Sherpa-ONNX voices, WebAssembly). */
export const runSherpaTtsTask = (task, input, opts) => sherpaTtsWorker.run(task, input, opts);

/** Test hooks. */
export const mlWorkerClient = mlWorker;
export const kokoroWorkerClient = kokoroWorker;
export const supertonicWorkerClient = supertonicWorker;
export const sherpaTtsWorkerClient = sherpaTtsWorker;

/** Stop every running local-AI job. */
export function terminateLocalAI() {
  mlWorker.terminate();
  kokoroWorker.terminate();
  supertonicWorker.terminate();
  piperWorker.terminate();
  sherpaWorker.terminate();
  sherpaTtsWorker.terminate();
  ctcAlignWorker.terminate();
  phonemizerWorker.terminate();
}

/** Download a model ahead of use (shows progress), without running it. */
export function preloadModel(key, { onProgress, signal } = {}) {
  if (!LOCAL_MODELS[key]) return Promise.reject(new Error(`Unknown model: ${key}`));
  if (key === 'kokoro') return runVoiceTask('preload', {}, { onProgress, signal });
  return runLocalTask('preload', { key }, { onProgress, signal });
}

const CACHE_NAME = 'transformers-cache';
const modelUrlPart = (info) => `/${info.id}/`;

/** Whether any file for this model is already in the browser cache. */
export async function isModelCached(key) {
  const info = LOCAL_MODELS[key];
  if (!info || typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(CACHE_NAME);
    const reqs = await cache.keys();
    return reqs.some((r) => r.url.includes(modelUrlPart(info)));
  } catch {
    return false;
  }
}

/** Remove a model's files from the browser cache. Returns the number of files removed. */
export async function clearModel(key) {
  const info = LOCAL_MODELS[key];
  if (!info || typeof caches === 'undefined') return 0;
  const cache = await caches.open(CACHE_NAME);
  const reqs = await cache.keys();
  const mine = reqs.filter((r) => r.url.includes(modelUrlPart(info)));
  await Promise.all(mine.map((r) => cache.delete(r)));
  terminateLocalAI();
  return mine.length;
}

/** Whether this browser exposes WebGPU (local AI is much faster with it). */
export async function hasWebGpu() {
  try { return !!(globalThis.navigator?.gpu && await globalThis.navigator.gpu.requestAdapter()); } catch { return false; }
}
