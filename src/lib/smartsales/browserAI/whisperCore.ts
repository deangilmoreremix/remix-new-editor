/** Worker-side Whisper engine (transformers.js automatic-speech-recognition). Transformers is injected for tests. */
import { describeModelError } from './errors';
import { createProgressAggregator, type WhisperIn, type WhisperOut } from './protocol';
import type { TransformersLike } from './llmCore';

export function createWhisperEngine(loadTransformers: () => Promise<TransformersLike>, post: (m: WhisperOut) => void, now: () => number = () => performance.now()) {
  let asr: any = null;
  let wasmPaths: string | undefined;
  let englishOnly = false;
  const err = describeModelError;
  return {
    async handle(msg: WhisperIn): Promise<void> {
      switch (msg.type) {
        case 'init': wasmPaths = msg.wasmPaths; return;
        case 'load': {
          const t0 = now();
          englishOnly = /\.en$/i.test(msg.repo); // English-only checkpoints reject `language`/`task`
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
          } catch (e) { asr = null; post({ type: 'error', id: msg.id, message: err(e) }); }
          return;
        }
        case 'transcribe': {
          if (!asr) { post({ type: 'error', id: msg.id, message: 'Whisper is not loaded.' }); return; }
          const t0 = now();
          try {
            const out = await asr(msg.audio, { chunk_length_s: 30, stride_length_s: 5, ...(msg.language && !englishOnly ? { language: msg.language, task: 'transcribe' } : {}) });
            const text = (Array.isArray(out) ? out[0]?.text : out?.text) ?? '';
            post({ type: 'text', id: msg.id, text: String(text).trim(), ms: Math.round(now() - t0) });
          } catch (e) { post({ type: 'error', id: msg.id, message: err(e) }); }
          return;
        }
        case 'unload':
          try { await asr?.dispose?.(); } catch { /* best effort */ }
          asr = null; post({ type: 'unloaded', id: msg.id });
      }
    },
  };
}
