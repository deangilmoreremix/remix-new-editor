import { describe, expect, it } from 'vitest'
import { importCsvReviews, importPastedReviews, parseCsv } from '../importReviews'

describe('parseCsv', () => {
  it('handles quotes, commas and newlines inside quoted fields and doubled quotes', () => {
    const rows = parseCsv('review,rating\r\n"Great, truly ""great"" service\nsecond line",5\r\n"ok",3\r\n')
    expect(rows).toEqual([['review', 'rating'], ['Great, truly "great" service\nsecond line', '5'], ['ok', '3']])
  })
  it('strips a UTF-8 BOM', () => {
    expect(parseCsv('\uFEFFreview,rating\nfine,4')[0][0]).toBe('review')
  })
  it('detects semicolon and tab delimiters', () => {
    expect(parseCsv('review;rating\nfine;4')[1]).toEqual(['fine', '4'])
    expect(parseCsv('review\trating\nfine\t4')[1]).toEqual(['fine', '4'])
  })
  it('returns nothing for empty input and skips blank lines', () => {
    expect(parseCsv('   ')).toEqual([])
    expect(parseCsv('a,b\n\n\nc,d')).toHaveLength(2)
  })
})

describe('importCsvReviews', () => {
  it('maps columns by header name', () => {
    const r = importCsvReviews('\uFEFFName,Rating,Comment,Date\n"Ana","5 stars","Loved it, truly",2025-01-02\nBo,2,Slow service,2025-01-03')
    expect(r.reviews).toHaveLength(2)
    expect(r.reviews[0]).toMatchObject({ author: 'Ana', rating: 5, text: 'Loved it, truly', date: '2025-01-02', source: 'imported' })
    expect(r.reviews[1].rating).toBe(2)
  })
  it('falls back to the longest column when there is no header, with a note', () => {
    const r = importCsvReviews('5,Ana,The best coffee in the neighbourhood by a long way\n2,Bo,Slow and cold')
    expect(r.reviews[0].text).toMatch(/best coffee/)
    expect(r.notes[0]).toMatch(/longest column/)
  })
  it('drops duplicates and blanks and counts them', () => {
    const r = importCsvReviews('review\nSame text\nsame text\n""\nOther')
    expect(r.reviews.map((x) => x.text)).toEqual(['Same text', 'Other'])
    expect(r.skipped).toBe(1)
  })
  it('handles an empty file', () => {
    const r = importCsvReviews('')
    expect(r.reviews).toEqual([])
    expect(r.notes[0]).toMatch(/empty/)
  })
})

describe('importPastedReviews', () => {
  it('splits blank-line blocks, reads rating and author prefixes', () => {
    const r = importPastedReviews('5 stars - Wonderful service\n\nAna: Staff were kind and fast\n\n- plain one')
    expect(r.reviews).toHaveLength(3)
    expect(r.reviews[0]).toMatchObject({ rating: 5, text: 'Wonderful service' })
    expect(r.reviews[1]).toMatchObject({ author: 'Ana', text: 'Staff were kind and fast' })
  })
  it('treats each line as a review when there are no blank lines', () => {
    expect(importPastedReviews('Good\nBad\nOk then').reviews).toHaveLength(3)
  })
  it('handles empty paste', () => {
    expect(importPastedReviews('  \n ').reviews).toEqual([])
  })
})
