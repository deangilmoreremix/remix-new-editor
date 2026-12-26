import { describe, expect, it } from 'vitest'
import { businessContentFromBeamProfile } from '../beamProfileContent'
import { mergeAutoFilledContent } from '../businessContentFromResearch'

describe('businessContentFromBeamProfile', () => {
  const profile = {
    name: 'Acme Plumbing', category: 'Plumber', address: '1 Main St, Austin',
    phone: { value: '555-0100' }, email: { value: 'hi@acme.example' },
    social_profiles: { facebook: 'https://facebook.com/acme', instagram: 'javascript:alert(1)' },
    products: [{ name: 'Faucet', source_url: 'https://acme.example/' }], services: [{ name: 'Drain cleaning', source_url: 'https://acme.example/' }, { name: 'Faucet', source_url: 'https://acme.example/' }],
    brand: { messaging: 'Fast, honest plumbing.' },
    offers: [{ text: '20% off', source_url: 'https://acme.example/' }], ctas: [{ text: 'Book online', url: 'https://acme.example/book', intent: 'booking' as const, source_url: 'https://acme.example/' }],
  }
  it('fills only extracted facts, never offers or CTAs, and rejects non-http links', () => {
    const out = businessContentFromBeamProfile(profile)
    expect(out).toMatchObject({ businessName: 'Acme Plumbing', phone: '555-0100', productService: 'Faucet, Drain cleaning', facebook: 'https://facebook.com/acme' })
    expect(out.instagram).toBeUndefined()
    expect(out.offer).toBeUndefined()
    expect(out.callToAction).toBeUndefined()
  })
  it('returns nothing for a missing profile', () => {
    expect(businessContentFromBeamProfile(null)).toEqual({})
  })
  it('does not overwrite what the user typed', () => {
    const merged = mergeAutoFilledContent({ businessName: 'My Own Name', phone: '' }, businessContentFromBeamProfile(profile), {})
    expect(merged.form.businessName).toBe('My Own Name')
    expect(merged.form.phone).toBe('555-0100')
  })
})


import { clientPatchForFact, describeProfileHours, isExpired } from '../beamProfileContent'

describe('review-and-apply helpers', () => {
  const src = { source_url: 'https://acme.example/' }
  it('treats only a past end date as expired; unknown validity is not expired', () => {
    const now = new Date('2026-06-01')
    expect(isExpired('2026-01-01', now)).toBe(true)
    expect(isExpired('2026-12-31', now)).toBe(false)
    expect(isExpired(undefined, now)).toBe(false)
    expect(isExpired('not a date', now)).toBe(false)
  })
  it('groups consecutive days with equal hours and never invents a closed day', () => {
    const h = (day: string, open = '08:00', close = '17:00') => ({ day, open, close, ...src })
    expect(describeProfileHours([h('monday'), h('tuesday'), h('wednesday'), h('friday', '09:00', '12:00')]))
      .toEqual(['Mon–Wed 08:00–17:00', 'Fri 09:00–12:00'])
    expect(describeProfileHours([{ day: 'monday', ...src }])).toEqual([])
  })
  it('applies exactly the chosen fact and keeps its wording', () => {
    expect(clientPatchForFact({ kind: 'offer', fact: { text: '20% off drains', ...src } })).toEqual({ offer: '20% off drains' })
    expect(clientPatchForFact({ kind: 'cta', fact: { text: 'Book online', url: 'https://a.example/b', intent: 'booking', ...src } })).toEqual({ callToAction: 'Book online' })
    expect(clientPatchForFact({ kind: 'cta', fact: { text: 'x', url: 'javascript:1', intent: 'other', ...src } })).toEqual({})
  })
  it('appends a product once, case-insensitively', () => {
    const f = { kind: 'product' as const, fact: { name: 'Faucet', ...src } }
    expect(clientPatchForFact(f, { productService: 'Sink' })).toEqual({ productService: 'Sink, Faucet' })
    expect(clientPatchForFact(f, { productService: 'sink, faucet' })).toEqual({})
  })
  it('picks a branch: its place replaces the location, its phone only fills an empty phone', () => {
    const f = { kind: 'location' as const, fact: { location_id: 'l1', name: 'Downtown', address: '1 Main St, Austin', phone: '555-0100', ...src } }
    expect(clientPatchForFact(f, { phone: '' })).toEqual({ location: '1 Main St, Austin', phone: '555-0100' })
    expect(clientPatchForFact(f, { phone: '555-9999' })).toEqual({ location: '1 Main St, Austin' })
    expect(clientPatchForFact({ kind: 'location', fact: { location_id: 'l2', ...src } })).toEqual({})
  })
  it('puts a headline the site states into the headline field, exactly as written', () => {
    expect(clientPatchForFact({ kind: 'headline', text: '  Gentle dental care for the whole family ' })).toEqual({ ctaHeadline: 'Gentle dental care for the whole family' })
  })
})
