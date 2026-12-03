import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@ohb/shared/api/openai', () => ({ callOpenAIChat: vi.fn() }))

import { callOpenAIChat } from '@ohb/shared/api/openai'
import { personalizePrompt } from '../promptPersonalizer'
import { clientFormFromBusiness } from '../DemoPersonalizeProvider'
import { businessAddressLine, businessProofPromptLines, clientRatingLine, proofEnabled, usableOpeningHours } from '../businessProof'
import { AUTO_FILL_KEYS, autoFilledKeysOf, clearAutoFilledContent, mergeAutoFilledContent } from '../businessContentFromResearch'
import { BusinessDetailsCard } from '../FinderEnhancements'
import { FP, matchColor, tint } from '../finderPalette'
import { EMPTY_ASSET_LIBRARY, EMPTY_CLIENT } from '../types'
import type { BusinessDiscoveryRecord } from '../types'

const mocked = callOpenAIChat as unknown as ReturnType<typeof vi.fn>

const maps: BusinessDiscoveryRecord = {
  id: 'maps-1', source: 'GOOGLE_MAPS', sources: ['OPENSTREETMAP', 'GOOGLE_MAPS'], name: 'Jackson Dental', category: 'Dentist',
  address: '101 E Kennedy Blvd #300', city: 'Tampa', region: 'FL', postalCode: '33602', phone: '(813) 686-5748',
  website: 'https://jacksondentaltampa.com/', websiteType: 'legit_website', rating: 4.9, reviewCount: 120,
  openingHours: 'Mo-Fr 08:30-16:30', placeUrl: 'https://www.google.com/maps/place/x', websiteStatus: 'confirmed', verificationStatus: 'unverified',
}
const osmOnly: BusinessDiscoveryRecord = {
  id: 'osm-1', source: 'OPENSTREETMAP', name: 'Corner Cafe', category: 'Cafe', city: 'Austin', region: 'TX',
  websiteStatus: 'unknown', verificationStatus: 'unverified',
}

describe('clientFormFromBusiness', () => {
  it('fills address, hours and rating from a Maps record', () => {
    expect(clientFormFromBusiness(maps)).toMatchObject({
      businessName: 'Jackson Dental', industry: 'Dentist', location: 'Tampa, FL', phone: '(813) 686-5748',
      website: 'https://jacksondentaltampa.com/', address: '101 E Kennedy Blvd #300, Tampa, FL, 33602',
      openingHours: 'Mo-Fr 08:30-16:30', rating: '4.9', reviewCount: '120', ratingSource: 'google_maps',
    })
  })
  it('adds no rating for an OSM-only record and keeps the original fields', () => {
    const f = clientFormFromBusiness(osmOnly)
    expect(f).toMatchObject({ businessName: 'Corner Cafe', industry: 'Cafe', location: 'Austin, TX' })
    expect(f.rating).toBeUndefined()
    expect(f.reviewCount).toBeUndefined()
    expect(f.ratingSource).toBeUndefined()
    expect(f.openingHours).toBeUndefined()
  })
  it('rejects implausible ratings', () => {
    expect(clientFormFromBusiness({ ...maps, rating: 7 }).rating).toBeUndefined()
    expect(clientFormFromBusiness({ ...maps, rating: 0 }).rating).toBeUndefined()
  })
  it('labels CSV-sourced ratings', () => {
    expect(clientFormFromBusiness({ ...maps, source: 'CSV_IMPORT', sources: ['CSV_IMPORT'] }).ratingSource).toBe('csv')
  })
  it('does not repeat the city when the street already contains it', () => {
    expect(businessAddressLine({ ...maps, address: '101 E Kennedy Blvd, Tampa, FL 33602' })).toBe('101 E Kennedy Blvd, Tampa, FL 33602')
  })
})

describe('auto-fill merge/clear with the new facts', () => {
  it('treats the new fields as auto-fillable keys', () => {
    for (const k of ['address', 'openingHours', 'rating', 'reviewCount', 'ratingSource']) expect(AUTO_FILL_KEYS).toContain(k)
  })
  it('clears auto-filled facts on a business switch but keeps what the user typed', () => {
    const filled = { address: 'A', rating: '4.9', openingHours: 'Mo-Fr 9-5' }
    const form = { ...EMPTY_CLIENT, address: 'A', rating: '4.9', openingHours: 'My own hours' }
    const next = clearAutoFilledContent(form, filled)
    expect(next.address).toBe('')
    expect(next.rating).toBe('')
    expect(next.openingHours).toBe('My own hours')
  })
  it('merges empty-only and reports which keys are still auto-filled', () => {
    const { form, autoFilled } = mergeAutoFilledContent({ ...EMPTY_CLIENT, address: 'Typed' }, { address: 'Found', rating: '4.5' }, {})
    expect(form.address).toBe('Typed')
    expect(form.rating).toBe('4.5')
    expect(autoFilledKeysOf(form, autoFilled).has('rating')).toBe(true)
  })
})

