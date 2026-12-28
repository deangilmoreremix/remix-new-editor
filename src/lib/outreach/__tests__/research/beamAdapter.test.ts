import { describe, it, expect } from 'vitest'
import { normalizeBeam, validateProfile, mergeProfiles, cacheSatisfies, emptyProfile } from '../../research/profile.js'
import { diffProfiles } from '../../research/diff.js'
import { BEAM_VO05, T5 } from './vo05.fixtures'

// VO-05: the adapter used to keep only a product's name, description, price and picture. These tests pin that the rest of what the worker's own contract
// publishes (purchase / booking / item links, offers' links and dates, people, calls to action, headlines, contact points, videos) now arrives, each with its page.
describe('normalizeBeam: what the worker publishes reaches the Outreach profile (contract fixture, not worker output)', () => {
  const p = normalizeBeam(BEAM_VO05, { website: 'https://acme-plumbing.example' })
  it('keeps a product\'s page, buy link, price parts and extra pictures, and drops an unsafe picture address', () => {
    const w = p.products[0]
    expect(w.value).toMatchObject({ name: 'Tankless water heater', price: '$1,200.00', amount: '1200.00', currency: 'USD', availability: 'in_stock', itemUrl: 'https://acme-plumbing.example/products/tankless', purchaseUrl: 'https://acme-plumbing.example/cart/add/tankless' })
    expect(w.value.imageUrls).toEqual(['https://acme-plumbing.example/img/heater-2.jpg'])
    expect(w.sourceUrl).toBe('https://acme-plumbing.example/products/tankless')
    expect(p.products[1].value.purchaseUrl).toBeUndefined() // nothing is invented for an item whose page published no link
  })
  it('keeps a service\'s booking link and page', () => {
    expect(p.services[0].value).toMatchObject({ name: 'Drain cleaning', price: 'From $149', itemUrl: 'https://acme-plumbing.example/services/drains' })
  })
  it('keeps an offer\'s own link, discount, availability words and dates as published', () => {
    expect(p.offers[0].value).toMatchObject({ title: '10% off drain cleaning', discount: '10% off', availability: 'LimitedAvailability', url: 'https://acme-plumbing.example/offers/drain', startsAt: '2026-11-01', expiresAt: '2027-01-31' })
  })
  it('keeps people once (a team row for the same person is not a second person), calls to action, headlines, extra contact points and richer videos', () => {
    expect(p.people.map((x: any) => x.value.name)).toEqual(['Pat Acme', 'Sam Lee'])
    expect(p.ctas).toHaveLength(1)
    expect(p.ctas[0].value).toMatchObject({ text: 'Book online', url: 'https://acme-plumbing.example/book', intent: 'booking' })
    expect(p.headlines[0].value).toMatchObject({ text: 'Plumbing done right', subtext: 'Since 1998' })
    const kinds = p.contacts.map((c: any) => `${c.value.kind}:${c.value.value}`)
    expect(kinds).toContain('phone:+1 813 555 0199'); expect(kinds).toContain('contact_form:https://acme-plumbing.example/contact')
    expect(kinds.filter((k: string) => k.startsWith('phone:+1 813 555 0100'))).toHaveLength(1) // the main phone is not duplicated
    expect(kinds.some((k: string) => k.startsWith('hours'))).toBe(false)
    expect(p.videos).toHaveLength(2)
    expect(p.videos[0].value).toMatchObject({ title: 'How we clear a drain', provider: 'youtube', kind: 'embed' })
  })
  it('marks a third-party review as such and keeps its platform', () => {
    expect(p.testimonials[0].value).toMatchObject({ quote: 'Fast and tidy.', permission: 'unknown', thirdParty: true, platform: 'google', rating: 5 })
  })
  it('every fact keeps a safe source page, so the profile validates', () => { expect(validateProfile(p)).toEqual([]) })
  it('an older worker that sends none of the new fields still gives a valid profile', () => {
    const old = normalizeBeam({ status: 'complete', business_profile: { name: 'Old Co', website: 'https://old.example/', products: [{ name: 'Thing', source_url: 'https://old.example/t', confidence: 0.5 }], extracted_at: T5 } }, { website: 'https://old.example' })
    expect(old.products[0].value.name).toBe('Thing'); expect(old.people).toEqual([]); expect(old.ctas).toEqual([]); expect(validateProfile(old)).toEqual([])
  })
  it('merging and diffing carry the new kinds; a price change is shown as a change', () => {
    expect(mergeProfiles(p, p).people).toHaveLength(2)
    const cheaper = normalizeBeam({ ...BEAM_VO05, business_profile: { ...BEAM_VO05.business_profile, products: [{ ...BEAM_VO05.business_profile.products[0], price: '$999.00' }] } }, { website: 'https://acme-plumbing.example' })
    const d = diffProfiles(p, cheaper)
    expect(d.added.some((x: any) => x.kind === 'Product price' && /999/.test(x.text))).toBe(true)
    expect(d.removed.some((x: any) => x.kind === 'Product price' && /1,200/.test(x.text))).toBe(true)
  })
  it('a stored result that only covers the kinds that were looked at again never answers a full request', () => {
    const entry = { website: 'https://acme-plumbing.example', depth: 'complete_profile', categories: [], fetchedAt: T5, partial: true }
    expect(cacheSatisfies(entry, { website: 'https://acme-plumbing.example', depth: 'quick' }, { now: Date.parse(T5) + 1000 }).ok).toBe(false)
    expect(cacheSatisfies({ ...entry, partial: false }, { website: 'https://acme-plumbing.example', depth: 'quick' }, { now: Date.parse(T5) + 1000 }).ok).toBe(true)
    expect(emptyProfile('https://a.example').people).toEqual([])
  })
})
