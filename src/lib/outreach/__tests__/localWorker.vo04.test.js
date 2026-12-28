// @vitest-environment node
// The local-AI worker's text-generation path, driven with a fake Transformers.js: how it loads SmolLM2 on each backend, falls back from WebGPU to WASM,
// and decides greedy vs sampled generation. (The real model run is in docs/video-outreach/evidence/vo-04-writer.md.)
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls = { pipeline: [], gen: [] };
let failWebgpu = false;
let hasF16 = true;
vi.mock('@huggingface/transformers', () => {
  const gen = Object.assign(async (messages, opts) => { calls.gen.push(opts); return [{ generated_text: [...messages, { role: 'assistant', content: 'Hello there' }] }]; }, { tokenizer: async () => ({ input_ids: { dims: [1, 3] } }) });
  return {
    env: {}, RawImage: {}, AutoModelForVision2Seq: {}, AutoProcessor: {}, AutoTokenizer: {}, CLIPTextModelWithProjection: {}, CLIPVisionModelWithProjection: {},
    pipeline: async (task, repo, opts) => { calls.pipeline.push({ task, repo, ...opts }); if (opts.device === 'webgpu' && failWebgpu) throw new Error('webgpu session failed'); opts.progress_callback?.({ status: 'progress', file: 'onnx/model.onnx', loaded: 5, total: 10 }); return gen; },
  };
});
vi.mock('../../../cinegen/lib/local-ai/model-cache.js', () => ({ ModelCache: class {}, idbBlobStore: () => ({}) }));

const posted = [];
globalThis.self = { postMessage: (m) => posted.push(m), navigator: { gpu: { requestAdapter: async () => ({ features: { has: (f) => hasF16 && f === 'shader-f16' }, requestDevice: async () => ({ destroy() {} }) }) } } };
await import('../../../cinegen/lib/local-ai/local-ai.worker.js');
const send = (data) => globalThis.self.onmessage({ data });
const model = (backend, id) => ({ id: 'smollm2-360m-instruct', kind: 'text', repo: `HuggingFaceTB/SmolLM2-360M-Instruct${id}`, backend, dtypes: { wasm: 'q4', webgpu: 'q4f16' } });
const waitFor = async (pred) => { for (let i = 0; i < 50 && !posted.some(pred); i++) await new Promise((r) => setTimeout(r, 5)); return posted.find(pred); };

beforeEach(() => { calls.pipeline.length = 0; calls.gen.length = 0; posted.length = 0; failWebgpu = false; hasF16 = true; });

describe('local AI worker: text generation', () => {
  it('loads the q4 file on WASM and the q4f16 file on WebGPU, with progress', async () => {
    send({ type: 'prepare', id: 1, model: model('wasm', 'a') }); await waitFor((m) => m.type === 'prepared' && m.id === 1);
    send({ type: 'prepare', id: 2, model: model('webgpu', 'b') }); const r = await waitFor((m) => m.type === 'prepared' && m.id === 2);
    expect(calls.pipeline[0]).toMatchObject({ task: 'text-generation', device: 'wasm', dtype: 'q4' });
    expect(calls.pipeline[1]).toMatchObject({ device: 'webgpu', dtype: 'q4f16' }); expect(r.backend).toBe('webgpu');
    expect(posted.find((m) => m.type === 'progress')).toMatchObject({ loaded: 5, total: 10 });
  });
  it('uses the WASM q4 file, not q4f16, on a WebGPU adapter without shader-f16 (q4f16 there runs but returns empty text)', async () => {
    hasF16 = false;
    send({ type: 'prepare', id: 20, model: model('webgpu', 'g') }); const r = await waitFor((m) => m.type === 'prepared' && m.id === 20);
    expect(r.backend).toBe('wasm'); expect(calls.pipeline.map((c) => `${c.device}:${c.dtype}`)).toEqual(['wasm:q4']);
  });
  it('falls back to WASM (the q4 file) when the WebGPU session cannot start', async () => {
    failWebgpu = true;
    send({ type: 'prepare', id: 3, model: model('webgpu', 'c') }); const r = await waitFor((m) => m.type === 'prepared' && m.id === 3);
    expect(r.backend).toBe('wasm'); expect(calls.pipeline.map((c) => `${c.device}:${c.dtype}`)).toEqual(['webgpu:q4f16', 'wasm:q4']);
  });
  it('generates greedily (the same text every time) unless asked for a variant', async () => {
    send({ type: 'generate', id: 4, model: model('wasm', 'd'), messages: [{ role: 'user', content: 'hi' }], maxNewTokens: 20 });
    const r = await waitFor((m) => m.type === 'generate-result' && m.id === 4);
    expect(r).toMatchObject({ text: 'Hello there', backend: 'wasm', tokens: 3 });
    expect(calls.gen[0]).toMatchObject({ do_sample: false, max_new_tokens: 20, repetition_penalty: 1.1 }); expect(calls.gen[0].temperature).toBeUndefined();
  });
  it('samples when the variant is above 0 (Write again)', async () => {
    send({ type: 'generate', id: 5, model: model('wasm', 'e'), messages: [{ role: 'user', content: 'hi' }], maxNewTokens: 20, variant: 1 });
    await waitFor((m) => m.type === 'generate-result' && m.id === 5);
    expect(calls.gen[0]).toMatchObject({ do_sample: true, temperature: 0.7, top_k: 40, top_p: 0.9 });
  });
  it('loads a model once for prepare + generate (no duplicate load)', async () => {
    send({ type: 'prepare', id: 6, model: model('wasm', 'f') }); await waitFor((m) => m.id === 6 && m.type === 'prepared');
    send({ type: 'generate', id: 7, model: model('wasm', 'f'), messages: [], maxNewTokens: 5 }); await waitFor((m) => m.id === 7 && m.type === 'generate-result');
    expect(calls.pipeline).toHaveLength(1);
  });
});
