// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach } from 'vitest';
import { cleanCueText, parseSubtitles } from '../captions.js';
import { createThumbnailProvider } from '../thumbnails.js';
import { addVideoErrorRecovery } from '../../videoPlayer.js';

describe('caption text cleaning', () => {
  test('still strips tags and override groups and decodes entities', () => {
    expect(cleanCueText('<b>hi</b><script>x</script> {\\an8}there')).toBe('hix there');
    expect(cleanCueText('a &amp; b &lt;c&gt;')).toBe('a & b <c>');
    expect(cleanCueText('<a<b>x')).toBe('x');
  });
  test('an unmatched opener keeps its text, as the old regexes did', () => {
    expect(cleanCueText('1 < 2 and 3')).toBe('1 < 2 and 3');
    expect(cleanCueText('a {\\b no close')).toBe('a {\\b no close');
  });
  test('a 2 MB file of unmatched openers is cleaned in linear time', () => {
    const angle = '<'.repeat(1024 * 1024);
    const braces = '{\\'.repeat(512 * 1024);
    for (const evil of [angle, braces]) {
      const started = performance.now();
      cleanCueText(evil);
      expect(performance.now() - started).toBeLessThan(500);
    }
    const started = performance.now();
    parseSubtitles(`1\n00:00:01,000 --> 00:00:02,000\n${angle}\n`);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('thumbnail provider lifecycle', () => {
  const okLoader = (log) => async () => ({
    Input: class { constructor() { log.inputs += 1; } async getPrimaryVideoTrack() { return {}; } dispose() { log.disposed += 1; } },
    UrlSource: class {},
    ALL_FORMATS: [],
    CanvasSink: class { async getCanvas(t) { return { canvas: { t }, close() {} }; } },
  });

  test('a provider disposed while the library loads never creates an input', async () => {
    const log = { inputs: 0, disposed: 0 };
    let release;
    const gate = new Promise((r) => { release = r; });
    const p = createThumbnailProvider('https://x/v.mp4', { loader: async () => { await gate; return okLoader(log)(); } });
    const pending = p.getThumbnail(3);
    p.dispose();
    release();
    expect(await pending).toBeNull();
    expect(log.inputs).toBe(0);
  });

  test('a provider disposed during the probe frees the input it had just opened', async () => {
    const log = { inputs: 0, disposed: 0 };
    let release;
    const gate = new Promise((r) => { release = r; });
    const loader = async () => ({
      Input: class { constructor() { log.inputs += 1; } async getPrimaryVideoTrack() { await gate; return {}; } dispose() { log.disposed += 1; } },
      UrlSource: class {}, ALL_FORMATS: [], CanvasSink: class {},
    });
    const p = createThumbnailProvider('https://x/v.mp4', { loader });
    const pending = p.getThumbnail(3).catch(() => null);
    await Promise.resolve(); await Promise.resolve();
    p.dispose();
    release();
    await pending;
    expect(log.inputs).toBe(1);
    expect(log.disposed).toBeGreaterThanOrEqual(1);
  });

  test('a failed open is released and retried on the next request', async () => {
    const log = { inputs: 0, disposed: 0, attempts: 0 };
    const loader = async () => ({
      Input: class {
        constructor() { log.inputs += 1; log.attempts += 1; this.n = log.attempts; }
        async getPrimaryVideoTrack() { if (this.n === 1) throw new Error('network'); return {}; }
        dispose() { log.disposed += 1; }
      },
      UrlSource: class {}, ALL_FORMATS: [],
      CanvasSink: class { async getCanvas(t) { return { canvas: { t }, close() {} }; } },
    });
    const p = createThumbnailProvider('https://x/v.mp4', { loader });
    await expect(p.getThumbnail(1)).rejects.toThrow('network');
    expect(log.disposed).toBe(1); // the failed input was freed
    await expect(p.getThumbnail(2)).resolves.toEqual({ t: 2 });
    expect(log.inputs).toBe(2);
  });

  test('concurrent requests still share one open', async () => {
    const log = { inputs: 0, disposed: 0 };
    const p = createThumbnailProvider('https://x/v.mp4', { loader: okLoader(log) });
    await Promise.all([p.getThumbnail(1), p.getThumbnail(1), p.getFrameRate()]);
    expect(log.inputs).toBe(1);
  });
});

describe('video error recovery cleanup', () => {
  afterEach(() => { vi.useRealTimers(); });

  test('the returned cleanup cancels the pending reload and removes the listeners', () => {
    vi.useFakeTimers();
    const video = document.createElement('video');
    const load = vi.spyOn(video, 'load').mockImplementation(() => {});
    Object.defineProperty(video, 'networkState', { value: HTMLMediaElement.NETWORK_NO_SOURCE });
    const stop = addVideoErrorRecovery(video, {});
    video.dispatchEvent(new Event('error'));
    stop();
    vi.advanceTimersByTime(2000);
    expect(load).not.toHaveBeenCalled();
    video.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(2000);
    expect(load).not.toHaveBeenCalled(); // listener is gone
  });

  test('without cleanup the reload still happens once, even after repeated errors', () => {
    vi.useFakeTimers();
    const video = document.createElement('video');
    const load = vi.spyOn(video, 'load').mockImplementation(() => {});
    Object.defineProperty(video, 'networkState', { value: HTMLMediaElement.NETWORK_NO_SOURCE });
    addVideoErrorRecovery(video, {});
    video.dispatchEvent(new Event('error'));
    video.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(2000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
