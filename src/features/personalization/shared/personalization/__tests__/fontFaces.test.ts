import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module
import { EMBEDDED_FONTS, FALLBACK_FONT } from '../../../../../lib/captionStudio/fonts/captionFonts.js'
import { EMBEDDED_FACES, MAX_BRAND_WEIGHT, canItalic, facesOf, isCssWeight, snapTypography } from '../templates/fontFaces'

type Face = { weight: string; style: string }

/** What a data file really ships, as the sorted list of weights per style (a variable range is expanded in steps of 100). */
const shipped = (faces: Face[], style: 'normal' | 'italic'): number[] => {
  const out = new Set<number>()
  for (const f of faces.filter((x) => x.style === style)) {
    const parts = String(f.weight).split(/\s+/).map(Number)
    if (parts.length === 2) for (let w = parts[0]; w <= parts[1]; w += 100) out.add(w)
    else out.add(parts[0])
  }
  return [...out].sort((a, b) => a - b)
}

const expand = (spans: readonly (number | readonly [number, number])[] | undefined): number[] => {
  const out = new Set<number>()
  for (const s of spans ?? []) {
    if (typeof s === 'number') out.add(s)
    else for (let w = s[0]; w <= s[1]; w += 100) out.add(w)
  }
  return [...out].sort((a, b) => a - b)
}

describe('EMBEDDED_FACES matches the embedded font data', () => {
  const all = [...EMBEDDED_FONTS, FALLBACK_FONT] as { name: string; load: () => Promise<{ faces: Face[] }> }[]

  it('lists every embedded font and nothing else', () => {
    expect(Object.keys(EMBEDDED_FACES).sort()).toEqual(all.map((f) => f.name).sort())
  })

  for (const font of all) {
    it(`${font.name}: weights and italics are what the file ships`, async () => {
      const { faces } = await font.load()
      const table = EMBEDDED_FACES[font.name]
      expect(expand(table.roman)).toEqual(shipped(faces, 'normal'))
      expect(expand(table.italic)).toEqual(shipped(faces, 'italic'))
    })
  }
})

describe('facesOf / canItalic', () => {
  it('finds a font in any letter case and ignores unknown names', () => {
    expect(facesOf('  inter ')).toBe(EMBEDDED_FACES.Inter)
    expect(facesOf('Comic Sans')).toBeUndefined()
    expect(facesOf(null)).toBeUndefined()
  })
  it('knows which fonts have an italic', () => {
    const italics = Object.keys(EMBEDDED_FACES).filter((n) => canItalic(n)).sort()
    expect(italics).toEqual(['IBM Plex Sans', 'Inter', 'JetBrains Mono', 'Lato', 'Montserrat', 'Open Sans', 'Playfair Display', 'Plus Jakarta Sans', 'Poppins', 'Roboto', 'Rubik'])
    expect(canItalic('Oswald')).toBe(false)
  })
})

describe('isCssWeight', () => {
  it('accepts 100..900 in steps of 100 only', () => {
    expect(isCssWeight(700)).toBe(true)
    expect(isCssWeight(650)).toBe(false)
    expect(isCssWeight(1000)).toBe(false)
    expect(isCssWeight('700')).toBe(false)
  })
})

describe('snapTypography', () => {
  it('keeps a weight the font ships', () => {
    expect(snapTypography('Inter', 700, 'normal')).toEqual({ weight: 700, style: 'normal', weightAdjusted: false, styleAdjusted: false })
  })
  it('uses the nearest shipped weight of a static font, lighter on a tie', () => {
    expect(snapTypography('Poppins', 800, 'normal')?.weight).toBe(700)
    expect(snapTypography('Poppins', 300, 'normal')?.weight).toBe(400)
    expect(snapTypography('Lato', 500, 'normal')?.weight).toBe(400)
    expect(snapTypography('Baloo 2', 600, 'normal')?.weight).toBe(500)
  })
  it('clamps to a variable range', () => {
    expect(snapTypography('Oswald', 800, 'normal')).toMatchObject({ weight: 700, weightAdjusted: true })
    expect(snapTypography('Oswald', 100, 'normal')?.weight).toBe(200)
  })
  it('draws a single-weight font at its one weight', () => {
    expect(snapTypography('Anton', 700, 'normal')).toMatchObject({ weight: 400, weightAdjusted: true })
    expect(snapTypography('Anton', null, null)?.weight).toBe(400)
  })
  it(`never goes above ${MAX_BRAND_WEIGHT}`, () => {
    expect(snapTypography('Inter', 900, 'normal')).toMatchObject({ weight: 800, weightAdjusted: true })
    expect(snapTypography('Cinzel', 900, 'normal')?.weight).toBe(800)
  })
  it('falls back to the heavy role weight when the site gives none', () => {
    expect(snapTypography('Inter', null, null)).toMatchObject({ weight: 800, weightAdjusted: false })
  })
  it('uses italic only when the font ships it, and takes the weight from the italic faces', () => {
    expect(snapTypography('Inter', 700, 'italic')).toMatchObject({ weight: 700, style: 'italic', styleAdjusted: false })
    expect(snapTypography('Lato', 900, 'italic')).toMatchObject({ weight: 700, style: 'italic' })
    expect(snapTypography('Oswald', 700, 'italic')).toMatchObject({ weight: 700, style: 'normal', styleAdjusted: true })
  })
  it('returns null for a font that is not embedded', () => {
    expect(snapTypography('Comic Sans', 700, 'normal')).toBeNull()
  })
})
