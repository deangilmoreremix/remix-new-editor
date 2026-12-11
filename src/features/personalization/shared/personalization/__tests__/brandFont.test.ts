import { describe, expect, it } from 'vitest'
import { BRAND_FONT_PREFIX, brandFontId, brandFontName, brandFontStack, brandRoleTypography, effectiveLayerFont, effectiveLayerTypography, normalizeBrandFonts } from '../templates/brandFont'
import { fontStackById } from '../preview/presets'
import { roleFontWeight } from '../preview/textStyle'
import { ROLE_DEFAULT_WEIGHTS } from '../templates/fontFaces'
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

describe('brand font weight and style', () => {
  it('keeps a valid weight and style next to its font and drops the rest', () => {
    expect(normalizeBrandFonts({ heading: 'brand:Inter', headingWeight: 700, headingStyle: 'italic', body: 'brand:Lato', bodyWeight: 400, bodyStyle: 'normal' }))
      .toEqual({ heading: 'brand:Inter', headingWeight: 700, headingStyle: 'italic', body: 'brand:Lato', bodyWeight: 400, bodyStyle: 'normal' })
    // Not a CSS weight or an unknown style: dropped.
    expect(normalizeBrandFonts({ heading: 'brand:Inter', headingWeight: 650, headingStyle: 'oblique' })).toEqual({ heading: 'brand:Inter' })
    // A valid weight above the cap is kept at the cap (a text box is sized from the 800 face), never silently lost.
    expect(normalizeBrandFonts({ heading: 'brand:Inter', headingWeight: 900, body: 'brand:Lato', bodyWeight: 900 }))
      .toEqual({ heading: 'brand:Inter', headingWeight: 800, body: 'brand:Lato', bodyWeight: 800 })
    expect(normalizeBrandFonts({ heading: 'brand:Inter', headingWeight: '700' })).toEqual({ heading: 'brand:Inter' })
    // A weight with no font to belong to is dropped with it.
    expect(normalizeBrandFonts({ headingWeight: 700, body: 'brand:Lato' })).toEqual({ body: 'brand:Lato' })
  })

  it('projects saved before weight and style existed draw exactly as before', () => {
    const fonts = { heading: 'brand:Oswald', body: 'brand:Lato' }
    expect(brandRoleTypography(fonts, 'heading', 800)).toEqual({})
    expect(effectiveLayerTypography({ kind: 'headline' }, fonts, 800)).toEqual({ fontFamily: 'brand:Oswald' })
    expect(effectiveLayerTypography({ kind: 'headline' }, undefined, 800)).toEqual({ fontFamily: undefined })
  })

  it('heading roles take the heading weight and style, the tagline takes the body ones', () => {
    const fonts = { heading: 'brand:Inter', headingWeight: 700, headingStyle: 'italic' as const, body: 'brand:Lato', bodyWeight: 400 }
    expect(effectiveLayerTypography({ kind: 'headline' }, fonts, 800)).toEqual({ fontFamily: 'brand:Inter', fontWeight: 700, fontStyle: 'italic' })
    expect(effectiveLayerTypography({ kind: 'cta' }, fonts, 800)).toMatchObject({ fontWeight: 700, fontStyle: 'italic' })
    expect(effectiveLayerTypography({ kind: 'tagline' }, fonts, 500)).toEqual({ fontFamily: 'brand:Lato', fontWeight: 400 })
  })

  it("a layer with its own font keeps it and gets no brand weight or style", () => {
    const fonts = { heading: 'brand:Inter', headingWeight: 700, headingStyle: 'italic' as const }
    expect(effectiveLayerTypography({ kind: 'headline', fontFamily: 'brand:Anton' }, fonts, 800)).toEqual({ fontFamily: 'brand:Anton' })
  })

  it('snaps to a face the font ships, so no weight or italic is faked', () => {
    // Oswald has no 800 and no italic; Anton has one weight; Lato italic has only 400 and 700.
    expect(brandRoleTypography({ heading: 'brand:Oswald', headingWeight: 800, headingStyle: 'italic' }, 'heading', 800)).toEqual({ fontWeight: 700 })
    expect(brandRoleTypography({ heading: 'brand:Anton', headingWeight: 700 }, 'heading', 800)).toEqual({ fontWeight: 400 })
    expect(brandRoleTypography({ heading: 'brand:Lato', headingStyle: 'italic' }, 'heading', 800)).toEqual({ fontWeight: 700, fontStyle: 'italic' })
  })

  it('an italic with no site weight still picks a real italic face for the role', () => {
    expect(brandRoleTypography({ body: 'brand:Poppins', bodyStyle: 'italic' }, 'body', 600)).toEqual({ fontWeight: 700, fontStyle: 'italic' })
  })

  it('a font that is not embedded adds nothing', () => {
    expect(brandRoleTypography({ heading: 'georgia', headingWeight: 700 }, 'heading', 800)).toEqual({})
  })
})

describe('the weights loaded ahead of a frame', () => {
  it('include the weight every text role is drawn at, so the two lists cannot drift', () => {
    for (const kind of ['headline', 'businessName', 'offer', 'tagline', 'cta'] as const) expect(ROLE_DEFAULT_WEIGHTS).toContain(roleFontWeight(kind))
    // the end card draws its name at 800 and its contact lines at 600
    expect(ROLE_DEFAULT_WEIGHTS).toEqual(expect.arrayContaining([600, 800]))
  })
})
