import { describe, it, expect } from 'vitest'
import { DOT_PITCH_EPSILON, baseDash, centerlineInset, dashPattern, selectBestDashGap, skiaQuarterLength, skiaRRectLength, thinDashStarts } from '../designs/webExportCompat/dashedBorderCanvas'

describe('skia path length of a rounded rectangle', () => {
  // values read from Chromium's own `<rect rx>.getTotalLength()` (docs/remotion-upgrade/harness/q38-len.mjs)
  it.each([
    [232, 127, 31, 664.464],
    [296, 196, 12, 962.912],
    [329, 173, 12, 982.912],
    [100, 60, 18, 288.369],
    [200, 100, 33, 543.01],
    [300, 200, 50, 913.652],
    [96, 56, 18, 272.369],
  ])('%i x %i r%i = %f', (w, h, r, len) => {
    expect(skiaRRectLength(w, h, r)).toBeCloseTo(len, 2)
  })
  it('is shorter than the exact circle (chords) and zero for no radius', () => {
    expect(skiaQuarterLength(12)).toBeLessThan((Math.PI * 12) / 2)
    expect(skiaQuarterLength(0)).toBe(0)
    expect(skiaRRectLength(10, 6, 0)).toBe(32)
  })
  it('clamps a radius larger than half the short side', () => {
    expect(skiaRRectLength(40, 20, 99)).toBeCloseTo(skiaRRectLength(40, 20, 10), 6)
  })
})

describe('dash rule', () => {
  it('uses 3 x / 2 x for widths under 3 px and 2 x / 1 x from 3 px', () => {
    expect(baseDash('dashed', 1)).toEqual({ dash: 3, gap: 2 })
    expect(baseDash('dashed', 2)).toEqual({ dash: 6, gap: 4 })
    expect(baseDash('dashed', 3)).toEqual({ dash: 6, gap: 3 })
    expect(baseDash('dashed', 6)).toEqual({ dash: 12, gap: 6 })
    expect(baseDash('dotted', 4)).toEqual({ dash: 4, gap: 4 })
  })
  it('refits the gap so that the pattern closes (closed) or ends on dashes (open)', () => {
    const closed = selectBestDashGap(273, 8, 4, true)
    expect((8 + closed) * Math.round(273 / (8 + closed))).toBeCloseTo(273, 6)
    const open = selectBestDashGap(100, 8, 4, false)
    // 9 dashes and 8 gaps fill 100 exactly
    expect(9 * 8 + 8 * open).toBeCloseTo(100, 6)
  })
  it('truncates the length to a whole number (the case measured: 982.9 picks the shorter pitch)', () => {
    expect(dashPattern('dashed', 5, 982.9).gap).toBeCloseTo(5.1077, 3)
  })
  it('dots are round with a zero dash', () => {
    const p = dashPattern('dotted', 6, 400)
    expect(p.round).toBe(true)
    expect(p.intervals[0]).toBe(0)
    expect(p.intervals[1]).toBeGreaterThan(11)
  })
  it('dot pitch is the fitted pitch of the integer length minus the 0.01 px epsilon (measured in Chromium)', () => {
    // 972.7 px of Skia length -> 972 -> 122 dots of 4 px (the same count Chromium draws), pitch 972 / 122 - 0.01
    const p = dashPattern('dotted', 4, 972.738)
    expect(p.intervals[1]).toBeCloseTo(972 / 122 - DOT_PITCH_EPSILON, 6)
    expect(DOT_PITCH_EPSILON).toBe(0.01)
  })
  it('the centre line sits a whole pixel inside', () => {
    expect(centerlineInset(3)).toBe(1)
    expect(centerlineInset(4)).toBe(2)
    expect(centerlineInset(5)).toBe(2)
  })
})

describe('thin dotted dash starts (Chromium, 1170 measured side lengths)', () => {
  const grid = (a: number, pitch: number, last: number) => { const o: number[] = []; for (let s = a; s <= last; s += pitch) o.push(s); return o }
  it('puts the remainder at the first interval and keeps a grid of 2 x width', () => {
    expect(thinDashStarts(101, 3)).toEqual([0, ...grid(7, 6, 91), 98])
    expect(thinDashStarts(104, 3)).toEqual([0, ...grid(5, 6, 95), 101])
    expect(thinDashStarts(105, 3)).toEqual([0, ...grid(6, 6, 96), 102])
    expect(thinDashStarts(60, 2)).toEqual([0, ...grid(3, 4, 55), 58])
    expect(thinDashStarts(41, 1)).toEqual([0, ...grid(2, 2, 38), 40])
  })
  it('adds one dash at each end when the remainder is minus the width (3 px)', () => {
    expect(thinDashStarts(102, 3)).toEqual([0, 1, ...grid(7, 6, 91), 98, 99])
  })
})
