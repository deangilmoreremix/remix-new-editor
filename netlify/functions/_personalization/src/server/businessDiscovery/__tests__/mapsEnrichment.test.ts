// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRequire } from 'node:module'
import { classifyWebsiteType, withWebsiteType } from '../websiteType'
import {
  mapsRowToRecord, mapsRowsToRecords, fetchMapsListings, recordMapsOutcome, mapsSourceAvailable, __resetMapsCircuitForTests,
} from '../googleMapsProvider'
import { computeActivityScore } from '../businessScoring'
import type { BusinessDiscoveryRecord } from '../types'

const require = createRequire(import.meta.url)
const scraper = require('../../../../../_mapsBusinessScraper.cjs')

describe('classifyWebsiteType', () => {
  it.each([
    ['https://www.joesplumbing.com', 'legit_website'],
    ['joesplumbing.com/contact', 'legit_website'],
    ['https://facebook.com/joes', 'social_media'],
    ['https://www.instagram.com/joes', 'social_media'],
    ['https://www.yelp.com/biz/joes', 'directory_listing'],
    ['https://www.yellowpages.com/x', 'directory_listing'],
    ['', 'no_website'],
    [undefined, 'no_website'],
    ['not a url', 'no_website'],
  ])('%s -> %s', (url, expected) => {
    expect(classifyWebsiteType(url as string | undefined)).toBe(expected)
  })
  it('withWebsiteType only adds a field and never overwrites', () => {
    const rec = { id: '1', name: 'A', website: 'https://a.com', websiteType: 'social_media' } as unknown as BusinessDiscoveryRecord
    const plain = { id: '2', name: 'B', website: 'https://b.com' } as unknown as BusinessDiscoveryRecord
    const [a, b] = withWebsiteType([rec, plain])
    expect(a.websiteType).toBe('social_media')
    expect(b.websiteType).toBe('legit_website')
    expect(b.name).toBe('B')
  })
})

describe('mapsRowToRecord', () => {
  it('maps a scraper row to a finder record', () => {
    const rec = mapsRowToRecord(
      { name: ' Joe’s  Plumbing ', category: 'Plumber', address: '1 Main St, Tampa', phone: '(813) 555-0100', website: 'https://joes.com', rating: '4.6', reviewCount: '1,234', latitude: '27.9', longitude: '-82.4', placeUrl: 'https://www.google.com/maps/place/Joes' },
      { category: 'Home Services' },
    )!
    expect(rec).toMatchObject({ source: 'GOOGLE_MAPS', sources: ['GOOGLE_MAPS'], name: 'Joe’s Plumbing', category: 'Plumber', rating: 4.6, reviewCount: 1234, latitude: 27.9, longitude: -82.4, websiteType: 'legit_website', websiteStatus: 'confirmed' })
    expect(rec.id.startsWith('maps-')).toBe(true)
  })
  it('drops unusable rows and out-of-range ratings, uses fallback category', () => {
    expect(mapsRowToRecord({ name: '  ' }, { category: 'x' })).toBeNull()
    const rec = mapsRowToRecord({ name: 'X', rating: 9 }, { category: 'Fallback' })!
    expect(rec.rating).toBeUndefined()
    expect(rec.category).toBe('Fallback')
    expect(rec.websiteType).toBe('no_website')
    expect(mapsRowsToRecords([{ name: 'A' }, {}], 'c')).toHaveLength(1)
  })
})

