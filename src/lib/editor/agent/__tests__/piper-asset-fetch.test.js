import { describe, it, expect } from 'vitest';
import { fetchBytesWithRetry, phonemizerAsset, phonemizerAssetFrom, looksLikeRuntime, assetError } from '../../ml/vendor/piper/assetFetch.js';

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

describe('Piper runtime: the app\'s own copy first, the CDN only as a last resort', () => {
  const OWN = 'https://app.example/assets/piper_phonemize-abc123.wasm';
  const CDN = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.wasm';
  const wasm = () => ({ ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]).buffer });
  const html = () => ({ ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => new TextEncoder().encode('<!DOCTYPE html><html>').buffer });
  it('requests no CDN url when the own copy is served', async () => {
    const asked = []; const fetchFn = async (u) => { asked.push(u); return wasm(); };
    const buf = await phonemizerAssetFrom([OWN, CDN], { fetchFn, memory: new Map(), ...noSleep });
    expect(buf.byteLength).toBe(8); expect(asked).toEqual([OWN]);
  });
  it('a Cloudflare challenge page (403, HTML) from the CDN is never used as the runtime', async () => {
    const asked = []; const fetchFn = async (u) => { asked.push(u); return { ok: false, status: 403 }; };
    const err = await phonemizerAssetFrom([CDN], { fetchFn, memory: new Map(), ...noSleep }).catch((e) => e);
    expect(err.code).toBe('PIPER_ASSET_UNREACHABLE'); expect(err.message).toMatch(/HTTP 403/); expect(asked).toEqual([CDN]); // final, not retried: retrying a challenge does not help
  });
  it('a catch-all page answered with 200 instead of the file is refused, not stored, and the next url is used', async () => {
    const store = { saved: new Map(), get: async (u) => store.saved.get(u), put: async (u, b) => { store.saved.set(u, b); } };
    const fetchFn = async (u) => (u === OWN ? html() : wasm()); const falls = [];
    const buf = await phonemizerAssetFrom([OWN, CDN], { fetchFn, memory: new Map(), store, onFallback: (f) => falls.push(f.url), ...noSleep });
    expect(buf.byteLength).toBe(8); expect(falls).toEqual([OWN]); expect([...store.saved.keys()]).toEqual([CDN]);
  });
  it('a bad cached copy is ignored and fetched again', async () => {
    const store = { get: async () => new TextEncoder().encode('<html>').buffer, put: async () => {} };
    const buf = await phonemizerAsset(OWN, { fetchFn: async () => wasm(), memory: new Map(), store, ...noSleep });
    expect(looksLikeRuntime(OWN, buf)).toBe(true);
  });
  it('the worker bundles the pinned runtime files and vits-web asks for them first', async () => {
    const fs = await import('node:fs'); const path = await import('node:path');
    const root = path.resolve(__dirname, '../../ml');
    const crypto = await import('node:crypto');
    const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'vendor/piper/runtime', f))).digest('hex');
    expect(sha('piper_phonemize.wasm')).toBe('b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6');
    expect(sha('piper_phonemize.data')).toBe('29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c');
    const worker = fs.readFileSync(path.join(root, 'piper.worker.js'), 'utf8'); const vits = fs.readFileSync(path.join(root, 'vendor/piper/vits-web.js'), 'utf8');
    expect(worker).toMatch(/runtime\/piper_phonemize\.wasm\?url/); expect(worker).toMatch(/__piperRuntime/);
    expect(vits).toMatch(/phonemizerAssetFrom\(own \? \[own\.wasm/); expect(vits).not.toMatch(/phonemizerAsset\(`\$\{x\}/);
  });
});
