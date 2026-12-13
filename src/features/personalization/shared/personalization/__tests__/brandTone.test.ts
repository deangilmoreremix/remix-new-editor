import { describe, expect, it } from 'vitest'
import { classifyTone, isToneId, toneContent, TONES, type ToneId } from '../brandTone'

describe('classifyTone', () => {
  it('reads a luxury tone from the business’s own words and shows the words it used', () => {
    const g = classifyTone({ texts: ['Exclusive, bespoke interiors for a refined home.', 'Premium curated pieces'] })!
    expect(g).toMatchObject({ tone: 'luxury', inferred: true, basis: 'wording' })
    expect(g.evidence).toEqual(expect.arrayContaining(['exclusive', 'bespoke']))
    expect(g.confidence).not.toBe('low')
  })
  it('reads an energetic tone for a gym', () => {
    expect(classifyTone({ texts: ['Train hard. Burn more. Get stronger every workout!'] })!.tone).toBe('energetic')
  })
  it('reads a conversational tone from “you” and “we”', () => {
    const g = classifyTone({ texts: ['We are here when you need us, and you can tell us what you want. Let us know how we can help you today.'] })!
    expect(g.tone).toBe('conversational')
  })
  it('falls back to the kind of business only when the wording says nothing, and says so', () => {
    const g = classifyTone({ texts: ['', null], category: 'Personal injury attorney' })!
    expect(g).toMatchObject({ tone: 'professional', basis: 'category', confidence: 'low' })
    expect(g.evidence[0]).toMatch(/kind of business/)
  })
  it('returns nothing rather than guessing when there is no wording and no category', () => {
    expect(classifyTone({ texts: [] })).toBeNull()
    expect(classifyTone({ texts: ['Welcome.'], category: 'Zzz' })?.tone).toBe('friendly')
    expect(classifyTone({ texts: ['Hello'], category: undefined })).toBeNull()
  })
})

describe('toneContent', () => {
  const vars = { business: 'Riverside Tea', item: 'Green tea', offer: '10% off first order', website: 'https://www.tea.example/shop', location: 'Tampa, FL' }
  it('changes the lines with the tone (a label alone would not)', () => {
    const lux = toneContent('luxury', vars)
    const nrg = toneContent('energetic', vars)
    expect(lux.headline[0]).toBe('Experience Green tea')
    expect(nrg.headline[0]).toBe('Get ready for Green tea!')
    expect(lux.cta[0]).not.toBe(nrg.cta[0])
    expect(lux.script).not.toBe(nrg.script)
  })
  it('uses only the facts it was given', () => {
    for (const t of TONES) {
      const c = toneContent(t.id, vars)
      const all = [...c.headline, ...c.subheadline, ...c.intro, ...c.closing, ...c.cta, ...c.promo, ...c.caption, c.script].join(' ')
      expect(all).not.toMatch(/trusted|award|best|#1|guarantee|years|rated|\$\d/i)
    }
  })
  it('skips a line whose variable is missing instead of inventing one', () => {
    const c = toneContent('professional', { business: 'Riverside Tea' })
    expect(c.headline).not.toContain('{item}')
    for (const line of [...c.headline, ...c.cta, ...c.closing, ...c.promo]) expect(line).not.toMatch(/[{}]|undefined/)
    expect(c.promo).toEqual([])
    expect(c.cta).toEqual(['Contact Riverside Tea'])
  })
  it('puts the place and the website domain in only when they are known', () => {
    const c = toneContent('friendly', vars)
    expect(c.closing[0]).toContain('tea.example')
    expect(c.subheadline[0]).toBe('Say hello to Riverside Tea in Tampa')
    expect(toneContent('friendly', { business: 'Riverside Tea' }).subheadline[0]).toBe('Say hello to Riverside Tea')
  })
  it('gives every tone something to say from a business name alone', () => {
    for (const t of TONES) {
      const c = toneContent(t.id as ToneId, { business: 'Riverside Tea' })
      expect(c.intro.length + c.headline.length + c.caption.length).toBeGreaterThan(0)
    }
  })
  it('keeps limits: headlines and CTAs stay short', () => {
    const c = toneContent('energetic', { ...vars, item: 'A very long product name that goes on and on and on for ever and ever' })
    for (const h of c.headline) expect(h.length).toBeLessThanOrEqual(60)
    for (const h of c.cta) expect(h.length).toBeLessThanOrEqual(32)
  })
  it('recognises only known tone ids', () => {
    expect(isToneId('luxury')).toBe(true)
    expect(isToneId('sarcastic')).toBe(false)
  })
})
