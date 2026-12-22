import { describe, expect, it } from 'vitest'
import { isNeutralLook, normalizeLook, NEUTRAL_LOOK } from '../effects'
import { lookStyleEffects, stylizeParams } from '../lookStyleEffects'

describe('Look stylize: saved setting', () => {
  it('loads a look saved before this setting existed unchanged', () => {
    expect(normalizeLook({ ...NEUTRAL_LOOK, exposure: 0.5 })).toEqual({ ...NEUTRAL_LOOK, exposure: 0.5 })
    expect(normalizeLook({ ...NEUTRAL_LOOK, exposure: 0.5 })?.stylize).toBeUndefined()
  })
  it('keeps a valid kind and clamps the strength', () => {
    expect(normalizeLook({ ...NEUTRAL_LOOK, stylize: { kind: 'scanlines', amount: 3 } })?.stylize).toEqual({ kind: 'scanlines', amount: 1 })
    expect(normalizeLook({ ...NEUTRAL_LOOK, stylize: { kind: 'pixelate', amount: 'x' } })?.stylize).toEqual({ kind: 'pixelate', amount: 0.5 })
  })
  it('drops an unknown kind and a zero strength, and a look with only that is neutral', () => {
    expect(normalizeLook({ ...NEUTRAL_LOOK, stylize: { kind: 'wobble', amount: 1 } })).toBeUndefined()
    expect(normalizeLook({ ...NEUTRAL_LOOK, stylize: { kind: 'pixelate', amount: 0 } })).toBeUndefined()
    expect(isNeutralLook({ ...NEUTRAL_LOOK, stylize: { kind: 'pixelate', amount: 0.2 } })).toBe(false)
  })
})

describe('Look stylize: official @remotion/effects descriptors', () => {
  it('returns nothing without a stylize, one effect with it', () => {
    expect(lookStyleEffects(undefined, 1920)).toBeUndefined()
    expect(lookStyleEffects({ ...NEUTRAL_LOOK }, 1920)).toBeUndefined()
    for (const kind of ['rgb-split', 'scanlines', 'pixelate'] as const) expect(lookStyleEffects({ ...NEUTRAL_LOOK, stylize: { kind, amount: 0.5 } }, 1920)).toHaveLength(1)
  })
  it('grows with the strength and scales with the frame width', () => {
    expect(stylizeParams({ kind: 'pixelate', amount: 1 }, 1920).blockSize).toBeGreaterThan(stylizeParams({ kind: 'pixelate', amount: 0.1 }, 1920).blockSize)
    expect(stylizeParams({ kind: 'rgb-split', amount: 0.5 }, 960).amount).toBeCloseTo(stylizeParams({ kind: 'rgb-split', amount: 0.5 }, 1920).amount / 2, 0)
    expect(stylizeParams({ kind: 'scanlines', amount: 1 }, 1920).amount).toBeGreaterThan(stylizeParams({ kind: 'scanlines', amount: 0 }, 1920).amount)
  })
})
