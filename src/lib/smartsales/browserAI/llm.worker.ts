/// <reference lib="webworker" />
/**
 * Dedicated Web Worker for on-device chat generation (transformers.js text-generation, ONNX).
 * Weights come only from huggingface.co and are cached in Cache Storage (`transformers-cache`).
 */
import { createLlmEngine, type TransformersLike } from './llmCore';
import type { LlmIn, LlmOut } from './protocol';

const engine = createLlmEngine(
  () => import('@huggingface/transformers') as unknown as Promise<TransformersLike>,
  (m: LlmOut) => (self as unknown as Worker).postMessage(m),
);

self.onmessage = (ev: MessageEvent<LlmIn>) => { void engine.handle(ev.data); };