describe('fetchMapsListings (Netlify first, Beam worker fallback)', () => {
  const q = { keyword: 'Plumber', location: 'Tampa, FL', limit: 5 }
  const ok = (rows: unknown[], extra: Record<string, unknown> = {}) => ({ ok: true, json: async () => ({ ok: true, rows, ...extra }) })
  it('returns the Netlify result when it has rows and does not call the worker', async () => {
    const f = vi.fn().mockResolvedValue(ok([{ name: 'A' }]))
    const r = await fetchMapsListings(q, { fetchImpl: f as never, netlifyUrl: 'https://s/.netlify/functions/x', secret: 's', workerUrl: 'https://w' })
    expect(r.rows).toHaveLength(1)
    expect(f).toHaveBeenCalledTimes(1)
    expect((f.mock.calls[0][1] as RequestInit).headers).toMatchObject({ 'x-internal-service-token': 's' })
  })
  it('falls back to the Beam worker when the Netlify path is blocked', async () => {
    const f = vi.fn().mockResolvedValueOnce(ok([], { blocked: true })).mockResolvedValueOnce(ok([{ name: 'B' }]))
    const r = await fetchMapsListings(q, { fetchImpl: f as never, netlifyUrl: 'https://s/fn', secret: 's', workerUrl: 'https://w/', workerSecret: 'k' })
    expect(r.rows[0]).toMatchObject({ name: 'B' })
    expect(f.mock.calls[1][0]).toBe('https://w/scrape')
    expect((f.mock.calls[1][1] as RequestInit).headers).toMatchObject({ 'x-api-key': 'k' })
  })
  it('reports blocked with no rows when everything is blocked, and never throws', async () => {
    const f = vi.fn().mockResolvedValue(ok([], { blocked: true }))
    const r = await fetchMapsListings(q, { fetchImpl: f as never, netlifyUrl: 'https://s/fn', secret: 's' })
    expect(r).toMatchObject({ blocked: true, rows: [] })
    const boom = vi.fn().mockRejectedValue(new Error('network'))
    const r2 = await fetchMapsListings(q, { fetchImpl: boom as never, netlifyUrl: 'https://s/fn', secret: 's' })
    expect(r2.ok).toBe(false)
    expect(r2.rows).toEqual([])
  })
})

describe('maps circuit breaker', () => {
  beforeEach(() => __resetMapsCircuitForTests())
  it('cools down after two failures and recovers', () => {
    expect(mapsSourceAvailable()).toBe(true)
    recordMapsOutcome(false, 1000); recordMapsOutcome(false, 1000)
    expect(mapsSourceAvailable(1500)).toBe(false)
    expect(mapsSourceAvailable(1000 + 60_001)).toBe(true)
  })
})

describe('scoring', () => {
  it('review volume only adds to records that have it (OSM scores unchanged)', () => {
    const base = { id: 'a', name: 'A', category: 'c', phone: '1', source: 'OPENSTREETMAP', websiteStatus: 'unknown', verificationStatus: 'unverified' } as unknown as BusinessDiscoveryRecord
    expect(computeActivityScore({ ...base, reviewCount: 50 })).toBe(computeActivityScore(base) + 5)
  })
})

