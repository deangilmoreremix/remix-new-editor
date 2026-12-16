import { describe, expect, it } from 'vitest'
import { applyTranslation, retimeWords, switchCaptionLanguage, translatableUnits } from '../captionTranslate'
import { DEFAULT_CAPTION_STYLE, normalizeCaptions, type CaptionSettings } from '../../preview/captions'
import { cleanStudioCaptions } from '../studioCaptions'

const studio = () => cleanStudioCaptions({ pages: [
  { startMs: 500, durationMs: 1600, tokens: [{ text: 'call', fromMs: 500, toMs: 900 }, { text: ' us', fromMs: 900, toMs: 1300 }, { text: ' today', fromMs: 1300, toMs: 2100 }] },
  { startMs: 3000, durationMs: 2000, tokens: [{ text: 'we', fromMs: 3000, toMs: 3400 }, { text: ' are', fromMs: 3400, toMs: 3800 }, { text: ' open', fromMs: 3800, toMs: 5000 }] },
], style: {} })!
const base = (withStudio = true): CaptionSettings => ({ enabled: true, style: DEFAULT_CAPTION_STYLE, cues: [{ id: 'a', start: 0.5, end: 2.1, text: 'call us today' }, { id: 'b', start: 3, end: 5, text: 'we are open' }], ...(withStudio ? { studio: studio() } : {}) })

describe('translating captions without losing timing or the original', () => {
  it('lists the Studio pages (what is drawn) as the lines to translate, else the cues', () => {
    expect(translatableUnits(base())).toEqual([{ text: 'call us today', startMs: 500, endMs: 2100 }, { text: 'we are open', startMs: 3000, endMs: 5000 }])
    expect(translatableUnits(base(false))[1]).toEqual({ text: 'we are open', startMs: 3000, endMs: 5000 })
  })

  it('re-times the new words inside the SAME window, in proportion to length, with nothing dropped', () => {
    const t = retimeWords('llámanos hoy mismo', 500, 2100)
    expect(t.map((x) => x.text.trim()).join(' ')).toBe('llámanos hoy mismo')
    expect(t[0]!.fromMs).toBe(500)
    expect(t.at(-1)!.toMs).toBe(2100)
    expect(t.every((x, i) => i === 0 || x.fromMs === t[i - 1]!.toMs)).toBe(true)
    expect(t[0]!.toMs - t[0]!.fromMs).toBeGreaterThan(t[1]!.toMs - t[1]!.fromMs) // the long word gets longer
    expect(retimeWords('   ', 0, 100)).toEqual([])
  })

  it('packs a very long translation into the page limit instead of cutting words', () => {
    const long = Array.from({ length: 40 }, (_, i) => `w${i}`).join(' ')
    const t = retimeWords(long, 0, 4000)
    expect(t.length).toBeLessThanOrEqual(24)
    expect(t.map((x) => x.text).join('').replace(/\s+/g, ' ').trim()).toBe(long)
  })

  it('keeps every line’s start and end, and keeps the original to switch back to', () => {
    const t = applyTranslation(base(), ['llámanos hoy', 'estamos abiertos'], 'es')
    expect(t.language).toBe('es')
    expect(t.cues.map((c) => [c.start, c.end, c.text])).toEqual([[0.5, 2.1, 'llámanos hoy'], [3, 5, 'estamos abiertos']])
    expect(t.studio!.pages.map((p) => [p.startMs, p.durationMs])).toEqual([[500, 1600], [3000, 2000]])
    expect(t.studio!.pages[1]!.tokens.map((k) => k.text).join('')).toBe('estamos abiertos')
    expect(t.variants!.original!.cues[0]!.text).toBe('call us today')
    expect(t.variants!.es!.cues[0]!.text).toBe('llámanos hoy')
    expect(t.variants!.original!.studio!.pages[0]!.tokens).toHaveLength(3)
  })

  it('never leaves a blank caption: an empty translation keeps the original words', () => {
    const t = applyTranslation(base(), ['', '  '], 'fr')
    expect(t.cues.map((c) => c.text)).toEqual(['call us today', 'we are open'])
  })

  it('switches between versions without losing either; back to the original removes the language', () => {
    const es = applyTranslation(base(), ['llámanos hoy', 'estamos abiertos'], 'es')
    const fr = applyTranslation(es, ['appelez-nous', 'nous sommes ouverts'], 'fr')
    expect(Object.keys(fr.variants!).sort()).toEqual(['es', 'fr', 'original'])
    const orig = switchCaptionLanguage(fr, 'original')
    expect(orig.language).toBeUndefined()
    expect(orig.cues[0]!.text).toBe('call us today')
    expect(orig.studio!.pages[0]!.tokens[0]!.text).toBe('call')
    const backEs = switchCaptionLanguage(orig, 'es')
    expect(backEs.language).toBe('es')
    expect(backEs.cues[0]!.text).toBe('llámanos hoy')
    expect(switchCaptionLanguage(backEs, 'zz')).toBe(backEs)
  })

  it('works for captions without Studio pages and survives saving and reopening the project', () => {
    const t = applyTranslation(base(false), ['hola', 'adiós'], 'es')
    expect(t.studio).toBeUndefined()
    expect(t.cues[0]!.words!.map((w) => w.text)).toEqual(['hola'])
    const round = normalizeCaptions(JSON.parse(JSON.stringify(applyTranslation(base(), ['llámanos hoy', 'estamos abiertos'], 'es'))))!
    expect(round.language).toBe('es')
    expect(Object.keys(round.variants!).sort()).toEqual(['es', 'original'])
    expect(round.variants!.original!.studio!.pages).toHaveLength(2)
  })

  it('drops variants with unusable keys when restoring', () => {
    const r = normalizeCaptions({ enabled: true, cues: [], style: {}, variants: { '../x': { cues: [] }, es: { cues: [{ start: 0, end: 1, text: 'hola' }] }, original: 5 } })!
    expect(Object.keys(r.variants ?? {})).toEqual(['es'])
  })
})
