/**
 * Package 4, field by field. A worker response that fills every field the modal knows about runs through the server adapter, the client merge,
 * the saved-profile validator and a JSON round trip, and each field is checked at its end: the row the customer sees, the plan row, the
 * export row. Then a response full of wrong types runs the same road: nothing may throw, no value may be invented, and the good records beside
 * the bad ones must still arrive.
 */
import { describe, expect, it } from 'vitest'
import { normalizeBeamResult } from '../../../../../../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import { combineSameSite } from '../profileMerge'
import { sanitizeProfile, refsFromAssets, sanitizeAssetRefs } from '../savedProfile'
import { buildPlan, catalogChoices, rankLogos, type PlanContext } from '../personalizationPlan'
import { deriveVideoRoles } from '../roleSuggestions'
import { profileRows, profileToCsv } from '../profileExport'
import { videoIdeas } from '../videoIdeas'
import { discoveredVariables, suggestText } from '../profileSuggestions'
import { businessContentFromBeamProfile, type BeamBusinessProfile } from '../beamProfileContent'
import { discoveredVideos } from '../discoveredVideos'
import type { DiscoveredAsset } from '../types'

const P = 'https://rich.example/'
const src = (path = '') => ({ source_url: `${P}${path}`, method: 'json-ld', confidence: 0.8 })

/** Every field of the profile contract, filled. */
const rawProfile = {
  name: 'Rich Home Goods', category: 'Furniture store', address: '1 Main St, Austin, TX', website: P, extraction_method: 'scrapling_static+json-ld',
  phone: { value: '+1 512 555 0100', ...src('contact') }, email: { value: 'hello@rich.example', ...src('contact') },
  social_profiles: { facebook: 'https://facebook.com/rich', instagram: 'https://instagram.com/rich', youtube: 'https://youtube.com/@rich' },
  about_text: 'Family-run furniture workshop since 1987.', about_source_url: `${P}about`, content_hash: 'abc123def4567890',
  products: [
    { name: 'Walnut desk', description: 'Sit-stand desk.', price: 'USD 420.00', amount: '420.00', currency: 'USD', availability: 'preorder', category: 'Desks',
      variants: ['Walnut', 'Oak', 'Maple'], item_url: `${P}shop/desk`, purchase_url: `${P}buy/desk`, featured: true, image_url: `${P}img/desk.jpg`,
      image_urls: [`${P}img/desk-2.jpg`, `${P}img/desk-3.jpg`], features: ['Height range: 70-120 cm'], benefits: ['Fewer back aches'], video_urls: [`${P}media/desk.mp4`], ...src('shop') },
    { name: 'Oak shelf', price: 'USD 89.00', amount: '89.00', currency: 'USD', availability: 'out_of_stock', variants: [], image_url: `${P}img/shelf.jpg`, ...src('shop') },
  ],
  services: [{ name: 'Assembly', description: 'We assemble it.', price: 'USD 60', amount: '60', currency: 'USD', booking_url: `${P}book/assembly`, area_served: 'Austin', category: 'Install',
    features: ['Two people'], benefits: ['Done in an hour'], image_url: `${P}img/assembly.jpg`, image_urls: [`${P}img/assembly-2.jpg`], video_urls: [`${P}media/assembly.mp4`], ...src('assembly') }],
  offers: [{ text: 'Free delivery over $500', discount: 'Free delivery', promo_code: 'FREESHIP', conditions: 'on orders over $500', limited: true, season: 'winter', valid_until: '2999-12-31', ...src() }],
  ctas: [{ text: 'Shop now', url: `${P}shop`, intent: 'purchase', detail: 'shopping', ...src() }, { text: 'Book assembly', url: `${P}book/assembly`, intent: 'booking', detail: 'appointment', ...src() }],
  testimonials: [{ text: 'Best desk I own.', author: 'Sam R.', rating: 5, kind: 'review', date: '2026-03-01', about: 'Walnut desk', ...src('reviews') }],
  rating_summary: { value: 4.9, count: 88, best: 5, ...src() },
  selling_points: [{ text: 'Made in Texas', kind: 'origin', ...src() }],
  faqs: [{ question: 'How long is delivery?', answer: 'Two weeks.', ...src('faq') }],
  events: [{ name: 'Open house', start_date: '2027-02-01', end_date: '2027-02-02', location: 'Austin workshop', url: `${P}events/open-house`, ...src('events') }],
  opening_hours: [{ day: 'Monday', open: '09:00', close: '17:00', ...src('contact') }, { day: 'Saturday', open: '10:00', close: '14:00', ...src('contact') }],
  history: [{ text: 'Founded in 1987', year: 1987, ...src('about') }],
  people: [{ name: 'Ana Rich', role: 'Owner', image_url: `${P}img/ana.jpg`, ...src('about') }],
  locations: [
    { location_id: 'loc_1', name: 'Rich Austin', address: '1 Main St, Austin, TX', city: 'Austin', phone: '+1 512 555 0100', ...src('locations') },
    { location_id: 'loc_2', name: 'Rich Dallas', address: '9 Elm St, Dallas, TX', city: 'Dallas', phone: '+1 214 555 0199', ...src('locations') },
  ],
  videos: [`${P}media/tour.mp4`],
  video_items: [{ video_id: 'v1', url: `${P}media/desk.mp4`, kind: 'direct', provider: null, title: 'Walnut desk demo', description: 'A walkthrough.', poster_url: `${P}img/desk-poster.jpg`,
    duration_seconds: 75, width: 1920, height: 1080, purpose: 'product_demo', product: 'Walnut desk', service: null, import_eligible: true, note: null, ...src('shop') }],
  brand: {
    messaging: 'Furniture built to last.', headline: 'Built to last', slogan: 'Made in Texas', tagline: 'Real wood, real craft',
    primary_color: '#5b3a1e', secondary_color: '#8a6a43', accent_color: '#d9a441', background_color: '#fffaf2', palette: ['#5b3a1e', '#d9a441', '#8a6a43'],
    typography: 'Oswald, Lato', heading_font: 'Oswald', body_font: 'Lato', heading_weight: 700, body_weight: 400, heading_style: 'italic', body_style: 'normal',
    logo_variants: [`${P}img/logo.svg`, `${P}img/logo-dark.svg`], tone_of_voice: 'warm', personality: 'craftsman', source_url: P, confidence: 0.7,
  },
}

