import { describe, expect, it } from 'vitest'
import { mergeWordRuns } from '../OutlineStrokeUnderlay'

describe('mergeWordRuns (word entrance stroke row, final52)', () => {
  it('writes a settled row as one tspan with the spaces inside', () => {
    expect(mergeWordRuns([{ text: '\u05E9\u05DC\u05D5\u05DD', opacity: 1 }, { text: 'abc,', opacity: 1 }, { text: '(d)', opacity: 1 }, { text: 'abc', opacity: 1 }]))
      .toEqual([{ text: '\u05E9\u05DC\u05D5\u05DD abc, (d) abc', opacity: 1, gapBefore: false }])
  })
  it('keeps words apart where the fade differs, the space outside', () => {
    const r = mergeWordRuns([{ text: 'a', opacity: 1 }, { text: 'b', opacity: 0.4 }, { text: 'c', opacity: 0.4 }, { text: 'd', opacity: 0 }])
    expect(r).toEqual([
      { text: 'a', opacity: 1, gapBefore: false },
      { text: 'b c', opacity: 0.4, gapBefore: true },
      { text: 'd', opacity: 0, gapBefore: true },
    ])
  })
  it('handles an empty row and does not mutate the input', () => {
    expect(mergeWordRuns([])).toEqual([])
    const ws = [{ text: 'a', opacity: 1 }, { text: 'b', opacity: 1 }]
    const before = JSON.stringify(ws)
    mergeWordRuns(ws)
    expect(JSON.stringify(ws)).toBe(before)
  })
})
