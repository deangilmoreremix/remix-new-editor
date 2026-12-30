import { describe, it, expect } from 'vitest'
import { blinkGradientLine } from '../designs/webExportCompat/richCardCanvas'

describe('blinkGradientLine (single precision, as Blink EndPointsFromAngle)', () => {
  it('uses the exact edge lines for the four right angles', () => {
    expect(blinkGradientLine(0, 20, 10)).toEqual({ x0: 0, y0: 10, x1: 0, y1: 0 })
    expect(blinkGradientLine(90, 20, 10)).toEqual({ x0: 0, y0: 0, x1: 20, y1: 0 })
    expect(blinkGradientLine(180, 20, 10)).toEqual({ x0: 0, y0: 0, x1: 0, y1: 10 })
    expect(blinkGradientLine(270, 20, 10)).toEqual({ x0: 20, y0: 0, x1: 0, y1: 0 })
  })
  it('runs corner to corner for 45 degrees on a square tile', () => {
    const l = blinkGradientLine(45, 24, 24)
    expect(l.x0).toBeCloseTo(0, 4)
    expect(l.y0).toBeCloseTo(24, 4)
    expect(l.x1).toBeCloseTo(24, 4)
    expect(l.y1).toBeCloseTo(0, 4)
  })
  it('is symmetric around the tile centre and handles negative angles', () => {
    const l = blinkGradientLine(-45, 30, 20)
    expect((l.x0 + l.x1) / 2).toBeCloseTo(15, 3)
    expect((l.y0 + l.y1) / 2).toBeCloseTo(10, 3)
    expect(blinkGradientLine(315, 30, 20).x0).toBeCloseTo(l.x0, 5)
  })
})
