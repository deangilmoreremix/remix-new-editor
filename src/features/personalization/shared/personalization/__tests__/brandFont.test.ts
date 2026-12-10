import { describe, expect, it } from 'vitest'
import { BRAND_FONT_PREFIX, brandFontId, brandFontName, brandFontStack, effectiveLayerFont, normalizeBrandFonts } from '../templates/brandFont'
import { fontStackById } from '../preview/presets'
import { DESIGN_FONT_STACK, DESIGN_FONT_OVERRIDE_CSS } from '../templates/typography'
import { BUNDLED_FONTS } from '../fontRecommend'

describe('brand font ids', () => {
  it('only an embedded font can be a brand font', () => {
    expect(brandFontId('Oswald')).toBe('brand:Oswald')
    expect(brandFontId('oswald')).toBe('brand:Oswald')
    expect(brandFontId('Comic Sans MS')).toBeNull()
    expect(brandFontName('brand:Lato')).toBe('Lato')
    expect(brandFontName('brand:Not A Font')).toBeNull()
    expect(brandFontName('georgia')).toBeNull()
    expect(brandFontName(undefined)).toBeNull()
  })
  it('every recommendable font round-trips', () => {
    for (const name of BUNDLED_FONTS) expect(brandFontName(brandFontId(name))).toBe(name)
  })
  it('a saved or pasted value is cleaned down to embedded fonts', () => {
    expect(normalizeBrandFonts({ heading: 'brand:Oswald', body: 'Times New Roman' })).toEqual({ heading: 'brand:Oswald' })
    expect(normalizeBrandFonts({ heading: 'brand:Nope' })).toBeUndefined()
    expect(normalizeBrandFonts('x')).toBeUndefined()
    expect(normalizeBrandFonts(null)).toBeUndefined()
  })
})

describe('what a layer is drawn with', () => {
  const fonts = { heading: 'brand:Oswald', body: 'brand:Lato' }
  it('titles, offer and call to action use the heading font; the tagline uses the body font', () => {
    for (const kind of ['headline', 'businessName', 'offer', 'cta', 'design', 'endCard']) expect(effectiveLayerFont({ kind }, fonts)).toBe('brand:Oswald')
    expect(effectiveLayerFont({ kind: 'tagline' }, fonts)).toBe('brand:Lato')
    expect(effectiveLayerFont({ kind: 'logo' }, fonts)).toBeUndefined()
  })
  it('a layer that has its own font keeps it', () => {
    expect(effectiveLayerFont({ kind: 'headline', fontFamily: 'brand:Cinzel' }, fonts)).toBe('brand:Cinzel')
    expect(effectiveLayerFont({ kind: 'headline', fontFamily: 'personalization-sans' }, fonts)).toBe('personalization-sans')
  })
  it('without brand fonts nothing changes', () => {
    expect(effectiveLayerFont({ kind: 'headline' })).toBeUndefined()
  })
})

describe('the renderer stays deterministic', () => {
  it('a brand font resolves to its embedded face with the bundled face as the fallback', () => {
    const stack = fontStackById(`${BRAND_FONT_PREFIX}Oswald`)
    expect(stack).toContain('Capite Oswald')
    expect(stack.endsWith(DESIGN_FONT_STACK)).toBe(true)
    expect(brandFontStack('brand:Oswald', DESIGN_FONT_STACK)).toBe(stack)
  })
  it('every other id, including a brand id for a font that is not embedded, still resolves to the bundled face', () => {
    for (const id of [undefined, '', 'georgia', 'impact', 'monospace', 'Papyrus', 'brand:Papyrus', 'brand:']) expect(fontStackById(id)).toBe(DESIGN_FONT_STACK)
  })
  it('Remotion designs follow a per-design font variable and fall back to the bundled face', () => {
    expect(DESIGN_FONT_OVERRIDE_CSS).toContain('var(--design-font-stack')
    expect(DESIGN_FONT_OVERRIDE_CSS).toContain(DESIGN_FONT_STACK)
    expect(DESIGN_FONT_OVERRIDE_CSS).toContain('!important')
  })
})
