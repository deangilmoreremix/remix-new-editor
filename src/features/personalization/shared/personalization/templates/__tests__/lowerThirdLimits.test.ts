import { describe, it, expect } from 'vitest'
import { lowerThirdTextLimits } from '../designs/LowerThirdDesign'

describe('lowerThirdTextLimits', () => {
  it('keeps the original 28 / 40 limits in a landscape frame', () => {
    expect(lowerThirdTextLimits(1920, 1080)).toEqual({ name: 28, title: 40 })
  })
  it('shortens the name in portrait frames where the upstream text is wider than the frame', () => {
    const portrait = lowerThirdTextLimits(1080, 1920)
    expect(portrait.name).toBeLessThan(18)
    expect(portrait.title).toBeLessThan(40)
    expect(lowerThirdTextLimits(1080, 1350).name).toBeLessThan(28)
  })
  it('never goes below a readable minimum', () => {
    expect(lowerThirdTextLimits(100, 4000).name).toBeGreaterThanOrEqual(8)
  })
})
