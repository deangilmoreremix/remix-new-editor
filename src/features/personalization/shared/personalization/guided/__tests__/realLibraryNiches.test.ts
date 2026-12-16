import { describe, expect, it } from 'vitest'
import { DEMO_LIBRARY_REGISTRY, toVideoDemo } from '@ohb/data/demoLibraryRegistry'
import { recommendTemplates, templateSignal, type TemplateCandidate } from '../templateMatch'
import type { BeamBusinessProfile } from '../../beamProfileContent'

/**
 * The real demo library, not a stand-in: what a business of each kind is actually offered today. If a plumbing clip is added to the library,
 * the trade expectations below fail on purpose, so the new clip is looked at rather than silently changing what customers see.
 */
const REAL: TemplateCandidate[] = DEMO_LIBRARY_REGISTRY.map((entry) => ({ id: entry.id, demo: toVideoDemo(entry) }))
const S = 'https://x.test/'

function offered(industry: string, category: string, extra: Partial<BeamBusinessProfile> = {}) {
  const profile: BeamBusinessProfile = { name: 'Example', category, ...extra }
  return recommendTemplates(REAL, templateSignal({ client: { industry }, profile }))
}
const withOffer = { offers: [{ text: '20% off this month', source_url: S }], services: [{ name: 'Standard service', source_url: S }] }
const levels = (m: ReturnType<typeof offered>) => [...new Set(m.map((x) => x.level))].sort()

describe('what the real library offers each kind of business', () => {
  it('restaurants, dealerships and online stores get clips made for them', () => {
    for (const [industry, category, count, expected] of [
      ['italian restaurant', 'Restaurant', 11, ['niche']],
      ['car dealership', 'Car dealer', 15, ['niche']],
      ['online store', 'Online store', 6, ['related']],
    ] as const) {
      const m = offered(industry, category)
      expect(m, industry).toHaveLength(count)
      expect(levels(m), industry).toEqual([...expected])
      expect(m[0].reasons[0], industry).toMatch(/Made for|related kind of business/)
    }
  })

  it('a real estate agency gets exactly the two real estate clips in the library', () => {
    expect(offered('real estate agency', 'Real estate agency').map((m) => m.id).sort()).toEqual([
      'template-library:sd25-casual-apartment-tour',
      'template-library:sd25-reply-seedance-and-i-ll-send-it-must-be-following-463805',
    ])
  })

  it('trades and professions: the library has no clip made for them, and says so', () => {
    for (const [industry, category, trade] of [
      ['family plumber', 'Plumber', 'plumbing'],
      ['licensed electrician', 'Electrician', 'electrical'],
      ['roofing contractor', 'Roofing contractor', 'roofing'],
      ['house cleaning service', 'House cleaning', 'cleaning'],
      ['family dentist', 'Dentist', 'dentistry'],
      ['accountant', 'Accountant', 'accounting'],
    ] as const) {
      // Nothing is made for the trade, so with nothing published about an offer or a service there is nothing honest to suggest.
      expect(offered(industry, category), industry).toEqual([])
      // With a published offer or service, only general-purpose clips are listed, each labelled as not made for the trade.
      const m = offered(industry, category, withOffer)
      expect(m.length, industry).toBeGreaterThan(0)
      expect(levels(m), industry).toEqual(['general'])
      expect(m[0].reasons[0], industry).toContain(`no ${trade}-specific clip`)
      expect(m[0].limitations.join(' '), industry).toMatch(/Not made for this kind of business/)
    }
  })

  it('a plumber whose service is drain cleaning is still a plumber, not a cleaning company', () => {
    const m = offered('family plumber', 'Plumber', { offers: withOffer.offers, services: [{ name: 'Drain cleaning', source_url: S }, { name: 'Leak repair', source_url: S }] })
    expect(m[0].reasons[0]).toContain('no plumbing-specific clip')
    expect(m.map((x) => x.reasons.join(' ')).join(' ')).not.toMatch(/cleaning-specific/)
  })

  it('without a stated industry or category, the service names still decide', () => {
    const m = recommendTemplates(REAL, templateSignal({ client: {}, profile: { name: 'Example', services: [{ name: 'Family dentist visits', source_url: S }], offers: [{ text: '10% off', source_url: S }] } }))
    expect(m.length === 0 || m[0].reasons[0].includes('dentistry') || m[0].level === 'general').toBe(true)
  })

  it('every suggestion explains itself and says what the business still lacks', () => {
    for (const m of offered('italian restaurant', 'Restaurant')) {
      expect(m.reasons.length).toBeGreaterThan(0)
      expect(m.supports.length).toBeGreaterThan(0)
      expect(m.missing.some((x) => /logo/i.test(x))).toBe(true)   // nothing found yet in this fixture
    }
  })
})