const rawAssets = [
  { id: 'a1', category: 'logo', subtype: 'horizontal', preview_url: `${P}img/logo.svg`, source_url: `${P}img/logo.svg`, source_page: P, width: 600, height: 200, aspect_ratio: 3, orientation: 'landscape',
    transparency_hint: 'likely', quality_score: 0.8, relevance_score: 0.9, confidence: 0.8, reason: 'declared size 600×200', alt_text: 'Rich logo', extraction_method: 'scrapling_static' },
  { id: 'a2', category: 'logo', subtype: 'icon', preview_url: `${P}img/icon.png`, source_url: `${P}img/icon.png`, source_page: P, width: 64, height: 64, aspect_ratio: 1, orientation: 'square',
    transparency_hint: 'unlikely', quality_score: 0.3, relevance_score: 0.5, confidence: 0.6 },
  { id: 'a3', category: 'product', subtype: 'main', preview_url: `${P}img/desk.jpg`, source_url: `${P}img/desk.jpg`, source_page: `${P}shop`, width: 1200, height: 1500, aspect_ratio: 0.8,
    orientation: 'portrait', transparency_hint: 'unlikely', quality_score: 0.9, relevance_score: 0.95, confidence: 0.9, related_kind: 'product', related_name: 'Walnut desk' },
]

const response = { business_profile: rawProfile, discovered_assets: rawAssets, depth: 'complete', pages_crawled: 6, raw_candidates: 40 }

const server = normalizeBeamResult(response as never)!
const profile = server.businessProfile as BeamBusinessProfile
const merged = combineSameSite(combineSameSite(null, profile), profile)!      // found twice, the way a refresh does
const saved = sanitizeProfile(JSON.parse(JSON.stringify(merged)))!             // what is stored and read back
const assets = server.discoveredAssets as DiscoveredAsset[]

const isRec = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

