import { describe, it, expect } from 'vitest'
import { wordsToTokens, toVariable, fromVariable, tokensToTemplate, replacementSegments, adjustBoundary, searchTokens } from '../localAI/transcriptVariables'

const words = [
  ['Hi', 0, 0.3], ['John,', 0.35, 0.8], ['I', 1.0, 1.1], ['created', 1.1, 1.5], ['this', 1.5, 1.7], ['video', 1.7, 2.1],
  ['specifically', 2.1, 2.8], ['for', 2.8, 3.0], ['ABC', 3.1, 3.5], ['Roofing.', 3.5, 4.1],
].map(([text, start, end]) => ({ text: text as string, start: start as number, end: end as number }))

describe('transcript -> spoken variables', () => {
  it('builds the brief’s example template from selected words', () => {
    let t = wordsToTokens(words)
    t = toVariable(t, 1, 1, 'first_name')
    t = toVariable(t, 8, 9, 'business_name')
    expect(tokensToTemplate(t)).toBe('Hi {{firstName}}, I created this video specifically for {{businessName}}.')
    expect(tokensToTemplate(wordsToTokens(words))).toBe('Hi John, I created this video specifically for ABC Roofing.')
  })

  it('keeps the original text and source time range of each variable', () => {
    const t = toVariable(toVariable(wordsToTokens(words), 1, 1, 'firstName'), 8, 9, 'businessName')
    const segs = replacementSegments(t, 0.04, 4.1)
    expect(segs).toHaveLength(2)
    expect(segs[0]).toMatchObject({ variable: 'firstName', originalText: 'John' })
    expect(segs[0].start).toBeCloseTo(0.35 - 0.025, 3) // padded, clamped to half the gap after "Hi" (0.05s)
    expect(segs[1]).toMatchObject({ variable: 'businessName', originalText: 'ABC Roofing' })
    expect(segs[1].start).toBeGreaterThanOrEqual(3.0)
    expect(segs[1].end).toBeCloseTo(4.1, 5) // bounded by the audio duration
    // the neighbouring words' bounds, i.e. the room a replacement may grow into
    expect(segs[0]).toMatchObject({ prevEnd: 0.3, nextStart: 1.0 })
    expect(segs[1]).toMatchObject({ prevEnd: 3.0, nextStart: 4.1 })
  })

  it('never pads into a neighbouring word', () => {
    const t = toVariable(wordsToTokens(words), 3, 3, 'serviceName') // "created" has no gaps either side
    const [s] = replacementSegments(t, 0.5)
    expect(s.start).toBeCloseTo(1.1, 5)
    expect(s.end).toBeCloseTo(1.5, 5)
  })

  it('rejects unknown variables, out-of-range selections and nested variables', () => {
    const t = wordsToTokens(words)
    expect(() => toVariable(t, 1, 1, 'not_a_variable')).toThrow(/known variable/)
    expect(() => toVariable(t, 0, 99, 'firstName')).toThrow(/outside/)
    const v = toVariable(t, 1, 1, 'firstName')
    expect(() => toVariable(v, 0, 2, 'lastName')).toThrow(/already a variable/)
  })

  it('accepts user-created custom variables and restores the words', () => {
    const t = toVariable(wordsToTokens(words), 8, 9, 'custom_roof_type')
    expect(tokensToTemplate(t)).toContain('{{custom_roof_type}}.')
    const back = fromVariable(t, 8)
    expect(tokensToTemplate(back)).toBe(tokensToTemplate(wordsToTokens(words)))
  })

  it('lets the person move a boundary freely (transcript times are approximate), but not across another variable', () => {
    let t = toVariable(wordsToTokens(words), 1, 1, 'firstName')
    t = adjustBoundary(t, 1, 'start', 0.1)
    expect((t[1] as { start: number; adjusted?: boolean }).start).toBeCloseTo(0.1, 5) // moved earlier than the previous word's stamp
    expect((t[1] as { adjusted?: boolean }).adjusted).toBe(true)
    t = adjustBoundary(t, 1, 'end', 0.12) // cannot collapse below a minimum length
    expect((t[1] as { end: number }).end).toBeCloseTo(0.15, 5)
    const two = toVariable(toVariable(wordsToTokens(words), 1, 1, 'firstName'), 8, 9, 'businessName')
    const stretched = adjustBoundary(two, 1, 'end', 99, 10) // may not run into the next variable
    expect((stretched[1] as { end: number }).end).toBeCloseTo(3.1, 5)
    const first = adjustBoundary(two, 1, 'start', -5)
    expect((first[1] as { start: number }).start).toBe(0)
  })

  it('uses an adjusted boundary exactly (no padding), and flags it manual for the audio builder', () => {
    const t = adjustBoundary(toVariable(wordsToTokens(words), 1, 1, 'firstName'), 1, 'start', 0.5)
    const [s] = replacementSegments(t, 0.04, 4.1)
    expect(s.start).toBeCloseTo(0.5, 5)
    expect(s.manual).toBe(true)
    const [auto] = replacementSegments(toVariable(wordsToTokens(words), 1, 1, 'firstName'), 0.04, 4.1)
    expect(auto.manual).toBeUndefined()
  })

  it('searches words', () => {
    const t = toVariable(wordsToTokens(words), 1, 1, 'firstName')
    expect(searchTokens(wordsToTokens(words), 'roofing')).toEqual([9])
    expect(searchTokens(t, 'john')).toEqual([1])
    expect(searchTokens(t, '')).toEqual([])
  })
})
