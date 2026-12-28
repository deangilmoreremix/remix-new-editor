/* global queueMicrotask */
import { describe, expect, it, vi } from 'vitest';
import { FreeAiEngine, type LlmClientLike } from '../engine';
import { LlmClient } from '../../smartsales/browserAI/llmClient';
import { createLlmEngine, type TransformersLike } from '../../smartsales/browserAI/llmCore';
import type { BrowserCaps } from '../../smartsales/browserAI/capabilities';
import type { WorkerLike } from '../../smartsales/browserAI/workerClient';
import { draftMarketingCopy, summarize } from '../tasks';

const goodCaps = (over: Partial<BrowserCaps> = {}): BrowserCaps => ({
  gpu: { present: false, adapter: false, fallback: false, fp16: false, maxBufferSize: null, maxStorageBufferBindingSize: null, description: null },
  wasm: true, simd: true, threads: false, crossOriginIsolated: false, deviceMemoryGB: 8, cores: 8, storage: { quota: 50e9, usage: 0 },
  cacheApi: true, indexedDb: true, worker: true, speechSynthesis: true, mediaDevices: true, mediaRecorder: true, ...over,
});

function stubClient(over: Partial<LlmClientLike> = {}) {
  const log: string[] = [];
  const c: LlmClientLike & { log: string[] } = {
    log, ready: null,
    load: vi.fn(async (spec, _caps, device, o) => { log.push('load'); o.onProgress?.({ fraction: 0.5, bytesDownloaded: 1, file: 'f' }); c.ready = { modelId: spec.id, device, dtype: 'q8', loadMs: 1, bytesDownloaded: 1 }; return c.ready; }),
    cancelLoad: vi.fn(() => { log.push('cancelLoad'); }),
    generate: vi.fn(async () => ({ text: 'Stubbed summary of the text.', tokens: 5, ms: 10, tokensPerSec: 100 })),
    interrupt: vi.fn(() => { log.push('interrupt'); }),
    unload: vi.fn(async () => { log.push('unload'); c.ready = null; }),
    dispose: vi.fn(() => { log.push('dispose'); }),
    ...over,
  };
  return c;
}