describe('scraper helpers (no anti-detection layer)', () => {
  it('builds a search url', () => {
    expect(scraper.buildSearchUrl('Plumber', 'Tampa, FL')).toBe('https://www.google.com/maps/search/Plumber%20in%20Tampa%2C%20FL?hl=en&gl=us')
  })
  it('detects consent walls, CAPTCHAs and traffic blocks', () => {
    expect(scraper.detectBlock('https://consent.google.com/m', '')).toBe(true)
    expect(scraper.detectBlock('https://www.google.com/sorry/index', '')).toBe(true)
    expect(scraper.detectBlock('https://www.google.com/maps', 'Our systems have detected unusual traffic')).toBe(true)
    expect(scraper.detectBlock('https://www.google.com/maps/search/x', 'Results')).toBe(false)
  })
  it('parses coordinates from place urls', () => {
    expect(scraper.parseCoordsFromUrl('https://www.google.com/maps/place/X/@27.95,-82.46,17z/data=!3d27.9501!4d-82.4602')).toEqual({ latitude: 27.9501, longitude: -82.4602 })
    expect(scraper.parseCoordsFromUrl('https://x/@27.1,-82.2,15z')).toEqual({ latitude: 27.1, longitude: -82.2 })
    expect(scraper.parseCoordsFromUrl('https://x')).toBeNull()
  })
  it.each([
    ['<span aria-label="1.2K reviews">x</span>', 1200],
    ['<span aria-label="3,456 reviews">x</span>', 3456],
    ['<div role="main">Great place 2.5K reviews here</div>', 2500],
    ['<div class="F7nice"><span aria-hidden="true">4.6</span></div>', null],
  ])('review count from %s', (html, expected) => {
    document.body.innerHTML = `<h1>X</h1>${html}`
    expect(scraper.extractListingFromDocument(document).reviewCount).toBe(expected)
  })
  it('reads the count printed next to the rating', () => {
    document.body.innerHTML = '<h1>X</h1><div><div class="F7nice"><span aria-hidden="true">4.6</span></div><span>(1,020)</span></div>'
    expect(scraper.extractListingFromDocument(document).reviewCount).toBe(1020)
  })
  it('ignores "Write a review" and reads every day of the week from the hours table', () => {
    document.body.innerHTML = `<h1>X</h1><button aria-label="Write a review">w</button>
      <table><tr><td>Monday</td><td>9 AM-5 PM</td></tr><tr><td>Tuesday</td><td>Closed \ue14d</td></tr><tr><td>Wednesday</td><td>10 AM-4 PM</td></tr></table>`
    const row = scraper.extractListingFromDocument(document)
    expect(row.reviewCount).toBeNull()
    expect(row.hours).toBe('Monday 9 AM-5 PM; Tuesday Closed; Wednesday 10 AM-4 PM')
  })
  it('extracts a listing from a place page', () => {
    document.body.innerHTML = `
      <h1>Joe's Plumbing</h1>
      <button jsaction="pane.category">Plumber</button>
      <div class="F7nice"><span aria-hidden="true">4.6</span><span aria-label="1,234 reviews">(1,234)</span></div>
      <button data-item-id="address" aria-label="Address: 1 Main St, Tampa, FL">1 Main St</button>
      <button data-item-id="phone:tel:8135550100" aria-label="Phone: (813) 555-0100">x</button>
      <a data-item-id="authority" href="https://joes.com">joes.com</a>
      <table><tr><td>Monday</td><td>9 AM-5 PM</td></tr></table>`
    expect(scraper.extractListingFromDocument(document)).toMatchObject({ name: "Joe's Plumbing", category: 'Plumber', address: '1 Main St, Tampa, FL', phone: '(813) 555-0100', website: 'https://joes.com', rating: 4.6, reviewCount: 1234 })
  })
})

describe('feed card extraction (one page load for the whole result list)', () => {
  const card = (name: string, href: string, extra = '') => `
    <div class="Nv2PK"><a class="hfpxzc" aria-label="${name}" href="${href}"></a>
      <div><span role="img" aria-label="4.7 stars 5,231 Reviews"></span>
      <div>${name}</div><div>4.7(5,231)</div><div>Pizza restaurant · $$ · 1415 S Congress Ave</div>
      <div>Open ⋅ Closes 11 PM</div><div>(512) 555-0100</div>
      <a aria-label="Website" href="https://homeslice.com">Website</a>${extra}</div></div>`
  it('reads name, rating, reviews, category, address, phone, website and coordinates from each card', () => {
    document.body.innerHTML = `<div role="feed">${card('Home Slice Pizza', 'https://www.google.com/maps/place/Home+Slice/data=!3d30.25!4d-97.75')}${card('Second Pie', 'https://www.google.com/maps/place/Second+Pie/@30.2,-97.7,17z')}</div>`
    const rows = scraper.extractFeedCards(document)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ name: 'Home Slice Pizza', rating: 4.7, reviewCount: 5231, category: 'Pizza restaurant', address: '1415 S Congress Ave', phone: '(512) 555-0100', website: 'https://homeslice.com/', latitude: 30.25, longitude: -97.75 })
    // A card's "Open ⋅ Closes 11 PM" is a live status, not hours: nothing is reported.
    expect(rows[0].hours).toBe('')
    expect(rows[1]).toMatchObject({ name: 'Second Pie', latitude: 30.2, longitude: -97.7 })
  })
  it('skips duplicates and returns nothing without a feed', () => {
    document.body.innerHTML = `<div role="feed">${card('A', 'https://www.google.com/maps/place/A')}${card('A', 'https://www.google.com/maps/place/A')}</div>`
    expect(scraper.extractFeedCards(document)).toHaveLength(1)
    document.body.innerHTML = '<div>nothing</div>'
    expect(scraper.extractFeedCards(document)).toEqual([])
  })
})
