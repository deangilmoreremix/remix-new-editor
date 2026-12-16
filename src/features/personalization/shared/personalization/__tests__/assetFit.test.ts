import { describe, expect, it } from 'vitest'
import { aspectOf, assessFit, slotNeed } from '../assetFit'

describe('does a photo suit the place it would fill', () => {
  const frame = slotNeed('frame', 16 / 9)
  it('likes a photo with the frame’s own shape and enough pixels, and says nothing about it', () => {
    const f = assessFit({ width: 1920, height: 1080 }, frame)
    expect(f.shape).toBe('match')
    expect(f.size).toBe('ok')
    expect(f.keeps).toBeCloseTo(1, 2)
    expect(f.note).toBeNull()
    expect(f.score).toBeGreaterThan(0)
  })
  it('says how much of a photo a tall frame would cut away from a wide one', () => {
    const f = assessFit({ width: 1600, height: 900 }, slotNeed('frame', 9 / 16))
    expect(f.shape).toBe('poor')
    expect(f.keeps).toBeCloseTo(0.316, 2)
    expect(f.note).toMatch(/only 32% of it would show/)
    expect(f.score).toBeLessThan(0)
  })
  it('accepts a photo that needs a modest crop and says what is kept', () => {
    const f = assessFit({ width: 1600, height: 1200 }, frame)
    expect(f.shape).toBe('crop')
    expect(f.note).toMatch(/keeps 75% of the photo/)
  })
  it('rates the resolution against the place: a small photo is soft or too small for a full frame, but fine for a logo', () => {
    expect(assessFit({ width: 600, height: 338 }, frame).size).toBe('low')
    expect(assessFit({ width: 960, height: 540 }, frame).size).toBe('soft')
    expect(assessFit({ width: 600, height: 338 }, frame).note).toMatch(/Too small for this place \(338px on the short side, 720px wanted\)/)
    expect(assessFit({ width: 320, height: 240 }, slotNeed('logo')).size).toBe('ok')
  })
  it('puts a photo of the right shape ahead of one that must be cut, and a big one ahead of a small one', () => {
    const score = (w: number, h: number) => assessFit({ width: w, height: h }, frame).score
    expect(score(1920, 1080)).toBeGreaterThan(score(1200, 1200))
    expect(score(1920, 1080)).toBeGreaterThan(score(640, 360))
  })
  it('scores nothing when the size is not known, so a missing size neither hides nor promotes a photo', () => {
    const f = assessFit({}, frame)
    expect(f).toMatchObject({ shape: 'unknown', size: 'unknown', score: 0, note: null })
    expect(assessFit({ width: 0, height: 0 }, slotNeed('logo'))).toMatchObject({ shape: 'any', score: 0 })
  })
  it('does not care about shape for a logo or a brand graphic', () => {
    expect(assessFit({ width: 1200, height: 200 }, slotNeed('logo')).shape).toBe('any')
    expect(assessFit({ width: 200, height: 1200 }, slotNeed('graphic')).keeps).toBeNull()
  })
  it('reads the video shape from its ratio and falls back to 16:9', () => {
    expect(aspectOf('9:16')).toBeCloseTo(0.5625, 4)
    expect(aspectOf('1:1')).toBe(1)
    expect(aspectOf('4:5')).toBeCloseTo(0.8, 4)
    expect(aspectOf(undefined)).toBeCloseTo(16 / 9, 4)
    expect(aspectOf('wide')).toBeCloseTo(16 / 9, 4)
  })
})
