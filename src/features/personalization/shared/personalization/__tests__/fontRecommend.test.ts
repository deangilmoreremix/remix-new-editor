import { describe, expect, it } from 'vitest'
import { BUNDLED_FONTS, classifyFont, primaryFamily, recommendFont, recommendFonts } from '../fontRecommend'
import { embeddedFont } from '../captions/studioFonts'

describe('recommendFont', () => {
  it('reads the first real family from a CSS stack', () => {
    expect(primaryFamily(`'Playfair Display', Georgia, serif`)).toBe('Playfair Display')
    expect(primaryFamily('Arial, sans-serif')).toBe('Arial')
  })
  it('only ever recommends a font the editor really embeds', () => {
    for (const name of BUNDLED_FONTS) expect(embeddedFont(name)?.name).toBe(name)
    for (const stack of ['Garamond, serif', 'Gotham', 'Brush Script MT', 'Courier New', 'Unknown Display Font', 'Comic Sans MS']) {
      const rec = recommendFont(stack)
      expect(rec && embeddedFont(rec.nearest)).toBeTruthy()
    }
  })
  it('matches an embedded font exactly, ignoring case and quotes', () => {
    expect(recommendFont(`"playfair display", serif`)).toMatchObject({ nearest: 'Playfair Display', exact: true })
    expect(recommendFont('Oswald, Impact')).toMatchObject({ nearest: 'Oswald', exact: true })
  })
  it('picks the nearest embedded character for a font the editor does not include', () => {
    expect(recommendFont('Garamond, serif')).toMatchObject({ nearest: 'Playfair Display', exact: false })
    expect(recommendFont('Impact')?.nearest).toMatch(/Anton|Bebas Neue|Oswald/)
    expect(['Caveat', 'Permanent Marker', 'Patrick Hand']).toContain(recommendFont('Brush Script MT')?.nearest)
    expect(recommendFont('Courier New')?.nearest).toBe('JetBrains Mono')
    expect(recommendFont('Quicksand')?.traits).toContain('rounded')
    expect(['Poppins', 'Outfit', 'Rubik', 'Nunito', 'Fredoka', 'Figtree']).toContain(recommendFont('Quicksand')?.nearest)
    expect(recommendFont('Gotham')).toMatchObject({ exact: false })
  })
  it('classifies a font from its family and from words in its name', () => {
    expect(classifyFont('Cormorant Garamond')).toEqual(expect.arrayContaining(['serif', 'elegant']))
    expect(classifyFont('Acme Condensed Sans')).toContain('condensed')
    expect(classifyFont('Totally Unknown')).toEqual(['sans-serif'])
    expect(classifyFont('')).toEqual([])
  })
  it('says nothing when the site names no font and never invents one', () => {
    expect(recommendFont('')).toBeNull()
    expect(recommendFont(undefined)).toBeNull()
  })
  it('uses the heading and body roles the crawler read, else splits the list', () => {
    const roles = recommendFonts('Lato, Playfair Display', { heading: 'Playfair Display', body: 'Lato' })
    expect(roles.heading?.nearest).toBe('Playfair Display')
    expect(roles.body?.nearest).toBe('Lato')
    const split = recommendFonts('Playfair Display / Inter')
    expect(split.heading?.nearest).toBe('Playfair Display')
    expect(split.body?.nearest).toBe('Inter')
  })
})
