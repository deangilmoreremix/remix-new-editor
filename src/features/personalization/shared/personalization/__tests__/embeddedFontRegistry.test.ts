import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { EMBEDDED_FONTS, embeddedFont } from '../../../../../lib/captionStudio/fonts/captionFonts.js'
import { BUNDLED_FONTS, EMBEDDED_FONT_TRAITS, recommendFont } from '../fontRecommend'

const DATA = join(__dirname, '..', '..', '..', '..', '..', 'lib', 'captionStudio', 'fonts', 'data')

describe('approved embedded font registry', () => {
  it('every embedded font has a character entry, and every character entry is an embedded font', () => {
    const embedded = [...EMBEDDED_FONTS.map((f: { name: string }) => f.name)].sort()
    expect([...BUNDLED_FONTS].sort()).toEqual(embedded)
    for (const name of embedded) expect(EMBEDDED_FONT_TRAITS[name]?.length, name).toBeGreaterThan(0)
  })

  it('has the 17 added Fontsource families, each resolvable by name in any letter case', () => {
    for (const name of ['Lora', 'Manrope', 'Figtree', 'Fraunces', 'Lexend', 'Nunito', 'Onest', 'DM Sans', 'Newsreader', 'Work Sans', 'Caveat', 'Fredoka', 'Baloo 2', 'Be Vietnam Pro', 'Cormorant Garamond', 'DM Serif Display', 'Patrick Hand']) {
      expect(embeddedFont(name)?.name, name).toBe(name)
      expect(embeddedFont(name.toUpperCase())?.name, name).toBe(name)
    }
  })

  it('every font is data inside the repo (a woff2 in a data URI), licensed OFL-1.1 or Apache-2.0, so a render makes no font request', () => {
    const files = readdirSync(DATA).filter((f) => f.endsWith('.js'))
    expect(files.length).toBeGreaterThanOrEqual(39)
    for (const file of files) {
      const src = readFileSync(join(DATA, file), 'utf8')
      expect(src.split('\n')[0], file).toMatch(/(OFL-1\.1|Apache-2\.0)/)
      const faces = [...src.matchAll(/data: '([A-Za-z0-9+/=]+)'/g)]
      expect(faces.length, file).toBeGreaterThan(0)
      // "wOF2" in base64: the file really is a woff2 font.
      for (const m of faces) expect(m[1].startsWith('d09GMg'), file).toBe(true)
      expect(src, file).not.toMatch(/https?:\/\//)
    }
  })

  it('a site font that is now embedded is an exact match, not an approximation', () => {
    for (const name of ['Lora', 'Manrope', 'DM Sans', 'Fraunces', 'Caveat']) {
      const r = recommendFont(name)
      expect(r?.nearest, name).toBe(name)
      expect(r?.exact, name).toBe(true)
    }
  })

  it('a font that is not embedded falls back to the nearest embedded character and says so', () => {
    const r = recommendFont('Gotham')
    expect(r?.exact).toBe(false)
    expect(BUNDLED_FONTS).toContain(r?.nearest)
    expect(r?.because).toBeTruthy()
  })

  it('a serif site font now lands on a serif embedded font', () => {
    expect(EMBEDDED_FONT_TRAITS[recommendFont('Georgia')!.nearest]).toContain('serif')
    expect(EMBEDDED_FONT_TRAITS[recommendFont('Garamond')!.nearest]).toContain('serif')
  })
})
