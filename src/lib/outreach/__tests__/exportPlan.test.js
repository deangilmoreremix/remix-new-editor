import { describe, it, expect, vi } from 'vitest';
import {
  EXPORT_FORMATS, EXPORT_RESOLUTIONS, EXPORT_FPS, DEFAULT_OUTPUT, normalizeOutput, isDefaultOutput, frameFor, detectExportSupport, pickFormat,
  estimateOutput, formatBytes, exportWarnings, readEnvironment, createJobGuard, exportFileName, saveExport,
} from '../exportPlan.js';
import { frameForAspect } from '../../editor/remotion/timelineToComposition.js';
import { normalizeEdit, blankEdit, recipeKey, hasRenderableEdits } from '../editTools.js';

describe('output choices', () => {
  it('defaults to what the studio always rendered (MP4, 1080p, 30 fps) and repairs anything unknown', () => {
    expect(normalizeOutput()).toEqual({ format: 'mp4', resolution: '1080p', fps: 30 });
    expect(normalizeOutput({ format: 'mov', resolution: '4k', fps: 120 })).toEqual(DEFAULT_OUTPUT);
    expect(normalizeOutput({ format: 'webm', resolution: '720p', fps: '24' })).toEqual({ format: 'webm', resolution: '720p', fps: 24 });
    expect(normalizeOutput(null)).toEqual(DEFAULT_OUTPUT);
  });
  it('does not advertise formats or sizes that were not checked (no 4K, MOV, MKV)', () => {
    expect(EXPORT_FORMATS.map((f) => f.id)).toEqual(['mp4', 'webm']);
    expect(EXPORT_RESOLUTIONS.map(([k]) => k)).toEqual(['720p', '1080p']);
    expect(EXPORT_FPS).toEqual([24, 30, 60]);
  });
  it('frameFor gives the same size as the renderer for every offered resolution and shape', () => {
    for (const [res] of EXPORT_RESOLUTIONS) for (const aspect of ['16:9', '9:16', '1:1', '4:5', '4:3', '1280:720', 'garbage']) {
      expect(frameFor(res, aspect)).toEqual(frameForAspect(res, aspect));
    }
  });
  it('is part of the saved recipe: older recipes get the default, and the recipe key only changes for a non-default output', () => {
    expect(normalizeEdit({}).output).toEqual(DEFAULT_OUTPUT);
    expect(normalizeEdit({ output: { format: 'webm' } }).output.format).toBe('webm');
    const base = recipeKey(blankEdit(), 'u');
    expect(recipeKey({ ...blankEdit(), output: { ...DEFAULT_OUTPUT } }, 'u')).toBe(base); // existing applied edits stay "up to date"
    expect(recipeKey({ ...blankEdit(), output: { ...DEFAULT_OUTPUT, fps: 60 } }, 'u')).not.toBe(base);
    expect(isDefaultOutput({ resolution: '720p' })).toBe(false);
  });
  it('a non-default output alone makes Apply edits render', () => {
    const main = { src: 'u', duration: 10, width: 1280, height: 720 };
    expect(hasRenderableEdits(blankEdit(), main)).toBe(false);
    expect(hasRenderableEdits({ ...blankEdit(), output: { ...DEFAULT_OUTPUT, resolution: '720p' } }, main)).toBe(true);
  });
});

describe('support detection', () => {
  const enc = (ok) => ({ isConfigSupported: vi.fn(async (c) => ({ supported: ok[c.codec.slice(0, 4)] ?? false })) });
  it('offers a format only when the browser says it can encode it at that size and frame rate', async () => {
    const env = { VideoEncoder: Object.assign(function () {}, enc({ avc1: false, vp09: true })) };
    const r = await detectExportSupport({ width: 1920, height: 1080, fps: 60, env });
    expect(r.formats.mp4.ok).toBe(false);
    expect(r.formats.mp4.reason).toContain('1920×1080');
    expect(r.formats.webm.ok).toBe(true);
    expect(env.VideoEncoder.isConfigSupported).toHaveBeenCalledWith(expect.objectContaining({ width: 1920, height: 1080, framerate: 60 }));
  });
  it('says so plainly without WebCodecs and never throws', async () => {
    const r = await detectExportSupport({ env: {} });
    expect(r.webcodecs).toBe(false);
    expect(r.formats.mp4.ok).toBe(false);
    const bad = await detectExportSupport({ env: { VideoEncoder: { isConfigSupported: async () => { throw new Error('x'); } } } });
    expect(bad.formats.mp4.ok).toBe(false);
  });
  it('replaces an unsupported choice with the other supported format, and reports when none is left', () => {
    const sup = (mp4, webm) => ({ formats: { mp4: { ok: mp4, reason: '' }, webm: { ok: webm, reason: '' } } });
    expect(pickFormat({ format: 'mp4' }, sup(true, true))).toEqual({ format: 'mp4', changed: false });
    expect(pickFormat({ format: 'mp4' }, sup(false, true))).toEqual({ format: 'webm', changed: true });
    expect(pickFormat({ format: 'webm' }, sup(false, false))).toEqual({ format: null, changed: false });
    expect(pickFormat({ format: 'webm' }, null)).toEqual({ format: 'webm', changed: false }); // not probed yet: do not block
  });
});

