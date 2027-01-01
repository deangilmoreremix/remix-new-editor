import { describe, expect, it } from 'vitest'
import { asciiFileStem, safeFileStem, shortNameHash, transliterateLatin, underscoreFileStem, uniqueStems } from '../downloadFileName'

describe('asciiFileStem', () => {
  it('ASCII names are exactly what safeFileStem gave before', () => {
    for (const s of ['Acme', 'Smith & Sons: Plumbing/Heating?', 'Joe\'s Pizza #1', '///', '  spaced   out  ', 'x'.repeat(200), 'under_score-dash']) {
      expect(asciiFileStem(s)).toBe(safeFileStem(s))
    }
  })
  it('accents and special Latin letters fold, with no hash', () => {
    expect(transliterateLatin('Café Münchën')).toBe('Cafe Munchen')
    expect(asciiFileStem('Café Münchën')).toBe('Cafe-Munchen')
    expect(asciiFileStem('Ångström Øl Łódź ß')).toBe('Angstrom-Ol-Lodz-ss')
    expect(asciiFileStem('ＡＢＣ　ｄｅｆ')).toBe('ABC-def') // full-width letters are ASCII after NFKC
  })
  it('a script with no Latin form gets a stable 6 character hash and is ASCII', () => {
    for (const s of ['مطعم الأصالة', '北京烤鸭店', 'Кофейня', 'Σούπερ μάρκετ', 'ร้านอาหาร']) {
      const out = asciiFileStem(s)
      expect(out).toMatch(/^[\x20-\x7e]+$/)
      expect(out).toMatch(/^video-[0-9a-z]{6}$/)
      expect(asciiFileStem(s)).toBe(out)
    }
    expect(asciiFileStem('Café 北京')).toMatch(/^Cafe-[0-9a-z]{6}$/)
    expect(asciiFileStem('北京 Roast')).toMatch(/^Roast-[0-9a-z]{6}$/)
  })
  it('different names do not share a name; the same name in a different Unicode form does', () => {
    const names = ['北京烤鸭店', '北京烤鸭', '上海烤鸭店', 'مطعم', 'مطبخ']
    expect(new Set(names.map((n) => asciiFileStem(n))).size).toBe(names.length)
    expect(asciiFileStem('é北京')).toBe(asciiFileStem('e\u0301北京'))
  })
  it('the hash survives a length limit', () => {
    const out = asciiFileStem(`${'a'.repeat(120)} 北京`, { max: 30 })
    expect(out.length).toBeLessThanOrEqual(30)
    expect(out).toMatch(/-[0-9a-z]{6}$/)
  })
  it('an underscore separator and a fallback word', () => {
    expect(asciiFileStem('Café Münchën', { sep: '_' })).toBe('Cafe_Munchen')
    expect(asciiFileStem('北京', { sep: '_', fallback: 'file' })).toMatch(/^file_[0-9a-z]{6}$/)
  })
  it('shortNameHash is 6 base-36 characters', () => {
    expect(shortNameHash('北京')).toMatch(/^[0-9a-z]{6}$/)
  })
})

describe('underscoreFileStem (batch speech / talking photo)', () => {
  it('ASCII labels keep the earlier rule', () => {
    expect(underscoreFileStem('Smith & Sons')).toBe('Smith_Sons')
    expect(underscoreFileStem('a-b_c d')).toBe('a-b_c_d')
    expect(underscoreFileStem('')).toBe('')
  })
  it('other labels become ASCII', () => {
    expect(underscoreFileStem('Café Bar')).toBe('Cafe_Bar')
    expect(underscoreFileStem('北京烤鸭店')).toMatch(/^file_[0-9a-z]{6}$/)
  })
})

describe('uniqueStems', () => {
  it('numbers repeats case-insensitively and never reuses a name from the list', () => {
    expect(uniqueStems(['Acme', 'ACME', 'Zed'])).toEqual(['Acme', 'ACME-2', 'Zed'])
    expect(uniqueStems(['a', 'a', 'a-2'])).toEqual(['a', 'a-3', 'a-2'])
    expect(uniqueStems(['x', 'x'], '_')).toEqual(['x', 'x_2'])
  })
})
