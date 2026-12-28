// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { readMediaDetails, detailRows } from '../mediaDetails.js';
import { summarizeMediaInfo } from '../../editor/metadataExtractor.js';

describe('readMediaDetails', () => {
  it('does not hand a failed HTTP answer (404/500 page) to MediaInfo', async () => {
    const extract = vi.fn();
    const blob = vi.fn();
    const fetchFn = async () => ({ ok: false, status: 404, blob });
    await expect(readMediaDetails('https://x/v.mp4', { fetchFn, extract })).rejects.toThrow(/404/);
    expect(extract).not.toHaveBeenCalled(); expect(blob).not.toHaveBeenCalled();
  });
  it('rejects when there is no answer at all', async () => {
    const extract = vi.fn();
    await expect(readMediaDetails('https://x/v.mp4', { fetchFn: async () => undefined, extract })).rejects.toThrow();
    expect(extract).not.toHaveBeenCalled();
  });
  it('reads a good answer', async () => {
    const extract = vi.fn(async (file) => ({ duration: 2, size: file.size }));
    const r = await readMediaDetails('blob:x', { fetchFn: async () => ({ ok: true, status: 200, blob: async () => new Blob(['abc'], { type: 'video/webm' }) }), extract });
    expect(r).toEqual({ duration: 2, size: 3 });
  });
});

describe('unknown tracks are not reported as absent', () => {
  it('stays unknown when MediaInfo listed nothing, so the panel says "not available"', () => {
    const m = summarizeMediaInfo({ media: { track: [] } });
    expect(m.hasAudio).toBeNull(); expect(m.hasVideo).toBeNull();
    const rows = Object.fromEntries(detailRows(m));
    expect(rows['Video codec']).toBe('not available'); expect(rows['Audio codec']).toBe('not available');
  });
  it('becomes "no sound" only after the tracks were really listed without an audio track', () => {
    const m = summarizeMediaInfo({ media: { track: [{ '@type': 'General', Duration: '2' }, { '@type': 'Video', Width: '640', Height: '360', Format: 'VP9' }] } });
    expect(m.hasVideo).toBe(true); expect(m.hasAudio).toBe(false);
    expect(Object.fromEntries(detailRows(m))['Audio codec']).toBe('no sound');
  });
});
