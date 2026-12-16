import { describe, expect, it } from 'vitest';
import { assessCompatibility, probeBrowserCaps, storageCheck, type BrowserCaps } from '../capabilities';

const adapter = (fp16: boolean) => ({
  features: new Set(fp16 ? ['shader-f16'] : []),
  limits: { maxBufferSize: 4294967296, maxStorageBufferBindingSize: 2147483648 },
  info: { vendor: 'nvidia', architecture: 'ampere', description: 'RTX' },
});
const g = (over: Record<string, unknown> = {}, nav: Record<string, unknown> = {}) => ({
  navigator: { hardwareConcurrency: 8, deviceMemory: 8, gpu: { requestAdapter: async () => adapter(true) }, storage: { estimate: async () => ({ quota: 10e9, usage: 1e9 }) }, mediaDevices: { getUserMedia() {} }, ...nav },
  WebAssembly, Worker: class {}, caches: { open() {} }, indexedDB: {}, crossOriginIsolated: false, SharedArrayBuffer, MediaRecorder: class {}, speechSynthesis: {}, ...over,
});

describe('probeBrowserCaps', () => {
  it('reads WebGPU adapter, fp16, limits, memory, cores and storage', async () => {
    const c = await probeBrowserCaps(g());
    expect(c.gpu).toMatchObject({ present: true, adapter: true, fp16: true, maxBufferSize: 4294967296, maxStorageBufferBindingSize: 2147483648 });
    expect(c.gpu.description).toContain('RTX');
    expect(c).toMatchObject({ wasm: true, simd: true, deviceMemoryGB: 8, cores: 8, cacheApi: true, worker: true, threads: false });
    expect(c.storage).toEqual({ quota: 10e9, usage: 1e9 });
  });
  it('reports no adapter when requestAdapter returns null or throws', async () => {
    expect((await probeBrowserCaps(g({}, { gpu: { requestAdapter: async () => null } }))).gpu).toMatchObject({ present: true, adapter: false, fp16: false });
    expect((await probeBrowserCaps(g({}, { gpu: { requestAdapter: async () => { throw new Error('blocklisted'); } } }))).gpu.adapter).toBe(false);
  });
  it('flags a software (fallback) adapter, read from adapter.info or the older adapter.isFallbackAdapter', async () => {
    const soft = (where: 'info' | 'legacy') => ({ ...adapter(false), ...(where === 'legacy' ? { isFallbackAdapter: true } : {}), info: { vendor: 'google', architecture: 'swiftshader', description: '', ...(where === 'info' ? { isFallbackAdapter: true } : {}) } });
    for (const where of ['info', 'legacy'] as const) {
      const c = await probeBrowserCaps(g({}, { gpu: { requestAdapter: async () => soft(where) } }));
      expect(c.gpu).toMatchObject({ adapter: true, fallback: true });
    }
    expect((await probeBrowserCaps(g())).gpu.fallback).toBe(false);
  });
  it('threads need cross-origin isolation', async () => {
    expect((await probeBrowserCaps(g({ crossOriginIsolated: true }))).threads).toBe(true);
  });
  it('tolerates a bare environment', async () => {
    const c = await probeBrowserCaps({});
    expect(c).toMatchObject({ wasm: false, worker: false, cacheApi: false, deviceMemoryGB: null, storage: null });
  });
});

const base = async (over: Record<string, unknown> = {}, nav: Record<string, unknown> = {}): Promise<BrowserCaps> => probeBrowserCaps(g(over, nav));

describe('assessCompatibility', () => {
  it('WebGPU adapter => supported on webgpu', async () => {
    const r = assessCompatibility(await base());
    expect(r).toMatchObject({ verdict: 'supported', device: 'webgpu' });
  });
  it('a software WebGPU adapter is declined: runs on wasm (CPU) and says why', async () => {
    const c = await probeBrowserCaps(g({}, { gpu: { requestAdapter: async () => ({ ...adapter(false), info: { vendor: 'google', architecture: 'swiftshader', description: '', isFallbackAdapter: true } }) } }));
    const r = assessCompatibility(c);
    expect(r.device).toBe('wasm');
    expect(r.verdict).toBe('slow');
    expect(r.reasons.join(' ')).toMatch(/software renderer/);
  });
  it('no adapter but healthy CPU => slow on wasm with a reason', async () => {
    const r = assessCompatibility(await base({}, { gpu: undefined }));
    expect(r.verdict).toBe('slow');
    expect(r.device).toBe('wasm');
    expect(r.reasons.join(' ')).toMatch(/No WebGPU/);
  });
  it('few cores => slow headline mentions the smallest model', async () => {
    const r = assessCompatibility(await base({}, { gpu: undefined, hardwareConcurrency: 2 }));
    expect(r.headline).toMatch(/slowly/);
  });
  it.each([
    ['no WebAssembly', { WebAssembly: undefined }, {}, /WebAssembly is unavailable/],
    ['no worker', { Worker: undefined }, {}, /Web Workers/],
    ['low memory', {}, { deviceMemory: 1 }, /only 1 GB/],
    ['no storage at all', { caches: undefined, indexedDB: undefined }, {}, /storage is unavailable/],
  ])('%s => unsupported with no device', async (_n, over, nav, re) => {
    const r = assessCompatibility(await base(over as never, nav as never));
    expect(r.verdict).toBe('unsupported');
    expect(r.device).toBeNull();
    expect(r.reasons.join(' ')).toMatch(re as RegExp);
  });
});

describe('storageCheck', () => {
  it('needs 10% headroom', () => {
    expect(storageCheck(100e6, { storage: { quota: 1e9, usage: 0 } }).ok).toBe(true);
    const bad = storageCheck(100e6, { storage: { quota: 1e9, usage: 0.95e9 } });
    expect(bad.ok).toBe(false);
    expect(bad.message).toMatch(/Not enough browser storage/);
    expect(storageCheck(100e6, { storage: null }).ok).toBe(true);
  });
});
