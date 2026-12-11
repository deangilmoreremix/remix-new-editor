import { describe, expect, it } from 'vitest'
import { parseAspect, planCrop } from '../imageFit'

describe('parseAspect', () => {
  it('reads ratios in the usual spellings', () => {
    expect(parseAspect('16:9')).toBeCloseTo(16 / 9)
    expect(parseAspect('9/16')).toBeCloseTo(9 / 16)
    expect(parseAspect('1.5')).toBe(1.5)
    expect(parseAspect(1)).toBe(1)
  })
  it('rejects anything unusable', () => {
    for (const v of ['', 'wide', '0:0', '5:0', -1, 0, Infinity, 99, null, undefined]) expect(parseAspect(v as never)).toBeNull()
  })
})

describe('planCrop', () => {
  it('crops a wide photo to a square, centred', () => {
    const p = planCrop(2000, 1000, 1)!
    expect(p.crop).toEqual({ x: 500, y: 0, width: 1000, height: 1000 })
    expect(p.changed).toBe(true)
  })
  it('crops a tall photo to a wide frame, centred', () => {
    const p = planCrop(1000, 2000, 2)!
    expect(p.crop).toEqual({ x: 0, y: 750, width: 1000, height: 500 })
  })
  it('keeps the crop inside the image when the focus is at an edge', () => {
    const left = planCrop(2000, 1000, 1, { focusX: 0 })!
    expect(left.crop.x).toBe(0)
    const right = planCrop(2000, 1000, 1, { focusX: 1 })!
    expect(right.crop.x + right.crop.width).toBe(2000)
    const wild = planCrop(2000, 1000, 1, { focusX: 9, focusY: -4 })!
    expect(wild.crop.x + wild.crop.width).toBeLessThanOrEqual(2000)
    expect(wild.crop.y).toBeGreaterThanOrEqual(0)
  })
  it('leaves a photo that already has the ratio and size alone', () => {
    const p = planCrop(1600, 900, 16 / 9)!
    expect(p.changed).toBe(false)
    expect(p.crop).toEqual({ x: 0, y: 0, width: 1600, height: 900 })
  })
  it('scales down to the largest side allowed and never up', () => {
    const p = planCrop(4000, 2000, 2, { maxSide: 1000 })!
    expect([p.outWidth, p.outHeight]).toEqual([1000, 500])
    expect(p.changed).toBe(true)
    const small = planCrop(400, 200, 2, { maxSide: 1000 })!
    expect([small.outWidth, small.outHeight]).toEqual([400, 200])
  })
  it('refuses a source or ratio that has no size', () => {
    expect(planCrop(0, 100, 1)).toBeNull()
    expect(planCrop(100, 100, 0)).toBeNull()
    expect(planCrop(100, 100, NaN)).toBeNull()
  })
})
