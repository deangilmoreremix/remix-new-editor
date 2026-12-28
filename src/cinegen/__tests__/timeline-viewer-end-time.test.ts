// [remix] Regression: the viewer's end timecode showed the padded lane length (18 s timeline read 00:00:28:00, 6 s read 00:00:16:00).
import { describe, it, expect } from 'vitest';
import { createDefaultTimeline, addClipToTrack, calculateTimelineDuration, paddedSequenceDuration, viewerEndTime } from '../lib/editor/timeline-operations';
import { formatTimecode } from '../components/edit/time-ruler';
import type { Asset } from '../types/project';

const asset = (id: string): Asset => ({ id, name: id, type: 'video', url: `https://example.com/${id}.mp4`, duration: 6, createdAt: '2026-01-01T00:00:00Z', status: 'online' }) as Asset;

describe('viewer end time', () => {
  it('is the real content end (18 s), not the padded lane length', () => {
    let tl = createDefaultTimeline('Follow-up');
    const v1 = tl.tracks[0].id;
    tl = addClipToTrack(tl, v1, asset('a'), 0);
    tl = addClipToTrack(tl, v1, asset('b'), 6);
    tl = addClipToTrack(tl, v1, asset('c'), 12);
    const withDuration = { ...tl, duration: calculateTimelineDuration(tl) };
    expect(withDuration.duration).toBe(18);
    // a 5 s call-to-action overlay ending at 18.0 s does not extend it
    expect(viewerEndTime(withDuration, [{ type: 'overlay-text', end: 18 }])).toBe(18);
    expect(viewerEndTime(withDuration)).toBe(18);
    expect(formatTimecode(viewerEndTime(withDuration))).toBe('00:00:18:00');
    // the lanes keep their headroom
    expect(paddedSequenceDuration(18)).toBe(28);
    expect(paddedSequenceDuration(6)).toBe(16);
  });

  it('reaches a timed overlay that runs past the last clip, but not the whole-video List Builder wall', () => {
    const tl = { duration: 6 };
    expect(viewerEndTime(tl, [{ type: 'overlay-text', end: 10 }])).toBe(10);
    expect(viewerEndTime(tl, [{ type: 'list-builder', end: 600 }])).toBe(6);
    expect(viewerEndTime({ duration: 0 }, [{ type: 'overlay-text', end: 4 }])).toBe(4); // an overlay-only project stays seekable
    expect(viewerEndTime(tl)).toBe(6);
  });

  it('ignores a duration that is not a finite number', () => {
    expect(viewerEndTime({ duration: NaN }, [{ type: 'overlay-text', end: 7 }])).toBe(7);
    expect(viewerEndTime({ duration: NaN })).toBe(0);
  });
});
