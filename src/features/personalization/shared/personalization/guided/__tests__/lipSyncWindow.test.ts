import { describe, expect, it } from 'vitest'
import { isWholeFile, windowOfTrack, windowSamples } from '../lipSyncWindow'

const ramp = (n: number) => Float32Array.from({ length: n }, (_, i) => (i + 1) / n)

describe('windowOfTrack', () => {
  it('reads the same frames the preview plays: start, trim and length', () => {
    expect(windowOfTrack({ start: 2, trimStart: 0.5, length: 3 }, 30, 300)).toEqual({ startSec: 2, trimSec: 0.5, lengthSec: 3 })
  })
  it('is the whole file for a track that starts at zero, with no trim and no length', () => {
    const w = windowOfTrack({ start: 0, trimStart: 0 }, 30, 300)
    expect(w).toEqual({ startSec: 0, trimSec: 0 })
    expect(isWholeFile(w)).toBe(true)
  })
  it('is not the whole file when any one timing is set', () => {
    expect(isWholeFile(windowOfTrack({ start: 1, trimStart: 0 }, 30, 300))).toBe(false)
    expect(isWholeFile(windowOfTrack({ start: 0, trimStart: 1 }, 30, 300))).toBe(false)
    expect(isWholeFile(windowOfTrack({ start: 0, trimStart: 0, length: 2 }, 30, 300))).toBe(false)
  })
  it('treats a missing or invalid timing as the beginning, never NaN', () => {
    const w = windowOfTrack({ start: undefined, trimStart: Number.NaN } as never, 30, 300)
    expect(w).toEqual({ startSec: 0, trimSec: 0 })
    expect(isWholeFile(w)).toBe(true)
  })
  it('cuts the length at the end of the video', () => {
    expect(windowOfTrack({ start: 4, trimStart: 0, length: 10 }, 30, 150).lengthSec).toBe(1) // 5 s video, starts at 4 s
  })
})

describe('windowSamples', () => {
  it('puts silence before a delayed start, then the speech', () => {
    const out = windowSamples(ramp(10), 10, { startSec: 2, trimSec: 0 })
    expect(out.length).toBe(30)
    expect(Array.from(out.subarray(0, 20)).every((v) => v === 0)).toBe(true)
    expect(out[20]).toBeCloseTo(0.1)
  })
  it('skips the trimmed front of the file', () => {
    const out = windowSamples(ramp(10), 10, { startSec: 0, trimSec: 0.5 })
    expect(out.length).toBe(5)
    expect(out[0]).toBeCloseTo(0.6)
  })
  it('stops at the length', () => {
    expect(windowSamples(ramp(10), 10, { startSec: 0, trimSec: 0, lengthSec: 0.3 }).length).toBe(3)
  })
  it('combines delay, trim and length, in that order', () => {
    const out = windowSamples(ramp(10), 10, { startSec: 1, trimSec: 0.2, lengthSec: 0.4 })
    expect(out.length).toBe(14) // 1 s of silence, then 4 samples
    expect(out[10]).toBeCloseTo(0.3)
    expect(out[13]).toBeCloseTo(0.6)
  })
  it('is cut at the end of the video, and empty when the speech starts after it', () => {
    expect(windowSamples(ramp(100), 10, { startSec: 1, trimSec: 0 }, 5).length).toBe(50)
    expect(windowSamples(ramp(10), 10, { startSec: 6, trimSec: 0 }, 5).length).toBe(0)
  })
  it('does not read past the end of the file for an oversized trim or length', () => {
    expect(windowSamples(ramp(10), 10, { startSec: 0, trimSec: 5 }).length).toBe(0)
    expect(windowSamples(ramp(10), 10, { startSec: 0, trimSec: 0.5, lengthSec: 99 }).length).toBe(5)
  })
})
