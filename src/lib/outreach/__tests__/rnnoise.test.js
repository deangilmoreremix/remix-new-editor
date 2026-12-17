import { describe, it, expect, vi } from 'vitest';
import { loadModelBytes, isCached, clearModel, agreedToDownload, rememberAgreement, sizeNote, canRunLocally, parseWav16, previewClean, modelUrl, RNNOISE, CACHE_NAME } from '../rnnoise.js';
import { encodeWavBuffer } from '../voiceSample.js';

function fakeCaches() {
  const stores = new Map();
  return {
    stores,
    open: async (n) => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n); return { match: async (u) => m.get(u) || undefined, put: async (u, r) => { m.set(u, r); }, keys: async () => [...m.keys()] }; },
    delete: async (n) => stores.delete(n),
  };
}
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const okFetch = (n = 5000) => vi.fn(async () => new Response(new Uint8Array(n)));

describe('model download and storage', () => {
  it('states the size before anything is downloaded', () => {
    expect(RNNOISE.bytes).toBe(152656);
    expect(sizeNote()).toMatch(/153 KB|about 15\d KB/);
  });
  it('does not download without agreement, and never touches the network', async () => {
    const f = okFetch();
    await expect(loadModelBytes({ agreed: false, cacheStorage: fakeCaches(), fetchFn: f })).rejects.toThrow(/not been downloaded/);
    expect(f).not.toHaveBeenCalled();
  });
  it('downloads once when agreed, stores it, then serves it from the device', async () => {
    const caches = fakeCaches(); const f = okFetch();
    const a = await loadModelBytes({ agreed: true, cacheStorage: caches, fetchFn: f });
    expect(a.byteLength).toBe(5000); expect(f).toHaveBeenCalledTimes(1);
    expect(await isCached({ cacheStorage: caches })).toBe(true);
    // Stored: no agreement or network needed the second time.
    const b = await loadModelBytes({ agreed: false, cacheStorage: caches, fetchFn: f });
    expect(b.byteLength).toBe(5000); expect(f).toHaveBeenCalledTimes(1);
  });
  it('still works when the browser will not store it', async () => {
    const bytes = await loadModelBytes({ agreed: true, cacheStorage: null, fetchFn: okFetch() });
    expect(bytes.byteLength).toBe(5000);
  });
  it('rejects a failed or wrong-looking download', async () => {
    await expect(loadModelBytes({ agreed: true, cacheStorage: null, fetchFn: async () => new Response('x', { status: 404 }) })).rejects.toThrow(/could not be downloaded/);
    await expect(loadModelBytes({ agreed: true, cacheStorage: null, fetchFn: async () => new Response(new Uint8Array(10)) })).rejects.toThrow(/looked wrong/);
  });
  it('removes the stored model and the agreement', async () => {
    const caches = fakeCaches(); const st = memStore();
    await loadModelBytes({ agreed: true, cacheStorage: caches, fetchFn: okFetch() }); rememberAgreement(st);
    expect(agreedToDownload(st)).toBe(true);
    const r = await clearModel({ cacheStorage: caches, storage: st });
    expect(r.removed).toBe(true); expect(agreedToDownload(st)).toBe(false); expect(caches.stores.has(CACHE_NAME)).toBe(false);
  });
  it('the agreement is false when storage cannot be read', () => {
    expect(agreedToDownload({ getItem() { throw new Error('blocked'); } })).toBe(false);
    expect(agreedToDownload(null)).toBe(false);
  });
  it('knows whether this browser can run WebAssembly', () => {
    expect(canRunLocally({})).toBe(false);
    expect(canRunLocally({ WebAssembly: { instantiate() {} } })).toBe(true);
    expect(modelUrl()).toMatch(/models\/rnnoise\/rnnoise\.wasm$/);
  });
});

describe('wav and preview', () => {
  it('reads back what voiceSample wrote (and skips other chunks)', () => {
    const s = Float32Array.from([0, 0.5, -0.5, 0.25]);
    const back = parseWav16(new Uint8Array(encodeWavBuffer(s, 48000)));
    expect(Array.from(back).map((v) => Math.round(v * 100) / 100)).toEqual([0, 0.5, -0.5, 0.25]);
    expect(() => parseWav16(new Uint8Array(20))).toThrow(/could not be read/);
  });
  it('gives a before and an after WAV, and fails clearly with no sound', async () => {
    const dry = new Float32Array(48000 * 2).fill(0.1);
    const clean = vi.fn(async () => new Float32Array(48000 * 2).fill(0.01));
    const engine = { processFrame: vi.fn(), destroy: vi.fn() };
    const out = await previewClean(new Blob(['x']), { decode: async () => dry, engine, amount: 0.5 }).catch((e) => e);
    // an engine whose frames are all zero still yields two WAVs of the same length
    expect(out.before.type).toBe('audio/wav'); expect(out.after.type).toBe('audio/wav');
    expect(out.before.size).toBe(out.after.size); expect(out.seconds).toBe(2);
    void clean;
    await expect(previewClean(new Blob(['x']), { decode: async () => new Float32Array(0), engine })).rejects.toThrow(/no sound/);
  });
});
