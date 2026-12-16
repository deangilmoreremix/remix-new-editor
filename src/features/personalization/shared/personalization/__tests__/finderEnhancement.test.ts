import { describe, it, expect } from 'vitest'
import { mergeEnhancement, parseCsv, recordsFromScraperCsv, applyFinderFilters, filtersActive } from '../finderEnhancement'
import type { BusinessDiscoveryRecord } from '../types'

const osm = (o: Partial<BusinessDiscoveryRecord>): BusinessDiscoveryRecord => ({
  id: 'osm-node-1', source: 'OPENSTREETMAP', osmType: 'node', osmId: '1', name: 'Acme Realty', category: 'Real Estate',
  city: 'Tampa', websiteStatus: 'unknown', verificationStatus: 'unverified', leadScore: 40, ...o,
})
const maps = (o: Partial<BusinessDiscoveryRecord>): BusinessDiscoveryRecord => ({
  id: 'maps-acme', source: 'GOOGLE_MAPS', sources: ['GOOGLE_MAPS'], name: 'Acme Realty', category: 'Real Estate',
  city: 'Tampa', websiteStatus: 'confirmed', verificationStatus: 'unverified', ...o,
})

describe('mergeEnhancement', () => {
  it('returns the list unchanged when there is nothing to add', () => {
    const cur = [osm({})]
    expect(mergeEnhancement(cur, [])).toBe(cur)
  })
  it('fills gaps on a matching business, keeps one record, records both sources and never loses OSM data', () => {
    const out = mergeEnhancement([osm({ phone: '813-555-0100', openingHours: 'Mo-Fr 9-5' })], [maps({ phone: '(813) 555-0100', website: 'https://acme.com', rating: 4.7, reviewCount: 80 })])
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ website: 'https://acme.com', rating: 4.7, reviewCount: 80, openingHours: 'Mo-Fr 9-5', osmId: '1' })
    expect(out[0].sources).toEqual(expect.arrayContaining(['OPENSTREETMAP', 'GOOGLE_MAPS']))
  })
  it('pairs a Maps card (no city) with its OSM duplicate by name and nearby coordinates', () => {
    const osmRec = osm({ name: "Joe's Slice of Sicily", city: 'Austin', region: 'TX', latitude: 30.26192, longitude: -97.7889 })
    const card = maps({ id: 'maps-joes', name: 'Joes Slice of Sicily', city: undefined, region: undefined, address: 'Inside Barton Hills Market', latitude: 30.2619242, longitude: -97.7888, rating: 4.8 })
    const out = mergeEnhancement([osmRec], [card])
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ rating: 4.8, city: 'Austin', osmId: '1' })
  })
  it('does not pair same-named businesses that are far apart', () => {
    const osmRec = osm({ name: 'Pizza Hut', city: 'Austin', region: 'TX', latitude: 30.26, longitude: -97.75 })
    const card = maps({ id: 'maps-ph', name: 'Pizza Hut', city: undefined, region: undefined, latitude: 30.4, longitude: -97.7 })
    expect(mergeEnhancement([osmRec], [card])).toHaveLength(2)
  })
  it('adds non-matching Maps businesses and keeps every OSM record', () => {
    const out = mergeEnhancement([osm({}), osm({ id: 'osm-node-2', osmId: '2', name: 'Bay Homes' })], [maps({ name: 'Sunshine Properties', id: 'maps-sun' })])
    expect(out.map((r) => r.name).sort()).toEqual(['Acme Realty', 'Bay Homes', 'Sunshine Properties'])
  })
})

describe('CSV import (local-business-scraper columns)', () => {
  const csv = '﻿keyword,location,city,state,country,name,category,address,phone,website,website_type,rating,review_count,hours,latitude,longitude,place_url,scraped_at\r\n' +
    'dentist,"Miami, FL",Miami,FL,US,"Smile ""Bright"" Dental",Dentist,"1 Ocean Dr, Miami",305-555-0100,https://smile.com,Legit Website,4.9,"1,020",Mon 9-5,25.7,-80.1,https://maps/x,2026-01-01\r\n' +
    'dentist,"Miami, FL",Miami,FL,US,,,,,,,,,,,,,\r\n'
  it('parses quoted fields', () => {
    expect(parseCsv(csv)[1][5]).toBe('Smile "Bright" Dental')
  })
  it('turns rows into CSV_IMPORT records and skips blanks', () => {
    const { records, skipped, error } = recordsFromScraperCsv(csv)
    expect(error).toBeUndefined()
    expect(skipped).toBe(1)
    expect(records[0]).toMatchObject({ source: 'CSV_IMPORT', name: 'Smile "Bright" Dental', category: 'Dentist', city: 'Miami', region: 'FL', rating: 4.9, reviewCount: 1020, websiteType: 'legit_website', latitude: 25.7 })
  })
  it('reports a helpful error without a name column and never throws', () => {
    expect(recordsFromScraperCsv('a,b\n1,2').error).toMatch(/name/)
    expect(recordsFromScraperCsv('').error).toBeTruthy()
  })
})

describe('applyFinderFilters', () => {
  const list = [osm({ phone: '1', website: 'https://a.com', websiteType: 'legit_website', rating: 4.8, reviewCount: 100 }), osm({ id: 'x', name: 'B' })]
  it('does nothing until a filter is set', () => {
    expect(filtersActive({})).toBe(false)
    expect(applyFinderFilters(list, {})).toBe(list)
  })
  it('filters by rating, reviews, phone, website and type', () => {
    expect(applyFinderFilters(list, { minRating: 4.5 })).toHaveLength(1)
    expect(applyFinderFilters(list, { minReviews: 50 })).toHaveLength(1)
    expect(applyFinderFilters(list, { requirePhone: true })).toHaveLength(1)
    expect(applyFinderFilters(list, { requireWebsite: true })).toHaveLength(1)
    expect(applyFinderFilters(list, { websiteType: 'social_media' })).toHaveLength(0)
  })
})