describe('estimate (calibrated on real exports, see the evidence file)', () => {
  const at = (o) => estimateOutput({ seconds: 6, width: 1920, height: 1080, fps: 30, ...o }).bytes;
  it('matches the measured MP4 sizes of a complex picture within 10% (real: 720p 2.16 MB, 1080p 4.6 MB for 6 s)', () => {
    expect(at({ width: 1280, height: 720 }) / 2_160_000).toBeGreaterThan(0.9); expect(at({ width: 1280, height: 720 }) / 2_160_000).toBeLessThan(1.15);
    expect(at({}) / 4_615_000).toBeGreaterThan(0.9); expect(at({}) / 4_615_000).toBeLessThan(1.15);
    expect(at({ fps: 60 })).toBe(at({ fps: 24 })); // the renderer's MP4 bitrate does not follow the frame rate
  });
  it('is an upper figure for WebM (real: 720p30 1.0 MB, 1080p30 1.9 MB, 1080p60 3.1 MB)', () => {
    expect(at({ format: 'webm', width: 1280, height: 720 })).toBeGreaterThanOrEqual(1_012_000);
    expect(at({ format: 'webm' })).toBeGreaterThanOrEqual(1_923_000);
    expect(at({ format: 'webm', fps: 60 })).toBeGreaterThanOrEqual(3_138_000);
    expect(at({ format: 'webm', fps: 60 })).toBeGreaterThan(at({ format: 'webm', fps: 30 }));
  });
  it('grows with length and size; Small file is smaller and High quality larger than Standard', () => {
    expect(at({ seconds: 12 })).toBeCloseTo(at({}) * 2, -3);
    expect(at({ width: 1280, height: 720 })).toBeLessThan(at({}));
    expect(at({ quality: 'small' })).toBeLessThan(at({})); expect(at({ quality: 'high' })).toBeGreaterThan(at({}));
    expect(at({ seconds: 0 })).toBe(0);
  });
  it('formats sizes', () => { expect(formatBytes(2_500_000)).toBe('2.5 MB'); expect(formatBytes(1_400_000_000)).toBe('1.4 GB'); expect(formatBytes(500)).toBe('1 KB'); });
});

describe('memory and storage warnings', () => {
  const job = { seconds: 60, width: 1920, height: 1080, fps: 30, bytes: 40e6 };
  it('says nothing when the browser reports nothing or plenty', () => {
    expect(exportWarnings(job, {})).toEqual([]);
    expect(exportWarnings(job, { deviceMemory: 8, heapLimit: 4e9, storageFree: 5e9 })).toEqual([]);
  });
  it('warns on a small-memory device for Full HD and for long exports', () => {
    expect(exportWarnings(job, { deviceMemory: 2 }).map((w) => w.id)).toEqual(['memory-device']);
    expect(exportWarnings({ ...job, seconds: 1300 }, { deviceMemory: 4 }).map((w) => w.id)).toContain('memory-long');
    expect(exportWarnings({ ...job, seconds: 700 }, { heapLimit: 1e9 }).map((w) => w.id)).toContain('memory-heap');
    expect(exportWarnings({ ...job, seconds: 4000 }, {}).map((w) => w.id)).toContain('very-long');
  });
  it('blocks only when the estimated file cannot fit the free browser storage, and warns when it is getting full', () => {
    expect(exportWarnings(job, { storageFree: 50e6 }).find((w) => w.severity === 'blocker')?.id).toBe('storage-full');
    expect(exportWarnings(job, { storageFree: 200e6 }).map((w) => [w.id, w.severity])).toEqual([['storage-low', 'warning']]);
    expect(exportWarnings(job, { storageFree: 0 }).some((w) => w.severity === 'blocker')).toBe(true);
  });
  it('reads the browser numbers, skipping what is not reported', async () => {
    const r = await readEnvironment({ navigator: { deviceMemory: 8, storage: { estimate: async () => ({ quota: 1000, usage: 400 }) } }, performance: { memory: { jsHeapSizeLimit: 2e9 } } });
    expect(r).toEqual({ deviceMemory: 8, heapLimit: 2e9, storageFree: 600 });
    expect(await readEnvironment({ navigator: { storage: { estimate: async () => { throw new Error('no'); } } }, performance: {} })).toEqual({});
  });
});

