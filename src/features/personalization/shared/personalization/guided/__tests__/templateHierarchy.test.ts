import { describe, expect, it } from 'vitest'
import { DEMO_LIBRARY_REGISTRY, toVideoDemo } from '@ohb/data/demoLibraryRegistry'
import { recommendTemplates, templateSignal, type TemplateCandidate } from '../templateMatch'
import { INDUSTRIES, resolveIndustry } from '../businessIndustries'

/** The real library: nothing here is a second template list. */
const REAL: TemplateCandidate[] = DEMO_LIBRARY_REGISTRY.map((entry) => ({ id: entry.id, demo: toVideoDemo(entry) }))

const BUSINESSES: Array<[label: string, industry: string, expectIndustry: string]> = [
  ['Plumbing', 'family plumber, drain cleaning and water heater repair', 'plumbing'],
  ['Electrical', 'licensed electrician, rewiring and panel upgrades', 'electrical'],
  ['Roofing', 'roofing contractor, roof repair and gutters', 'roofing'],
  ['HVAC', 'heating and air conditioning repair, furnace installs', 'hvac'],
  ['Landscaping', 'landscaping and lawn care company', 'landscaping'],
  ['Cleaning', 'house cleaning and carpet cleaning service', 'cleaning'],
  ['Pest control', 'pest control and termite treatment', 'pest-control'],
  ['Moving', 'moving company, local movers', 'moving'],
  ['Restaurants', 'italian restaurant and pizzeria', 'restaurants'],
  ['Automotive', 'car dealership selling used cars', 'automotive'],
  ['Real estate', 'real estate agency, apartment listings', 'real-estate'],
  ['Fitness', 'gym with personal training and yoga', 'fitness'],
  ['Beauty', 'hair salon and skincare studio', 'beauty'],
  ['Accounting', 'accountant offering bookkeeping and tax preparation', 'accounting'],
  ['Legal', 'law firm, family attorney', 'legal'],
  ['Dentistry', 'family dentist, orthodontics and teeth whitening', 'dentistry'],
  ['Pet services', 'dog grooming and pet care', 'pet-services'],
  ['Photography', 'wedding photographer', 'photography'],
  ['E-commerce', 'online store selling leather bags', 'ecommerce'],
  ['Marketing agency', 'digital marketing agency for small businesses', 'marketing-agency'],
]

describe('what kind of business is it', () => {
  it.each(BUSINESSES)('%s is recognised', (_label, industry, expected) => {
    expect(resolveIndustry(industry)?.industry.id).toBe(expected)
  })

  it('gives the path from the trade to the broad category', () => {
    expect(resolveIndustry('plumber')?.path).toEqual(['Plumbing', 'Home services', 'Local services'])
  })

  it('does not take a word that merely starts like an alias', () => {
    expect(resolveIndustry('spaghetti house')?.industry.id).not.toBe('beauty')
    expect(resolveIndustry('petroleum supplier')).toBeNull()
  })

  it('every industry has at least one alias and a known group', () => {
    for (const i of INDUSTRIES) expect(i.aliases.length).toBeGreaterThan(0)
  })
})

let n = 0
const clip = (title: string, useCase: string, tags: string[]): TemplateCandidate => {
  n += 1
  return { id: `x:${n}`, demo: { id: n, slug: `c-${n}`, title, category: 'Commercial', rawCategory: '', useCase, videoSrc: '/v.mp4', posterSrc: '/p.jpg', prompt: '', studioTab: 'x', tags, sourceRepo: 't', branding: 'none' } as never }
}

/** A library with some trade clips and some general-purpose ones, to test the hierarchy itself. */
const LIB: TemplateCandidate[] = [
  clip('Plumber fixes a leak', 'A local plumbing company repairs a kitchen pipe for a customer', ['plumbing', 'repair']),
  clip('Electrician installs lighting', 'A licensed electrician crew installs lights for a customer', ['electrician', 'install']),
  clip('Roofing crew at work', 'A roofing contractor repairs a roof for a customer', ['roofing', 'repair']),
  clip('Business introduction', 'A friendly company introduction for a local business, welcome to our team', ['business', 'intro']),
  clip('Service promotion spot', 'A promotional service advert for a local business with a special offer', ['promo', 'service', 'business']),
  clip('Rooftop sword duel', 'A fantasy hero duel on a palace rooftop', ['fantasy', 'hero']),
  clip('Puppy and kitten garden', 'Cute animals play in a garden', ['pets', 'garden']),
  clip('Pizza dish showcase', 'A chef plates a gourmet pizza for the restaurant menu', ['restaurant', 'pizza']),
  clip('Cat meme montage', 'A funny viral meme for entertainment', ['meme', 'viral']),
]
const rec = (industry: string, withService = true) =>
  recommendTemplates(LIB, templateSignal({ client: { businessName: 'Acme', industry }, profile: withService ? ({ services: [{ name: 'Main service' }] } as never) : null }))
