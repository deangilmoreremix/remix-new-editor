import { describe, expect, it } from 'vitest'
import { clientFormForBusiness, libraryForBusiness } from '../businessPreview'
import type { BusinessPrep, SlotChoice, SlotKey } from '../bulkPrep'

const slot = (key: SlotKey, url: string | null): SlotChoice => ({
  key, label: key, required: false, alternatives: [], confidence: null, fromReview: false,
  pick: url ? { refId: `r-${key}`, url, sourcePage: 'https://a.test/p', label: `${key} photo`, reasons: [], category: 'product' } : null,
})
const prep = (slots: SlotChoice[]): BusinessPrep => ({ host: 'a.test', strategy: 'best_product', slots, presenterCandidates: [], status: 'ready_for_review', statusWhy: '', signature: 's', missing: [], lowConfidence: [], photosFound: slots.length })

describe('libraryForBusiness', () => {
  it('uses only this business\'s own photos, in slot order', () => {
    const lib = libraryForBusiness(prep([slot('logo', 'https://a.test/logo.png'), slot('product-1', 'https://a.test/p1.jpg'), slot('product-2', null), slot('service', 'https://a.test/s.jpg')]))
    expect(lib.primaryLogo?.url).toBe('https://a.test/logo.png')
    expect(lib.products.map((p) => p.url)).toEqual(['https://a.test/p1.jpg', 'https://a.test/s.jpg'])
    expect(lib.identities).toEqual([])
    expect(lib.primaryIdentity).toBeNull()
  })
  it('leaves a slot empty rather than borrowing', () => {
    const lib = libraryForBusiness(prep([slot('logo', null)]))
    expect(lib.primaryLogo).toBeNull()
    expect(lib.logos).toEqual([])
    expect(lib.products).toEqual([])
  })
  it('handles a business with no plan at all', () => {
    const lib = libraryForBusiness(null)
    expect(lib.products).toEqual([])
    expect(lib.firstFrame).toBeNull()
  })
  it('keeps opening and closing frames', () => {
    const lib = libraryForBusiness(prep([slot('opening', 'https://a.test/o.jpg'), slot('closing', 'https://a.test/c.jpg')]))
    expect(lib.firstFrame?.url).toBe('https://a.test/o.jpg')
    expect(lib.lastFrame?.url).toBe('https://a.test/c.jpg')
  })
})

describe('clientFormForBusiness', () => {
  it('takes text only from the plan, falling back to the name', () => {
    const form = clientFormForBusiness({ name: 'Bella', website: 'bella.test', headline: 'Authentic dining', cta: 'Reserve', offer: '', phone: '555', product: 'Pizza' } as never, 'x')
    expect(form).toMatchObject({ businessName: 'Bella', website: 'bella.test', ctaHeadline: 'Authentic dining', callToAction: 'Reserve', phone: '555', productService: 'Pizza', offer: '' })
    expect(clientFormForBusiness(null, 'Fallback Co').businessName).toBe('Fallback Co')
    expect(clientFormForBusiness(null, 'Fallback Co').phone).toBe('')
  })
})
