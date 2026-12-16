/* global queueMicrotask */
import { describe, expect, it, vi } from 'vitest';
import { CancelledError, type WorkerLike } from '../workerClient';
import { LlmClient } from '../llmClient';
import { createLlmEngine, type TransformersLike } from '../llmCore';
import { createKokoroEngine } from '../kokoroCore';
import { createWhisperEngine } from '../whisperCore';
import { buildConsentRequest, getModel, grantConsent } from '../modelRegistry';
import type { BrowserCaps } from '../capabilities';
import type { ChatMessage, KokoroOut, LlmOut, WhisperOut } from '../protocol';

const caps = { gpu: { fp16: false } } as unknown as BrowserCaps;
const spec = getModel('smollm2-135m')!;
const grant = () => grantConsent({ ...buildConsentRequest(spec, 'wasm', { ...caps, storage: null } as BrowserCaps) });

/** A scripted fake of the worker side of the protocol. */
function fakeWorker(script: (msg: any, reply: (m: any) => void) => void) {
  const w: WorkerLike & { sent: any[]; terminated: boolean } = {
    sent: [], terminated: false, onmessage: null, onerror: null,
    postMessage(msg: any) { w.sent.push(msg); queueMicrotask(() => script(msg, (m) => w.onmessage?.({ data: m }))); },
    terminate() { w.terminated = true; },
  };
  return w;
}

describe('LlmClient <-> worker protocol', () => {
  it('sends init, then load with exact dtype/bytes, surfaces progress, resolves on ready', async () => {
    const w = fakeWorker((m, reply) => {
      if (m.type === 'load') {
        reply({ type: 'progress', id: m.id, file: 'onnx/model_quantized.onnx', loaded: 50, total: 100, fraction: 0.5, bytesDownloaded: 50 });
        reply({ type: 'ready', id: m.id, modelId: m.modelId, device: m.device, dtype: m.dtype, loadMs: 12, bytesDownloaded: 100 });
      }
    });
    const client = new LlmClient({ workerFactory: () => w, wasmPaths: '/ort/' });
    const seen: number[] = [];
    const r = await client.load(spec, caps, 'wasm', { cached: false, consent: grant(), onProgress: (p) => seen.push(p.fraction) });
    expect(w.sent[0]).toEqual({ type: 'init', wasmPaths: '/ort/' });
    expect(w.sent[1]).toMatchObject({ type: 'load', repo: spec.repo, dtype: 'q8', device: 'wasm' });
    expect(seen).toEqual([0.5]);
    expect(r).toMatchObject({ modelId: spec.id, dtype: 'q8', bytesDownloaded: 100 });
  });

  it('streams tokens in order and returns the final result', async () => {
    const w = fakeWorker((m, reply) => {
      if (m.type === 'load') reply({ type: 'ready', id: m.id, modelId: spec.id, device: 'wasm', dtype: 'q8', loadMs: 1, bytesDownloaded: 0 });
      if (m.type === 'generate') {
        for (const t of ['I ', 'am ', 'not sure.']) reply({ type: 'token', id: m.id, text: t });
        reply({ type: 'done', id: m.id, text: 'I am not sure.', tokens: 3, ms: 30, tokensPerSec: 100, interrupted: false });
      }
    });
    const client = new LlmClient({ workerFactory: () => w });
    await client.load(spec, caps, 'wasm', { cached: true });
    const pieces: string[] = [];
    const messages: ChatMessage[] = [{ role: 'user', content: 'hi' }];
    const r = await client.generate(messages, { onToken: (p) => pieces.push(p) });
    expect(pieces).toEqual(['I ', 'am ', 'not sure.']);
    expect(r).toMatchObject({ text: 'I am not sure.', tokens: 3, tokensPerSec: 100 });
    expect(w.sent.find((m) => m.type === 'generate').messages).toEqual(messages);
  });

  it('generate before load fails; interrupt posts to the active generation only', async () => {
    let genId = 0;
    const w = fakeWorker((m, reply) => {
      if (m.type === 'load') reply({ type: 'ready', id: m.id, modelId: spec.id, device: 'wasm', dtype: 'q8', loadMs: 1, bytesDownloaded: 0 });
      if (m.type === 'generate') genId = m.id; // never completes by itself
      if (m.type === 'interrupt') reply({ type: 'done', id: genId, text: 'partial', tokens: 1, ms: 5, tokensPerSec: 200, interrupted: true });
    });
    const client = new LlmClient({ workerFactory: () => w });
    await expect(client.generate([])).rejects.toThrow(/No model/);
    await client.load(spec, caps, 'wasm', { cached: true });
    client.interrupt(); // nothing running: no message
    expect(w.sent.some((m) => m.type === 'interrupt')).toBe(false);
    const p = client.generate([{ role: 'user', content: 'x' }]);
    await Promise.resolve(); await Promise.resolve();
    client.interrupt();
    expect((await p).text).toBe('partial');
    expect(w.sent.filter((m) => m.type === 'interrupt')).toHaveLength(1);
  });

  it('cancelLoad terminates the worker and rejects the load with CancelledError', async () => {
    const w = fakeWorker(() => { /* download never finishes */ });
    const client = new LlmClient({ workerFactory: () => w });
    const p = client.load(spec, caps, 'wasm', { cached: false, consent: grant() });
    await Promise.resolve();
    client.cancelLoad();
    await expect(p).rejects.toBeInstanceOf(CancelledError);
    expect(w.terminated).toBe(true);
    expect(client.ready).toBeNull();
  });

  it('a worker error message rejects the request with its text', async () => {
    const w = fakeWorker((m, reply) => { if (m.type === 'load') reply({ type: 'error', id: m.id, message: 'out of memory' }); });
    await expect(new LlmClient({ workerFactory: () => w }).load(spec, caps, 'wasm', { cached: true })).rejects.toThrow('out of memory');
  });
});

