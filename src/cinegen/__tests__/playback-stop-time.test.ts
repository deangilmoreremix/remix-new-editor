// Playback stops where the viewer shows the end, not 30 s of empty tail later.
import { describe, expect, it, vi } from 'vitest';
import { PlaybackEngine, playbackStopTime } from '@cinegen/lib/editor/playback-engine';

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

describe('range loop', () => {
  const make = () => new PlaybackEngine({ onTimeUpdate() {}, onPlay() {}, onPause() {}, onActiveClipsChange() {}, onProxyFallbackRequest() {} });

  it('keeps the padded stop while the range loop is on, so the loop can wrap before playback pauses', () => {
    const engine = make();
    engine.setPlaybackEnd(18);
    expect(engine.playbackEnd).toBe(18);
    engine.setRangeLoop(true);
    expect(engine.playbackEnd).toBeNull();
    expect(playbackStopTime(18, engine.playbackEnd)).toBe(48);
    engine.setRangeLoop(false);
    expect(engine.playbackEnd).toBe(18);
    engine.destroy();
  });

  it('hides finished clips when playback stops at the end, as a seek to the same time does', () => {
    const engine = make();
    const e = engine as unknown as { timeline: unknown; tick: (now: number) => void; syncVideo: () => void; lastFrameTime: number };
    e.timeline = { duration: 1, clips: [], tracks: [] };
    engine.setPlaybackEnd(1);
    const sync = vi.spyOn(e, 'syncVideo').mockImplementation(() => {});
    engine.seek(0.9);
    sync.mockClear();
    e.lastFrameTime = 0;
    e.tick(500); // half a second on: past the end
    expect(engine.currentTime).toBe(1);
    expect(sync).toHaveBeenCalled();
    engine.destroy();
  });
});