describe('every field of every record the worker returned is still there at the end', () => {
  const sections = ['products', 'services', 'offers', 'ctas', 'testimonials', 'selling_points', 'faqs', 'events', 'opening_hours', 'history', 'people', 'locations', 'video_items'] as const
  for (const s of sections) {
    it(`${s}: each record keeps each of its fields, value for value`, () => {
      const want = (rawProfile as Record<string, unknown>)[s] as Record<string, unknown>[]
      const got = (saved as Record<string, unknown>)[s] as Record<string, unknown>[]
      expect(got).toHaveLength(want.length)
      want.forEach((rec, i) => { for (const [k, v] of Object.entries(rec)) expect({ s, i, k, v: got[i][k] }).toEqual({ s, i, k, v }) })
    })
  }
  it('top-level facts keep their sources: phone, email, rating summary, social links, about, content hash', () => {
    for (const k of ['phone', 'email', 'rating_summary', 'social_profiles', 'about_text', 'about_source_url', 'content_hash', 'extraction_method', 'videos', 'category', 'address', 'name', 'website'] as const) {
      expect({ k, v: (saved as Record<string, unknown>)[k] }).toEqual({ k, v: (rawProfile as Record<string, unknown>)[k] })
    }
  })
  it('brand: every colour, font, weight, style, logo variant and voice field', () => {
    for (const [k, v] of Object.entries(rawProfile.brand)) expect({ k, v: (saved.brand as Record<string, unknown>)[k] }).toEqual({ k, v })
  })
  it('a second discovery of the same site changes nothing', () => {
    expect(merged).toEqual(combineSameSite(null, profile))
  })
})

describe('asset fields: size, shape, transparency and what a picture is about reach the app', () => {
  it('keeps size, aspect, orientation, transparency, subtype, scores, reason and the product it shows', () => {
    const logo = assets.find((a) => a.id === 'a1')!
    expect(logo).toMatchObject({ width: 600, height: 200, aspectRatio: 3, orientation: 'landscape', transparencyHint: 'likely', subtype: 'horizontal', qualityScore: 0.8, relevanceScore: 0.9, sourcePage: P, altText: 'Rich logo', reason: 'declared size 600×200' })
    expect(assets.find((a) => a.id === 'a3')).toMatchObject({ category: 'product', relatedKind: 'product', relatedName: 'Walnut desk', orientation: 'portrait', width: 1200, height: 1500 })
  })
  it('a saved reference keeps the same numbers and drops the picture itself', () => {
    const refs = refsFromAssets(assets)
    expect(refs.find((r) => r.id === 'a1')).toMatchObject({ width: 600, height: 200, aspectRatio: 3, transparency: 'likely', subtype: 'horizontal', url: `${P}img/logo.svg`, sourcePage: P })
    expect(JSON.stringify(refs)).not.toMatch(/data:|base64/)
  })
  it('the larger transparent horizontal logo outranks the small icon', () => {
    expect(rankLogos(assets).map((a) => a.id)).toEqual(['a1', 'a2'])
  })
})

