// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as core from '../index.js';
import { makeCanvas, canvasToBlob, canvasToBlobOrThrow } from '../canvas.js';
import { createImageCache, loadImage, NOT_EDITABLE_MESSAGE } from '../images.js';
import { seekTo, openVideo, abortError } from '../video.js';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('one implementation for both interfaces', () => {
  it('Video Outreach and the Thumbnail Designer use the very same functions', async () => {
    const outreach = await import('../../outreach/thumbnail.js');
    const gifEncode = await import('../../outreach/gifEncode.js');
    const geometry = await import('../../outreach/thumbnailGeometry.js');
    expect(outreach.encodeGif).toBe(core.encodeGif);
    expect(outreach.openVideo).toBe(core.openVideo);
    expect(outreach.videoFrame).toBe(core.videoFrame);
    expect(outreach.wrapLines).toBe(core.wrapLines);
    expect(outreach.coverPlacement).toBe(core.coverPlacement);
    expect(gifEncode.encodeGifBytes).toBe((await import('../gifEncode.js')).encodeGifBytes);
    expect(geometry.wrapLines).toBe(core.wrapLines);
    const designer = await import('../../../features/personalization/components/social-publishing/thumbnail/designer/designerAssets.ts');
    expect(designer.loadImage).toBe(core.loadImage);
    expect(designer.naturalSize).toBe(core.naturalSize);
  });
});

describe('canvas', () => {
  it('makes a canvas of the size asked and never a zero-size one', () => {
    const c = makeCanvas(300.4, 0);
    expect(c.width).toBe(300); expect(c.height).toBe(1);
  });
  it('turns an OffscreenCanvas or a <canvas> into a blob, or null when the type cannot be made', async () => {
    const off = { convertToBlob: vi.fn(async ({ type }) => new Blob(['x'], { type })) };
    expect((await canvasToBlob(off, 'image/jpeg', 0.8)).type).toBe('image/jpeg');
    const plain = { toBlob: (cb) => cb(null) };
    expect(await canvasToBlob(plain, 'image/webp')).toBeNull();
    await expect(canvasToBlobOrThrow(plain, 'image/webp', 1, 'nope')).rejects.toThrow('nope');
  });
});

describe('image loading', () => {
  it('refuses an empty address and says why in plain words', async () => {
    await expect(loadImage('')).rejects.toThrow(NOT_EDITABLE_MESSAGE);
    await expect(loadImage('', { message: 'custom' })).rejects.toThrow('custom');
  });
  it('loads a picture once for many requests and never keeps a failure', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('blip')).mockResolvedValue({ ok: true });
    const cache = createImageCache(load);
    await expect(cache.get('a')).rejects.toThrow('blip');
    const [x, y] = await Promise.all([cache.get('a'), cache.get('a')]);
    expect(x).toBe(y);
    expect(load).toHaveBeenCalledTimes(2);
    expect(cache.size).toBe(1);
  });
});

describe('video seeking always ends', () => {
  const fake = () => { const l = {}; return { duration: 10, currentTime: 0, addEventListener: (e, f) => { (l[e] ||= []).push(f); }, removeEventListener: (e, f) => { l[e] = (l[e] || []).filter((x) => x !== f); }, fire: (e) => (l[e] || []).slice().forEach((f) => f()), l }; };
  it('resolves on seeked', async () => {
    const v = fake(); const p = seekTo(v, 4); v.fire('seeked'); await expect(p).resolves.toBeUndefined(); expect(v.currentTime).toBe(4);
  });
  it('clamps to just before the end', async () => {
    const v = fake(); const p = seekTo(v, 99); v.fire('seeked'); await p; expect(v.currentTime).toBeCloseTo(9.95);
  });
  it('rejects when the video errors, is released or the job is cancelled', async () => {
    const a = fake(); const pa = seekTo(a, 1); a.fire('error'); await expect(pa).rejects.toThrow(/could not be read/);
    const b = fake(); const pb = seekTo(b, 1); b.fire('emptied'); await expect(pb).rejects.toMatchObject({ name: 'AbortError' });
    const ac = new AbortController(); const c = fake(); const pc = seekTo(c, 1, { signal: ac.signal }); ac.abort(); await expect(pc).rejects.toMatchObject({ name: 'AbortError' });
    await expect(seekTo(fake(), 1, { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('gives up after the timeout instead of waiting forever', async () => {
    vi.useFakeTimers();
    const v = fake(); const p = seekTo(v, 2, { timeoutMs: 500 }); const done = expect(p).rejects.toThrow(/too long/);
    await vi.advanceTimersByTimeAsync(600); await done;
    expect(v.l.seeked?.length || 0).toBe(0); // listeners are removed
  });
  it('openVideo gives up when the video never loads', async () => {
    vi.useFakeTimers();
    const p = openVideo('https://example.test/v.mp4', { timeoutMs: 300 }); const done = expect(p).rejects.toThrow(/too long/);
    await vi.advanceTimersByTimeAsync(400); await done;
  });
  it('abortError is an AbortError', () => { expect(abortError().name).toBe('AbortError'); });
});

describe('a picture from a site that sends no CORS headers', () => {
  it('is read as bytes through the download route instead of being refused', async () => {
    vi.resetModules();
    const blob = new Blob(['x'], { type: 'image/png' });
    const loadImageBlob = vi.fn().mockResolvedValue(blob);
    vi.doMock('../../../features/personalization/shared/personalization/backgroundRemoval/loadImageBlob', () => ({ loadImageBlob }));
    const made = [];
    class FakeImage { constructor() { made.push(this); } set src(v) { this._src = v; Promise.resolve().then(() => { if (this.crossOrigin === 'anonymous' && /^https:/.test(v)) this.onerror?.(); else this.onload?.(); }); } get src() { return this._src; } }
    const realImage = globalThis.Image; const realUrl = URL.createObjectURL; globalThis.Image = FakeImage; URL.createObjectURL = () => 'blob:fake';
    try {
      const { loadImage: load } = await import('../images.js');
      const img = await load('https://prospect.example/logo.png');
      expect(loadImageBlob).toHaveBeenCalledWith('https://prospect.example/logo.png');
      expect(img).toBeInstanceOf(FakeImage);
      loadImageBlob.mockResolvedValueOnce(new Blob(['<html>'], { type: 'text/html' }));
      await expect(load('https://prospect.example/page.html')).rejects.toThrow(NOT_EDITABLE_MESSAGE);
      loadImageBlob.mockRejectedValueOnce(new Error('nope'));
      await expect(load('https://prospect.example/gone.png')).rejects.toThrow(NOT_EDITABLE_MESSAGE);
    } finally { globalThis.Image = realImage; URL.createObjectURL = realUrl; vi.doUnmock('../../../features/personalization/shared/personalization/backgroundRemoval/loadImageBlob'); }
  });
});
