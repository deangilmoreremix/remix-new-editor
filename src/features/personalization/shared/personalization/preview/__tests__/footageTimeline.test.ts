import { describe, expect, it } from 'vitest'
import { moveSegmentBy, moveSegmentEdge, splitSegmentsAt, waveformPeaks } from '../footageTimeline'

describe('waveformPeaks', () => {
  it('returns normalised peaks, loudest bucket = 1', () => {
    const ch = new Float32Array(1000)
    ch[10] = 0.25
    ch[600] = -0.5
    const p = waveformPeaks([ch], 10)
    expect(p).toHaveLength(10)
    expect(Math.max(...p)).toBe(1)
    expect(p[6]).toBe(1)
    expect(p[0]).toBe(0.5)
    expect(p[3]).toBe(0)
  })
  it('takes the loudest channel and survives empty input', () => {
    expect(waveformPeaks([Float32Array.from([0.1, 0.1]), Float32Array.from([0, 0.4])], 2)).toEqual([0.25, 1])
    expect(waveformPeaks([], 4)).toEqual([0, 0, 0, 0])
    expect(waveformPeaks([new Float32Array(100)], 4)).toEqual([0, 0, 0, 0])
  })
})

describe('segment edits', () => {
  it('splits the whole clip when there are no pieces', () => {
    expect(splitSegmentsAt([], 4, 12)).toEqual([{ start: 0, end: 4 }, { start: 4, end: 12 }])
  })
  it('splits only the piece that contains the marker and keeps its speed', () => {
    const segs = [{ start: 1, end: 3 }, { start: 5, end: 9, rate: 2 }]
    expect(splitSegmentsAt(segs, 7, 12)).toEqual([{ start: 1, end: 3 }, { start: 5, end: 7, rate: 2 }, { start: 7, end: 9, rate: 2 }])
    expect(splitSegmentsAt(segs, 4, 12)).toBeNull()
    expect(splitSegmentsAt(segs, 3.02, 12)).toBeNull()
  })
  it('moves an edge but never past the other edge or the clip', () => {
    const segs = [{ start: 2, end: 6 }]
    expect(moveSegmentEdge(segs, 0, 'start', 5.99, 12)[0].start).toBeCloseTo(5.9, 5)
    expect(moveSegmentEdge(segs, 0, 'end', 99, 12)[0].end).toBe(12)
    expect(moveSegmentEdge(segs, 0, 'start', -3, 12)[0].start).toBe(0)
  })
  it('slides a piece keeping its length and staying inside the clip', () => {
    const segs = [{ start: 2, end: 6, rate: 2 }]
    expect(moveSegmentBy(segs, 0, 3, 12)[0]).toEqual({ start: 5, end: 9, rate: 2 })
    expect(moveSegmentBy(segs, 0, 50, 12)[0]).toEqual({ start: 8, end: 12, rate: 2 })
    expect(moveSegmentBy(segs, 0, -50, 12)[0]).toEqual({ start: 0, end: 4, rate: 2 })
  })
})
