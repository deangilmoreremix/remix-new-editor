import { describe, it, expect } from 'vitest'
import { isIdentityTransform, isTranslateOnly, snapDeltaY, snapEdge } from '../designs/webExportCompat/localSnap'
import { snapShift } from '../designs/webExportCompat/pixelAlign'
import { parseCssColor, premultipliedGradient } from '../designs/webExportCompat/compat'

describe('snapDeltaY (text top rounded in the local space, half up)', () => {
  it('moves .51 up to the next whole pixel (measured: CTA card of social-reel, 464.51 -> 465)', () => {
    expect(snapDeltaY(464.51)).toBeCloseTo(0.49, 6)
  })
  it('moves .49 down', () => {
    expect(snapDeltaY(100.49)).toBeCloseTo(-0.49, 6)
  })
  it('leaves whole pixels', () => {
    expect(snapDeltaY(33)).toBe(0)
  })
  it('puts float noise on the 1/64 grid first: 517.4999 is 517.5 and rounds up', () => {
    expect(517.4999 + snapDeltaY(517.4999)).toBe(518)
    expect(460.49999999 + snapDeltaY(460.49999999)).toBe(461)
  })
})

describe('snapEdge (origin rounded, far edge round(origin + size))', () => {
  it('gives the measured card box 181.27 + 134.73 -> 181 .. 316', () => {
    expect(snapEdge(181.27, 134.73)).toEqual({ origin: 181, size: 135 })
  })
  it('is not round(size)', () => {
    expect(snapEdge(0.6, 10.5)).toEqual({ origin: 1, size: 10 })
  })
})

describe('isIdentityTransform', () => {
  it('treats none, empty and a unit matrix as identity (they start no snapping space)', () => {
    expect(isIdentityTransform('none')).toBe(true)
    expect(isIdentityTransform('')).toBe(true)
    expect(isIdentityTransform('matrix(1, 0, 0, 1, 0, 0)')).toBe(true)
  })
  it('does not for a scale or a translate', () => {
    expect(isIdentityTransform('matrix(1.77632, 0, 0, 1.77632, 0, 0)')).toBe(false)
    expect(isIdentityTransform('matrix(1, 0, 0, 1, 0, 12)')).toBe(false)
    expect(isIdentityTransform('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)')).toBe(false)
  })
})

describe('snapShift (pixelAlign)', () => {
  it('is round(v) - v on the 1/64 grid', () => {
    expect(59.5 + snapShift(59.5)).toBe(60)
    expect(-3.64 + snapShift(-3.64)).toBe(-4)
    expect(12 + snapShift(12)).toBe(12)
  })
})

describe('parseCssColor', () => {
  it('reads hex in all lengths and rgb()/rgba()', () => {
    expect(parseCssColor('#fff')).toEqual([255, 255, 255, 1])
    expect(parseCssColor('#ffffff22')?.[3]).toBeCloseTo(34 / 255, 6)
    expect(parseCssColor('#22c55e')).toEqual([34, 197, 94, 1])
    expect(parseCssColor('rgba(34, 197, 94, 0.5)')).toEqual([34, 197, 94, 0.5])
    expect(parseCssColor('rgb(1 2 3)')).toEqual([1, 2, 3, 1])
  })
  it('returns null for what it cannot read', () => {
    expect(parseCssColor('red')).toBeNull()
    expect(parseCssColor('var(--x)')).toBeNull()
  })
})

describe('premultipliedGradient (CSS interpolates premultiplied, a canvas gradient does not)', () => {
  it('leaves opaque gradients and unparseable ones alone', () => {
    const opaque = 'linear-gradient(135deg, #22c55e, #ffffff)'
    expect(premultipliedGradient(opaque)).toBe(opaque)
    expect(premultipliedGradient('radial-gradient(red, blue)')).toBe('radial-gradient(red, blue)')
    expect(premultipliedGradient('linear-gradient(135deg, red, #ffffff22)')).toBe('linear-gradient(135deg, red, #ffffff22)')
  })
  it('expands a fade to a translucent white into stops whose colour stays the opaque end colour until the alpha is gone', () => {
    const out = premultipliedGradient('linear-gradient(135deg, #22c55e, #ffffff22)', 4)
    const stops = [...out.matchAll(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\) ([\d.]+)%/g)].map((m) => ({ c: [+m[1], +m[2], +m[3]], a: +m[4], at: +m[5] }))
    expect(stops).toHaveLength(5)
    expect(stops[0]).toMatchObject({ c: [34, 197, 94], a: 1, at: 0 })
    expect(stops[4].a).toBeCloseTo(34 / 255, 3)
    // straight interpolation (what a canvas does) would give red 34 + (255 - 34) / 2 = 144 at the midpoint; premultiplied keeps it close to the green
    const mid = stops[2]
    expect(mid.c[0]).toBeLessThan(80)
    expect(mid.a).toBeCloseTo((1 + 34 / 255) / 2, 3)
  })
})

describe('isTranslateOnly (a translation does not start a snapping space, slice final28)', () => {
  it('is true for none, the identity and any pure translation', () => {
    expect(isTranslateOnly('none')).toBe(true)
    expect(isTranslateOnly(undefined)).toBe(true)
    expect(isTranslateOnly('matrix(1, 0, 0, 1, 0, 0)')).toBe(true)
    expect(isTranslateOnly('matrix(1, 0, 0, 1, 0, 4.68492)')).toBe(true)
  })
  it('is false for a scale, a rotation or anything it cannot parse', () => {
    expect(isTranslateOnly('matrix(1.77632, 0, 0, 1.77632, 0, 0)')).toBe(false)
    expect(isTranslateOnly('matrix(0.99, 0, 0, 0.99, 0, 3)')).toBe(false)
    expect(isTranslateOnly('matrix(0.7, 0.7, -0.7, 0.7, 0, 0)')).toBe(false)
    expect(isTranslateOnly('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)')).toBe(false)
  })
})
