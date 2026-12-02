import { describe, it, expect, vi } from 'vitest';
import { downloadFile, handler, MAX_DOWNLOAD_BYTES } from '../pixabay.js';

const fakeRes = (bytes, { ok = true, status = 200, type = 'image/jpeg', length } = {}) => ({
  ok, status,
  headers: { get: (h) => ({ 'content-type': type, 'content-length': length }[h.toLowerCase()] ?? null) },
  arrayBuffer: async () => new Uint8Array(bytes).buffer,
});

describe('pixabay download proxy', () => {
  it('returns the file as base64 for cdn.pixabay.com', async () => {
    const f = vi.fn(async () => fakeRes([1, 2, 3]));
    const r = await downloadFile('https://cdn.pixabay.com/photo/a.jpg', f);
    expect(r.statusCode).toBe(200);
    expect(r.isBase64Encoded).toBe(true);
    expect(Buffer.from(r.body, 'base64')).toEqual(Buffer.from([1, 2, 3]));
    expect(r.headers['Content-Type']).toBe('image/jpeg');
  });
  it('copies photos linked as pixabay.com/get/ but no other pixabay.com path', async () => {
    const f = vi.fn(async () => fakeRes([9]));
    expect((await downloadFile('https://pixabay.com/get/abc_1280.jpg', f)).statusCode).toBe(200);
    for (const u of ['https://pixabay.com/images/download/x.jpg', 'https://pixabay.com/api/?key=1', 'https://pixabay.com/getx/a.jpg']) {
      expect((await downloadFile(u, f)).statusCode).toBe(400);
    }
  });
  it('refuses other hosts, http and junk (no open proxy)', async () => {
    const f = vi.fn();
    for (const u of ['https://evil.com/a.jpg', 'http://cdn.pixabay.com/a.jpg', 'https://cdn.pixabay.com.evil.com/a.jpg', 'nope', '']) {
      expect((await downloadFile(u, f)).statusCode).toBe(400);
    }
    expect(f).not.toHaveBeenCalled();
  });
  it('rejects files over the Netlify response limit', async () => {
    expect((await downloadFile('https://cdn.pixabay.com/v.mp4', async () => fakeRes([1], { length: String(MAX_DOWNLOAD_BYTES + 1) }))).statusCode).toBe(413);
  });
  it('reports an upstream failure', async () => {
    expect((await downloadFile('https://cdn.pixabay.com/a.jpg', async () => fakeRes([], { ok: false, status: 404 }))).statusCode).toBe(502);
  });
  it('passes a timeout signal upstream', async () => {
    const f = vi.fn(async (_u, opts) => { expect(opts.signal).toBeDefined(); return fakeRes([1]); });
    expect((await downloadFile('https://cdn.pixabay.com/a.jpg', f)).statusCode).toBe(200);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('handler answers 504 when Pixabay is too slow', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); }));
    try {
      const r = await handler({ httpMethod: 'GET', path: '/api/pixabay/download', queryStringParameters: { url: 'https://cdn.pixabay.com/a.jpg' } });
      expect(r.statusCode).toBe(504);
    } finally { vi.unstubAllGlobals(); }
  });
  it('handler routes /download but leaves search routes alone', async () => {
    const r = await handler({ httpMethod: 'GET', path: '/api/pixabay/download', queryStringParameters: { url: 'https://evil.com/x' } });
    expect(r.statusCode).toBe(400);
    const h = await handler({ httpMethod: 'GET', path: '/api/pixabay/health', queryStringParameters: {} });
    expect(JSON.parse(h.body).status).toBe('ok');
  });
});
