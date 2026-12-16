import { describe, it, expect } from 'vitest'
import { normalizeBeam, mergeProfiles, validateProfile, emptyProfile } from '../../research/profile.js'

const SITE = 'https://acme.example/'
const beam = (bp: Record<string, unknown>) => normalizeBeam({ pages_crawled: 2, discovered_assets: [], business_profile: { name: 'Acme', extraction_method: 'scrapling_static', extracted_at: '2027-01-01T00:00:00Z', ...bp } } as never, { website: SITE })

describe('worker faqs, events and rating -> profile', () => {
  const p = beam({
    faqs: [{ question: 'Do you take walk-ins?', answer: 'Yes, weekdays.', source_url: 'https://acme.example/faq', method: 'microdata', confidence: 0.85 }, { question: '', answer: 'x', source_url: SITE }],
    events: [{ name: 'Spring tasting', start_date: '2027-03-14', end_date: null, location: 'Main hall', url: 'https://acme.example/e/1', source_url: 'https://acme.example/events', method: 'json-ld', confidence: 0.85 },
      { name: 'Bad link', start_date: 'Saturday 9am', url: 'javascript:alert(1)', source_url: 'https://acme.example/events', method: 'page-markup' },
      { name: 'No source', start_date: '2027-01-01' }],
    rating_summary: { value: 4.6, count: 1204, best: 5, source_url: 'https://acme.example/', method: 'page-text' },
  })
  it('keeps each item with its page and method', () => {
    expect(p.faqs).toHaveLength(1)
    expect(p.faqs[0].sourceUrl).toBe('https://acme.example/faq')
    expect(p.faqs[0].method).toBe('microdata')
    expect(p.events.map((e: { value: { name: string } }) => e.value.name)).toEqual(['Spring tasting', 'Bad link'])
    expect(p.events[0].value).toMatchObject({ startDate: '2027-03-14', place: 'Main hall', url: 'https://acme.example/e/1' })
    expect(p.events[0].value.endDate).toBeUndefined()
  })
  it('keeps a date as the page wrote it and drops an unsafe link', () => {
    expect(p.events[1].value.startDate).toBe('Saturday 9am')
    expect(p.events[1].value.url).toBeUndefined()
  })
  it('carries the published rating with its source and never invents one', () => {
    expect(p.rating.value).toEqual({ value: 4.6, best: 5, count: 1204 })
    expect(p.rating.sourceUrl).toBe('https://acme.example/')
    expect(beam({}).rating).toBeNull()
    expect(beam({ rating_summary: { value: 7, best: 5, source_url: SITE } }).rating).toBeNull()
    expect(beam({ rating_summary: { value: 'high', source_url: SITE } }).rating).toBeNull()
    expect(beam({ rating_summary: { value: 4.5 } }).rating).toBeNull()
  })
  it('caps events and questions', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ name: `Event ${i}`, source_url: SITE, method: 'json-ld' }))
    expect(beam({ events: many }).events).toHaveLength(20)
  })
  it('merges and validates', () => {
    const merged = mergeProfiles(p, emptyProfile(SITE))
    expect(merged.events).toHaveLength(2)
    expect(merged.rating.value.value).toBe(4.6)
    expect(validateProfile(merged)).toEqual([])
  })
})
