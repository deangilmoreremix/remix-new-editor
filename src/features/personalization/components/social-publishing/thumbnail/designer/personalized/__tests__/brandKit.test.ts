import { describe, expect, it } from 'vitest'
import { contrastRatio } from '../../model'
import { ensureContrast, isHex, mixHex, paletteFromPixels, readableInk } from '../brandKit'

/** RGBA pixels: `parts` is [colour, how many pixels]. */
const pixels = (parts: Array<[[number, number, number, number], number]>): number[] => parts.flatMap(([c, n]) => Array.from({ length: n }, () => c).flat())
const BLUE: [number, number, number, number] = [20, 90, 200, 255]
const ORANGE: [number, number, number, number] = [240, 140, 20, 255]
const GREEN: [number, number, number, number] = [30, 170, 90, 255]
const WHITE: [number, number, number, number] = [255, 255, 255, 255]
const CLEAR: [number, number, number, number] = [0, 0, 0, 0]

describe('paletteFromPixels', () => {
  it('reads the main, second and accent colour of a three-colour logo, ignoring white and transparent pixels', () => {
    const p = paletteFromPixels(pixels([[BLUE, 500], [ORANGE, 300], [GREEN, 200], [WHITE, 4000], [CLEAR, 4000]]))!
    expect(p.primary).toMatch(/^#1[0-9a-f]5[0-9a-f]c[0-9a-f]$/i) // the blue
    expect(p.secondary.toLowerCase()).toBe('#f08c14')
    expect(p.accent.toLowerCase()).toBe('#1eaa5a')
    expect(p.derived).toEqual({ secondary: false, accent: false })
  })
  it('makes the missing colours from the main one and says so, when the logo has only one colour', () => {
    const p = paletteFromPixels(pixels([[BLUE, 600], [WHITE, 3000]]))!
    expect(isHex(p.secondary) && isHex(p.accent)).toBe(true)
    expect(p.derived).toEqual({ secondary: true, accent: true })
    expect(p.secondary).not.toBe(p.primary)
  })
  it('does not treat a few stray pixels as a brand colour', () => {
    const p = paletteFromPixels(pixels([[BLUE, 2000], [ORANGE, 20]]))!
    expect(p.derived.secondary).toBe(true)
  })
  it('returns null for a picture with no usable colour', () => {
    expect(paletteFromPixels(pixels([[WHITE, 100], [CLEAR, 100]]))).toBeNull()
    expect(paletteFromPixels([])).toBeNull()
  })
})

describe('readable text', () => {
  it('picks dark text on light colours and white text on dark ones', () => {
    expect(readableInk('#ffffff')).toBe('#0f172a'); expect(readableInk('#fde68a')).toBe('#0f172a')
    expect(readableInk('#0b1d3a')).toBe('#ffffff'); expect(readableInk('#7c3aed')).toBe('#ffffff')
    expect(readableInk('not a colour')).toBe('#ffffff')
  })
  it('always chooses the better of the two for mid colours', () => {
    for (const c of ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#64748b', '#a855f7']) {
      const ink = readableInk(c)
      const other = ink === '#ffffff' ? '#0f172a' : '#ffffff'
      expect(contrastRatio(ink, c)!).toBeGreaterThanOrEqual(contrastRatio(other, c)!)
    }
  })
  it('moves a colour until it can be read against the background', () => {
    const out = ensureContrast('#7c8fb0', '#ffffff', 4.5)
    expect(contrastRatio(out, '#ffffff')!).toBeGreaterThanOrEqual(4.5)
    expect(ensureContrast('#000000', '#ffffff', 4.5)).toBe('#000000')
    expect(ensureContrast('#7c8fb0', 'bad', 4.5)).toBe('#7c8fb0')
  })
})

describe('mixHex', () => {
  it('blends two colours and survives bad input', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mixHex('#000000', 'x', 0.5)).toBe('#000000'); expect(mixHex('x', 'y', 0.5)).toBe('')
  })
})
