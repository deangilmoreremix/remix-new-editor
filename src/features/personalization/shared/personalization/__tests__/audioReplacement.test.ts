import { describe, it, expect } from 'vitest'
import { renderReplacements, suggestSpeed, resampleLinear, type ReplacementEdit } from '../localAI/audio/audioReplacement'
import { EditHistory } from '../localAI/audio/editHistory'

const SR = 1000
const flat = (n: number, v: number) => new Float32Array(n).fill(v)
const edit = (over: Partial<ReplacementEdit>): ReplacementEdit => ({ id: 'e', start: 1, end: 2, samples: flat(1000, 0.5), sampleRate: SR, mode: 'fit', crossfadeMs: 0, ...over })

describe('renderReplacements', () => {
  const original = flat(5000, 0.1)

  it('fit: keeps length and leaves untouched audio byte-identical', () => {
    const r = renderReplacements(original, SR, [edit({})])
    expect(r.samples.length).toBe(5000)
    expect(Array.from(r.samples.subarray(0, 1000))).toEqual(Array.from(original.subarray(0, 1000)))
    expect(Array.from(r.samples.subarray(2000))).toEqual(Array.from(original.subarray(2000)))
    expect(r.samples[1500]).toBeCloseTo(0.5)
    expect(r.reports[0]).toMatchObject({ truncated: false, padded: false, deltaSec: 0 })
  })

  it('fit: pads a shorter replacement with silence and truncates a longer one', () => {
    const short = renderReplacements(original, SR, [edit({ samples: flat(400, 0.5) })])
    expect(short.reports[0].padded).toBe(true)
    expect(short.samples[1200]).toBeCloseTo(0.5)
    expect(short.samples[1600]).toBe(0)
    const long = renderReplacements(original, SR, [edit({ samples: flat(1500, 0.5) })])
    expect(long.reports[0].truncated).toBe(true)
    expect(long.samples.length).toBe(5000)
    expect(Math.abs(long.samples[1999])).toBeLessThan(0.05) // faded out, no click
  })

  it('ripple: inserts the whole replacement and reports the duration change', () => {
    const r = renderReplacements(original, SR, [edit({ mode: 'ripple', samples: flat(1500, 0.5) })])
    expect(r.samples.length).toBe(5500)
    expect(r.reports[0].deltaSec).toBeCloseTo(0.5)
    expect(r.samples[1000 + 1499]).toBeCloseTo(0.5)
    expect(r.samples[2500]).toBeCloseTo(0.1)
  })

  it('crossfades the seams with the slot edge instead of jumping', () => {
    const r = renderReplacements(original, SR, [edit({ crossfadeMs: 100 })])
    expect(r.samples[1000]).toBeGreaterThan(0.1)
    expect(r.samples[1000]).toBeLessThan(0.5)
    expect(r.samples[1099]).toBeGreaterThan(r.samples[1000])
    expect(r.samples.length).toBe(5000)
  })

  it('applies gain, offset and trim', () => {
    const g = renderReplacements(original, SR, [edit({ gain: 0.5 })])
    expect(g.samples[1500]).toBeCloseTo(0.25)
    const off = renderReplacements(original, SR, [edit({ samples: flat(500, 0.5), offsetMs: 200 })])
    expect(off.samples[1100]).toBe(0)
    expect(off.samples[1300]).toBeCloseTo(0.5)
    const trimmed = renderReplacements(original, SR, [edit({ mode: 'ripple', trimStartMs: 200, trimEndMs: 300 })])
    expect(trimmed.samples.length).toBe(5000 - 1000 + 500)
  })

  it('resamples a replacement at another rate to the track rate without changing its duration', () => {
    const r = renderReplacements(original, SR, [edit({ mode: 'ripple', samples: flat(2000, 0.5), sampleRate: 2000 })])
    expect(r.reports[0].replacementSec).toBeCloseTo(1)
    expect(resampleLinear(flat(100, 1), 100, 200).length).toBe(200)
  })

  it('rejects overlapping edits and applies several in time order', () => {
    expect(() => renderReplacements(original, SR, [edit({ id: 'a', start: 1, end: 2 }), edit({ id: 'b', start: 1.5, end: 3 })])).toThrow(/overlap/)
    const r = renderReplacements(original, SR, [edit({ id: 'b', start: 3, end: 4, samples: flat(1000, 0.9) }), edit({ id: 'a' })])
    expect(r.reports.map((x) => x.editId)).toEqual(['a', 'b'])
    expect(r.samples[3500]).toBeCloseTo(0.9)
  })
})

describe('suggestSpeed', () => {
  it('computes the speed that fits a slot and flags impossible fits', () => {
    expect(suggestSpeed(3, 2.5)).toEqual({ speed: 1.2, ok: true })
    expect(suggestSpeed(6, 2)).toEqual({ speed: 1.5, ok: false })
    expect(suggestSpeed(1, 3).ok).toBe(false)
  })
})

describe('EditHistory', () => {
  it('supports undo and redo, and clears redo on a new edit', () => {
    const h = new EditHistory<string[]>([])
    h.push(['a']); h.push(['a', 'b'])
    expect(h.undo()).toEqual(['a'])
    expect(h.canRedo).toBe(true)
    expect(h.redo()).toEqual(['a', 'b'])
    h.undo(); h.push(['a', 'c'])
    expect(h.canRedo).toBe(false)
    expect(h.value).toEqual(['a', 'c'])
    h.undo(); h.undo()
    expect(h.value).toEqual([])
    expect(h.canUndo).toBe(false)
  })
})
