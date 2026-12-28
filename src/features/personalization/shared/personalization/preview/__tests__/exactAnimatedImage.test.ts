import { describe, expect, it } from 'vitest'
import { fitRect, frameIndexAt, frameTimeline } from '../ExactAnimatedImage'

// 1.5 s, 0.5 s, 1.0 s (microseconds, as the WebCodecs ImageDecoder reports them)
const raw = [
  { timestamp: 0, duration: 1_500_000 },
  { timestamp: 1_500_000, duration: 500_000 },
  { timestamp: 2_000_000, duration: 1_000_000 },
]

describe('ExactAnimatedImage timeline', () => {
  const { frames, total } = frameTimeline(raw)
  it('builds starts and durations in seconds and the total length', () => {
    expect(frames).toEqual([{ start: 0, duration: 1.5 }, { start: 1.5, duration: 0.5 }, { start: 2, duration: 1 }])
    expect(total).toBe(3)
  })
  it('picks the frame that CONTAINS the time (Remotion picked the closest start: 0.8 s showed frame 1)', () => {
    expect(frameIndexAt(frames, total, 0)).toBe(0)
    expect(frameIndexAt(frames, total, 0.8)).toBe(0)
    expect(frameIndexAt(frames, total, 1.49)).toBe(0)
    expect(frameIndexAt(frames, total, 1.5)).toBe(1)
    expect(frameIndexAt(frames, total, 1.99)).toBe(1)
    expect(frameIndexAt(frames, total, 2)).toBe(2)
    expect(frameIndexAt(frames, total, 2.99)).toBe(2)
  })
  it('loops over the whole animation, or holds the last frame when not looping', () => {
    expect(frameIndexAt(frames, total, 3)).toBe(0)
    expect(frameIndexAt(frames, total, 3.2)).toBe(0)
    expect(frameIndexAt(frames, total, 4.6)).toBe(1)
    expect(frameIndexAt(frames, total, 9, false)).toBe(2)
  })
  it('gives frames without a duration 100 ms and chains missing timestamps', () => {
    const t = frameTimeline([{ timestamp: null, duration: null }, { timestamp: null, duration: 200_000 }])
    expect(t.frames).toEqual([{ start: 0, duration: 0.1 }, { start: 0.1, duration: 0.2 }])
    expect(frameIndexAt(t.frames, t.total, 0.05)).toBe(0)
    expect(frameIndexAt(t.frames, t.total, 0.1)).toBe(1)
  })
  it('handles an empty list', () => {
    expect(frameIndexAt([], 0, 1)).toBe(-1)
  })
})

describe('fitRect', () => {
  it('fills, covers and contains', () => {
    expect(fitRect('fill', 400, 200, 100, 100)).toEqual({ x: 0, y: 0, w: 100, h: 100 })
    expect(fitRect('cover', 400, 200, 100, 100)).toEqual({ x: -50, y: 0, w: 200, h: 100 })
    expect(fitRect('contain', 400, 200, 100, 100)).toEqual({ x: 0, y: 25, w: 100, h: 50 })
  })
})
