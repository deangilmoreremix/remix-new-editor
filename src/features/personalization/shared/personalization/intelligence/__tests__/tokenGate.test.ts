import { describe, expect, it } from 'vitest'
import { collectTokens, replaceToken, suggestFallback, tokenUses } from '../tokenGate'

const src = {
  layers: [{ text: 'Hi {{firstname}}, welcome to {{company}}', visible: true }, { text: 'Hidden {{secret}}', visible: false }, { text: 'No placeholder' }],
  brand: { headline: 'Hello [[firstname]]!', cta: 'Call us', logoUrl: null },
  clientForm: { businessName: 'Acme', offer: '{{discount}} off', n: 5 },
}

describe('raw placeholders', () => {
  it('finds each distinct placeholder shown in the video or its fields, and skips hidden layers', () => {
    expect(collectTokens(src).sort()).toEqual(['[[firstname]]', '{{company}}', '{{discount}}', '{{firstname}}'].sort())
    expect(collectTokens({ layers: [{ text: 'All filled in' }] })).toEqual([])
  })

  it('only suggests text that is true: a neutral greeting for a name, or details already entered', () => {
    const facts = { businessName: 'Acme Dental', phone: '555-0100', website: 'acme.com', location: 'Austin, TX' }
    expect(suggestFallback('{{firstname}}', facts)).toBe('there')
    expect(suggestFallback('{{first_name}}', facts)).toBe('there')
    expect(suggestFallback('{{company}}', facts)).toBe('Acme Dental')
    expect(suggestFallback('{{city}}', facts)).toBe('Austin')
    expect(suggestFallback('{{phone}}', facts)).toBe('555-0100')
    expect(suggestFallback('{{discount}}', facts)).toBe('')   // never invented: the customer must type it
    expect(suggestFallback('{{company}}', {})).toBe('')
  })

  it('replaces one placeholder and leaves the others', () => {
    expect(replaceToken('Hi {{firstname}} at {{company}}', '{{firstname}}', 'there')).toBe('Hi there at {{company}}')
  })

  it('counts where a placeholder is used', () => {
    expect(tokenUses(src, '{{firstname}}')).toBe(1)
    expect(tokenUses(src, '{{discount}}')).toBe(1)
    expect(tokenUses(src, '{{nothing}}')).toBe(0)
  })
})
