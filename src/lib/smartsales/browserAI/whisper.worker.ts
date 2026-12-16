/// <reference lib="webworker" />
/** Dedicated worker for optional local speech recognition (Whisper tiny, q8). */
import { createWhisperEngine } from './whisperCore';
import type { TransformersLike } from './llmCore';
import type { WhisperIn, WhisperOut } from './protocol';

const engine = createWhisperEngine(
  () => import('@huggingface/transformers') as unknown as Promise<TransformersLike>,
  (m: WhisperOut) => (self as unknown as Worker).postMessage(m),
);
self.onmessage = (ev: MessageEvent<WhisperIn>) => { void engine.handle(ev.data); };
