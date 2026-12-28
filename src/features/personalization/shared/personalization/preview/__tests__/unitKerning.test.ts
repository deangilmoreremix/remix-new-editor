import { describe, expect, it } from 'vitest'
import { analyzeRuns } from '../OutlineStrokeUnderlay'
import { forcedKerningMargins, readsLeftToRight, unitKerningMargins } from '../unitKerning'

// A fake shaper: 10 px a character, and the pair "av" is kerned by -3 px, the pair "ba" by -2 px.
const KERN: Record<string, number> = { av: -3, ba: -2 }
const measure = (t: string): number => {
  let w = 0
  for (let i = 0; i < t.length; i++) { w += 10; if (i > 0) w += KERN[t[i - 1] + t[i]] ?? 0 }
  return w
}
const units = (s: string) => [...s].map((c) => ({ text: c, space: c === ' ' }))

describe('unitKerningMargins', () => {
  it('gives every unit the kerning at its left edge so the row is as wide as the one-run text', () => {
    const u = units('save')
    const m = unitKerningMargins(u, measure)
    expect(m).toEqual([0, 0, -3, 0])
    const natural = u.reduce((n, x) => n + measure(x.text), 0)
    expect(natural + m.reduce((a, b) => a + b, 0)).toBe(measure('save'))
  })
  it('folds the pair across a space into the next unit and keeps spaces out of the result', () => {
    const k: Record<string, number> = { 'a ': -2, ' b': -1 }
    const m = unitKerningMargins(units('a b'), (t) => { let w = 0; for (let i = 0; i < t.length; i++) { w += 10; if (i > 0) w += k[t[i - 1] + t[i]] ?? 0 } return w })
    expect(m).toEqual([0, 0, -3])
  })
  it('is all zero where nothing can be measured', () => {
    expect(unitKerningMargins(units('av'), () => null)).toEqual([0, 0])
  })
})

describe('forcedKerningMargins', () => {
  it('left-to-right run: same as typed order', () => {
    const m = forcedKerningMargins(units('av'), () => 'L', measure)
    expect(m).toEqual([0, -3])
  })
  it('right-to-left run: the visual neighbour is kerned, so the pair is read backwards', () => {
    // typed "ab", drawn "ba": the pair "ba" (-2) sits between them, on the unit that is drawn second (the typed first one)
    const m = forcedKerningMargins(units('ab'), () => 'R', measure)
    expect(m).toEqual([-2, 0])
  })
  it('leaves units outside a forced run alone and does not join two runs of different direction', () => {
    const dirs: Array<'L' | 'R' | null> = ['L', 'L', null, 'R', 'R']
    const m = forcedKerningMargins(units('avxab'), (k) => dirs[k], measure)
    expect(m).toEqual([0, -3, 0, -2, 0])
  })
})

describe('readsLeftToRight', () => {
  it('Latin letters and digits do, Hebrew and right-to-left overrides do not', () => {
    expect(readsLeftToRight('4', null)).toBe(true)
    expect(readsLeftToRight('x', undefined)).toBe(true)
    expect(readsLeftToRight('ש', null)).toBe(false)
    expect(readsLeftToRight('x', 'R')).toBe(false)
    expect(readsLeftToRight('ש', 'L')).toBe(true)
    expect(readsLeftToRight('(', null)).toBe(false)
  })
})

describe('analyzeRuns: letter spacing in an Arabic script run', () => {
  const A = 'خدمات'
  const un = (text: string) => { const a = analyzeRuns(text, true); const out: string[] = []; let n = 0; for (const ch of text) { if (/\s|[\u202a-\u202e]/.test(ch)) continue; if (a.unspaced[n]) out.push(ch); n++ } return out.join('') }
  it('a bracket pair opened after Arabic text keeps the Arabic script when it closes, and so does what follows', () => {
    // browser, measured: in "A (b) (d) A" both pairs of brackets take no letter spacing, the letters b and d do
    expect(un(`${A} (b) (d) ${A}`)).toBe('()()')
  })
  it('brackets after a Latin letter stay spaced', () => {
    expect(un(`${A} b (d) ${A}`)).toBe('')
  })
})
