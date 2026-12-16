import { describe, expect, it } from 'vitest'
import { luminance, readBrandStyle } from '../brandStyle'
import type { BeamBusinessProfile } from '../beamProfileContent'

const p = (brand: Record<string, unknown>) => ({ brand } as unknown as BeamBusinessProfile)

describe('readBrandStyle', () => {
  it('reads a dark page with a vivid warm colour and a serif', () => {
    const r = readBrandStyle(p({ background_color: '#101010', primary_color: '#d62828', heading_font: 'Playfair Display', body_font: 'Lora' }))!
    expect(r.summary).toBe('Warm and dark, with classic (serif) type')
    expect(r.points.map((x) => x.label)).toEqual(['Page', 'Colour', 'Type'])
    expect(r.points[0].because).toContain('#101010')
    expect(r.suggestions.join(' ')).toMatch(/Light text on a dark background/)
  })
  it('reads a light page with a cool, muted colour and a sans', () => {
    const r = readBrandStyle(p({ background_color: '#ffffff', primary_color: '#5b7fa3', heading_font: 'Inter' }))!
    expect(r.summary).toBe('Cool and light, with clean modern (sans-serif) type')
    expect(r.points[1].value).toBe('cool, muted')
  })
  it('says nothing when the site stated nothing to read', () => {
    expect(readBrandStyle(p({}))).toBeNull()
    expect(readBrandStyle(null)).toBeNull()
    expect(readBrandStyle({} as BeamBusinessProfile)).toBeNull()
  })
  it('ignores values that are not hex colours', () => {
    expect(readBrandStyle(p({ background_color: 'url(a.png)', primary_color: 'red' }))).toBeNull()
  })
  it('labels the wording as our reading', () => {
    const r = readBrandStyle(p({ tone_of_voice: 'warm', primary_color: '#808080' }))!
    expect(r.points.find((x) => x.label === 'Wording')!.because).toMatch(/our reading/)
    expect(luminance('#000')).toBeCloseTo(0, 3)
    expect(luminance('#fff')).toBeCloseTo(1, 3)
    expect(luminance('nope')).toBeNull()
  })
})
