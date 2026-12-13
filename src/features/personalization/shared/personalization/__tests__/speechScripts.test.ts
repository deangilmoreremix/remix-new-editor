import { describe, expect, it } from 'vitest'
import { fitSpeech, suggestSpeechScripts } from '../speechScripts'
import { discoveredVariables } from '../profileSuggestions'
import { canonicalTokenKey } from '../../../../../components/personalize/tokenSchema.js'
import type { BeamBusinessProfile } from '../beamProfileContent'

const base = { business: 'Riverside Tea', item: 'Green tea', offer: '10% off first order', website: 'https://tea.example/shop', location: 'Tampa, FL', slogan: 'Leaves with a story' }

describe('suggestSpeechScripts', () => {
  it('writes neutral lines until a tone is chosen, and says so', () => {
    const r = suggestSpeechScripts(base)
    expect(r.wording).toMatch(/neutral wording/)
    expect(r.scripts.map((s) => s.id)).toEqual(['intro', 'item', 'offer', 'place', 'slogan', 'closing', 'full'])
    expect(r.scripts[0].text).toBe('This is Riverside Tea.')
    expect(r.scripts.find((s) => s.id === 'place')!.text).toBe('Find Riverside Tea in Tampa.')
    expect(r.scripts.find((s) => s.id === 'slogan')!.text).toBe('Riverside Tea. Leaves with a story.')
  })
  it('changes the wording, not the facts, when a tone is chosen', () => {
    const lux = suggestSpeechScripts({ ...base, tone: 'luxury' })
    const nrg = suggestSpeechScripts({ ...base, tone: 'energetic' })
    expect(lux.wording).toBe('Luxury tone')
    expect(lux.scripts.find((s) => s.id === 'item')!.text).toContain('Experience Green tea')
    expect(nrg.scripts.find((s) => s.id === 'item')!.text).toContain('Get ready for Green tea!')
    expect(lux.scripts.find((s) => s.id === 'full')!.text).not.toBe(nrg.scripts.find((s) => s.id === 'full')!.text)
    for (const s of [...lux.scripts, ...nrg.scripts]) expect(s.text).not.toMatch(/trusted|award|best|guarantee|[{}]|undefined/i)
  })
  it('produces nothing for a fact it does not have', () => {
    const r = suggestSpeechScripts({ business: 'Riverside Tea' })
    expect(r.scripts.map((s) => s.id)).toEqual(['intro', 'closing', 'full'])
    expect(r.scripts.some((s) => /tampa|offer|\{/i.test(s.text))).toBe(false)
    expect(suggestSpeechScripts({}).scripts).toEqual([])
  })
})

describe('fitSpeech', () => {
  it('fits when the speech is no longer than the video, or when the length is unknown', () => {
    expect(fitSpeech(8, 10, 1).fits).toBe(true)
    expect(fitSpeech(10.04, 10, 1).fits).toBe(true)
    expect(fitSpeech(30, null, 1)).toMatchObject({ fits: true })
    expect(fitSpeech(30, 0, 1).fits).toBe(true)
  })
  it('says how far over it is and the speed that would fit, in the panel’s 0.05 steps', () => {
    expect(fitSpeech(12, 10, 1)).toEqual({ fits: false, overBySec: 2, speed: 1.2 })
    expect(fitSpeech(11, 10, 1.1)).toMatchObject({ fits: false, speed: 1.25 })
  })
  it('reports no speed when even the fastest is too slow, rather than a speed that would not fit', () => {
    expect(fitSpeech(20, 10, 1)).toEqual({ fits: false, overBySec: 10, speed: null })
  })
})

describe('spoken variables from the website', () => {
  const profile: BeamBusinessProfile = {
    name: 'Riverside Tea', category: 'Tea shop', about_text: 'A small tea shop by the river.', brand: { slogan: 'Leaves with a story' },
    products: [{ name: 'Green tea', source_url: 'https://tea.example/' }],
    ctas: [{ text: 'Book a tasting', url: 'https://tea.example/book', intent: 'booking', source_url: 'https://tea.example/' }],
  }
  it('registers the new spoken variables, with friendly spellings', () => {
    expect(canonicalTokenKey('slogan')).toBe('slogan')
    expect(canonicalTokenKey('Opening Message')).toBe('openingMessage')
    expect(canonicalTokenKey('outro')).toBe('closingMessage')
  })
  it('fills slogan, industry and description from the profile only when the form has none', () => {
    const v = discoveredVariables(profile, {})
    expect(v).toMatchObject({ slogan: 'Leaves with a story', industry: 'Tea shop', brandDescription: 'A small tea shop by the river.', bookingUrl: 'https://tea.example/book' })
    const typed = discoveredVariables(profile, { industry: 'Cafe', brandDescription: 'Mine' })
    expect(typed.industry).toBeUndefined()
    expect(typed.brandDescription).toBeUndefined()
  })
  it('writes opening and closing messages only after a tone is chosen', () => {
    expect(discoveredVariables(profile, { businessName: 'Riverside Tea', website: 'https://tea.example' }).openingMessage).toBeUndefined()
    const v = discoveredVariables(profile, { businessName: 'Riverside Tea', website: 'https://tea.example' }, new Date(), 'friendly')
    expect(v.openingMessage).toBe('Hi, and welcome to Riverside Tea.')
    expect(v.closingMessage).toBe('Come say hello at tea.example.')
  })
})
