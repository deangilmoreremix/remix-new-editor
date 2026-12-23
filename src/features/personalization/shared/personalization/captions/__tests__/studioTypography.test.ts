import { describe, expect, it } from 'vitest'
import { cleanStudioCaptions } from '../studioCaptions'
import { normalizeCaptions } from '../../preview/captions'

const pages = [{ startMs: 0, durationMs: 1000, tokens: [{ text: 'Hi', fromMs: 0, toMs: 400 }] }]
const style = (over: Record<string, unknown>) => cleanStudioCaptions({ pages, style: { fontFamily: 'Anton', fontSize: 6, ...over } })!.style

describe('Studio caption typography: saved style', () => {
  it('an old style (no typography fields) reads back with none of the new fields', () => {
    const s = style({})
    for (const k of ['letterSpacing', 'textCase', 'strokeWidth', 'shadow']) expect(k in s).toBe(false)
  })
  it('keeps valid values and clamps out-of-range ones', () => {
    expect(style({ letterSpacing: 0.12, textCase: 'title', strokeWidth: 0.1 })).toMatchObject({ letterSpacing: 0.12, textCase: 'title', strokeWidth: 0.1 })
    expect(style({ letterSpacing: 9 }).letterSpacing).toBe(0.5)
    expect(style({ letterSpacing: -9 }).letterSpacing).toBe(-0.1)
    expect(style({ strokeWidth: 5 }).strokeWidth).toBe(0.2)
    expect('letterSpacing' in style({ letterSpacing: 0 })).toBe(false)
  })
  it('drops malformed values', () => {
    const s = style({ textCase: 'shout', letterSpacing: 'wide', strokeWidth: 'thick', shadow: 'big' })
    for (const k of ['letterSpacing', 'textCase', 'strokeWidth', 'shadow']) expect(k in s).toBe(false)
  })
  it('shadow: false means none, an object is cleaned (bad colour falls back)', () => {
    expect(style({ shadow: false }).shadow).toBe(false)
    expect(style({ shadow: { color: '#ff00ff', blur: 0.3, distance: 0.1 } }).shadow).toEqual({ color: '#ff00ff', blur: 0.3, distance: 0.1 })
    expect(style({ shadow: { color: 'javascript:1', blur: 9, distance: -1 } }).shadow).toEqual({ color: '#000000', blur: 1.5, distance: 0 })
  })
  it('survives the project round trip (normalizeCaptions), the way a saved project is read', () => {
    const saved = JSON.parse(JSON.stringify(normalizeCaptions({ enabled: true, cues: [{ id: 'c', start: 0, end: 1, text: 'Hi' }], style: {}, studio: { pages, style: { fontFamily: 'Oswald', fontSize: 7, letterSpacing: 0.08, textCase: 'upper', strokeWidth: 0.09, shadow: { color: '#112233', blur: 0.2, distance: 0.05 } } } })))
    const again = normalizeCaptions(saved)!
    expect(again.studio!.style).toMatchObject({ fontFamily: 'Oswald', letterSpacing: 0.08, textCase: 'upper', strokeWidth: 0.09, shadow: { color: '#112233', blur: 0.2, distance: 0.05 } })
  })
})
