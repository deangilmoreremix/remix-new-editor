/**
 * Worker-side LLM engine. Takes the transformers.js module by injection so the protocol is unit-testable with a mock;
 * `llm.worker.ts` wires the real library. All inference happens here, never on the main thread.
 */
import { describeModelError } from './errors';
import { createProgressAggregator, type LlmIn, type LlmOut } from './protocol';

export interface TransformersLike {
  env: { allowLocalModels?: boolean; useBrowserCache?: boolean; backends?: { onnx?: { wasm?: { wasmPaths?: unknown; numThreads?: number } } } };
  pipeline(task: string, model: string, opts: Record<string, unknown>): Promise<any>;
  TextStreamer: new (tokenizer: unknown, opts: Record<string, unknown>) => unknown;
  InterruptableStoppingCriteria: new () => { interrupt(): void; reset(): void };
}

export type Post = (msg: LlmOut) => void;

export function createLlmEngine(loadTransformers: () => Promise<TransformersLike>, post: Post, now: () => number = () => performance.now()) {
  let tf: TransformersLike | null = null;
  let pipe: any = null;
  let loaded: { modelId: string; device: 'webgpu' | 'wasm' } | null = null;
  let stopping: { interrupt(): void; reset(): void } | null = null;
  let wasmPaths: string | undefined;
  let busy = false;
  let wasInterrupted = false;

  const lib = async () => {
    if (!tf) {
      tf = await loadTransformers();
      tf.env.allowLocalModels = false;
      tf.env.useBrowserCache = true;
      if (wasmPaths && tf.env.backends?.onnx?.wasm) tf.env.backends.onnx.wasm.wasmPaths = wasmPaths;
    }
    return tf;
  };
  const errText = describeModelError;

  async function load(m: Extract<LlmIn, { type: 'load' }>) {
    const t0 = now();
    const agg = createProgressAggregator(m.expectedBytes);
    let bytes = 0;
    try {
      const T = await lib();
      pipe = null;
      pipe = await T.pipeline('text-generation', m.repo, {
        dtype: m.dtype,
        device: m.device,
        progress_callback: (e: any) => {
          const p = agg(e);
          if (!p) return;
          bytes = p.bytesDownloaded;
          post({ type: 'progress', id: m.id, ...p });
        },
      });
      loaded = { modelId: m.modelId, device: m.device };
      post({ type: 'ready', id: m.id, modelId: m.modelId, device: m.device, dtype: m.dtype, loadMs: Math.round(now() - t0), bytesDownloaded: bytes });
    } catch (e) {
      post({ type: 'error', id: m.id, message: errText(e) });
    }
  }

  async function generate(m: Extract<LlmIn, { type: 'generate' }>) {
    if (!pipe || !tf) { post({ type: 'error', id: m.id, message: 'No model is loaded.' }); return; }
    if (busy) { post({ type: 'error', id: m.id, message: 'The model is already generating.' }); return; }
    busy = true;
    wasInterrupted = false;
    stopping = new tf.InterruptableStoppingCriteria();
    let tokens = 0;
    let text = '';
    const t0 = now();
    try {
      const streamer = new tf.TextStreamer(pipe.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (piece: string) => { if (piece) { text += piece; post({ type: 'token', id: m.id, text: piece }); } },
        token_callback_function: () => { tokens++; },
      });
      const out = await pipe(m.messages, {
        max_new_tokens: m.maxNewTokens,
        do_sample: m.temperature > 0,
        temperature: m.temperature > 0 ? m.temperature : undefined,
        top_p: 0.9,
        repetition_penalty: 1.1,
        streamer,
        stopping_criteria: stopping,
        return_full_text: false,
      });
      const last = out?.[0]?.generated_text;
      const final = typeof last === 'string' ? last : Array.isArray(last) ? (last[last.length - 1]?.content ?? text) : text;
      const ms = Math.max(1, now() - t0);
      post({ type: 'done', id: m.id, text: (final || text).trim(), tokens, ms: Math.round(ms), tokensPerSec: +(tokens / (ms / 1000)).toFixed(2), interrupted: wasInterrupted });
    } catch (e) {
      post({ type: 'error', id: m.id, message: errText(e) });
    } finally {
      busy = false;
      stopping = null;
    }
  }

  return {
    get loaded() { return loaded; },
    async handle(msg: LlmIn): Promise<void> {
      switch (msg.type) {
        case 'init': wasmPaths = msg.wasmPaths; return;
        case 'load': return load(msg);
        case 'generate': return generate(msg);
        case 'interrupt': wasInterrupted = !!stopping; stopping?.interrupt(); return;
        case 'unload':
          try { await pipe?.dispose?.(); } catch { /* best effort */ }
          pipe = null; loaded = null;
          post({ type: 'unloaded', id: msg.id });
      }
    },
  };
}
