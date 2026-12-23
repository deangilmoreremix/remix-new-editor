import { describe, expect, it } from 'vitest'
import { EDGAR, GLEIF_FUZZY, GLEIF_RECORD, WD_ENTITY, WD_SEARCH } from '../__fixtures__/registry'
import { nameSimilarity, normalizeCik, parseEdgarSubmissions, parseGleifFuzzy, parseGleifRecord, parseWikidataEntity, parseWikidataLabels, parseWikidataSearch } from '../registryParsers'

describe('registry parsers', () => {
  it('parses Wikidata search and drops invalid ids', () => {
    expect(parseWikidataSearch(WD_SEARCH)).toEqual([{ id: 'Q95', name: 'Google', description: 'American technology company', url: 'https://www.wikidata.org/wiki/Q95' }])
    expect(parseWikidataSearch(null)).toEqual([]); expect(parseWikidataSearch({ search: 5 })).toEqual([])
  })
  it('parses a Wikidata entity and ignores deprecated claims', () => {
    const e = parseWikidataEntity(WD_ENTITY, 'Q95')
    expect(e).toMatchObject({ qid: 'Q95', label: 'Google', website: 'https://about.google/', inception: '1998-09-04', employees: 156500, lei: '5493006MHB84DD0ZWV18', cik: '1652044', industryIds: ['Q11661'] })
    expect(parseWikidataEntity(WD_ENTITY, 'Q1')).toBeNull()
    expect(parseWikidataLabels({ entities: { Q11661: { labels: { en: { value: 'information technology' } } } } })).toEqual({ Q11661: 'information technology' })
  })
  it('parses GLEIF fuzzy completions and records', () => {
    expect(parseGleifFuzzy(GLEIF_FUZZY)).toEqual([{ lei: '5493006MHB84DD0ZWV18', name: 'GOOGLE LLC' }])
    expect(parseGleifRecord(GLEIF_RECORD)).toMatchObject({ lei: '5493006MHB84DD0ZWV18', legalName: 'GOOGLE LLC', status: 'ACTIVE', jurisdiction: 'US-DE', initialRegistrationDate: '2012-06-06', legalAddress: '1600 Amphitheatre Parkway, Mountain View, US-CA, 94043, US' })
    expect(parseGleifRecord({ data: { id: 'short' } })).toBeNull()
  })
  it('parses EDGAR submissions', () => {
    const c = parseEdgarSubmissions(EDGAR)
    expect(c).toMatchObject({ cik: '0001652044', name: 'Alphabet Inc.', tickers: ['GOOGL', 'GOOG'], sicDescription: 'Services-Computer Programming' })
    expect(c?.recentFilings).toEqual([{ form: '10-K', filingDate: '2025-02-05', accessionNumber: '0001652044-25-000014' }, { form: '8-K', filingDate: '2025-01-30', accessionNumber: '0001652044-25-000010' }])
    expect(parseEdgarSubmissions({})).toBeNull(); expect(parseEdgarSubmissions('x')).toBeNull()
  })
  it('normalises CIKs and scores name similarity', () => {
    expect(normalizeCik('1652044')).toBe('0001652044'); expect(normalizeCik('abc')).toBeNull(); expect(normalizeCik('12345678901')).toBeNull()
    expect(nameSimilarity('Google LLC', 'google')).toBe(1)
    expect(nameSimilarity("Joe's Pizza", 'Joes Pizza Inc')).toBeGreaterThan(0.85)
    expect(nameSimilarity("Joe's Pizza", 'Apple')).toBeLessThan(0.3)
  })
})
