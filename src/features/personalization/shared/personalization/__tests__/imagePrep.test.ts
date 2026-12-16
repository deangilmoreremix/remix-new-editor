import { describe, expect, it } from 'vitest'
import { assertAlphaPreserved, getAlphaPreservingMimeType } from '../alphaVerification'
import { compressionSteps, dataUrlBytes, dataUrlMime, qualityTier, shapeOf } from '../imagePrep'

describe('photo preparation (the parts that need no browser)', () => {
  it('rates a photo for video by its smaller side', () => {
    expect(qualityTier(300, 2000)).toBe('low')
    expect(qualityTier(640, 360)).toBe('low')
    expect(qualityTier(1280, 720)).toBe('good')
    expect(qualityTier(1920, 1080)).toBe('high')
    expect(qualityTier(900, 900)).toBe('good')
    expect(qualityTier(500, 800)).toBe('ok')
    expect(qualityTier(0, 0)).toBe('low')
  })
  it('names the shape of a photo, treating almost-square as square', () => {
    expect(shapeOf(1600, 900)).toBe('landscape')
    expect(shapeOf(900, 1600)).toBe('portrait')
    expect(shapeOf(1000, 1030)).toBe('square')
  })
  it('reads a data URL’s format and file size without decoding it', () => {
    const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    expect(dataUrlMime(png1x1)).toBe('image/png')
    expect(dataUrlBytes(png1x1)).toBe(70)
    expect(dataUrlBytes('data:image/svg+xml,%3Csvg%3E%3C/svg%3E')).toBe(11)
    expect(dataUrlBytes('not a data url')).toBe(0)
  })
  it('plans compression from the best quality at full size down to smaller sizes, never above the cap', () => {
    const steps = compressionSteps(4000, 2048)
    expect(steps[0]).toEqual({ side: 2048, quality: 0.92 })
    expect(steps.every((s) => s.side <= 2048 && s.quality > 0 && s.quality <= 0.92)).toBe(true)
    const sides = steps.map((s) => s.side)
    expect([...sides].sort((a, b) => b - a)).toEqual(sides)
    expect(steps[steps.length - 1].side).toBeLessThan(steps[0].side)
    expect(compressionSteps(300, 2048)[0].side).toBe(300)
  })
  it('keeps see-through pixels only in a format that can hold them, and refuses an output that lost them', () => {
    expect(getAlphaPreservingMimeType('jpeg', true)).toBe('image/png')
    expect(getAlphaPreservingMimeType('webp', true)).toBe('image/webp')
    expect(getAlphaPreservingMimeType('jpeg', false)).toBe('image/jpeg')
    const kept = { formatSupportsAlpha: true, hasTransparentPixels: true, hasAlphaChannel: true, transparentPixelCount: 10, totalPixelCount: 100, transparentRatio: 0.1, transparencyMismatch: false }
    expect(() => assertAlphaPreserved(kept, true)).not.toThrow()
    expect(() => assertAlphaPreserved({ ...kept, hasAlphaChannel: false }, true)).toThrow(/Alpha channel/)
    expect(() => assertAlphaPreserved({ ...kept, transparentPixelCount: 0 }, true)).toThrow(/no transparent pixels/)
    expect(() => assertAlphaPreserved({ ...kept, formatSupportsAlpha: false }, true)).toThrow(/does not support alpha/)
  })
})
