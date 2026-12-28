import { describe, it, expect, vi } from 'vitest';
import { downloadAudio, importAudio, AudioImportError } from '../../../../lib/outreach/audio/audioImport.js';

const stream = (chunks) => ({ getReader: () => { let i = 0; return { read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }), cancel: async () => {} }; } });
const ok = (chunks, { type = 'audio/mpeg', length } = {}) => ({ ok: true, status: 200, headers: { get: (k) => ({ 'content-type': type, 'content-length': length }[k.toLowerCase()] ?? null) }, body: stream(chunks) });
const bad = (status) => ({ ok: false, status, headers: { get: () => null }, body: null });
const item = { name: 'Calm piano!', src: 'https://cdn.test/a.mp3', duration: 12, filetype: 'mp3' };

describe('copying a chosen audio file (unit)', () => {
  it('downloads one file, checks it is audio, and uploads it with a safe name', async () => {
    const upload = vi.fn(async () => 'https://store.test/a.mp3');
    const f = vi.fn(async () => ok([new Uint8Array([1, 2, 3]), new Uint8Array([4])]));
    const out = await importAudio(item, { upload, fetchImpl: f });
    expect(out).toMatchObject({ src: 'https://store.test/a.mp3', duration: 12 });
    expect(out.file.name).toBe('Calm-piano.mp3'); expect(out.file.size).toBe(4);
    expect(f.mock.calls[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(upload).toHaveBeenCalledTimes(1);
  });
  it('reads the length from the file when the provider gave none', async () => {
    const out = await importAudio({ ...item, duration: 0 }, { upload: async () => 'https://s/x', duration: async () => 33, fetchImpl: async () => ok([new Uint8Array([1])]) });
    expect(out.duration).toBe(33);
  });
  it('refuses plain http, a page that is not audio, an empty file and a file over the cap, without uploading', async () => {
    await expect(downloadAudio('http://x/a.mp3', { fetchImpl: vi.fn() })).rejects.toMatchObject({ code: 'insecure' });
    await expect(downloadAudio('https://x/a', { fetchImpl: async () => ok([new Uint8Array(3)], { type: 'text/html' }) })).rejects.toMatchObject({ code: 'type' });
    await expect(downloadAudio('https://x/a', { fetchImpl: async () => ok([]) })).rejects.toMatchObject({ code: 'empty' });
    await expect(downloadAudio('https://x/a', { fetchImpl: async () => ok([new Uint8Array(1)], { length: '999' }), maxBytes: 100 })).rejects.toMatchObject({ code: 'too-large' });
    const cancel = vi.fn(async () => {});
    const huge = { ...ok([]), body: { getReader: () => ({ read: async () => ({ done: false, value: new Uint8Array(60) }), cancel }) } };
    await expect(downloadAudio('https://x/a', { fetchImpl: async () => huge, maxBytes: 100 })).rejects.toMatchObject({ code: 'too-large' });
    expect(cancel).toHaveBeenCalled();
  });
  it('retries a network failure or a server error, not a 404 or a too-large file', async () => {
    const upload = async () => 'https://s/x';
    const flaky = vi.fn().mockRejectedValueOnce(new TypeError('net')).mockResolvedValueOnce(bad(503)).mockResolvedValue(ok([new Uint8Array([1])]));
    const retries = [];
    await expect(importAudio(item, { upload, fetchImpl: flaky, backoffMs: 1, onRetry: (n) => retries.push(n) })).resolves.toMatchObject({ src: 'https://s/x' });
    expect(flaky).toHaveBeenCalledTimes(3); expect(retries).toEqual([1, 2]);
    const gone = vi.fn(async () => bad(404));
    await expect(importAudio(item, { upload, fetchImpl: gone, backoffMs: 1 })).rejects.toMatchObject({ code: 'http' }); expect(gone).toHaveBeenCalledTimes(1);
    const dead = vi.fn(async () => { throw new TypeError('cors'); });
    await expect(importAudio(item, { upload, fetchImpl: dead, backoffMs: 1 })).rejects.toBeInstanceOf(AudioImportError); expect(dead).toHaveBeenCalledTimes(3);
  });
  it('cancelling stops the download and the retries and uploads nothing', async () => {
    const c = new AbortController(); const upload = vi.fn();
    const f = vi.fn((u, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' })))));
    const p = importAudio(item, { upload, fetchImpl: f, signal: c.signal }).catch((e) => e);
    c.abort();
    expect((await p).name).toBe('AbortError'); expect(upload).not.toHaveBeenCalled(); expect(f).toHaveBeenCalledTimes(1);
  });
  it('says so when the upload fails', async () => {
    await expect(importAudio(item, { upload: async () => null, fetchImpl: async () => ok([new Uint8Array([1])]) })).rejects.toMatchObject({ code: 'upload' });
  });
});
