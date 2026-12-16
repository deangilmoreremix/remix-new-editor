import { describe, it, expect } from 'vitest'
import { suggestOpportunities, summarize, OPPORTUNITIES } from '../../research/opportunities.js'
import { normalizeEnrichment, normalizeBeam, mergeProfiles } from '../../research/profile.js'
import { ENRICHMENT, BEAM_CONTRACT, NOW } from './fixtures'

const site = 'https://acme-plumbing.example'
const deep = () => mergeProfiles(normalizeEnrichment({ ...ENRICHMENT, siteSignals: undefined, website: `${site}/`, pagesVisited: [`${site}/`, `${site}/about`, `${site}/services/drains/cleaning`, `${site}/events`, `${site}/careers`, `${site}/faq`, `${site}/menu`], pagesSkipped: [] } as never), normalizeBeam(BEAM_CONTRACT, { website: `${site}/` }))
const find = (list: { id: string }[], id: string) => list.find((o) => o.id === id)

describe('opportunity rules', () => {
  it('covers all fourteen opportunity types', () => { expect(Object.keys(OPPORTUNITIES)).toHaveLength(14) })
  it('suggests product and service videos only as "not found on the pages scanned", with the evidence and the limit', () => {
    const o = suggestOpportunities(deep(), { now: NOW })
    const prod = find(o, 'VO-O01')!
    expect(prod.status).toBe('supported')
    expect(prod.reason).toMatch(/no video was found on the pages scanned/)
    expect(prod.evidence[0]).toMatchObject({ text: 'product: Water heater', sourceUrl: `${site}/products/heater` })
    expect(prod.limitations.join(' ')).toMatch(/Only the pages scanned/)
  })
  it('says UNKNOWN, never absent, when the scan coverage is unknown (today’s worker output)', () => {
    const p = normalizeBeam({ ...BEAM_CONTRACT }, { website: `${site}/` }) // coverage known:false
    const o = suggestOpportunities(p, { now: NOW })
    expect(find(o, 'VO-O01')).toMatchObject({ status: 'unknown' })
    expect(find(o, 'VO-O03')).toMatchObject({ status: 'unknown' })
    expect(find(o, 'VO-O01')!.limitations.join(' ')).toMatch(/unknown/)
  })
  it('a video the scan found suppresses the suggestion it would contradict', () => {
    const p = deep()
    p.videos = [{ value: { url: `${site}/products/heater-video.mp4`, onPage: `${site}/products/heater` }, sourceUrl: `${site}/products/heater`, method: 'embed', discoveredAt: '2026-12-01T10:00:00.000Z' }]
    p.pages.push({ value: { url: `${site}/products/heater`, kind: 'products' }, sourceUrl: `${site}/products/heater`, method: 'url-pattern', discoveredAt: '2026-12-01T10:00:00.000Z', inferred: true })
    expect(find(suggestOpportunities(p, { now: NOW }), 'VO-O01')).toBeUndefined()
    expect(find(suggestOpportunities(p, { now: NOW }), 'VO-O02')).toBeDefined() // services are unaffected
  })
  it('a partial scan says a missing item may be on a page that was not read', () => {
    const p = deep(); p.coverage = { ...p.coverage, known: true, incomplete: true }
    expect(find(suggestOpportunities(p, { now: NOW }), 'VO-O01')!.limitations.join(' ')).toMatch(/partial/)
  })
  it('an offer is never presented as current: unreviewed with no end date, and excluded once expired', () => {
    const p = deep()
    const o = find(suggestOpportunities(p, { now: NOW }), 'VO-O04')!
    expect(o.limitations.join(' ')).toMatch(/unreviewed/)
    expect(o.limitations.join(' ')).toMatch(/prospect’s own offer, never the sender’s/)
    p.offers = p.offers.map((x: { value: object }) => ({ ...x, value: { ...x.value, expiresAt: '2026-11-01T00:00:00.000Z' } }))
    expect(find(suggestOpportunities(p, { now: NOW }), 'VO-O04')).toBeUndefined()
  })
  it('page-based suggestions say the page type was inferred and its contents were not read', () => {
    const o = suggestOpportunities(deep(), { now: NOW })
    for (const id of ['VO-O07', 'VO-O10', 'VO-O11', 'VO-O12']) {
      expect(find(o, id), id).toBeDefined()
      expect(find(o, id)!.reason).toMatch(/contents were not read/)
      expect(find(o, id)!.limitations.join(' ')).toMatch(/inferred from its web address/)
    }
  })
  it('does not claim real estate or credibility opportunities (nothing in the scan supports them)', () => {
    const o = suggestOpportunities(deep(), { now: NOW })
    expect(find(o, 'VO-O06')).toBeUndefined()
    expect(find(o, 'VO-O13')).toBeUndefined()
  })
  it('testimonials suggest a video only with a permission warning, and are never paraphrased', () => {
    const t = find(suggestOpportunities(deep(), { now: NOW }), 'VO-O09')!
    expect(t.limitations.join(' ')).toMatch(/permission/)
    expect(t.limitations.join(' ')).toMatch(/No testimonial is invented/)
  })
  it('groups service categories only from the sources and makes no performance claim', () => {
    const p = deep()
    p.services = [{ value: { name: 'Drain cleaning' }, sourceUrl: `${site}/services/drains/cleaning`, method: 'm', discoveredAt: 't' }, { value: { name: 'Drain repair' }, sourceUrl: `${site}/services/drains/repair`, method: 'm', discoveredAt: 't' }]
    const c = find(suggestOpportunities(p, { now: NOW }), 'VO-O14')!
    expect(c.reason).toMatch(/2 services sit under “drains”/)
    expect(c.limitations.join(' ')).toMatch(/No performance claim/)
    p.services = [{ value: { name: 'Drain cleaning' }, sourceUrl: `${site}/services/drains`, method: 'm', discoveredAt: 't' }]
    expect(find(suggestOpportunities(p, { now: NOW }), 'VO-O14')).toBeUndefined()
  })
  it('suggests a branch-specific location proposal and handles an empty or missing profile', () => {
    expect(find(suggestOpportunities(deep(), { now: NOW }), 'VO-O08')!.reason).toMatch(/specific to one branch/)
    expect(suggestOpportunities(null as never)).toEqual([])
    expect(suggestOpportunities(normalizeEnrichment(null as never))).toEqual([])
  })
})

describe('research summary', () => {
  it('traces every line to a source page and labels offers unreviewed', () => {
    const lines = summarize(deep())
    expect(lines.length).toBeGreaterThan(5)
    for (const l of lines) expect(l.sourceUrl).toMatch(/^https:\/\//)
    expect(lines.find((l: { label: string }) => l.label === 'Offer (unreviewed)')).toBeDefined()
    expect(summarize(null as never)).toEqual([])
  })
})
