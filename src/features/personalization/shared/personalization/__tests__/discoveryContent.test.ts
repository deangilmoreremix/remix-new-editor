import { describe, it, expect } from 'vitest'
import { CONTENT_CATEGORIES, resolveContentSelection, selectionSummary } from '../discoveryContent'

describe('resolveContentSelection', () => {
  it('has the twelve content types', () => {
    expect(CONTENT_CATEGORIES.map((c) => c.label)).toEqual([
      'Logos & branding', 'Product images', 'Service images', 'People & team', 'Locations & interiors', 'Website videos',
      'Offers & promotions', 'Testimonials', 'Business information', 'Contact & social links', 'Headlines & messaging', 'Calls to action',
    ])
  })
  it('no choice means everything', () => {
    expect(resolveContentSelection([])).toEqual({ categories: [], profileSections: [], includeAssets: true })
    expect(resolveContentSelection(['nonsense'])).toEqual({ categories: [], profileSections: [], includeAssets: true })
  })
  it('maps image types and profile parts', () => {
    expect(resolveContentSelection(['products', 'offers'])).toEqual({ categories: ['product'], profileSections: ['products', 'offers'], includeAssets: true })
    expect(resolveContentSelection(['people'])).toEqual({ categories: ['team', 'person'], profileSections: [], includeAssets: true })
  })
  it('facts only means no images are requested', () => {
    expect(resolveContentSelection(['offers', 'info', 'ctas'])).toEqual({ categories: [], profileSections: ['offers', 'info', 'ctas'], includeAssets: false })
  })
  it('only uses profile parts the worker knows', () => {
    const known = new Set(['brand', 'messaging', 'products', 'services', 'locations', 'videos', 'offers', 'testimonials', 'ctas', 'info', 'contact'])
    for (const c of CONTENT_CATEGORIES) for (const s of c.profileSections) expect(known.has(s)).toBe(true)
  })
  it('summarises the choice', () => {
    expect(selectionSummary([])).toBe('All 12 content types')
    expect(selectionSummary(['logos', 'offers', 'zzz'])).toBe('2 of 12 selected')
  })
})