describe('FreeAiEngine', () => {
  it('an unsupported device gives no generator and tasks use rules (no download attempted)', async () => {
    const client = stubClient();
    const e = new FreeAiEngine({ probe: async () => goodCaps({ wasm: false }), clientFactory: () => client, isCached: async () => false });
    const s = await e.assess();
    expect(s.phase).toBe('unsupported');
    expect(e.generator).toBeNull();
    await e.start(true);
    expect(client.load).not.toHaveBeenCalled();
    const r = await summarize('First point. Second point. Third point. Fourth point.', { generator: e.generator });
    expect(r.source).toBe('rules');
    expect(e.engineChoice().engine).toBe('scripted');
  });

  it('asks before downloading and fetches nothing until the user accepts', async () => {
    const client = stubClient();
    const e = new FreeAiEngine({ probe: async () => goodCaps(), clientFactory: () => client, isCached: async () => false });
    const s = await e.assess();
    expect(s.phase).toBe('needs-consent');
    expect(s.consent?.hosts).toEqual(['huggingface.co']);
    expect(s.consent?.sizeLabel).toMatch(/MB/);
    await e.start(false);
    expect(client.load).not.toHaveBeenCalled();
    expect(e.state.phase).toBe('needs-consent');
    e.decline();
    expect(e.state.phase).toBe('declined');
    expect(e.generator).toBeNull();
    await e.start(true);
    expect(client.load).toHaveBeenCalledTimes(1);
    const call = (client.load as any).mock.calls[0];
    expect(call[3].cached).toBe(false);
    expect(call[3].consent).toMatchObject({ modelId: 'smollm2-135m' });
    expect(e.state.phase).toBe('ready');
  });

  it('a stored model loads without a prompt, runs tasks on-device, and release frees it', async () => {
    const client = stubClient();
    const e = new FreeAiEngine({ probe: async () => goodCaps(), clientFactory: () => client, isCached: async () => true });
    expect((await e.assess()).phase).toBe('idle');
    await e.start(false);
    expect(e.state.phase).toBe('ready');
    const r = await summarize('A long enough article. It has several sentences. And more of them. Here too.', { generator: e.generator });
    expect(r.source).toBe('on-device');
    expect(r.value).toBe('Stubbed summary of the text.');
    await e.release();
    expect(client.log.slice(-2)).toEqual(['unload', 'dispose']);
    expect(e.generator).toBeNull();
    expect(e.state.phase).toBe('idle');
  });

  it('a failed load becomes a plain error and the tasks fall back to rules', async () => {
    const client = stubClient({ load: vi.fn(async () => { throw new Error('out of memory'); }) });
    const e = new FreeAiEngine({ probe: async () => goodCaps(), clientFactory: () => client, isCached: async () => true });
    await e.assess(); await e.start();
    expect(e.state.phase).toBe('error');
    expect(e.state.message).toMatch(/out of memory/);
    const r = await draftMarketingCopy({ product: 'Widget' }, { generator: e.generator });
    expect(r.source).toBe('rules');
  });

  it('cancel stops a download via cancelLoad and a generation via interrupt', async () => {
    let rejectLoad: (e: Error) => void = () => {};
    const client = stubClient({ load: vi.fn(() => new Promise((_, rej) => { rejectLoad = rej; })) as never });
    const e = new FreeAiEngine({ probe: async () => goodCaps(), clientFactory: () => client, isCached: async () => false });
    await e.assess();
    const p = e.start(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(e.state.phase).toBe('downloading');
    e.cancel();
    rejectLoad(new Error('Cancelled.'));
    await p;
    expect(client.log).toContain('cancelLoad');
    expect(e.state.phase).toBe('idle');
    expect(e.state.message).toBe('Cancelled.');
  });

  it('an AbortSignal interrupts the running generation', async () => {
    let finish: (v: unknown) => void = () => {};
    const client = stubClient({ generate: vi.fn(() => new Promise((res) => { finish = () => res({ text: 'partial', tokens: 1, ms: 1, tokensPerSec: 1 }); })) as never, interrupt: vi.fn(() => finish(null)) });
    const e = new FreeAiEngine({ probe: async () => goodCaps(), clientFactory: () => client, isCached: async () => true });
    await e.assess(); await e.start();
    const ctl = new AbortController();
    const p = e.generate([{ role: 'user', content: 'x' }], { signal: ctl.signal });
    await new Promise((r) => setTimeout(r, 0));
    ctl.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(client.interrupt).toHaveBeenCalled();
  });
});

describe('through the real LlmClient with a stubbed worker', () => {
  it('runs a task end to end over the SmartSales worker protocol', async () => {
    const mock: TransformersLike = {
      env: {},
      pipeline: async () => Object.assign(async () => [{ generated_text: [{ role: 'assistant', content: 'Short summary from the stub model.' }] }], { tokenizer: {}, dispose: async () => {} }),
      TextStreamer: class { constructor(_t: unknown, public o: { callback_function?: (s: string) => void }) { o.callback_function?.('Short summary'); } } as never,
      InterruptableStoppingCriteria: class { interrupt() {} reset() {} } as never,
    };
    const post: (m: any) => void = (m) => w.onmessage?.({ data: m });
    const engine = createLlmEngine(async () => mock, post, () => 0);
    const w: WorkerLike = { onmessage: null, onerror: null, terminate() {}, postMessage(msg: any) { queueMicrotask(() => { void engine.handle(msg); }); } };
    const fe = new FreeAiEngine({ probe: async () => goodCaps(), clientFactory: () => new LlmClient({ workerFactory: () => w }), isCached: async () => true });
    await fe.assess(); await fe.start();
    expect(fe.state.phase).toBe('ready');
    const r = await summarize('Alpha beta. Gamma delta. Epsilon zeta. Eta theta.', { generator: fe.generator });
    expect(r).toMatchObject({ source: 'on-device', value: 'Short summary from the stub model.' });
    await fe.release();
  });
});
