import { describe, expect, it } from 'vitest'
import { captionsToTranscript } from '../captionsToTranscript'
import type { CaptionSettings } from '../../shared/personalization/preview/captions'

const settings = (over: Partial<CaptionSettings> = {}): CaptionSettings => ({
  enabled: true,
  cues: [
    { id: 'b', start: 4.2, end: 6, text: '  Pricing   is simple ' },
    { id: 'a', start: 0, end: 3.5, text: 'Welcome to the demo' },
  ],
  style: {} as CaptionSettings['style'],
  ...over,
})

describe('captionsToTranscript', () => {
  it('turns cues (seconds) into viewer lines (milliseconds), sorted, with tidy text', () => {
    expect(captionsToTranscript(settings())).toEqual({
      lang: 'en',
      lines: [
        { startMs: 0, endMs: 3500, text: 'Welcome to the demo' },
        { startMs: 4200, endMs: 6000, text: 'Pricing is simple' },
      ],
    })
  })

  it('keeps the captions language when it is known', () => {
    expect(captionsToTranscript(settings({ language: 'es' }))?.lang).toBe('es')
  })

  it('returns nothing (so nothing is invented) when there are no usable captions', () => {
    expect(captionsToTranscript(undefined)).toBeUndefined()
    expect(captionsToTranscript(null)).toBeUndefined()
    expect(captionsToTranscript(settings({ enabled: false }))).toBeUndefined()
    expect(captionsToTranscript(settings({ cues: [] }))).toBeUndefined()
  })

  it('drops cues that cannot be shown: empty text, no length, or not a number', () => {
    const out = captionsToTranscript(settings({
      cues: [
        { id: '1', start: 1, end: 1, text: 'zero length' },
        { id: '2', start: 2, end: 3, text: '   ' },
        { id: '3', start: Number.NaN, end: 3, text: 'nan' },
        { id: '4', start: 5, end: 7, text: 'kept' },
      ],
    }))
    expect(out?.lines).toEqual([{ startMs: 5000, endMs: 7000, text: 'kept' }])
  })
})
