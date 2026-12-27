import { describe, it, expect } from 'vitest';
import { fetchBytesWithRetry, phonemizerAsset, assetError } from '../../ml/vendor/piper/assetFetch.js';

const URL1 = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.data';
const ok = (n = 8, headers = {}) => ({ ok: true, status: 200, headers: new Headers(headers), arrayBuffer: async () => new Uint8Array(n).buffer });
const noSleep = { sleep: async () => {} };

describe('Piper phonemiser asset fetch', () => {
  it('retries a network failure and succeeds on the next try', async () => {
    let calls = 0; const retries = [];
    const fetchFn = async () => { calls++; if (calls < 3) throw new TypeError('NetworkError when attempting to fetch resource.'); return ok(); };
    const buf = await fetchBytesWithRetry(URL1, { fetchFn, ...noSleep, onRetry: (r) => retries.push(r.attempt) });
    expect(buf.byteLength).toBe(8); expect(calls).toBe(3); expect(retries).toEqual([1, 2]);
  });
  it('gives up after the bounded number of tries with an error that names the file, host and the fix', async () => {
    let calls = 0;
    const err = await fetchBytesWithRetry(URL1, { fetchFn: async () => { calls++; throw new TypeError('NetworkError'); }, ...noSleep }).catch((e) => e);
    expect(calls).toBe(4);
    expect(err.code).toBe('PIPER_ASSET_UNREACHABLE');
    expect(err.message).toMatch(/piper_phonemize\.data/); expect(err.message).toMatch(/cdn\.jsdelivr\.net/); expect(err.message).toMatch(/4 tries/); expect(err.message).toMatch(/online/);
  });
  it('does not retry a 404 (it cannot help) but retries a 503', async () => {
    let c404 = 0; const e = await fetchBytesWithRetry(URL1, { fetchFn: async () => { c404++; return { ok: false, status: 404 }; }, ...noSleep }).catch((x) => x);
    expect(c404).toBe(1); expect(e.message).toMatch(/HTTP 404/);
    let c503 = 0; const buf = await fetchBytesWithRetry(URL1, { fetchFn: async () => (++c503 < 2 ? { ok: false, status: 503 } : ok()), ...noSleep });
    expect(c503).toBe(2); expect(buf.byteLength).toBe(8);
  });
  it('refuses a download that ended early and tries again', async () => {
    let c = 0; const buf = await fetchBytesWithRetry(URL1, { fetchFn: async () => (++c === 1 ? ok(4, { 'Content-Length': '8' }) : ok(8, { 'Content-Length': '8' })), ...noSleep });
    expect(c).toBe(2); expect(buf.byteLength).toBe(8);
  });
  it('fetches once per worker, remembers nothing on failure, and uses the store', async () => {
    const mem = new Map(); let calls = 0; const store = { saved: new Map(), get: async (u) => store.saved.get(u), put: async (u, b) => { store.saved.set(u, b); } };
    const fetchFn = async () => { calls++; return ok(); };
    await phonemizerAsset(URL1, { fetchFn, memory: mem, store, ...noSleep }); await phonemizerAsset(URL1, { fetchFn, memory: mem, store, ...noSleep });
    expect(calls).toBe(1); expect(store.saved.size).toBe(1);
    const mem2 = new Map(); await phonemizerAsset(URL1, { fetchFn, memory: mem2, store, ...noSleep });
    expect(calls).toBe(1); // a new worker reads the store, not the network
    const mem3 = new Map(); const bad = async () => { throw new Error('x'); };
    await expect(phonemizerAsset('https://cdn.jsdelivr.net/a.wasm', { fetchFn: bad, memory: mem3, ...noSleep })).rejects.toThrow(/4 tries/);
    expect(mem3.size).toBe(0);
  });
  it('assetError carries the url and attempts', () => { const e = assetError(URL1, 3, new Error('boom')); expect(e.url).toBe(URL1); expect(e.attempts).toBe(3); });
});
