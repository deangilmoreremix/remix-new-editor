import { describe, expect, it } from 'vitest'
import { campaignExceptions, plansToCsv, summarizeBusinessPlan } from '../bulkPlans'
import { deriveVideoRoles } from '../roleSuggestions'
import type { BeamBusinessProfile } from '../beamProfileContent'

const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }], showEndCard: true, hasVoiceover: false })
const A: BeamBusinessProfile = {
  name: 'Alpha Tea', phone: { value: '555 0100', source_url: 'https://alpha.test/contact' } as never,
  products: [{ name: 'Green tea', image_url: 'https://alpha.test/g.jpg', source_url: 'https://alpha.test/shop' }],
  ctas: [{ text: 'Order online', url: 'https://alpha.test/order', intent: 'purchase', source_url: 'https://alpha.test/' }],
  offers: [{ text: '10% off first order', valid_until: '2999-01-01', source_url: 'https://alpha.test/' }],
}
const B: BeamBusinessProfile = { name: 'Beta Garage', services: [{ name: 'Brake repair', source_url: 'https://beta.test/services' }] }

describe('summarizeBusinessPlan', () => {
  it('builds each plan from that business only, so nothing leaks between businesses', () => {
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, A, roles)
    const b = summarizeBusinessPlan({ name: 'Beta Garage', website: 'https://beta.test' }, B, roles)
    expect(a.headline).toBe('Explore Green tea')
    expect(a.cta).toBe('Order online')
    expect(a.offer).toBe('10% off first order')
    expect(a.productsWithPhoto).toBe(1)
    expect(b.headline).toBe('Learn more about Brake repair')
    for (const v of [b.cta, b.offer, b.phone, b.product]) expect(v ?? '').not.toMatch(/Order online|10% off|555|Green tea|Alpha/)
    expect(b.sources.every((s) => s.includes('beta.test'))).toBe(true)
  })
  it('an empty profile yields no invented text', () => {
    const p = summarizeBusinessPlan({ name: 'Gamma', website: 'https://gamma.test' }, null, roles)
    expect(p.offer).toBeUndefined()
    expect(p.phone).toBeUndefined()
    expect(p.readiness.found).toBe(0)
  })
  it('exports a CSV with one row per business', () => {
    const csv = plansToCsv([summarizeBusinessPlan({ name: 'Alpha, Tea', website: 'https://alpha.test' }, A, roles)])
    expect(csv.split('\r\n')[1]).toContain('"Alpha, Tea"')
    expect(csv.trim().split('\r\n')).toHaveLength(2)
  })
})

describe('photo picks and exceptions', () => {
  const withLogo: BeamBusinessProfile = { ...A, brand: { logo_variants: ['https://alpha.test/logo.svg', 'http://alpha.test/insecure.png'] } }
  it('proposes only photos the business’s own profile names, with their source page', () => {
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, withLogo, roles)
    expect(a.picks.map((p) => [p.role, p.url])).toEqual([['logo', 'https://alpha.test/logo.svg'], ['product', 'https://alpha.test/g.jpg']])
    expect(a.picks[1].sourceUrl).toBe('https://alpha.test/shop')
    expect(a.problems).toEqual([])
  })
  it('never lends one business’s photos to another', () => {
    const b = summarizeBusinessPlan({ name: 'Beta Garage', website: 'https://beta.test' }, B, roles)
    expect(b.picks).toEqual([])
    expect(JSON.stringify(b)).not.toContain('alpha.test')
  })
  it('says what is missing instead of filling it in, and lists only the businesses that need attention', () => {
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, withLogo, roles)
    const b = summarizeBusinessPlan({ name: 'Beta Garage', website: 'https://beta.test' }, B, roles)
    expect(b.problems).toEqual(expect.arrayContaining(['No logo found', 'No contact found']))
    expect(campaignExceptions([a, b]).map((e) => e.name)).toEqual(['Beta Garage'])
    expect(plansToCsv([a, b])).toMatch(/No logo found/)
  })
})

describe('landing page preparation', () => {
  it('says what a page could start with, holds quotes and hours back, and creates nothing', () => {
    const withExtras: BeamBusinessProfile = {
      ...A,
      testimonials: [{ text: 'Great tea', author: 'Sam', source_url: 'https://alpha.test/' }] as never,
      opening_hours: [{ day: 'monday', open: '09:00', close: '17:00', source_url: 'https://alpha.test/' }] as never,
    }
    const a = summarizeBusinessPlan({ name: 'Alpha Tea', website: 'https://alpha.test' }, withExtras, roles)
    expect(a.landingPage.ready).toBe(true)
    expect(a.landingPage.includes).toEqual(expect.arrayContaining(['offer', 'products', 'call to action', 'phone']))
    expect(a.landingPage.heldBack).toEqual(['customer quotes (need permission)', 'opening hours (need to be confirmed current)'])
    expect(plansToCsv([a])).toContain('ready: ')
  })
  it('a business with nothing published is not ready and holds nothing back', () => {
    const g = summarizeBusinessPlan({ name: 'Gamma', website: 'https://gamma.test' }, null, roles)
    expect(g.landingPage).toEqual({ ready: false, includes: [], heldBack: [] })
  })
})