function mockTransformers() {
  const calls: any = { pipeline: [] as any[], interrupted: 0 };
  let tick = 0;
  const T: TransformersLike = {
    env: { backends: { onnx: { wasm: {} } } },
    InterruptableStoppingCriteria: class { interrupt() { calls.interrupted++; } reset() {} },
    TextStreamer: class { constructor(public tok: unknown, public o: any) { Object.assign(calls, { streamer: this }); } },
    async pipeline(task, model, opts: any) {
      calls.pipeline.push({ task, model, opts });
      opts.progress_callback({ status: 'progress', file: 'onnx/model_quantized.onnx', loaded: 25, total: 100 });
      opts.progress_callback({ status: 'done', file: 'x' });
      const pipe: any = async (messages: any, o: any) => {
        for (const piece of ['Hello', ' there']) { o.streamer.o.callback_function(piece); o.streamer.o.token_callback_function(); }
        return [{ generated_text: [...messages, { role: 'assistant', content: 'Hello there' }] }];
      };
      pipe.tokenizer = {};
      pipe.dispose = async () => { calls.disposed = true; };
      return pipe;
    },
  };
  return { T, calls, now: () => (tick += 500) };
}

describe('llmCore (worker side, mocked transformers.js)', () => {
  it('load -> progress -> ready; generate streams TextStreamer pieces then done with tokens/sec', async () => {
    const { T, calls, now } = mockTransformers();
    const out: LlmOut[] = [];
    const eng = createLlmEngine(async () => T, (m) => out.push(m), now);
    await eng.handle({ type: 'init', wasmPaths: '/ort/' });
    await eng.handle({ type: 'load', id: 1, repo: spec.repo, modelId: spec.id, dtype: 'q8', device: 'wasm', expectedBytes: 100 });
    expect(T.env.backends!.onnx!.wasm!.wasmPaths).toBe('/ort/');
    expect(calls.pipeline[0]).toMatchObject({ task: 'text-generation', model: spec.repo, opts: { dtype: 'q8', device: 'wasm' } });
    expect(out.find((m) => m.type === 'progress')).toMatchObject({ fraction: 0.25, bytesDownloaded: 25 });
    expect(out.at(-1)).toMatchObject({ type: 'ready', modelId: spec.id, bytesDownloaded: 25 });
    await eng.handle({ type: 'generate', id: 2, messages: [{ role: 'user', content: 'hi' }], maxNewTokens: 20, temperature: 0.7 });
    expect(out.filter((m) => m.type === 'token').map((m: any) => m.text)).toEqual(['Hello', ' there']);
    expect(out.at(-1)).toMatchObject({ type: 'done', id: 2, text: 'Hello there', tokens: 2, interrupted: false });
    expect((out.at(-1) as any).tokensPerSec).toBeGreaterThan(0);
  });
  it('errors cleanly: generate without a model, and a pipeline that throws a bare number', async () => {
    const { T } = mockTransformers();
    const out: LlmOut[] = [];
    const eng = createLlmEngine(async () => T, (m) => out.push(m));
    await eng.handle({ type: 'generate', id: 1, messages: [], maxNewTokens: 5, temperature: 0 });
    expect(out[0]).toMatchObject({ type: 'error', message: 'No model is loaded.' });
    T.pipeline = async () => { throw 123456; };
    await eng.handle({ type: 'load', id: 2, repo: 'r', modelId: 'm', dtype: 'q8', device: 'wasm', expectedBytes: 1 });
    expect(out.at(-1)).toMatchObject({ type: 'error', message: 'Runtime error code 123456' });
  });
  it('unload disposes the pipeline', async () => {
    const { T, calls } = mockTransformers();
    const out: LlmOut[] = [];
    const eng = createLlmEngine(async () => T, (m) => out.push(m));
    await eng.handle({ type: 'load', id: 1, repo: 'r', modelId: 'm', dtype: 'q8', device: 'wasm', expectedBytes: 1 });
    await eng.handle({ type: 'unload', id: 2 });
    expect(calls.disposed).toBe(true);
    expect(out.at(-1)).toEqual({ type: 'unloaded', id: 2 });
    expect(eng.loaded).toBeNull();
  });
});

