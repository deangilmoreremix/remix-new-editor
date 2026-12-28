import { describe, expect, it, vi } from 'vitest';
import { probeRuntimeFile, verifyHeadRuntime, explainStartFailure, headAssetError } from '../headAssets.js';

const res = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k] ?? null }, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength), body: undefined });
const bytes = (...b) => new Uint8Array(b);
const js = new Uint8Array(300).fill(0x76); // "vvv...", not a web page
const wasm = Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 9, 9]);
const fast = { sleep: async () => {}, backoff: [0, 0] };

describe('HeadTTS runtime file checks', () => {
  it('accepts a real file and reports its size', async () => {
    const fetchFn = vi.fn(async () => res(200, js, { 'Content-Length': '300' }));
    expect(await probeRuntimeFile('https://app/x/transformers.min.js', { fetchFn, ...fast, minBytes: 100 })).toEqual({ url: 'https://app/x/transformers.min.js', size: 300 });
  });
  it('refuses a web page served in place of the file, without retrying', async () => {
    const page = new TextEncoder().encode('<!doctype html><html>index</html>');
    const fetchFn = vi.fn(async () => res(200, page));
    await expect(probeRuntimeFile('https://app/x/ort.mjs', { fetchFn, ...fast })).rejects.toMatchObject({ code: 'HEAD_RUNTIME_UNREACHABLE', message: expect.stringMatching(/ort\.mjs.*web page/s) });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
  it('checks the wasm magic from the first bytes only', async () => {
    const chunks = [wasm.slice(0, 3), wasm.slice(3)];
    const reader = { read: vi.fn(async () => (chunks.length ? { value: chunks.shift(), done: false } : { done: true })), cancel: vi.fn(async () => {}) };
    const r = { ...res(200, wasm, { 'Content-Length': '14264838' }), body: { getReader: () => reader } };
    expect((await probeRuntimeFile('https://app/a/ort.wasm', { fetchFn: async () => r, bytes: 'head' })).url).toContain('ort.wasm');
    expect(reader.cancel).toHaveBeenCalled();
    const html = { ...res(200, new TextEncoder().encode('<html>no</html>')), body: undefined };
    await expect(probeRuntimeFile('https://app/a/ort.wasm', { fetchFn: async () => html, bytes: 'head', ...fast })).rejects.toThrow(/web page/);
  });
  it('tries again after a network failure, a 5xx and a short body, then succeeds', async () => {
    const calls = [() => { throw new TypeError('Failed to fetch'); }, () => res(503, js), () => res(200, js, { 'Content-Length': '999' }), () => res(200, js, { 'Content-Length': '300' })];
    const fetchFn = vi.fn(async () => calls.shift()());
    const onRetry = vi.fn();
    await probeRuntimeFile('https://app/x.js', { fetchFn, ...fast, attempts: 4, onRetry });
    expect(fetchFn).toHaveBeenCalledTimes(4); expect(onRetry).toHaveBeenCalledTimes(3);
  });
  it('gives up after the bounded number of tries with a message that names the file, the host and what to do', async () => {
    const fetchFn = vi.fn(async () => res(429, js));
    const err = await probeRuntimeFile('https://app.example/vendor/headtts/en-us.txt', { fetchFn, ...fast }).catch((e) => e);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(err.message).toMatch(/en-us\.txt/); expect(err.message).toMatch(/app\.example/); expect(err.message).toMatch(/after 3 tries/); expect(err.message).toMatch(/No other voice or paid service was used/);
    expect(err.attempts).toBe(3);
  });
  it('does not retry a missing file (404) and refuses a file that is too small', async () => {
    const f404 = vi.fn(async () => res(404, js));
    await expect(probeRuntimeFile('https://app/x.js', { fetchFn: f404, ...fast })).rejects.toThrow(/HTTP 404/);
    expect(f404).toHaveBeenCalledTimes(1);
    await expect(probeRuntimeFile('https://app/x.js', { fetchFn: async () => res(200, js), ...fast, minBytes: 100_000 })).rejects.toThrow(/too small/);
  });
  it('stops at once when cancelled', async () => {
    const ctl = new AbortController(); ctl.abort();
    const fetchFn = vi.fn();
    await expect(probeRuntimeFile('https://app/x.js', { fetchFn, signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it('judges a file by its path, not by what the query string ends with', async () => {
    const wrapper = new TextEncoder().encode('// module\nexport const a = 1;\n'.repeat(20));
    const r = await probeRuntimeFile('https://app/vendor/head-transformers.mjs?t=https%3A%2F%2Fapp%2Fa.js&wasm=https%3A%2F%2Fapp%2Fort.wasm', { fetchFn: async () => res(200, wrapper), ...fast });
    expect(r.size).toBe(wrapper.byteLength);
  });
  it('checks every file and throws the first failure', async () => {
    const fetchFn = async (u) => (u.endsWith('bad.js') ? res(404, js) : res(200, js));
    await expect(verifyHeadRuntime([{ url: 'https://a/ok.js' }, { url: 'https://a/bad.js' }], { fetchFn, ...fast })).rejects.toThrow(/bad\.js/);
    expect(await verifyHeadRuntime([{ url: 'https://a/ok.js' }], { fetchFn, ...fast })).toHaveLength(1);
  });
});

describe('why the timed voice did not start', () => {
  const probe = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/config.json';
  const inner = new Error('HeadTTS connection failed: Failed to start Module Web Worker.');
  it('names a rate limit, tells the person to wait, and says nothing was switched', async () => {
    const e = await explainStartFailure(inner, { modelProbeUrl: probe, fetchFn: async () => ({ status: 429 }) });
    expect(e.code).toBe('HEAD_MODEL_RATE_LIMITED'); expect(e.message).toMatch(/huggingface\.co.*429/s); expect(e.message).toMatch(/no paid service was used/); expect(e.message).toMatch(/Generate again/);
  });
  it('tells a server error, a refusal, an unreachable host and an engine failure apart', async () => {
    expect((await explainStartFailure(inner, { modelProbeUrl: probe, fetchFn: async () => ({ status: 503 }) })).code).toBe('HEAD_MODEL_HOST_ERROR');
    expect((await explainStartFailure(inner, { modelProbeUrl: probe, fetchFn: async () => ({ status: 403 }) })).code).toBe('HEAD_MODEL_HOST_REFUSED');
    const down = await explainStartFailure(inner, { modelProbeUrl: probe, fetchFn: async () => { throw new TypeError('Failed to fetch'); } });
    expect(down.code).toBe('HEAD_MODEL_HOST_UNREACHABLE'); expect(down.message).toMatch(/proxy, firewall or ad blocker/);
    const ok = await explainStartFailure(inner, { modelProbeUrl: probe, fetchFn: async () => ({ status: 200 }) });
    expect(ok.code).toBe('HEAD_START_FAILED'); expect(ok.message).toMatch(/Failed to start Module Web Worker/);
  });
  it('passes a cancel and a runtime-file error through unchanged, without probing', async () => {
    const fetchFn = vi.fn();
    const cancel = Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    expect(await explainStartFailure(cancel, { modelProbeUrl: probe, fetchFn })).toBe(cancel);
    const own = headAssetError('https://app/x.js', 3, new Error('HTTP 503'));
    expect(await explainStartFailure(own, { modelProbeUrl: probe, fetchFn })).toBe(own);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('HeadTTS runtime is the app\'s own copy', () => {
  it('names no CDN, and its wrapper takes the three own-file addresses', async () => {
    const fs = await import('node:fs');
    const rt = fs.readFileSync(`${process.cwd()}/src/lib/editor/agent/headRuntime.js`, 'utf8').replace(/\/\/.*$/gm, '');
    expect(rt).not.toMatch(/jsdelivr|unpkg|cdnjs/);
    expect(rt).toMatch(/transformers\.min\.js\?url/); expect(rt).toMatch(/ort-wasm-simd-threaded\.wasm\?url/);
    const wrapper = fs.readFileSync(`${process.cwd()}/public/vendor/headtts/head-transformers.mjs`, 'utf8');
    expect(wrapper).toMatch(/wasmPaths = \{ mjs, wasm \}/);
    expect(wrapper).not.toMatch(/https?:\/\//);
  });
});
