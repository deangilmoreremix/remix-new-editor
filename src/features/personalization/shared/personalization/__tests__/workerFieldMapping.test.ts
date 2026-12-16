/**
 * Worker response -> server adapter -> client normalization -> saved profile -> consumers. The fixture is the real crawler's output for a furniture
 * shop (services/scrapling-worker/tests/scenario_sites.py), so a field the worker adds and the modal drops shows up here.
 */
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/cedar-furniture-worker.json'
import { normalizeBeamResult } from '../../../../../../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import { combineSameSite } from '../profileMerge'
import { sanitizeProfile } from '../savedProfile'
import { discoveredVariables, suggestText } from '../profileSuggestions'
import { discoveredVideos, recommendVideo, videosForSelection } from '../discoveredVideos'
import { catalogChoices } from '../personalizationPlan'
import type { BeamBusinessProfile } from '../beamProfileContent'

const raw = (fixture as unknown as { business_profile: Record<string, unknown> }).business_profile
const server = normalizeBeamResult(fixture as never)!.businessProfile as BeamBusinessProfile
const once = combineSameSite(null, server)!
const repeated = combineSameSite(combineSameSite(null, server), server)!          // a second discovery of the same site
const saved = sanitizeProfile(JSON.parse(JSON.stringify(repeated)))!               // what is stored and read back

const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0)

describe('every field the worker returned reaches the saved profile', () => {
  const keys = Object.keys(raw).filter((k) => !empty(raw[k]))
  it('keeps every non-empty top-level field, value for value', () => {
    for (const k of keys) expect({ k, v: (saved as Record<string, unknown>)[k] }).toEqual({ k, v: raw[k] })
  })
  it('does not change anything when the same site is discovered twice', () => {
    expect(repeated).toEqual(once)
  })
  it('keeps catalog detail on each product and service (price, link, source, method)', () => {
    const desk = saved.products!.find((p) => p.name === 'Walnut desk')!
    expect(desk).toMatchObject({ amount: '420.00', currency: 'USD', availability: 'in_stock', purchase_url: 'https://cedar.example/buy/walnut-desk', item_url: 'https://cedar.example/shop/walnut-desk', source_url: expect.stringContaining('cedar.example') })
    expect(desk.features).toEqual(['Height range: 70-120 cm'])
    expect(saved.services![0]).toMatchObject({ name: 'Furniture assembly', booking_url: 'https://cedar.example/book/assembly', price: expect.stringContaining('60') })
  })
  it('keeps FAQs, events, ratings and history with their sources', () => {
    expect(saved.faqs).toHaveLength(1); expect(saved.faqs![0]).toMatchObject({ question: 'How long is delivery?', source_url: expect.any(String) })
    expect(saved.events![0]).toMatchObject({ name: 'Open house' })
    expect(saved.rating_summary).toMatchObject({ value: 4.9, count: 88 })
    expect(saved.history?.length ?? 0).toBeGreaterThan(0)
  })
  it('keeps the video records, including which product or service each belongs to', () => {
    const v = discoveredVideos(saved)
    expect(v.find((x) => x.title === 'Walnut desk demonstration')).toMatchObject({ product: 'Walnut desk', kind: 'direct', importEligible: true, durationSeconds: 90, width: 1920 })
    expect(v.find((x) => x.title === 'Furniture assembly walkthrough')).toMatchObject({ service: 'Furniture assembly', kind: 'embed', importEligible: false })
  })
})

