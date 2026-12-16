// Playback stops where the viewer shows the end, not 30 s of empty tail later.
import { describe, expect, it } from 'vitest';
import { playbackStopTime } from '@cinegen/lib/editor/playback-engine';

describe('playbackStopTime', () => {
  it('stops at the viewer end when one is set', () => {
    expect(playbackStopTime(18, 18)).toBe(18);
  });

  it('keeps going to a later viewer end (a timed overlay past the last clip)', () => {
    expect(playbackStopTime(18, 24)).toBe(24);
  });

  it('never stops before the timeline itself ends', () => {
    expect(playbackStopTime(18, 10)).toBe(18);
  });

  it('keeps the old padded stop when no end is set (30 s or 50%, whichever is more)', () => {
    expect(playbackStopTime(18, null)).toBe(48);
    expect(playbackStopTime(100, null)).toBe(150);
    expect(playbackStopTime(18, 0)).toBe(48);
    expect(playbackStopTime(18, Number.NaN)).toBe(48);
  });

  it('copes with an empty or invalid timeline duration', () => {
    expect(playbackStopTime(0, null)).toBe(30);
    expect(playbackStopTime(Number.NaN, 12)).toBe(12);
  });
});
