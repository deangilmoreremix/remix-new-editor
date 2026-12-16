import { describe, expect, it, vi } from 'vitest';
import { GIF_LIMITS, GifError, collectFrames, encodeFrames, fitGifSize, gifFileName, planGifFrames } from '../gifPreview.js';

const rgba = (w, h, shade) => { const a = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < a.length; i += 4) { a[i] = shade; a[i + 1] = 255 - shade; a[i + 2] = 80; a[i + 3] = 255; } return a; };

describe('planGifFrames', () => {
  it('plans a short section from the start time at about 10 frames a second', () => {
    const p = planGifFrames(60, 10, { seconds: 3 });
    expect(p.times.length).toBe(30);
    expect(p.times[0]).toBe(10);
    expect(p.times.at(-1)).toBeLessThan(13);
    expect(p.fps).toBeCloseTo(10, 1);
  });
  it('never makes a section longer than the limit or with more than the frame cap', () => {
    const p = planGifFrames(600, 0, { seconds: 120, fps: 60 });
    expect(p.seconds).toBeLessThanOrEqual(GIF_LIMITS.maxSeconds);
    expect(p.times.length).toBeLessThanOrEqual(GIF_LIMITS.maxFrames);
  });
  it('stays inside the video near its end and copes with bad input', () => {
    const p = planGifFrames(10, 9.5, { seconds: 5 });
    expect(p.times.every((t) => t <= 10)).toBe(true);
    expect(p.seconds).toBeLessThanOrEqual(0.6);
    expect(planGifFrames(NaN, 0).times).toEqual([]);
    expect(planGifFrames(0, 0).times).toEqual([]);
    expect(planGifFrames(10, NaN).times[0]).toBe(0);
  });
});

describe('fitGifSize', () => {
  it('shrinks to the max width keeping the shape, and never upscales', () => {
    expect(fitGifSize(1920, 1080)).toEqual({ width: 480, height: 270 });
    expect(fitGifSize(200, 100)).toEqual({ width: 200, height: 100 });
    expect(fitGifSize(0, 100)).toEqual({ width: 0, height: 0 });
  });
});

describe('collectFrames', () => {
  it('seeks and grabs each moment in order and reports progress', async () => {
    const seen = []; const progress = [];
    const frames = await collectFrames({ times: [0, 1, 2], seek: async (t) => { seen.push(t); }, grab: (i) => new Uint8ClampedArray([i]), onProgress: (d, n) => progress.push([d, n]) });
    expect(seen).toEqual([0, 1, 2]);
    expect(frames.map((f) => f[0])).toEqual([0, 1, 2]);
    expect(progress.at(-1)).toEqual([3, 3]);
  });
  it('stops as soon as it is cancelled', async () => {
    const c = new AbortController();
    const grab = vi.fn(() => { c.abort(); return new Uint8ClampedArray(1); });
    await expect(collectFrames({ times: [0, 1, 2, 3], seek: async () => {}, grab, signal: c.signal })).rejects.toMatchObject({ reason: 'cancelled' });
    expect(grab).toHaveBeenCalledTimes(1);
  });
});

describe('encodeFrames', () => {
  it('makes a real looping GIF from RGBA frames', async () => {
    const blob = await encodeFrames([rgba(16, 16, 10), rgba(16, 16, 200)], 16, 16, 10);
    expect(blob.type).toBe('image/gif');
    const buf = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsArrayBuffer(blob); });
    const head = String.fromCharCode(...new Uint8Array(buf).slice(0, 6));
    expect(head).toBe('GIF89a');
  });
  it('refuses an empty list and a GIF over the size cap, with plain messages', async () => {
    await expect(encodeFrames([], 16, 16, 10)).rejects.toMatchObject({ reason: 'empty' });
    const noisy = (n) => { const a = new Uint8ClampedArray(64 * 64 * 4); for (let i = 0; i < a.length; i += 1) a[i] = (i * 2654435761 + n * 97) % 256; return a; };
    const err = await encodeFrames([noisy(1), noisy(2), noisy(3), noisy(4)], 64, 64, 10, { maxBytes: 200 }).catch((e) => e);
    expect(err).toBeInstanceOf(GifError);
    expect(err.reason).toBe('too-large');
    expect(err.message).toMatch(/shorter section/i);
  });
});

describe('gifFileName', () => {
  it('names the file from the video and the start time', () => {
    expect(gifFileName('My Clip.mp4', 75)).toBe('My-Clip-01m15s.gif');
    expect(gifFileName('', NaN)).toBe('preview-00m00s.gif');
  });
});
