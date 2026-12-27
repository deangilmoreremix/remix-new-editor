import { describe, expect, it } from 'vitest'
import { createTikTokStyleCaptions, parseSrt, serializeSrt } from '@remotion/captions'
import { normalizeCaptions } from '../../preview/captions'
import { cuesToSrtFile, parseSubtitleFile } from '../subtitleFiles'
import { plainCaptionsToOfficial, studioFromPlainCaptions, WORDS_PER_PAGE } from '../officialCaptions'

const settings = (cues: Array<{ id: string; start: number; end: number; text: string; words?: Array<{ text: string; start: number; end: number }> }>) => normalizeCaptions({ enabled: true, cues, style: {} })!

describe('CAPT-009: the official @remotion/captions package at the edges of the personalization caption engine', () => {
  it('our SRT reader and the official parseSrt agree on every cue time and text', () => {
    const srt = '1\n00:00:01,000 --> 00:00:03,500\nFast, friendly repairs\n\n2\n00:00:04,250 --> 00:00:06,000\nCall 555-0100 today\n'
    const ours = parseSubtitleFile(srt)
    const official = parseSrt({ input: srt }).captions
    expect(ours.map((c) => [Math.round(c.start * 1000), Math.round(c.end * 1000), c.text])).toEqual(official.map((c) => [c.startMs, c.endMs, c.text.trim()]))
  })
  it('an SRT we write is read back by the official parser, and the official serializer is read back by ours', () => {
    const cues = settings([{ id: 'a', start: 0.5, end: 2, text: 'Hello brave world' }, { id: 'b', start: 2.5, end: 4.1, text: 'Second line' }]).cues
    const back = parseSrt({ input: cuesToSrtFile(cues) }).captions
    expect(back.map((c) => [c.startMs, c.endMs, c.text])).toEqual([[500, 2000, 'Hello brave world'], [2500, 4100, 'Second line']])
    const written = serializeSrt({ lines: back.map((c) => [c]) })
    expect(parseSubtitleFile(written).map((c) => [Math.round(c.start * 1000), c.text])).toEqual([[500, 'Hello brave world'], [2500, 'Second line']])
  })
  it('lines become official captions: first word bare, later words spaced, a break after every line and every few words', () => {
    const caps = plainCaptionsToOfficial(settings([{ id: 'a', start: 0, end: 1, text: 'one two three' }, { id: 'b', start: 1, end: 2, text: 'four five six seven eight nine ten eleven twelve' }]))
    expect(caps.map((c) => c.text)).toEqual(['one', ' two', ' three', ' four', ' five', ' six', ' seven', ' eight', ' nine', ' ten', ' eleven', ' twelve'])
    expect(caps.filter((c) => c.pageBreakAfter).map((c) => c.text.trim())).toEqual(['three', 'eleven', 'twelve'])
    expect(WORDS_PER_PAGE).toBe(8)
  })
  it('the Studio pages are exactly the official pages for those captions, and no word is lost', () => {
    const s = settings([{ id: 'a', start: 0, end: 1.2, text: 'Hello brave new world', words: [{ text: 'Hello', start: 0, end: 0.3 }, { text: 'brave', start: 0.3, end: 0.6 }, { text: 'new', start: 0.6, end: 0.9 }, { text: 'world', start: 0.9, end: 1.2 }] }, { id: 'b', start: 3, end: 4, text: 'Another line here' }])
    const studio = studioFromPlainCaptions(s)!
    const official = createTikTokStyleCaptions({ captions: plainCaptionsToOfficial(s), combineTokensWithinMilliseconds: 900 }).pages
    expect(studio.pages.map((p) => [p.startMs, p.durationMs, p.tokens.map((t) => [t.text, t.fromMs, t.toMs])])).toEqual(official.map((p) => [p.startMs, p.durationMs, p.tokens.map((t) => [t.text, t.fromMs, t.toMs])]))
    expect(studio.pages).toHaveLength(2) // the 2 s gap breaks pages and so does the end of a line
    expect(studio.pages.flatMap((p) => p.tokens.map((t) => t.text.trim())).join(' ')).toBe('Hello brave new world Another line here')
    expect(studio.pages[0].tokens[1]).toMatchObject({ fromMs: 300, toMs: 600 }) // exact word times are kept
  })
  it('a very long line is cut into pages, never truncated; nothing to draw gives undefined', () => {
    const text = Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ')
    const studio = studioFromPlainCaptions(settings([{ id: 'a', start: 0, end: 12, text }]))!
    expect(studio.pages.length).toBeGreaterThanOrEqual(4)
    expect(studio.pages.flatMap((p) => p.tokens).length).toBe(30)
    expect(studioFromPlainCaptions(settings([]))).toBeUndefined()
  })
  it('right-to-left and mixed lines keep their words in logical order', () => {
    const studio = studioFromPlainCaptions(settings([{ id: 'a', start: 0, end: 2, text: 'שלום עולם abc (d)' }]))!
    expect(studio.pages.flatMap((p) => p.tokens.map((t) => t.text.trim()))).toEqual(['שלום', 'עולם', 'abc', '(d)'])
  })
})
