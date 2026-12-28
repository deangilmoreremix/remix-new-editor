import { describe, expect, it } from 'vitest'
import { applicableInfo, businessOverview } from '../businessOverview'
import type { BeamBusinessProfile } from '../beamProfileContent'
import type { DiscoveredAsset } from '../types'

const S = 'https://tea.example/'
const asset = (o: Partial<DiscoveredAsset> & { id: string }): DiscoveredAsset => ({
  sourceUrl: `https://tea.example/${o.id}.jpg`, previewUrl: `https://tea.example/${o.id}.jpg`, sourceType: 'WEBSITE', category: 'product',
  selected: false, recommended: false, rejected: false, assignedSection: null, autoAssigned: false, sourcePage: S, ...o,
} as DiscoveredAsset)
const profile: BeamBusinessProfile = {
  name: 'Riverside Tea', category: 'Tea shop', about_text: 'A small tea shop by the river.', about_source_url: 'https://tea.example/about',
  phone: { value: '555 0100', source_url: S }, address: '1 River Rd, Tampa',
  products: [{ name: 'Green tea', price: 'USD 12.00', featured: true, source_url: S }], services: [{ name: 'Tea tasting', source_url: S }],
  offers: [{ text: '10% off', valid_until: '2999-01-01', source_url: S }, { text: 'Old', valid_until: '2020-01-01', source_url: S }],
  testimonials: [{ text: 'Lovely.', author: 'Ana', source_url: S }, { text: 'Unsigned', source_url: S }],
  rating_summary: { value: 4.6, count: 12, best: 5, source_url: S },
  opening_hours: [{ day: 'monday', open: '09:00', close: '17:00', source_url: S }],
  ctas: [{ text: 'Book a tasting', url: 'https://tea.example/book', intent: 'booking', source_url: S }],
  brand: { primary_color: '#8b272d', accent_color: '#dfbf87', heading_font: 'Playfair Display', slogan: 'Leaves with a story', tone_of_voice: 'warm' },
}
const assets = [asset({ id: 'logo', category: 'logo', subtype: 'primary' }), asset({ id: 'p1', recommended: true }), asset({ id: 'shop', category: 'storefront' }), asset({ id: 'gone', rejected: true })]

