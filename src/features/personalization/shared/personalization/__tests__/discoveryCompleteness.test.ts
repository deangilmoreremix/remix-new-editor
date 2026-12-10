import { describe, expect, it } from 'vitest'
import { evaluateCompleteness, paidFallbackJustified } from '../discoveryCompleteness'
import type { DiscoveredAsset } from '../types'

const S = 'https://x.test'
const row = (rows: ReturnType<typeof evaluateCompleteness>, id: string) => rows.find((r) => r.id === id)!
const asset = (o: Partial<DiscoveredAsset>) => ({ id: 'a', category: 'logo', rejected: false, ...o }) as DiscoveredAsset

describe('evaluateCompleteness', () => {
  it('reports a site that publishes no testimonials as not published, not as a failure', () => {
    const rows = evaluateCompleteness({ profile: { name: 'A' }, assets: [], crawl: { pagesScanned: 4 } })
    expect(row(rows, 'testimonials')).toMatchObject({ status: 'not-published', count: 0 })
    expect(row(rows, 'testimonials').note).toContain('4 pages')
  })
  it('marks found, partial and review-first categories', () => {
    const rows = evaluateCompleteness({
      profile: { products: [{ name: 'a', source_url: S }], offers: [{ text: 'x', source_url: S }], testimonials: [{ text: 'q', source_url: S }] },
      assets: [asset({ subtype: 'favicon' })],
    })
    expect(row(rows, 'products').status).toBe('partial')
    expect(row(rows, 'logos').status).toBe('partial')
    expect(row(rows, 'offers').status).toBe('needs-review')
    expect(row(rows, 'testimonials').status).toBe('needs-review')
  })
  it('explains why something is missing from what the crawl met', () => {
    const base = { profile: {}, assets: [] as DiscoveredAsset[], wanted: ['products'] }
    expect(row(evaluateCompleteness({ ...base, crawl: { restricted: true } }), 'products').status).toBe('restricted')
    expect(row(evaluateCompleteness({ ...base, crawl: { unavailable: true } }), 'products').status).toBe('unavailable')
    expect(row(evaluateCompleteness({ ...base, crawl: { javascriptSuspected: true } }), 'products').status).toBe('needs-javascript')
    expect(row(evaluateCompleteness({ ...base, crawl: { limitReached: true } }), 'products').status).toBe('not-found-within-limits')
  })
  it('offers a paid provider only when allowed AND an important category is missing for a reason free tools could not settle', () => {
    const missing = { profile: {}, assets: [] as DiscoveredAsset[], crawl: { limitReached: true } }
    expect(paidFallbackJustified(evaluateCompleteness(missing))).toBe(false)
    const allowed = evaluateCompleteness({ ...missing, paidFallbackAllowed: true })
    expect(paidFallbackJustified(allowed)).toBe(true)
    expect(row(allowed, 'testimonials').status).toBe('not-found-within-limits') // not important: never offered
    // a plain "not published" is never a reason to pay
    expect(paidFallbackJustified(evaluateCompleteness({ profile: {}, assets: [], paidFallbackAllowed: true }))).toBe(false)
  })
  it('only returns the categories that were asked for', () => {
    expect(evaluateCompleteness({ profile: {}, assets: [], wanted: ['offers', 'ctas'] }).map((r) => r.id)).toEqual(['offers', 'ctas'])
  })
})
