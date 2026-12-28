/**
 * Worker factories and runtime paths for the free-AI module. The LLM and Kokoro workers are the SmartSales ones
 * (re-exported, not copied); the timed Whisper worker is this module's own because SmartSales' Whisper worker
 * returns text without word times, and subtitles need times.
 *
 * `new Worker(new URL(...))` must stay inline so the bundler can find the worker file.
 */
import { kokoroWorkerFactory, llmWorkerFactory, ortWasmPaths, whisperWorkerFactory } from '../smartsales/browserAI/workers';
import type { WorkerFactory } from '../smartsales/browserAI/workerClient';

export { kokoroWorkerFactory, llmWorkerFactory, whisperWorkerFactory };

/**
 * The two repos differ here: the Vite app's ortWasmPaths takes a runtime ('transformers' | 'kokoro') because the two
 * libraries ship different onnxruntime-web versions; the Next app's takes no argument. Passing the argument to a
 * function that ignores it is harmless, so one call works on both.
 */
export const ortPaths = (runtime: 'transformers' | 'kokoro' = 'transformers'): string | undefined =>
  (ortWasmPaths as unknown as (r?: string) => string | undefined)(runtime);

export const timedWhisperWorkerFactory: WorkerFactory = () => new Worker(new URL('./whisperTimed.worker.ts', import.meta.url), { type: 'module' }) as never;
