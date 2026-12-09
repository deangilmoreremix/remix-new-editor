import { describe, expect, it } from 'vitest'
import { hasWordTiming, suggestTranscriptCuts } from '../transcriptCuts'
import { keywordIdeas } from '../keywordIdeas'
import { checkTextFit } from '../textIntel'
import type { CaptionCue } from '../../preview/captions'

const w = (text: string, start: number, end: number) => ({ text, start, end })
const cue = (words: ReturnType<typeof w>[]): CaptionCue => ({ id: 'c', start: words[0]!.start, end: words.at(-1)!.end, text: words.map((x) => x.text).join(' '), words })

describe('transcript cut suggestions', () => {
  const cues = [cue([w('So', 0, 0.3), w('um', 0.4, 0.7), w('we', 0.8, 1.0), w('we', 1.05, 1.25), w('fix', 1.3, 1.6), w('Um,', 1.7, 2.0), w('roofs', 4.2, 4.6)])]
  it('finds filler words, a word said twice, and long gaps between words, from per-word timing', () => {
    const cuts = suggestTranscriptCuts(cues)
    expect(cuts.map((c) => [c.reason, c.text])).toEqual([['filler', 'um'], ['repeat', 'we (said twice)'], ['filler', 'Um,'], ['gap', '2.2 s pause']])
    expect(cuts[0]!.startMs).toBeLessThan(400); expect(cuts[0]!.endMs).toBeGreaterThan(700)   // padded a little either side
    const gap = cuts[3]!
    expect(gap.startMs).toBeGreaterThan(2000); expect(gap.endMs).toBeLessThan(4200)             // keeps a breath of silence at each end
  })

  it('suggests nothing when the captions have no word timing, instead of guessing from line times', () => {
    const untimed: CaptionCue[] = [{ id: 'a', start: 0, end: 4, text: 'um so we fix roofs' }]
    expect(hasWordTiming(untimed)).toBe(false)
    expect(suggestTranscriptCuts(untimed)).toEqual([])
    expect(hasWordTiming(cues)).toBe(true)
  })

  it('does not flag real words that merely look like fillers, or a repeated filler twice', () => {
    const c = [cue([w('Her', 0, 0.3), w('mother', 0.4, 0.8), w('hum', 0.9, 1.1), w('um', 1.2, 1.4), w('um', 1.45, 1.6)])]
    const reasons = suggestTranscriptCuts(c).map((x) => `${x.reason}:${x.text}`)
    expect(reasons).toEqual(['filler:um', 'filler:um'])
  })

  it('respects the gap settings', () => {
    expect(suggestTranscriptCuts(cues, { minGapMs: 3000 }).some((c) => c.reason === 'gap')).toBe(false)
  })
})

describe('ideas made only of the customer’s own words', () => {
  it('builds a tagline from their terms and suggests a fitting layout, saying why', () => {
    const i = keywordIdeas({ details: 'We sell handmade candles and soaps. Candles, soaps and gift boxes made in small batches.' })
    expect(i.keywords).toEqual(expect.arrayContaining(['candles', 'soaps']))
    expect(i.tagline).toMatch(/^[A-Z][a-z]+, [A-Z][a-z]+ & [A-Z][a-z]+$/)
    for (const word of i.tagline!.replace(' &', ',').split(', ')) expect('we sell handmade candles and soaps. candles, soaps and gift boxes made in small batches.').toContain(word.toLowerCase())
    expect(i.layouts[0]).toMatchObject({ layout: 'product-showcase' }); expect(i.layouts[0]!.because).toMatch(/you mention/)
  })

  it('suggests nothing when there is too little to go on, and never invents a word', () => {
    const i = keywordIdeas({ details: 'Joe' })
    expect(i.tagline).toBeNull(); expect(i.layouts).toEqual([])
  })

  it('also learns from the transcript', () => {
    const i = keywordIdeas({ details: 'Sunny Dental', transcript: 'Book an appointment for whitening. Whitening appointment takes an hour.' })
    expect(i.keywords).toEqual(expect.arrayContaining(['whitening', 'appointment']))
    expect(i.layouts.map((l) => l.layout)).toContain('service-promotion')
    expect(i.emphasize.length).toBeGreaterThan(0)
  })
})

describe('reading speed setting', () => {
  it('judges the same text more strictly at a quicker speed', () => {
    const t = 'Grand opening this Saturday with free coffee'
    const base = { boxWidthPx: 800, boxHeightPx: 200, fontPx: 40, seconds: 2.6 }
    expect(checkTextFit(t, { ...base, wordsPerSecond: 2.5 }).warnings.some((x) => /to read/.test(x))).toBe(true)
    expect(checkTextFit(t, { ...base, wordsPerSecond: 4 }).warnings.some((x) => /to read/.test(x))).toBe(false)
  })
})