describe('opening hours safety', () => {
  it('rejects live open/closed status and anything carrying a phone number', () => {
    expect(usableOpeningHours('Closed · Opens 8 AM Thu · (813) 879-0000')).toBeUndefined()
    expect(usableOpeningHours('Open ⋅ Closes 11 PM')).toBeUndefined()
    expect(usableOpeningHours('Opens 9 AM')).toBeUndefined()
    expect(usableOpeningHours('Mo-Fr 09:00-17:00 (813) 555-0100')).toBeUndefined()
    expect(usableOpeningHours('')).toBeUndefined()
    expect(usableOpeningHours(undefined)).toBeUndefined()
  })
  it('keeps real schedules', () => {
    expect(usableOpeningHours('Mo-Fr 08:30-16:30')).toBe('Mo-Fr 08:30-16:30')
    expect(usableOpeningHours('Monday 9 AM-5 PM; Tuesday 9 AM-5 PM')).toBe('Monday 9 AM-5 PM; Tuesday 9 AM-5 PM')
  })
  it('does not autofill, show or prompt with a status line', () => {
    const status = { ...maps, openingHours: 'Closed · Opens 8 AM Thu · (813) 879-0000' }
    expect(clientFormFromBusiness(status).openingHours).toBeUndefined()
    expect(businessProofPromptLines({ openingHours: status.openingHours })).toEqual([])
    render(<BusinessDetailsCard business={status} client={{ ...EMPTY_CLIENT, ...clientFormFromBusiness(status) }} />)
    const text = screen.getAllByTestId('pz-business-details').at(-1)!.textContent || ''
    expect(text).not.toMatch(/Hours|Closed|Opens 8/)
  })
})

describe('business proof lines', () => {
  it('formats a rating and never invents one', () => {
    expect(clientRatingLine({ rating: '4.9', reviewCount: '120' })).toBe('4.9 ★ · 120 reviews')
    expect(clientRatingLine({ rating: '4.9', reviewCount: '1' })).toBe('4.9 ★ · 1 review')
    expect(clientRatingLine({ rating: '4.9' })).toBe('4.9 ★')
    expect(clientRatingLine({ rating: '9' })).toBe('')
    expect(clientRatingLine({})).toBe('')
  })
  it('includes rating and hours by default, and nothing when switched off', () => {
    const base = { rating: '4.9', reviewCount: '120', ratingSource: 'google_maps', openingHours: 'Mo-Fr 9-5' }
    expect(businessProofPromptLines(base)).toEqual(['Rating: 4.9 ★ · 120 reviews (source: Google Maps)', 'Opening hours: Mo-Fr 9-5'])
    expect(businessProofPromptLines({ ...base, useBusinessProof: false })).toEqual([])
    expect(proofEnabled({})).toBe(true)
    expect(proofEnabled({ useBusinessProof: false })).toBe(false)
  })
})

describe('personalizePrompt carries the facts', () => {
  beforeEach(() => { mocked.mockReset(); mocked.mockResolvedValue('personalized') })
  const call = (client: Partial<typeof EMPTY_CLIENT>) =>
    personalizePrompt({ originalPrompt: 'Make an ad.', client: { ...EMPTY_CLIENT, businessName: 'Jackson Dental', ...client }, assets: EMPTY_ASSET_LIBRARY, outputType: 'video' })
  const userPrompt = () => String(mocked.mock.calls[0][0][1].content)

  it('sends address, rating and hours when present', async () => {
    await call({ address: '101 E Kennedy Blvd, Tampa', rating: '4.9', reviewCount: '120', ratingSource: 'google_maps', openingHours: 'Mo-Fr 9-5', email: 'hi@jd.com' })
    const p = userPrompt()
    expect(p).toContain('Address: 101 E Kennedy Blvd, Tampa')
    expect(p).toContain('Rating: 4.9 ★ · 120 reviews (source: Google Maps)')
    expect(p).toContain('Opening hours: Mo-Fr 9-5')
    expect(p).toContain('Email: hi@jd.com')
    expect(String(mocked.mock.calls[0][0][0].content)).toMatch(/verified facts/)
  })
  it('omits rating and hours when the user turned them off, and everything when there is nothing', async () => {
    await call({ address: 'X', rating: '4.9', openingHours: 'Mo-Fr 9-5', useBusinessProof: false })
    expect(userPrompt()).not.toContain('Rating:')
    expect(userPrompt()).not.toContain('Opening hours:')
    mocked.mockClear()
    await call({})
    expect(userPrompt()).not.toMatch(/Rating:|Opening hours:|Address:|Email:/)
  })
  it('fills {rating} {hours} {address} placeholders when the AI call fails', async () => {
    mocked.mockRejectedValue(new Error('down'))
    const out = await personalizePrompt({ originalPrompt: 'Rated {rating}, open {hours}, at {address}.', client: { ...EMPTY_CLIENT, rating: '4.9', reviewCount: '120', openingHours: 'Mo-Fr 9-5', address: '1 Main' }, assets: EMPTY_ASSET_LIBRARY, outputType: 'video' })
    expect(out).toBe('Rated 4.9 ★ · 120 reviews, open Mo-Fr 9-5, at 1 Main.')
  })
})

