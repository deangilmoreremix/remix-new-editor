import { describe, it, expect } from 'vitest';
import { storageAllowance, runWithDeviceFallback, isDeviceLoss, setRunMode, getRunMode, setCacheLimitMB, getCacheLimitMB, PACKS } from '../modelManager.js';
import { createHeavyGate } from '../../ml/heavyGate.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

describe('model manager', () => {
  it('stops a download over the limit or over the browser quota', () => {
    expect(storageAllowance({ usedBytes: 50e6, needBytes: 60e6, limitMB: 100 }).ok).toBe(false);
    expect(storageAllowance({ usedBytes: 0, needBytes: 60e6, limitMB: 0, quota: 100e6, usage: 10e6 }).reason).toBe('quota');
    expect(storageAllowance({ usedBytes: 0, needBytes: 60e6, limitMB: 500, quota: 5e9, usage: 1e9 }).ok).toBe(true);
  });
  it('remembers the run mode and the limit', () => {
    const s = mem();
    expect(getRunMode(s)).toBe('performance');
    setRunMode('low-memory', s); expect(getRunMode(s)).toBe('low-memory');
    expect(() => setRunMode('turbo', s)).toThrow();
    setCacheLimitMB(1234, s); expect(getCacheLimitMB(s)).toBe(1234);
    setCacheLimitMB(0, s); expect(getCacheLimitMB(s)).toBe(0);
  });
  it('falls back to WASM only for a GPU loss', async () => {
    expect(isDeviceLoss(new Error('GPUDevice was lost'))).toBe(true);
    expect(isDeviceLoss(new Error('out of memory in text'))).toBe(false);
    const seen = [];
    const r = await runWithDeviceFallback(async (d) => { seen.push(d); if (d === 'webgpu') throw new Error('Device lost'); return 'audio'; });
    expect(r).toMatchObject({ result: 'audio', device: 'wasm', fellBack: true }); expect(seen).toEqual(['webgpu', 'wasm']);
    await expect(runWithDeviceFallback(async () => { throw new Error('bad text'); })).rejects.toThrow('bad text');
  });
  it('pins every Supertonic file to a size and a SHA-256', () => {
    for (const f of PACKS.supertonic.files) { expect(f.sha256).toMatch(/^[0-9a-f]{64}$/); expect(f.bytes).toBeGreaterThan(1e6); expect(f.url).toContain(PACKS.supertonic.revision); }
  });
  it('lets one heavy engine run at a time and releases the idle one', async () => {
    const gate = createHeavyGate({ getMode: () => 'performance' });
    const mk = (name) => ({ name, loaded: true, isLoaded() { return this.loaded; }, release() { this.loaded = false; } });
    const a = mk('a'), b = mk('b');
    const relA = await gate.acquire(a);
    let bStarted = false;
    const pb = gate.acquire(b).then((rel) => { bStarted = true; return rel; });
    await new Promise((r) => setTimeout(r, 20));
    expect(bStarted).toBe(false); expect(gate.activeCount).toBe(1);
    relA();
    const relB = await pb;
    expect(a.loaded).toBe(false); expect(b.loaded).toBe(true);
    relB();
  });
  it('low-memory mode releases the engine when its job ends', async () => {
    const gate = createHeavyGate({ getMode: () => 'low-memory' });
    const a = { name: 'a', loaded: true, isLoaded() { return this.loaded; }, release() { this.loaded = false; } };
    (await gate.acquire(a))();
    expect(a.loaded).toBe(false);
  });
});
