// VO-04 review fix (PR 632 thread on local-ai.worker.js): the backend (and so the file size, the storage check and the install marker) is resolved
// by ONE model-aware rule shared by the panel, the manager and the worker, and the marker records the backend the worker really prepared.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { modelById, estimateBytes } from '../../lib/local-ai/catalog';
import { describeCapabilities, resolveBackend, modelNeedsShaderF16, type EnvProbe } from '../../lib/local-ai/capabilities';
import { needsShaderF16 } from '../../lib/local-ai/backend-rules.js';
import { ConsentStore, type KeyValueStore } from '../../lib/local-ai/consent';
import { ModelManager, type ModelLoader } from '../../lib/local-ai/manager';
import { ModelCache, memoryBlobStore } from '../../lib/local-ai/model-cache';

const kv = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };
const probe = (o: Partial<EnvProbe> = {}): EnvProbe => ({ hasWebGpu: true, hasShaderF16: true, hasWasm: true, hasSimd: true, crossOriginIsolated: false, hasSharedArrayBuffer: false, hasIndexedDb: true, hasOpfs: true, hardwareConcurrency: 4, storage: { quota: 50e9, usage: 0 }, ...o });
const caps = (o: Partial<EnvProbe> = {}) => describeCapabilities(probe(o));
const LLM = modelById('smollm2-360m-instruct')!;
const WHISPER = modelById('whisper-tiny-en')!;

function setup(env: Partial<EnvProbe>, prepare: ModelLoader['prepare']) {
  const cache = new ModelCache(memoryBlobStore());
  const manager = new ModelManager({ cache, consent: new ConsentStore(kv()), loader: { prepare }, capabilities: async () => describeCapabilities(probe(env)) });
  return { cache, manager };
}

describe('resolveBackend (one rule for panel, manager and worker)', () => {
  it('the fp16 text model needs shader-f16: an adapter without it resolves to WASM', () => {
    expect(modelNeedsShaderF16(LLM)).toBe(true);
    expect(resolveBackend(LLM, caps({ hasShaderF16: false }))).toBe('wasm');
    expect(resolveBackend(LLM, caps({ hasShaderF16: true }))).toBe('webgpu');
    expect(resolveBackend(LLM, caps({ hasShaderF16: undefined }))).toBe('wasm'); // an older probe cannot prove it: the worker would not use WebGPU either
  });
  it('models that do not need fp16 keep WebGPU on an adapter without shader-f16', () => {
    expect(modelNeedsShaderF16(WHISPER)).toBe(false);
    expect(resolveBackend(WHISPER, caps({ hasShaderF16: false }))).toBe('webgpu');
  });
  it('honours a usable preference, ignores an unusable one, and returns null when nothing can run', () => {
    expect(resolveBackend(LLM, caps(), 'wasm')).toBe('wasm');
    expect(resolveBackend(LLM, caps({ hasShaderF16: false }), 'webgpu')).toBe('wasm');
    expect(resolveBackend(LLM, caps({ hasWebGpu: false, hasWasm: false }))).toBeNull();
  });
  it('the worker applies the same shared rule (no private regex copy)', () => {
    const src = readFileSync(resolve(__dirname, '../../lib/local-ai/local-ai.worker.js'), 'utf8');
    expect(src).toMatch(/from "\.\/backend-rules\.js"/); expect(src).toMatch(/needsShaderF16\(m\.dtypes\?\.webgpu\)/); expect(src).not.toMatch(/\/f16\/\.test/);
    expect(needsShaderF16('q4f16')).toBe(true); expect(needsShaderF16('q4')).toBe(false); expect(needsShaderF16()).toBe(true);
  });
});

describe('ModelManager with a no-shader-f16 adapter', () => {
  it('checks the quota against the WASM size and stores wasm in the marker', async () => {
    const asked: string[] = [];
    const { manager, cache } = setup({ hasShaderF16: false, storage: { quota: 1e9, usage: 0 } }, async (_m, backend) => { asked.push(backend); return backend; });
    // the WebGPU file (274,868,259 B * 1.1 = 302 MB) would fit in 1 GB, the WASM file too; use a tight quota that fits only WebGPU
    const tight = setup({ hasShaderF16: false, storage: { quota: 330e6, usage: 0 } }, async (_m, backend) => backend);
    await expect(tight.manager.download(LLM.id, { acceptedLicence: true })).rejects.toThrow(/Not enough browser storage/); // 390 MB * 1.1 > 330 MB
    expect(tight.manager.state(LLM.id)!.status).toBe('error');
    await manager.download(LLM.id, { acceptedLicence: true });
    expect(asked).toEqual(['wasm']);
    expect(manager.state(LLM.id)).toMatchObject({ status: 'installed', backend: 'wasm' });
    expect((await cache.store.listMarkers()).find((m) => m.id === LLM.id)!.backend).toBe('wasm');
  });
  it('with shader-f16 the same tight quota fits the smaller WebGPU file and the marker says webgpu', async () => {
    const { manager, cache } = setup({ hasShaderF16: true, storage: { quota: 330e6, usage: 0 } }, async (_m, backend) => backend);
    await manager.download(LLM.id, { acceptedLicence: true });
    expect(manager.state(LLM.id)).toMatchObject({ status: 'installed', backend: 'webgpu' });
    expect((await cache.store.listMarkers())[0].backend).toBe('webgpu');
    expect(estimateBytes(LLM, 'webgpu')).toBeLessThan(estimateBytes(LLM, 'wasm'));
  });
  it('the marker records the backend the worker really prepared when it fell back from the requested one', async () => {
    const { manager, cache } = setup({ hasShaderF16: true }, async () => 'wasm'); // WebGPU was requested, the worker loaded WASM
    await manager.download(LLM.id, { acceptedLicence: true });
    expect(manager.state(LLM.id)!.backend).toBe('wasm');
    expect((await cache.store.listMarkers())[0].backend).toBe('wasm');
  });
  it('a loader that returns nothing keeps the requested backend (older loaders)', async () => {
    const { manager } = setup({ hasShaderF16: true }, async () => undefined);
    await manager.download(LLM.id, { acceptedLicence: true });
    expect(manager.state(LLM.id)!.backend).toBe('webgpu');
  });
});