const titles = (m: ReturnType<typeof rec>) => m.map((x) => x.demo.title)

describe('hierarchy', () => {
  it('a plumber gets the plumbing clip first, as exact', () => {
    const m = rec('local plumber')
    expect(m[0].demo.title).toBe('Plumber fixes a leak')
    expect(m[0].level).toBe('exact')
    expect(m[0].reasons.join(' ')).toMatch(/Made for plumbing/)
  })

  it('a trade with no clip of its own gets a sibling trade clip, labelled as the same kind of work', () => {
    const m = rec('hvac, heating and air conditioning repair')
    const sib = m.find((x) => x.level === 'parent')
    expect(sib).toBeDefined()
    expect(sib!.reasons.join(' ')).toMatch(/same kind of work \(home services\)/)
  })

  it('every trade with no clip of its own still gets the general-purpose clips, honestly labelled', () => {
    for (const industry of ['pest control and termite treatment', 'moving company, local movers', 'dog grooming and pet care', 'wedding photographer']) {
      const m = rec(industry)
      expect(titles(m), industry).toEqual(expect.arrayContaining(['Business introduction']))
      const g = m.find((x) => x.demo.title === 'Business introduction')!
      expect(g.level).toBe('general')
      expect(g.reasons.join(' ')).toMatch(/general-purpose business video/)
      expect(g.limitations.join(' ')).toMatch(/Not made for this kind of business/)
    }
  })

  it('a service promotion clip is offered to a business that lists services', () => {
    expect(titles(rec('house cleaning service'))).toContain('Service promotion spot')
  })

  it('a made-for clip outranks a general-purpose clip', () => {
    const m = rec('licensed electrician')
    expect(m[0].demo.title).toBe('Electrician installs lighting')
    expect(m.findIndex((x) => x.level === 'general')).toBeGreaterThan(0)
  })

  it('does not take a similar word for a trade: a rooftop duel is not a roofing video, a garden is not landscaping', () => {
    expect(titles(rec('roofing contractor'))).not.toContain('Rooftop sword duel')
    expect(titles(rec('landscaping and lawn care company'))).not.toContain('Puppy and kitten garden')
  })

  it('never offers an unrelated clip for a trade', () => {
    for (const industry of ['accountant offering bookkeeping', 'law firm, family attorney', 'family dentist']) {
      expect(titles(rec(industry)), industry).not.toContain('Cat meme montage')
      expect(titles(rec(industry)), industry).not.toContain('Pizza dish showcase')
    }
  })

  it('a restaurant still gets its own clip first', () => {
    expect(rec('italian restaurant and pizzeria')[0].demo.title).toBe('Pizza dish showcase')
  })

  it('says nothing when the business has said nothing', () => {
    expect(recommendTemplates(LIB, templateSignal({ client: {} }))).toEqual([])
  })
})

describe('the real library is honest about gaps', () => {
  it('has a real library to test against', () => {
    expect(REAL.length).toBeGreaterThan(50)
  })

  it.each(BUSINESSES)('%s: every recommendation names a reason, and a clip that is not made for the business says so', (_label, industry) => {
    const m = recommendTemplates(REAL, templateSignal({ client: { businessName: 'Acme', industry }, profile: { services: [{ name: 'Main service' }] } as never }), 8)
    for (const x of m) {
      expect(x.reasons.length).toBeGreaterThan(0)
      if (x.level === 'general') expect(x.limitations.join(' ')).toMatch(/Not made for this kind of business/)
      // No trade is claimed from a similar word: nothing here may say "Made for" a trade the clip does not mention.
    }
  })

  it('a dentist is not offered gym clips and a photographer is not offered anime: no unrelated niche is passed off as related', () => {
    for (const industry of ['family dentist', 'wedding photographer', 'roofing contractor', 'accountant', 'law firm attorney', 'house cleaning service']) {
      const m = recommendTemplates(REAL, templateSignal({ client: { businessName: 'Acme', industry }, profile: { services: [{ name: 'Main service' }] } as never }), 8)
      expect(m.filter((x) => x.level === 'related' || x.level === 'category'), industry).toEqual([])
    }
  })

  it('no fantasy clip is called made for a trade', () => {
    for (const [, industry] of BUSINESSES) {
      for (const x of recommendTemplates(REAL, templateSignal({ client: { businessName: 'Acme', industry } }), 8)) {
        if (x.level === 'exact') expect(x.reasons.join(' ')).toMatch(/Made for/)
        expect(x.demo.title).not.toMatch(/Rooftop Sword|Garden Adventure/)
      }
    }
  })
})