describe('businessOverview', () => {
  const sec = (id: string) => businessOverview({ profile, assets, client: { website: 'https://tea.example' }, now: new Date('2026-12-10') }).find((s) => s.id === id)!
  it('organises the profile into the eight sections, each row with its source where there is one', () => {
    const ids = businessOverview({ profile, assets }).map((s) => s.id)
    expect(ids).toEqual(['identity', 'brand', 'products', 'services', 'locations', 'marketing', 'assets', 'readiness'])
    expect(sec('identity').rows.find((r) => r.label === 'Name')).toMatchObject({ value: 'Riverside Tea', sourceUrl: 'https://tea.example/about' })
  })
  it('shows where they work and what they specialise in as their own lines, apart from the selling points', () => {
    const withPoints: BeamBusinessProfile = { ...profile, selling_points: [
      { text: 'Serves Tampa, St. Petersburg', kind: 'service_area', source_url: S, method: 'json-ld', confidence: 0.8 },
      { text: 'Drain cleaning, Water heaters', kind: 'specialty', source_url: S, method: 'json-ld', confidence: 0.8 },
      { text: 'Licensed and insured.', kind: 'credential', source_url: S, method: 'page-text', confidence: 0.5 },
    ] }
    const rows = businessOverview({ profile: withPoints, assets }).find((x) => x.id === 'identity')!.rows
    expect(rows.find((r) => r.label === 'Where they work')).toMatchObject({ value: 'Tampa, St. Petersburg', sourceUrl: S })
    expect(rows.find((r) => r.label === 'Specialties')).toMatchObject({ value: 'Drain cleaning, Water heaters' })
    expect(rows.filter((r) => r.label === 'Selling point').map((r) => r.value)).toEqual(['Licensed and insured.'])
  })
  it('separates their own words from our reading of the tone', () => {
    const labels = sec('brand').rows.map((r) => r.label)
    expect(labels).toEqual(expect.arrayContaining(['Slogan (their words)', 'Tone (our reading, a guess)', 'Fonts on their site']))
  })
  it('says the weight and style the site states for its fonts, and nothing when it states none', () => {
    const fonts = (brand: object) => businessOverview({ profile: { ...profile, brand: { heading_font: 'Oswald', body_font: 'Lato', ...brand } }, assets }).find((s) => s.id === 'brand')!.rows.find((r) => r.label === 'Fonts on their site')!.value
    expect(fonts({ heading_weight: 700, heading_style: 'italic', body_weight: 400 })).toBe('headings Oswald 700 italic · text Lato 400')
    expect(fonts({ heading_style: 'normal' })).toBe('headings Oswald · text Lato')
    expect(fonts({ heading_weight: 450, body_weight: 1000 })).toBe('headings Oswald · text Lato')
  })
  it('adds the features and benefits a page listed, up to three, and nothing when it listed none', () => {
    const rows = (p: object) => businessOverview({ profile: { ...profile, ...p } as BeamBusinessProfile, assets }).find((s) => s.id === 'products')!.rows
    const withFeatures = rows({ products: [{ name: 'Kettle', features: ['Capacity: 1.7 L', 'Auto shut-off', 'Warranty', 'Fourth one'], source_url: 'https://tea.example/k' }] })
    expect(withFeatures[0].value).toBe('Kettle · Capacity: 1.7 L · Auto shut-off · Warranty')
    const svc = businessOverview({ profile: { ...profile, services: [{ name: 'Drain cleaning', benefits: ['Same day'], source_url: 'https://tea.example/d' }] } as BeamBusinessProfile, assets }).find((s) => s.id === 'services')!.rows
    expect(svc[0].value).toBe('Drain cleaning · Same day')
    expect(rows({ products: [{ name: 'Plain', source_url: 'https://tea.example/p' }] })[0].value).toBe('Plain')
  })
  it('lists expired offers out, and says when an offer has no end date', () => {
    const offers = sec('marketing').rows.filter((r) => r.label.startsWith('Offer'))
    expect(offers.map((r) => r.value)).toEqual(['10% off'])
    expect(offers[0].label).toContain('until 2999-01-01')
  })
  it('counts only photos that were not rejected', () => {
    expect(sec('assets').title).toBe('Photos and media (3)')
  })
  it('says what is available, what is missing and what still needs a person’s approval', () => {
    const rows = sec('readiness').rows
    expect(rows[0].value).toContain('logo')
    expect(rows.find((r) => r.label === 'Needs your approval')!.value).toMatch(/customer’s words.*opening hours/)
    const thin = businessOverview({ profile: { name: 'X' }, assets: [] }).find((s) => s.id === 'readiness')!
    expect(thin.rows.find((r) => r.label === 'Not found')!.value).toContain('logo')
  })
  it('returns nothing without a profile', () => {
    expect(businessOverview({ profile: null, assets })).toEqual([])
  })
})

describe('applicableInfo', () => {
  it('lists the details a person could use, and skips what the form already has', () => {
    const info = applicableInfo({ profile, client: { businessName: 'Riverside Tea', phone: '(555) 0100' } })
    expect(info.map((i) => i.key)).toEqual(['about', 'location'])
  })
  it('marks a different existing value as a conflict that is never assumed', () => {
    const info = applicableInfo({ profile, client: { businessName: 'My Shop' } })
    expect(info.find((i) => i.key === 'name')).toMatchObject({ conflict: true, current: 'My Shop', patch: { businessName: 'Riverside Tea' } })
    expect(info.find((i) => i.key === 'about')).toMatchObject({ conflict: false })
  })
})