describe('the saved fields reach their consumers', () => {
  it('lists the products and service to choose from', () => {
    const c = catalogChoices(saved)
    expect(c.products.map((p) => p.name)).toEqual(['Walnut desk', 'Oak shelf'])
    expect(c.services.map((s) => s.name)).toEqual(['Furniture assembly'])
  })
  it('choosing Walnut desk gives its price, its purchase link and its own demonstration, and nothing of the Oak shelf', () => {
    const vars = discoveredVariables(saved, { productService: 'Walnut desk' })
    expect(vars).toMatchObject({ price: 'USD 420.00', bookingUrl: 'https://cedar.example/buy/walnut-desk' })
    expect(videosForSelection(discoveredVideos(saved), 'Walnut desk').own.map((x) => x.title)).toEqual(['Walnut desk demonstration'])
    expect(recommendVideo(saved, 'Walnut desk').video?.url).toBe('https://cedar.example/media/walnut-desk.mp4')
    expect(JSON.stringify([vars, recommendVideo(saved, 'Walnut desk')])).not.toMatch(/Oak shelf|oak-shelf|89\.00|Furniture assembly/)
  })
  it('choosing Oak shelf switches every value to the Oak shelf', () => {
    const vars = discoveredVariables(saved, { productService: 'Oak shelf' })
    expect(vars).toMatchObject({ price: 'USD 89.00', bookingUrl: 'https://cedar.example/buy/oak-shelf' })
    expect(recommendVideo(saved, 'Oak shelf').video?.title).toBe('Oak shelf demo')
    expect(JSON.stringify(vars)).not.toMatch(/Walnut|420|Furniture assembly/)
  })
  it('choosing the service gives its booking link and its walkthrough as a reference, not importable footage', () => {
    expect(discoveredVariables(saved, { productService: 'Furniture assembly' })).toMatchObject({ serviceName: 'Furniture assembly', price: 'USD 60', bookingUrl: 'https://cedar.example/book/assembly' })
    const r = recommendVideo(saved, 'Furniture assembly')
    expect(r.status).toBe('general')                       // the only service video is an embed, so business footage is offered instead, labelled as such
    expect(r.reason).toMatch(/Furniture assembly’s own video can’t be imported/)
  })
  it('turns the FAQ, offers and tone into suggestions without inventing anything', () => {
    const t = suggestText(saved, { businessName: 'Cedar Furniture', productService: 'Walnut desk' })
    expect(t.some((x) => x.field === 'offer' && /Free delivery/.test(x.text))).toBe(true)
    expect(t.find((x) => x.field === 'callToAction')?.text).toBeTruthy()
  })
})

describe('a second discovery adds to the profile instead of dropping what is new', () => {
  it('keeps history and people found only on the later run, and never duplicates the ones both runs found', () => {
    const first = { ...server, history: [{ text: 'Founded in 1987', year: 1987 }], people: [{ name: 'Ana Cedar', role: 'Owner' }] } as BeamBusinessProfile
    const later = { ...server, history: [{ text: 'Founded in 1987', year: 1987 }, { text: 'Moved to Austin in 2004', year: 2004 }], people: [{ name: 'Ana Cedar' }, { name: 'Ben Oak', role: 'Carpenter' }] } as BeamBusinessProfile
    const m = combineSameSite(first, later)!
    expect(m.history!.map((h) => h.text).sort()).toEqual(['Founded in 1987', 'Moved to Austin in 2004'])
    expect(m.people!.map((p) => p.name).sort()).toEqual(['Ana Cedar', 'Ben Oak'])
    expect(m.people!.find((p) => p.name === 'Ana Cedar')!.role).toBe('Owner')   // the earlier detail is kept when the later run lacked it
  })
})

describe('missing optional fields never crash or invent values', () => {
  it('handles a worker response with almost nothing', () => {
    const bare = normalizeBeamResult({ business_profile: { website: 'https://x.example/', name: 'X' }, discovered_assets: [] } as never)!.businessProfile as BeamBusinessProfile
    const s = sanitizeProfile(JSON.parse(JSON.stringify(combineSameSite(combineSameSite(null, bare), bare))))!
    expect(discoveredVideos(s)).toEqual([])
    expect(discoveredVariables(s, { productService: 'Anything' })).toEqual({})
    expect(recommendVideo(s, 'Anything')).toMatchObject({ status: 'missing', video: null })
    expect(suggestText(s, {})).toEqual([])
  })
})
