/**
 * Worker-side Whisper engine that returns word-group times for subtitles (return_timestamps). It follows the same
 * message protocol as the SmartSales Whisper engine; the final 'text' reply also carries `chunks`.
 * Transformers is injected so the protocol is unit-testable.
 */
import { describeModelError } from '../smartsales/browserAI/errors';
import { createProgressAggregator, type WhisperIn, type WhisperOut } from '../smartsales/browserAI/protocol';
import type { TransformersLike } from '../smartsales/browserAI/llmCore';

export type TimedChunk = { text: string; timestamp: [number | null, number | null] }
export type TimedWhisperOut = WhisperOut | (Extract<WhisperOut, { type: 'text' }> & { chunks: TimedChunk[] })

export function createTimedWhisperEngine(loadTransformers: () => Promise<TransformersLike>, post: (m: TimedWhisperOut) => void, now: () => number = () => performance.now()) {
  let asr: any = null;
  let wasmPaths: string | undefined;
  let englishOnly = false;
  return {
    async handle(msg: WhisperIn): Promise<void> {
      switch (msg.type) {
        case 'init': wasmPaths = msg.wasmPaths; return;
        case 'load': {
          const t0 = now();
          englishOnly = /\.en$/i.test(msg.repo);
          const agg = createProgressAggregator(msg.expectedBytes);
          let bytes = 0;
          try {
            const T = await loadTransformers();
            T.env.allowLocalModels = false; T.env.useBrowserCache = true;
            if (wasmPaths && T.env.backends?.onnx?.wasm) T.env.backends.onnx.wasm.wasmPaths = wasmPaths;
            asr = await T.pipeline('automatic-speech-recognition', msg.repo, {
              device: msg.device, dtype: 'q8',
              progress_callback: (e: any) => { const p = agg(e); if (p) { bytes = p.bytesDownloaded; post({ type: 'progress', id: msg.id, fraction: p.fraction, bytesDownloaded: bytes }); } },
            });
            post({ type: 'ready', id: msg.id, device: msg.device, loadMs: Math.round(now() - t0), bytesDownloaded: bytes });
          } catch (e) { asr = null; post({ type: 'error', id: msg.id, message: describeModelError(e) }); }
          return;
        }
        case 'transcribe': {
          if (!asr) { post({ type: 'error', id: msg.id, message: 'Whisper is not loaded.' }); return; }
          const t0 = now();
          try {
            const out = await asr(msg.audio, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: true, ...(msg.language && !englishOnly ? { language: msg.language, task: 'transcribe' } : {}) });
            const o = Array.isArray(out) ? out[0] : out;
            const chunks: TimedChunk[] = Array.isArray(o?.chunks) ? o.chunks.map((c: any) => ({ text: String(c.text ?? ''), timestamp: [c.timestamp?.[0] ?? null, c.timestamp?.[1] ?? null] })) : [];
            post({ type: 'text', id: msg.id, text: String(o?.text ?? '').trim(), ms: Math.round(now() - t0), chunks });
          } catch (e) { post({ type: 'error', id: msg.id, message: describeModelError(e) }); }
          return;
        }
        case 'unload':
          try { await asr?.dispose?.(); } catch { /* best effort */ }
          asr = null; post({ type: 'unloaded', id: msg.id });
      }
    },
  };
}