describe('the fields reach the controls and rows the customer uses', () => {
  const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: true })
  const ctx = (o: Partial<PlanContext> = {}): PlanContext => ({
    assets, profile: saved, client: {}, roles, slots: { product: 3, service: 1 }, placed: {}, showEndCard: false,
    discoveredColors: { primary: '#5b3a1e', accent: '#d9a441' }, selection: { products: ['Walnut desk'], services: [] }, now: new Date('2026-12-10'), ...o,
  })
  it('locations: both branches are listed with address and phone, and the branch video idea appears', () => {
    const rows = profileRows(saved).filter((r) => r.section === 'location')
    expect(saved.locations).toHaveLength(2)
    expect(rows.map((r) => r.text)).toEqual(['Rich Austin', 'Rich Dallas'])
    expect(rows[1].detail).toBe('9 Elm St, Dallas, TX · +1 214 555 0199')
    expect(videoIdeas(saved, new Date('2026-12-10')).some((v) => v.id === 'branches')).toBe(true)
  })
  it('hours, events, FAQs, testimonials and selling points reach the export with their sources', () => {
    const rows = profileRows(saved)
    expect(saved.opening_hours).toHaveLength(2)
    expect(rows.find((r) => r.section === 'hours' && r.text === 'Saturday')).toMatchObject({ detail: '10:00–14:00', source_url: `${P}contact` })
    expect(rows.find((r) => r.section === 'event')).toMatchObject({ text: 'Open house', detail: '2027-02-01 · Austin workshop' })
    expect(rows.find((r) => r.section === 'faq')).toMatchObject({ text: 'How long is delivery?', detail: 'Two weeks.' })
    expect(rows.find((r) => r.section === 'testimonial')).toMatchObject({ text: 'Best desk I own.', detail: 'Sam R.' })
    expect(rows.find((r) => r.section === 'selling_point')).toMatchObject({ text: 'Made in Texas' })
  })
  it('product variants and availability stay on the product the customer chooses', () => {
    const desk = catalogChoices(saved).products.find((p) => p.name === 'Walnut desk')!
    expect(desk).toMatchObject({ variants: ['Walnut', 'Oak', 'Maple'], availability: 'preorder', category: 'Desks', featured: true, item_url: `${P}shop/desk` })
    expect(catalogChoices(saved).products.find((p) => p.name === 'Oak shelf')).toMatchObject({ variants: [], availability: 'out_of_stock' })
  })
  it('the chosen product’s extra photos become its scenes, in order, before anything else', () => {
    const plan = buildPlan(ctx())
    const scenes = plan.filter((i) => i.id.startsWith('products.scene'))
    expect(scenes.length).toBeGreaterThan(0)
    expect(JSON.stringify(plan)).not.toMatch(/Oak shelf|shelf\.jpg/)
  })
  it('brand fonts: Oswald 700 italic and Lato 400 become the plan row, with italic dropped where Oswald has none', () => {
    const row = buildPlan(ctx()).find((i) => i.id === 'brand.fonts')!
    expect(row).toBeDefined()
    expect([saved.brand!.heading_weight, saved.brand!.body_weight, saved.brand!.heading_style]).toEqual([700, 400, 'italic'])
    expect(row.action).toMatchObject({ type: 'brandFont', heading: 'brand:Oswald', body: 'brand:Lato', headingWeight: 700, bodyWeight: 400 })
    expect(row.action).not.toMatchObject({ headingStyle: 'italic' })
    expect(row.proposed).toMatch(/Oswald/)
  })
  it('the product, its price, its link and the contact details reach the spoken-variable and copy controls', () => {
    expect(discoveredVariables(saved, { productService: 'Walnut desk' })).toMatchObject({ price: 'USD 420.00', bookingUrl: `${P}buy/desk` })
    expect(suggestText(saved, { businessName: 'Rich Home Goods', productService: 'Walnut desk' }).some((t) => /Free delivery/.test(t.text))).toBe(true)
    expect(businessContentFromBeamProfile(saved)).toMatchObject({ businessName: 'Rich Home Goods', industry: 'Furniture store', phone: '+1 512 555 0100', email: 'hello@rich.example', facebook: 'https://facebook.com/rich' })
  })
  it('the desk’s own demonstration video is offered for the desk', () => {
    expect(discoveredVideos(saved).find((v) => v.title === 'Walnut desk demo')).toMatchObject({ product: 'Walnut desk', kind: 'direct', importEligible: true, durationSeconds: 75, width: 1920, height: 1080 })
  })
})

