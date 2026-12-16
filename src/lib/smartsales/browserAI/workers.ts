/**
 * Worker factories. The `new Worker(new URL(...))` expressions must stay inline so Next/webpack can bundle each worker.
 *
 * ONNX Runtime's .wasm/.mjs files default to transformers.js' CDN (cdn.jsdelivr.net, static runtime code, no user data).
 * Production builds serve them same-origin from /smartsales-ort/<version>/; NEXT_PUBLIC_SMARTSALES_ORT_PATH overrides the folder.
 */
import type { WorkerFactory } from './workerClient';

// Production builds copy the runtime into /smartsales-ort/<onnxruntime-web version>/ (scripts/copy-smartsales-ort.mjs, part of `prebuild`);
// dev and tests use the CDN default. The version is inlined by next.config.mjs; the folder is served with an immutable cache (netlify.toml).
export const ortWasmPathsFor = (env: { path?: string; version?: string; production: boolean }): string | undefined => {
  if (env.path) return env.path;
  if (!env.production) return undefined;
  return env.version ? `/smartsales-ort/${env.version}/` : '/smartsales-ort/';
};
export const ortWasmPaths = (): string | undefined => {
  if (typeof process === 'undefined') return undefined;
  return ortWasmPathsFor({ path: process.env.NEXT_PUBLIC_SMARTSALES_ORT_PATH, version: process.env.NEXT_PUBLIC_SMARTSALES_ORT_VERSION, production: process.env.NODE_ENV === 'production' });
};

export const llmWorkerFactory: WorkerFactory = () => new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' }) as never;
export const kokoroWorkerFactory: WorkerFactory = () => new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' }) as never;
export const whisperWorkerFactory: WorkerFactory = () => new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' }) as never;
