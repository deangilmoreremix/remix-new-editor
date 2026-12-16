import { describe, test, expect, vi } from 'vitest';
import {
  mediaKeyFromUrl, loadMarks, addBookmark, renameBookmark, deleteBookmark, saveResume, clearResume,
  shouldOfferResume, markerPercents, clearAllHistory,
} from '../bookmarks.js';
import { createThumbnailProvider, createLru, bucketTime, THUMB_CACHE_MAX } from '../thumbnails.js';
import { captureFileName, captureVideoFrame, CaptureError } from '../capture.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), dump: () => [...m.values()].join('|'), size: () => m.size }; };

describe('bookmarks and resume', () => {
  test('video keys ignore signed query strings and reveal nothing', () => {
    const a = mediaKeyFromUrl('https://cdn.example.com/v/clip.mp4?token=SECRET&exp=1');
    const b = mediaKeyFromUrl('https://cdn.example.com/v/clip.mp4?token=OTHER');
    expect(a).toBe(b);
    expect(a).not.toContain('SECRET');
    expect(mediaKeyFromUrl('https://cdn.example.com/v/other.mp4')).not.toBe(a);
  });
  test('add, rename, jump order, delete', () => {
    const s = mem(); const k = 'vid1';
    addBookmark('u', k, 42.04, 'Intro', s);
    addBookmark('u', k, 5, '', s);
    addBookmark('u', k, 42.3, 'dup', s); // same moment: ignored
    const marks = loadMarks('u', k, s).bookmarks;
    expect(marks.map((b) => b.t)).toEqual([5, 42]);
    renameBookmark('u', k, marks[0].id, '  Hook  ', s);
    expect(loadMarks('u', k, s).bookmarks[0].label).toBe('Hook');
    deleteBookmark('u', k, marks[1].id, s);
    expect(loadMarks('u', k, s).bookmarks).toHaveLength(1);
  });
  test('labels are length-limited and stripped of markup characters', () => {
    const s = mem();
    addBookmark('u', 'v', 1, `<img onerror=x>${'a'.repeat(200)}`, s);
    const label = loadMarks('u', 'v', s).bookmarks[0].label;
    expect(label).not.toMatch(/[<>]/);
    expect(label.length).toBeLessThanOrEqual(60);
  });
  test('users never see each other\'s bookmarks or resume points', () => {
    const s = mem();
    addBookmark('a', 'v', 10, 'mine', s); saveResume('a', 'v', 30, 100, s);
    expect(loadMarks('b', 'v', s)).toMatchObject({ bookmarks: [], resume: null });
    expect(loadMarks('a', 'v', s).resume).toEqual({ t: 30, d: 100 });
  });
  test('resume is only offered mid-video', () => {
    expect(shouldOfferResume(2, 100)).toBe(false);
    expect(shouldOfferResume(50, 100)).toBe(true);
    expect(shouldOfferResume(95, 100)).toBe(false);
    const s = mem(); saveResume('u', 'v', 50, 100, s); saveResume('u', 'v', 99, 100, s); // finished -> cleared
    expect(loadMarks('u', 'v', s).resume).toBeNull();
    saveResume('u', 'v', 50, 100, s); clearResume('u', 'v', s);
    expect(loadMarks('u', 'v', s).resume).toBeNull();
  });
  test('stored data holds no URL and history can be cleared; broken storage never throws', () => {
    const s = mem();
    addBookmark('u', mediaKeyFromUrl('https://private.example.com/secret.mp4?sig=abc'), 9, 'x', s);
    expect(s.dump()).not.toMatch(/private\.example|secret|sig=/);
    clearAllHistory('u', s); expect(s.size()).toBe(0);
    const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
    expect(() => { addBookmark('u', 'v', 1, '', broken); clearAllHistory('u', broken); }).not.toThrow();
  });
  test('old videos are forgotten beyond the cap', () => {
    const s = mem();
    for (let i = 0; i < 210; i += 1) addBookmark('u', `v${i}`, 10, '', s);
    expect(Object.keys(JSON.parse(s.dump())).length).toBeLessThanOrEqual(200);
  });
  test('marker percentages', () => {
    expect(markerPercents([{ id: 'a', t: 25, label: '' }], 100)[0].pct).toBe(25);
    expect(markerPercents([{ id: 'a', t: 25, label: '' }], 0)).toEqual([]);
  });
});

