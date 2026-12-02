import { describe, it, expect } from 'vitest'
import { mapTime, personalizedDuration, segmentClips } from '../localAI/audio/compareMap'
import type { CompareWindow } from '../localAI/audio/personalizeSoundtrack'

// original: name A at 1-2 s (1 s), name B at 5-6 s. Personalized: A is 1.5 s long (+0.5), B is 2 s long (+1 more).
const W: CompareWindow[] = [
  { variable: 'a', originalStart: 1, originalEnd: 2, personalizedStart: 1, personalizedEnd: 2.5 },
  { variable: 'b', originalStart: 5, originalEnd: 6, personalizedStart: 5.5, personalizedEnd: 7.5 },
]

describe('mapTime', () => {
  it('is the identity before the first replacement', () => { expect(mapTime(0.4, W, 'original')).toBeCloseTo(0.4); expect(mapTime(0.4, W, 'personalized')).toBeCloseTo(0.4) })
  it('keeps the same words aligned between replacements (constant shift)', () => {
    expect(mapTime(3, W, 'original')).toBeCloseTo(3.5) // 0.5 s later in the personalized audio
    expect(mapTime(3.5, W, 'personalized')).toBeCloseTo(3)
    expect(mapTime(8, W, 'original')).toBeCloseTo(9.5) // 0.5 + 1.0 later
    expect(mapTime(9.5, W, 'personalized')).toBeCloseTo(8)
  })
  it('scales across a replaced window so you stay in the same word', () => {
    expect(mapTime(1.5, W, 'original')).toBeCloseTo(1.75) // halfway through the old name -> halfway through the new one
    expect(mapTime(1.75, W, 'personalized')).toBeCloseTo(1.5)
    expect(mapTime(1, W, 'original')).toBeCloseTo(1)
    expect(mapTime(2.5, W, 'personalized')).toBeCloseTo(2)
  })
  it('round-trips outside the windows', () => {
    for (const t of [0.2, 3, 4.9, 8.2, 12]) expect(mapTime(mapTime(t, W, 'original'), W, 'personalized')).toBeCloseTo(t, 5)
  })
  it('is the identity with no windows', () => { expect(mapTime(3, [], 'original')).toBe(3) })
})

describe('segment helpers', () => {
  it('gives the personalized length', () => { expect(personalizedDuration(10, W)).toBeCloseTo(11.5); expect(personalizedDuration(10, [])).toBe(10) })
  it('gives before and after clips with context, never before zero', () => {
    const c = segmentClips(W[0], 0.35)
    expect(c.original[0]).toBeCloseTo(0.65); expect(c.original[1]).toBeCloseTo(2.35)
    expect(c.personalized[1]).toBeCloseTo(2.85)
    expect(segmentClips({ ...W[0], originalStart: 0.1, personalizedStart: 0.1 }, 0.35).original[0]).toBe(0)
  })
})
