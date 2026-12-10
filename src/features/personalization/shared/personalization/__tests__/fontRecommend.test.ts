import { describe, expect, it } from 'vitest'
import { primaryFamily, recommendFont, recommendFonts } from '../fontRecommend'

describe('recommendFont', () => {
  it('reads the first real family from a CSS stack', () => {
    expect(primaryFamily(`'Playfair Display', Georgia, serif`)).toBe('Playfair Display')
    expect(primaryFamily('Arial, sans-serif')).toBe('Arial')
  })
  it('matches a bundled font exactly, ignoring case and quotes', () => {
    expect(recommendFont(`"playfair display", serif`)).toMatchObject({ nearest: 'Playfair Display', exact: true })
  })
  it('picks the nearest bundled style for a font the editor does not include', () => {
    expect(recommendFont('Garamond, serif')?.nearest).toBe('Lora')
    expect(recommendFont('Oswald, Impact')?.nearest).toBe('Anton')
    expect(recommendFont('Brush Script MT')?.nearest).toBe('Caveat')
    expect(recommendFont('Gotham')).toMatchObject({ nearest: 'Inter', exact: false })
  })
  it('says nothing when the site names no font and never invents one', () => {
    expect(recommendFont('')).toBeNull()
    expect(recommendFont(undefined)).toBeNull()
  })
  it('splits heading and body', () => {
    const r = recommendFonts('Playfair Display / Inter')
    expect(r.heading?.nearest).toBe('Playfair Display')
    expect(r.body?.nearest).toBe('Inter')
  })
})
