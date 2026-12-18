/// <reference lib="webworker" />
/** Dedicated worker: Whisper tiny with segment times. Weights come from huggingface.co and are cached in Cache Storage. */
import { createTimedWhisperEngine } from './whisperTimed.core';
import type { TransformersLike } from '../smartsales/browserAI/llmCore';
import type { WhisperIn } from '../smartsales/browserAI/protocol';

const engine = createTimedWhisperEngine(
  () => import('@huggingface/transformers') as unknown as Promise<TransformersLike>,
  (m) => (self as unknown as Worker).postMessage(m),
);
self.onmessage = (ev: MessageEvent<WhisperIn>) => { void engine.handle(ev.data); };