describe('BusinessDetailsCard', () => {
  it('shows every known fact with its source', () => {
    render(<BusinessDetailsCard business={maps} client={{ ...EMPTY_CLIENT, ...clientFormFromBusiness(maps) }} />)
    const card = screen.getByTestId('pz-business-details')
    expect(card.textContent).toContain('Dentist')
    expect(card.textContent).toContain('101 E Kennedy Blvd #300, Tampa, FL, 33602')
    expect(card.textContent).toContain('(813) 686-5748')
    expect(card.textContent).toContain('Own website')
    expect(card.textContent).toContain('Mo-Fr 08:30-16:30')
    expect(card.textContent).toContain('4.9 ★ · 120 reviews · from Google Maps')
    expect(card.textContent).toContain('OpenStreetMap + Google Maps')
    expect(screen.getByRole('link', { name: 'Open in Maps' }).getAttribute('href')).toBe(maps.placeUrl)
  })
  it('puts an icon on every row and a header with the business name', () => {
    render(<BusinessDetailsCard business={maps} client={{ ...EMPTY_CLIENT, ...clientFormFromBusiness(maps) }} />)
    const card = screen.getAllByTestId('pz-business-details').at(-1)!
    expect(card.querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThanOrEqual(8)
    expect(card.querySelector('[data-testid="pz-details-header"]')?.textContent).toContain('Jackson Dental')
  })
  it('color-codes every row with its own tinted icon chip, and keeps the labels as text', () => {
    render(<BusinessDetailsCard business={maps} client={{ ...EMPTY_CLIENT, ...clientFormFromBusiness(maps) }} />)
    const card = screen.getAllByTestId('pz-business-details').at(-1)!
    const colors = Array.from(card.querySelectorAll('svg[aria-hidden="true"]')).map((n) => n.getAttribute('stroke'))
    for (const c of [FP.category, FP.address, FP.phone, FP.website, FP.rating, FP.found]) expect(colors).toContain(c)
    for (const word of ['Category', 'Address', 'Phone', 'Website', 'Rating', 'Found via']) expect(card.textContent).toContain(word)
    // Header carries the business name plus the rating and source pills.
    const header = card.querySelector('[data-testid="pz-details-header"]')!
    expect(header.textContent).toContain('Jackson Dental')
    expect(header.textContent).toContain('4.9')
    expect(header.textContent).toContain('Maps')
  })
  it('shows only what exists for an OSM-only business', () => {
    render(<BusinessDetailsCard business={osmOnly} client={{ ...EMPTY_CLIENT, ...clientFormFromBusiness(osmOnly) }} />)
    const text = screen.getByTestId('pz-business-details').textContent || ''
    expect(text).toContain('Cafe')
    expect(text).not.toContain('Rating')
    expect(text).not.toContain('Hours')
    expect(text).toContain('OpenStreetMap')
  })
})

describe('finder palette', () => {
  it('tint converts hex to rgba and leaves non-hex alone', () => {
    expect(tint('#ff8000', 0.5)).toBe('rgba(255, 128, 0, 0.5)')
    expect(tint('red', 0.5)).toBe('red')
  })
  it('colors the match score by strength', () => {
    expect(matchColor(88)).toBe(FP.open)
    expect(matchColor(75)).toBe(FP.open)
    expect(matchColor(62)).toBe(FP.lime)
    expect(matchColor(41)).toBe(FP.hours)
    expect(matchColor(undefined)).toBe(FP.hours)
  })
})
