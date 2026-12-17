// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { seekTo, FRAME_READY_MS } from '../video.js';

// A video that behaves like the browser's: setting currentTime fires "seeked" shortly after; requestVideoFrameCallback is optional.
const fakeVideo = ({ rvfc = true, seekedAfter = 5, frameAfter = 40 } = {}) => {
  const el = document.createElement('div');
  const v = Object.assign(el, { duration: 10, _t: 0, frames: [], cancelled: [] });
  Object.defineProperty(v, 'currentTime', { get() { return v._t; }, set(t) { v._t = t; setTimeout(() => v.dispatchEvent(new Event('seeked')), seekedAfter); } });
  if (rvfc) {
    let id = 0;
    v.requestVideoFrameCallback = (cb) => { id += 1; const my = id; const h = setTimeout(() => { if (!v.cancelled.includes(my)) cb(0, {}); }, frameAfter); v.frames.push(h); return my; };
    v.cancelVideoFrameCallback = (n) => { v.cancelled.push(n); };
  }
  return v;
};

afterEach(() => { vi.useRealTimers(); });

describe('seekTo waits for the decoded frame', () => {
  it('resolves only after the browser presents the frame, not at "seeked"', async () => {
    const v = fakeVideo({ seekedAfter: 5, frameAfter: 80 });
    const t0 = performance.now(); await seekTo(v, 3); const took = performance.now() - t0;
    expect(took).toBeGreaterThanOrEqual(75); // seeked fired at 5 ms; the frame arrived at about 85 ms
    expect(v.currentTime).toBe(3);
  });
  it('does not wait for ever when the browser never reports the frame', async () => {
    const v = fakeVideo({ frameAfter: 60000 });
    const t0 = performance.now(); await seekTo(v, 3); const took = performance.now() - t0;
    expect(took).toBeLessThan(FRAME_READY_MS + 400);
    expect(took).toBeGreaterThanOrEqual(FRAME_READY_MS - 50);
  });
  it('a browser without requestVideoFrameCallback resolves at "seeked", as before', async () => {
    const v = fakeVideo({ rvfc: false, seekedAfter: 10 });
    const t0 = performance.now(); await seekTo(v, 3); expect(performance.now() - t0).toBeLessThan(200);
  });
  it('a cancel while waiting for the frame ends the seek and releases the callback', async () => {
    const v = fakeVideo({ frameAfter: 60000, seekedAfter: 5 });
    const c = new AbortController();
    const p = seekTo(v, 3, { signal: c.signal });
    await new Promise((r) => setTimeout(r, 30)); c.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(v.cancelled.length).toBe(1);
  });
  it('a video that errors ends the seek with a message instead of hanging', async () => {
    const v = fakeVideo({ seekedAfter: 100000 });
    const p = seekTo(v, 3); setTimeout(() => v.dispatchEvent(new Event('error')), 10);
    await expect(p).rejects.toThrow(/could not be read/);
  });
  it('a seek that never completes ends with a timeout', async () => {
    const v = fakeVideo({ seekedAfter: 100000 });
    await expect(seekTo(v, 3, { timeoutMs: 80 })).rejects.toThrow(/too long/);
  });
});