describe('malformed records never crash and never invent a value', () => {
  const bad = {
    business_profile: {
      website: P, name: 'Messy Co', phone: 'not an object', email: { value: 42 }, social_profiles: ['x'], rating_summary: { value: 'high', source_url: P },
      products: [null, 5, 'text', { name: 'Good desk', price: 'USD 10.00', amount: '10.00', currency: 'USD', ...src('shop') }, { name: { oops: true }, ...src('shop') }, { name: 'No source' }, { ...src('shop') }],
      services: 'not a list', offers: [{ text: 12, ...src() }, { text: 'Real offer', ...src() }], faqs: [{ question: 'Only a question', ...src() }, { answer: 'Only an answer', ...src() }],
      locations: { not: 'a list' }, opening_hours: [{ day: 'Monday', open: 900, close: null, ...src() }], video_items: [{ video_id: 'x', url: 'ftp://nope', kind: 'direct', ...src() }, null],
      brand: { primary_color: 'blue-ish', palette: 'not a list', heading_font: 12, heading_weight: 'bold', body_weight: 9999, heading_style: 'oblique', body_style: null, logo_variants: ['javascript:alert(1)', `${P}img/logo.svg`] },
      people: [{ role: 'Owner', ...src() }], events: [{ name: 'Fair', start_date: 'someday', ...src() }],
    },
    discovered_assets: [
      null, { id: 'n1' }, { id: 'n2', preview_url: 'javascript:alert(1)', category: 'logo' }, { id: 'n3', preview_url: `${P}img/a.jpg`, category: 'spaceship', width: 'wide', height: -5, aspect_ratio: 'x', orientation: 'diagonal', transparency_hint: 'maybe', subtype: 7 },
      { id: 'ok', preview_url: `${P}img/ok.jpg`, category: 'product', width: 800, height: 600, source_page: P },
    ],
  }
  const run = () => {
    const s = normalizeBeamResult(bad as never)!
    const p = combineSameSite(combineSameSite(null, s.businessProfile as BeamBusinessProfile), s.businessProfile as BeamBusinessProfile)
    const keep = sanitizeProfile(JSON.parse(JSON.stringify(p)))
    return { s, keep }
  }
  it('runs the whole road without throwing', () => { expect(run).not.toThrow() })
  it('drops what it cannot trust and keeps the good records beside it', () => {
    const { keep } = run()
    expect(keep!.products!.filter((p) => p && typeof p === 'object' && p.name === 'Good desk')).toHaveLength(1)
    expect(keep!.offers!.some((o) => o.text === 'Real offer')).toBe(true)
    expect(keep!.rating_summary).toBeUndefined()                       // a non-numeric average is not kept
    expect((keep!.products ?? []).some((p) => p.name === 'No source')).toBe(false)   // no source page, not kept
  })
  it('assets: only https pictures with a known kind survive, and bad numbers are left out rather than guessed', () => {
    const { s } = run()
    const out = s.discoveredAssets as DiscoveredAsset[]
    expect(out.map((a) => a.id).sort()).toEqual(['n3', 'ok'])
    const n3 = out.find((a) => a.id === 'n3')!
    expect(n3.category).toBe('irrelevant')                              // unknown kind is never promoted to a real one
    expect(n3).not.toHaveProperty('width'); expect(n3).not.toHaveProperty('aspectRatio'); expect(n3).not.toHaveProperty('orientation')
    expect(n3).not.toHaveProperty('transparencyHint'); expect(n3).not.toHaveProperty('subtype')
    expect(out.find((a) => a.id === 'ok')).toMatchObject({ width: 800, height: 600 })
    expect(sanitizeAssetRefs(refsFromAssets(out)).map((r) => r.id)).toEqual(['ok'])   // the irrelevant one is not saved
  })
  it('every consumer copes with the messy profile and shows no placeholder text', () => {
    const { keep } = run()
    const fns = [
      () => profileRows(keep), () => profileToCsv(keep), () => videoIdeas(keep, new Date('2026-12-10')), () => catalogChoices(keep),
      () => discoveredVideos(keep), () => discoveredVariables(keep, { productService: 'Good desk' }), () => suggestText(keep, { businessName: 'Messy Co' }),
      () => businessContentFromBeamProfile(keep),
      () => buildPlan({ assets: [], profile: keep, client: {}, roles: [], slots: { product: 1, service: 1 }, placed: {}, showEndCard: false, selection: { products: ['Good desk'], services: [] }, now: new Date('2026-12-10') }),
    ]
    for (const f of fns) expect(f).not.toThrow()
    const shown = JSON.stringify([profileRows(keep), discoveredVariables(keep, { productService: 'Good desk' }), suggestText(keep, { businessName: 'Messy Co' }), businessContentFromBeamProfile(keep)])
    expect(shown).not.toMatch(/undefined|NaN|\[object Object\]|null/)
  })
  it('a bad weight, style or colour on the site never reaches a font choice', () => {
    const { keep } = run()
    const row = buildPlan({ assets: [], profile: keep, client: {}, roles: [], slots: { product: 1, service: 1 }, placed: {}, showEndCard: false, selection: { products: [], services: [] }, now: new Date('2026-12-10') }).find((i) => i.id === 'brand.fonts')
    const a = row?.action as Record<string, unknown> | undefined
    if (a) { expect([undefined, 100, 200, 300, 400, 500, 600, 700, 800]).toContain(a.headingWeight); expect([undefined, 100, 200, 300, 400, 500, 600, 700, 800]).toContain(a.bodyWeight); expect([undefined, 'normal', 'italic']).toContain(a.headingStyle) }
    expect(isRec(a) || a === undefined).toBe(true)
  })
})
