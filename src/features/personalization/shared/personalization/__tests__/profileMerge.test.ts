import { describe, expect, it } from 'vitest'
import { mergeProfiles } from '../profileMerge'
import type { BeamBusinessProfile } from '../beamProfileContent'

const Q = 'https://x.test/'
const D = 'https://x.test/deep'

describe('mergeProfiles', () => {
  const quick: BeamBusinessProfile = {
    name: 'Alpha Tea', phone: { value: '555 0100' } as never,
    products: [{ name: 'Green tea', source_url: Q, method: 'html' }],
    offers: [{ text: '10% off', source_url: Q }],
    brand: { slogan: 'Quick slogan', palette: ['#111111'] },
  }
  const deep: BeamBusinessProfile = {
    name: 'Alpha Tea Co', phone: { value: '555 9999' } as never, email: { value: 'a@x.test' } as never,
    products: [{ name: ' green  TEA ', price: 'USD 12', image_url: 'https://x.test/g.jpg', source_url: D }, { name: 'Black tea', source_url: D }],
    offers: [{ text: '10% off', source_url: D }, { text: 'Free shipping', source_url: D }],
    faqs: [{ question: 'Open Sundays?', answer: 'No', source_url: D }],
    brand: { slogan: 'Deep slogan', palette: ['#111111', '#222222'], typography: 'Playfair' },
  }
  it('keeps the first stage value and fills only gaps from the second', () => {
    const m = mergeProfiles(quick, deep)!
    expect(m.name).toBe('Alpha Tea')
    expect(m.phone?.value).toBe('555 0100')
    expect(m.email?.value).toBe('a@x.test')
    expect(m.brand?.slogan).toBe('Quick slogan')
    expect(m.brand?.typography).toBe('Playfair')
    expect(m.brand?.palette).toEqual(['#111111', '#222222'])
  })
  it('joins lists without duplicates, keeps each source, and fills details a duplicate lacked', () => {
    const m = mergeProfiles(quick, deep)!
    expect(m.products!.map((p) => p.name)).toEqual(['Green tea', 'Black tea'])
    const green = m.products![0]
    expect(green).toMatchObject({ source_url: Q, price: 'USD 12', image_url: 'https://x.test/g.jpg' })
    expect(m.offers!.map((o) => o.text)).toEqual(['10% off', 'Free shipping'])
    expect(m.offers![0].source_url).toBe(Q)
    expect(m.faqs).toHaveLength(1)
  })
  it('handles an absent side and does not mutate its inputs', () => {
    expect(mergeProfiles(null, null)).toBeNull()
    expect(mergeProfiles(quick, null)).toBe(quick)
    expect(mergeProfiles(null, deep)).toBe(deep)
    const before = JSON.stringify(quick)
    mergeProfiles(quick, deep)
    expect(JSON.stringify(quick)).toBe(before)
  })
})

import { combineSameSite } from '../profileMerge'

describe('combineSameSite', () => {
  const earlier = { name: 'Acme', website: 'https://www.acme.example/', products: [{ name: 'Faucet', price: '49', source_url: 'https://acme.example/p', method: 'json-ld', confidence: 0.9 }] } as never
  const rerun = { name: 'Acme Plumbing', website: 'https://acme.example', services: [{ name: 'Drain cleaning', source_url: 'https://acme.example/s', method: 'html', confidence: 0.7 }] } as never

  it('adds the new run to what was found before on the same site (www or not), new values winning', () => {
    const out = combineSameSite(earlier, rerun) as unknown as Record<string, unknown[] | string>
    expect(out.name).toBe('Acme Plumbing')
    expect((out.products as { name: string }[]).map((p) => p.name)).toEqual(['Faucet'])
    expect((out.services as { name: string }[]).map((p) => p.name)).toEqual(['Drain cleaning'])
  })
  it('never mixes two different websites', () => {
    const other = { name: 'Other', website: 'https://other.example', services: [] } as never
    expect(combineSameSite(earlier, other)).toBe(other)
  })
  it('uses the new profile when nothing was held, and clears when the run found none', () => {
    expect(combineSameSite(null, rerun)).toBe(rerun)
    expect(combineSameSite(earlier, null)).toBeNull()
  })
})
