import { describe, it, expect } from 'vitest'
import { slatBands, slatBandCount } from '../designs/webExportCompat/BlindsTransitionExport'

describe('blinds flat bands (export only)', () => {
  it('uses between 2 and 16 bands', () => {
    expect(slatBandCount(10, 100, 800)).toBeGreaterThanOrEqual(2)
    expect(slatBandCount(88, 400, 100)).toBeLessThanOrEqual(16)
  })
  it('returns affine bands that tile the slat, each with a polygon clip', () => {
    const n = slatBandCount(60, 120, 800)
    const bands = slatBands(60, 1920, 120, 800, n)
    expect(bands.length).toBe(n)
    for (const b of bands) {
      expect(b.transform).toMatch(/^matrix\(/)
      expect(b.clipPath).toMatch(/^polygon\(/)
    }
  })
  it('at angle 0 the bands are an identity projection', () => {
    const bands = slatBands(0, 1000, 100, 800, 4)
    for (const b of bands) {
      const m = b.transform.match(/matrix\(([^)]+)\)/)![1].split(',').map(Number)
      expect(m[0]).toBeCloseTo(1, 3)
      expect(m[3]).toBeCloseTo(1, 3)
    }
  })
})
