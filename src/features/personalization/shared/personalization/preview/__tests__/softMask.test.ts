import { describe, expect, it } from 'vitest'
import { SOFT_MASK_GRADIENT, SOFT_MASK_INNER, SOFT_MASK_OUTER, softMaskAlpha, softMaskStyle } from '../softMask'

describe('softMask', () => {
  it('is opaque in the middle, clear at the corners and in between at the edge midpoints', () => {
    expect(softMaskAlpha(0, 0)).toBe(1)
    expect(softMaskAlpha(1, 1)).toBe(0)
    expect(softMaskAlpha(-1, 1)).toBe(0)
    const edge = softMaskAlpha(1, 0)
    expect(edge).toBeGreaterThan(0.3)
    expect(edge).toBeLessThan(0.6)
  })
  it('matches the original radial-gradient stops (38% opaque, 98% clear of the farthest-corner radius)', () => {
    expect(SOFT_MASK_GRADIENT).toContain('#000 38%')
    expect(SOFT_MASK_GRADIENT).toContain('98%')
    // at r = inner the alpha is 1, at r = outer it is 0; the corner distance is sqrt(2) of the half-box.
    expect(softMaskAlpha(SOFT_MASK_INNER * Math.SQRT2, 0)).toBeCloseTo(1, 9)
    expect(softMaskAlpha(SOFT_MASK_OUTER * Math.SQRT2, 0)).toBeCloseTo(0, 9)
  })
  it('gives the exporter a raster URL mask (no-repeat, 100% 100%, 0% 0%) when a canvas exists, else the radial gradient', () => {
    const css = softMaskStyle()
    const image = String(css.maskImage)
    if (image.startsWith('url(')) {
      expect(image).toContain('data:image/png')
      expect(css).toMatchObject({ maskRepeat: 'no-repeat', maskSize: '100% 100%', maskPosition: '0% 0%' })
    } else {
      expect(image).toContain('radial-gradient')
    }
  })
})
