import { describe, expect, it } from 'vitest'
import { bilingualLine, bilingualCues, captionTimingLabel, captionsToJson, editCueText, editCueTime } from '../captions/captionExport'
import type { CaptionSettings } from '../preview/captions'

const caps = (): CaptionSettings => ({
  enabled: true, language: 'es', style: {} as never,
  cues: [{ id: 'a', start: 0, end: 1.5, text: 'Hola Sarah' }, { id: 'b', start: 1.6, end: 3, text: 'Reserva hoy' }],
  variants: { es: { cues: [{ id: 'a', start: 0, end: 1.5, text: 'Hola Sarah' }, { id: 'b', start: 1.6, end: 3, text: 'Reserva hoy' }] }, original: { cues: [{ id: 'a', start: 0, end: 1.5, text: 'Hi Sarah' }, { id: 'b', start: 1.6, end: 3, text: 'Book today' }] } },
})

describe('caption export and edits', () => {
  it('json carries the timing source and never calls estimated verified', () => {
    const j = JSON.parse(captionsToJson(caps(), { source: 'estimated', verified: true }))
    expect(j.timing).toMatchObject({ source: 'estimated', verified: false })
    expect(j.cues).toHaveLength(2)
    expect(captionTimingLabel({ source: 'estimated', verified: false })).toMatch(/Not verified/)
    expect(captionTimingLabel({ source: 'forced', verified: true })).toMatch(/verified\.$/)
  })
  it('bilingual stacks both versions only when they line up', () => {
    expect(bilingualCues(caps(), 'original')![0]!.text).toBe('Hola Sarah\nHi Sarah')
    expect(bilingualCues(caps(), 'fr')).toBeNull()
  })
  it('gives the second line of a bilingual caption only when the other version lines up', () => {
    const c = { ...caps(), bilingual: 'original' }
    expect(bilingualLine(c, 0)).toEqual({ text: 'Hi Sarah', language: undefined })
    expect(bilingualLine({ ...c, bilingual: 'fr' }, 0)).toBeNull()
    expect(bilingualLine({ ...c, bilingual: undefined }, 0)).toBeNull()
    expect(bilingualLine({ ...c, bilingual: caps().language ?? 'es' }, 0)).toBeNull()
  })
  it('edits keep order and re-time words', () => {
    const c = caps()
    expect(editCueTime(c, 0, 0, 1.7)).toBeNull()
    expect(editCueTime(c, 1, 1.0, 3)).toBeNull()
    const t = editCueTime(c, 1, 1.7, 2.8)!
    expect(t.cues[1]).toMatchObject({ start: 1.7, end: 2.8 })
    const e = editCueText(c, 0, '  Buenas   tardes Sarah ')!
    expect(e.cues[0]!.text).toBe('Buenas tardes Sarah')
    expect(e.cues[0]!.words!.map((w) => w.text)).toEqual(['Buenas', 'tardes', 'Sarah'])
    expect(editCueText(c, 0, '   ')).toBeNull()
  })
})