describe('one job at a time', () => {
  it('refuses a second job until the first is done, and cancel aborts only the running one', () => {
    const g = createJobGuard();
    const a = g.start('apply');
    expect(a).toBeTruthy(); expect(g.active).toBe('apply');
    expect(g.start('again')).toBeNull();
    g.cancel(); expect(a.signal.aborted).toBe(true);
    a.done(); expect(g.active).toBe('');
    const b = g.start('retry');
    expect(b).toBeTruthy(); expect(b.signal.aborted).toBe(false); // a retry gets a fresh signal
  });
  it('cancel releases the guard even when the cancelled job never calls done(), so Retry starts a new job', () => {
    const g = createJobGuard(); const a = g.start('apply');
    g.cancel(); expect(a.signal.aborted).toBe(true); expect(g.active).toBe('');
    const b = g.start('retry'); expect(b).toBeTruthy(); expect(b.signal.aborted).toBe(false);
    a.done(); expect(g.active).toBe('retry'); // the cancelled job finishing late does not release the retry
    g.cancel(); g.cancel(); expect(g.start('third')).toBeTruthy(); // cancelling with nothing running is harmless
  });
  it('a stale done() from an older job does not release a newer one', () => {
    const g = createJobGuard(); const a = g.start(); a.done(); const b = g.start(); a.done(); expect(g.start()).toBeNull(); b.done();
  });
});

describe('saving', () => {
  it('names files from the campaign and the output', () => {
    expect(exportFileName('Spring / outreach!', { format: 'webm', resolution: '720p', fps: 24 })).toBe('Spring-outreach-720p-24fps.webm');
    expect(exportFileName('', {})).toBe('video-1080p-30fps.mp4');
  });
  it('writes straight to disk through the File System Access picker when there is one', async () => {
    const written = []; const close = vi.fn();
    const env = { showSaveFilePicker: vi.fn(async () => ({ createWritable: async () => ({ write: async (b) => { written.push(b); }, close }) })) };
    const blob = new Blob(['x'], { type: 'video/mp4' }); const download = vi.fn();
    expect(await saveExport(blob, 'a.mp4', { env, download })).toEqual({ via: 'picker' });
    expect(written[0]).toBe(blob); expect(close).toHaveBeenCalled(); expect(download).not.toHaveBeenCalled();
  });
  it('treats cancelling the picker as not an error, and falls back to a download on any other failure or no picker', async () => {
    const blob = new Blob(['x'], { type: 'video/webm' }); const download = vi.fn();
    expect(await saveExport(blob, 'a.webm', { env: { showSaveFilePicker: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } }, download })).toEqual({ via: 'cancelled' });
    expect(download).not.toHaveBeenCalled();
    expect(await saveExport(blob, 'a.webm', { env: { showSaveFilePicker: async () => { throw new Error('blocked'); } }, download })).toEqual({ via: 'download' });
    expect(await saveExport(blob, 'a.webm', { env: {}, download })).toEqual({ via: 'download' });
    expect(download).toHaveBeenCalledTimes(2);
  });
  it('a failed write aborts the file (no partial file), is not closed as if it worked, and throws the ORIGINAL error without a second download', async () => {
    const close = vi.fn(); const abort = vi.fn(); const download = vi.fn();
    const env = { showSaveFilePicker: async () => ({ createWritable: async () => ({ write: async () => { throw new Error('disk full'); }, close, abort }) }) };
    await expect(saveExport(new Blob(['x']), 'a.mp4', { env, download })).rejects.toThrow('disk full');
    expect(abort).toHaveBeenCalledTimes(1); expect(close).not.toHaveBeenCalled(); expect(download).not.toHaveBeenCalled();
  });
  it('an error from close() or abort() never replaces the write error', async () => {
    const env = { showSaveFilePicker: async () => ({ createWritable: async () => ({ write: async () => { throw new Error('write failed'); }, close: async () => { throw new Error('close failed'); }, abort: async () => { throw new Error('abort failed'); } }) }) };
    await expect(saveExport(new Blob(['x']), 'a.mp4', { env, download: () => {} })).rejects.toThrow('write failed');
  });
  it('a failing close (the commit) aborts the writable and is thrown', async () => {
    const abort = vi.fn();
    const env = { showSaveFilePicker: async () => ({ createWritable: async () => ({ write: async () => {}, close: async () => { throw new Error('commit failed'); }, abort }) }) };
    await expect(saveExport(new Blob(['x']), 'a.mp4', { env, download: () => {} })).rejects.toThrow('commit failed');
    expect(abort).toHaveBeenCalled();
  });
  it('falls back to a download when the writable cannot even be created', async () => {
    const download = vi.fn();
    const env = { showSaveFilePicker: async () => ({ createWritable: async () => { throw new Error('NotAllowed'); } }) };
    expect(await saveExport(new Blob(['x']), 'a.mp4', { env, download })).toEqual({ via: 'download' });
  });
});