describe('thumbnails', () => {
  const fakeLoader = (log) => async () => ({
    Input: class { constructor(o) { log.input = o; } async getPrimaryVideoTrack() { return { computePacketStats: async () => ({ averagePacketRate: 29.97 }) }; } dispose() { log.disposed = true; } },
    UrlSource: class { constructor(u) { this.url = u; } },
    ALL_FORMATS: [],
    CanvasSink: class { async getCanvas(t) { log.calls.push(t); return { canvas: { t }, close: vi.fn() }; } },
  });

  test('nothing is loaded until a thumbnail is requested', () => {
    const loader = vi.fn(fakeLoader({ calls: [] }));
    createThumbnailProvider('https://x/v.mp4', { loader });
    expect(loader).not.toHaveBeenCalled();
  });
  test('buckets hover times and serves repeats from the cache', async () => {
    const log = { calls: [] };
    const p = createThumbnailProvider('https://x/v.mp4', { loader: fakeLoader(log) });
    await p.getThumbnail(10.2); await p.getThumbnail(11.9); await p.getThumbnail(12.1);
    expect(log.calls).toEqual([10, 12]);
    expect(bucketTime(11.9)).toBe(10);
  });
  test('an older request is dropped when the pointer has moved on', async () => {
    const log = { calls: [] };
    const p = createThumbnailProvider('https://x/v.mp4', { loader: fakeLoader(log) });
    const [a, b] = await Promise.all([p.getThumbnail(4), p.getThumbnail(40)]);
    expect(a).toBeNull();
    expect(b).toEqual({ t: 40 });
    expect(log.calls).toEqual([40]);
  });
  test('reports the real frame rate and releases everything on dispose', async () => {
    const log = { calls: [] };
    const p = createThumbnailProvider('https://x/v.mp4', { loader: fakeLoader(log) });
    expect(await p.getFrameRate()).toBe(29.97);
    await p.getThumbnail(1);
    p.dispose();
    expect(log.disposed).toBe(true);
    expect(p.cacheSize).toBe(0);
    expect(await p.getThumbnail(3)).toBeNull();
  });
  test('cache memory is bounded and evicted frames are closed', () => {
    const lru = createLru(THUMB_CACHE_MAX);
    const closers = [];
    for (let i = 0; i < THUMB_CACHE_MAX + 5; i += 1) { const close = vi.fn(); closers.push(close); lru.set(i, { close }); }
    expect(lru.size).toBe(THUMB_CACHE_MAX);
    expect(closers[0]).toHaveBeenCalled();
    expect(closers[THUMB_CACHE_MAX + 4]).not.toHaveBeenCalled();
  });
  test('a file Mediabunny cannot read rejects instead of hanging', async () => {
    const p = createThumbnailProvider('https://x/v.mp4', { loader: async () => ({ Input: class { async getPrimaryVideoTrack() { return null; } }, UrlSource: class {}, ALL_FORMATS: [] }) });
    await expect(p.getThumbnail(1)).rejects.toThrow();
    expect(await p.getFrameRate()).toBeNull();
  });
});

describe('capture', () => {
  test('file names carry the timestamp and are safe', () => {
    expect(captureFileName('My Clip (final).mp4', 83.4, 'image/png')).toBe('My-Clip-final-01m23s.png');
    expect(captureFileName('', 5, 'image/jpeg')).toBe('frame-00m05s.jpg');
  });
  test('refuses before a frame exists', async () => {
    await expect(captureVideoFrame({ videoWidth: 0, videoHeight: 0, readyState: 0 })).rejects.toMatchObject({ reason: 'not-ready' });
  });
  test('a tainted (cross-origin) canvas gives a plain explanation', async () => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {} });
    const origBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = () => { throw Object.assign(new Error('tainted'), { name: 'SecurityError' }); };
    try {
      const err = await captureVideoFrame({ videoWidth: 10, videoHeight: 10, readyState: 4 }).catch((e) => e);
      expect(err).toBeInstanceOf(CaptureError);
      expect(err.reason).toBe('blocked');
      expect(err.message).toMatch(/cross-origin/);
    } finally { HTMLCanvasElement.prototype.getContext = orig; HTMLCanvasElement.prototype.toBlob = origBlob; }
  });
});
