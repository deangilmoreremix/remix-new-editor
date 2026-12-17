import { describe, expect, it } from 'vitest'
import { clickToImagePoint, cutOutObject, forSegmentation, resizeAlpha, SEGMENT_MAX_SIDE, softenEdge } from '../objectCutout'
import { makePixels, type Pixels } from '../photoFixes'

const px = (p: Pixels, x: number, y: number): number[] => { const i = (y * p.width + x) * 4; return [p.data[i], p.data[i + 1], p.data[i + 2], p.data[i + 3]] }
const maskOf = (w: number, h: number, x0: number, y0: number, x1: number, y1: number): { alpha: Uint8Array; width: number; height: number } => {
  const alpha = new Uint8Array(w * h)
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * w + x] = 255
  return { alpha, width: w, height: h }
}

describe('clickToImagePoint', () => {
  it('maps a click on a shrunken picture back to the picture\'s own pixels, inside its edges', () => {
    expect(clickToImagePoint(120, 60, 240, 120, 1200, 600)).toEqual([600, 300])
    expect(clickToImagePoint(-5, 9999, 240, 120, 1200, 600)).toEqual([0, 599])
    expect(clickToImagePoint(240, 120, 240, 120, 1200, 600)).toEqual([1199, 599])
  })
})

describe('forSegmentation', () => {
  it('sends small pictures as they are and shrinks big ones to the model\'s size, reporting the factor', () => {
    const small = makePixels(200, 100)
    expect(forSegmentation(small)).toEqual({ image: small, scale: 1 })
    const big = makePixels(2048, 1024)
    const r = forSegmentation(big)
    expect(Math.max(r.image.width, r.image.height)).toBe(SEGMENT_MAX_SIDE)
    expect(r.scale).toBeCloseTo(0.5, 5)
    expect(r.image.width / r.image.height).toBeCloseTo(2, 1)
  })
})

describe('resizeAlpha', () => {
  it('scales a mask up so its edge lands in the right place in the bigger picture', () => {
    const m = maskOf(10, 10, 0, 0, 5, 10) // the left half
    const up = resizeAlpha(m.alpha, 10, 10, 40, 40)
    expect(up[20 * 40 + 5]).toBe(255)
    expect(up[20 * 40 + 35]).toBe(0)
    const edge = up[20 * 40 + 19]
    expect(edge).toBeGreaterThan(0) // a soft transition, not a hard stair
  })
  it('returns the same mask when the sizes already match', () => {
    const a = new Uint8Array(16)
    expect(resizeAlpha(a, 4, 4, 4, 4)).toBe(a)
  })
})

describe('softenEdge', () => {
  it('keeps the inside and the outside and blends only the border pixels', () => {
    const m = maskOf(9, 9, 3, 3, 6, 6)
    const s = softenEdge(m.alpha, 9, 9, 1)
    expect(s[4 * 9 + 4]).toBe(255)
    expect(s[0]).toBe(0)
    const border = s[3 * 9 + 3]
    expect(border).toBeGreaterThan(0)
    expect(border).toBeLessThan(255)
  })
})

describe('cutOutObject', () => {
  const photo = (): Pixels => {
    const p = makePixels(40, 30, [10, 120, 10, 255]) // a green field
    for (let y = 10; y < 20; y++) for (let x = 12; x < 28; x++) { const i = (y * 40 + x) * 4; p.data[i] = 200; p.data[i + 1] = 40; p.data[i + 2] = 40 }
    return p
  }

  it('makes everything outside the mask transparent, keeps the object\'s own colours, and crops to the object', () => {
    const r = cutOutObject(photo(), maskOf(40, 30, 12, 10, 28, 20), { padPx: 2, featherPasses: 0 })!
    expect(r).not.toBeNull()
    expect(r.box).toEqual([10, 8, 29, 21])
    expect(r.image.width).toBe(20)
    expect(r.image.height).toBe(14)
    const inside = px(r.image, 8, 6)
    expect(inside).toEqual([200, 40, 40, 255])
    const outside = px(r.image, 0, 0)
    expect(outside[3]).toBe(0)
    expect(r.coverage).toBeCloseTo(160 / 1200, 5)
  })

  it('uses a mask made at a smaller size (the model works on a shrunken copy)', () => {
    const small = maskOf(20, 15, 6, 5, 14, 10) // half the size of the 40x30 picture
    const r = cutOutObject(photo(), small, { padPx: 0, featherPasses: 0 })!
    expect(r.box[0]).toBeGreaterThanOrEqual(11)
    expect(r.box[0]).toBeLessThanOrEqual(13)
    expect(px(r.image, Math.floor(r.image.width / 2), Math.floor(r.image.height / 2))[3]).toBe(255)
  })

  it('returns null for an empty mask or a click that hit almost nothing, so no empty picture is added', () => {
    expect(cutOutObject(photo(), maskOf(40, 30, 0, 0, 0, 0))).toBeNull()
    expect(cutOutObject(photo(), maskOf(40, 30, 5, 5, 6, 6))).toBeNull() // 1 pixel of 1200
    expect(cutOutObject(photo(), { alpha: new Uint8Array(5), width: 40, height: 30 })).toBeNull() // malformed
  })

  it('keeps a picture\'s own transparency inside the object and never reveals what was already see-through', () => {
    const p = photo()
    for (let x = 12; x < 20; x++) { const i = (12 * 40 + x) * 4; p.data[i + 3] = 0 }
    const r = cutOutObject(p, maskOf(40, 30, 12, 10, 28, 20), { padPx: 0, featherPasses: 0 })!
    expect(px(r.image, 0, 2)[3]).toBe(0)
    expect(px(r.image, 12, 2)[3]).toBe(255)
  })

  it('does not modify its input', () => {
    const p = photo()
    const copy = new Uint8ClampedArray(p.data)
    cutOutObject(p, maskOf(40, 30, 12, 10, 28, 20))
    expect(Array.from(p.data)).toEqual(Array.from(copy))
  })
})