describe('kokoroCore / whisperCore (mocked)', () => {
  it('kokoro: load reports progress + prefetches voices, speak returns PCM, errors on missing model', async () => {
    const out: KokoroOut[] = [];
    const prefetch = vi.fn(async (_v: readonly string[], onBytes: (n: number) => void) => onBytes(500));
    const eng = createKokoroEngine({
      async from_pretrained(_r, o) { o.progress_callback({ status: 'progress', file: 'model.onnx', loaded: 50, total: 100 }); return { generate: async () => ({ audio: new Float32Array([0, 0.5, -0.5]), sampling_rate: 24000 }) }; },
      prefetchVoices: prefetch,
    }, (m) => out.push(m), ['af_heart', 'am_michael']);
    await eng.handle({ type: 'speak', id: 1, text: 'x', voice: 'af_heart', speed: 1 });
    expect(out[0]).toMatchObject({ type: 'error', message: 'Kokoro is not loaded.' });
    await eng.handle({ type: 'load', id: 2, repo: 'r', dtype: 'q8', device: 'wasm', expectedBytes: 1000 });
    expect(prefetch).toHaveBeenCalledWith(['af_heart', 'am_michael'], expect.any(Function));
    expect(out.at(-1)).toMatchObject({ type: 'ready', bytesDownloaded: 550 });
    await eng.handle({ type: 'speak', id: 3, text: 'hello', voice: 'af_heart', speed: 1 });
    expect(out.at(-1)).toMatchObject({ type: 'audio', sampleRate: 24000 });
  });
  it('kokoro: empty audio is an error, not silence', async () => {
    const out: KokoroOut[] = [];
    const eng = createKokoroEngine({ from_pretrained: async () => ({ generate: async () => ({ audio: new Float32Array(0), sampling_rate: 24000 }) }) }, (m) => out.push(m), []);
    await eng.handle({ type: 'load', id: 1, repo: 'r', dtype: 'q8', device: 'wasm', expectedBytes: 1 });
    await eng.handle({ type: 'speak', id: 2, text: 'x', voice: 'af_heart', speed: 1 });
    expect(out.at(-1)).toMatchObject({ type: 'error', message: 'The voice returned no audio.' });
  });
  it('whisper: load then transcribe returns trimmed text', async () => {
    const out: WhisperOut[] = [];
    let asrOpts: unknown;
    const T = { env: { backends: { onnx: { wasm: {} } } }, pipeline: async () => async (_a: unknown, o: unknown) => { asrOpts = o; return { text: ' hello world ' }; } } as unknown as TransformersLike;
    const eng = createWhisperEngine(async () => T, (m) => out.push(m));
    await eng.handle({ type: 'load', id: 1, repo: 'Xenova/whisper-tiny.en', device: 'wasm', expectedBytes: 1 });
    await eng.handle({ type: 'transcribe', id: 2, audio: new Float32Array(16000), language: 'en' });
    expect(out.at(-1)).toMatchObject({ type: 'text', text: 'hello world' });
    expect(asrOpts).not.toHaveProperty('language'); // tiny.en is English-only: passing a language throws in transformers.js
  });
});
