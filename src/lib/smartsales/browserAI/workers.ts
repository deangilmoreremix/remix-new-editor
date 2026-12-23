/**
 * Worker factories. The `new Worker(new URL(...))` expressions must stay inline so Vite can bundle each worker.
 *
 * ONNX Runtime's .wasm/.mjs files default to transformers.js' CDN (cdn.jsdelivr.net, static runtime code, no user data).
 * Production builds serve them same-origin from /smartsales-ort/<version>/; NEXT_PUBLIC_SMARTSALES_ORT_PATH overrides the folder.
 */
import type { WorkerFactory } from './workerClient';

// Production builds copy the runtimes into /smartsales-ort/<onnxruntime-web version>/ (scripts/copy-smartsales-ort.mjs, run by `npm run build`);
// dev and tests use the CDN default. vite.config.js inlines the versions as __SMARTSALES_ORT__; the folder is served with an immutable cache
// (netlify.toml). transformers.js and kokoro-js ship different onnxruntime-web versions here, so each gets its own folder.
declare const __SMARTSALES_ORT__: { transformers?: string; kokoro?: string } | undefined;
export type OrtRuntime = 'transformers' | 'kokoro';
export const ortWasmPathsFor = (env: { path?: string; version?: string; production: boolean }): string | undefined => {
  if (env.path) return env.path;
  if (!env.production) return undefined;
  return env.version ? `/smartsales-ort/${env.version}/` : '/smartsales-ort/';
};
export const ortWasmPaths = (runtime: OrtRuntime = 'transformers'): string | undefined => {
  const meta = ((import.meta as unknown as { env?: Record<string, unknown> }).env ?? {}) as { PROD?: boolean; VITE_SMARTSALES_ORT_PATH?: string };
  const versions = typeof __SMARTSALES_ORT__ !== 'undefined' ? __SMARTSALES_ORT__ : undefined;
  return ortWasmPathsFor({ path: meta.VITE_SMARTSALES_ORT_PATH, version: versions?.[runtime], production: meta.PROD === true });
};

export const llmWorkerFactory: WorkerFactory = () => new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' }) as never;
export const kokoroWorkerFactory: WorkerFactory = () => new Worker(new URL('./kokoro.worker.ts', import.meta.url), { type: 'module' }) as never;
export const whisperWorkerFactory: WorkerFactory = () => new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' }) as never;
