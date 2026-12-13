/**
 * Scenario D: personalized speech. What a website published (a real crawl of the plumber and tea-shop fixtures) is carried into the same
 * {{variables}} the spoken-line box, the overlays and the captions share, and the line that will be spoken comes out with the business's own
 * words in it. No voice is generated here: the voice engine is the existing local one (see localVoiceEngine.test.ts); what this proves is that the
 * text it is handed is the business's, complete, and that a gap is reported before anything is spoken.
 */
import { describe, expect, it } from 'vitest'
import plumber from '../fixtures/plumber-worker.json'
import tea from '../fixtures/tea-shop-worker.json'
import { fromWorker } from './planScenarioHarness'
import { discoveredVariables } from '../../profileSuggestions'
import { profileFromClient, resolveTemplate, validateTemplates } from '../../registry/variableRegistry'
import { suggestSpeechScripts } from '../../speechScripts'
import { applyPronunciations } from '../../localAI/voice/pronunciation'

const NOW = new Date('2026-12-13T00:00:00Z')
const LINE = 'Hi, this is for {{businessName}}. We can help with {{serviceName}} in {{location}}. {{offer}}. {{callToAction}}.'

/** The same merge the spoken-line panel does: what the customer typed, then what the website published. */
const spoken = (fixture: unknown, client: Record<string, string> = {}) => {
  const found = fromWorker(fixture)
  return { found, profile: profileFromClient({ businessName: found.profile.name, ...client } as never, discoveredVariables(found.profile, client as never, NOW)) }
}

describe('Scenario D: the business\'s own words reach the spoken line', () => {
  it('a plumber: name, service, place, offer and call to action come from the crawled website', () => {
    const { profile } = spoken(plumber)
    const r = resolveTemplate(LINE, profile)
    expect(r.missing).toEqual([])
    expect(r.text).toContain('Riverside Plumbing')
    expect(r.text).toContain('Leak repair')
    expect(r.text).toContain('Tampa')
    expect(r.text).toMatch(/20% off/)
    expect(r.text).not.toContain('{{')
  })

  it('a tea shop: the product name and its price are available to the line, not the plumber\'s words', () => {
    const { profile, found } = spoken(tea)
    const r = resolveTemplate('Try our {{productName}} for {{price}} at {{businessName}}.', profile)
    expect(r.missing).toEqual([])
    expect(r.text).toContain(found.profile.name!)
    expect(r.text).toContain(found.profile.products![0].name)
    expect(r.text).not.toMatch(/plumb|Leak repair/i)
  })

  it('a service the website lists is spoken by its own name: serviceName', () => {
    const { profile, found } = spoken(plumber)
    expect(resolveTemplate('We do {{serviceName}}.', profile).text).toBe(`We do ${found.profile.services![0].name}.`)
  })

  it('a published offer is spoken as the website worded it: offer', () => {
    const { profile, found } = spoken(plumber)
    expect(resolveTemplate('{{offer}}', profile).text).toBe(found.profile.offers![0].text)
  })

  it('the place the website gives is spoken as the location: location', () => {
    const { profile } = spoken(plumber)
    expect(resolveTemplate('Serving {{location}}.', profile).text).toBe('Serving Tampa.')
  })

  it('what the customer typed beats what the website published', () => {
    const { profile } = spoken(plumber, { productService: 'Emergency callout', offer: 'Free quote today', callToAction: 'Call us now' })
    const r = resolveTemplate('{{productName}}. {{offer}}. {{callToAction}}.', profile)
    expect(r.text).toBe('Emergency callout. Free quote today. Call us now.')
  })

  it('a fact the website never published is reported before anything is spoken', () => {
    const { profile } = spoken(tea)
    const issues = validateTemplates(['Visit {{bookingUrl}} or call {{businessPhone}}'], profile)
    expect(issues.some((i) => i.severity === 'missing')).toBe(true)
  })

  it('the suggested spoken lines are made only of published facts', () => {
    const { found } = spoken(plumber)
    const { scripts } = suggestSpeechScripts({ business: found.profile.name!, item: found.profile.services![0].name ?? undefined, offer: found.profile.offers![0].text ?? undefined, location: found.profile.locations![0].city ?? undefined })
    expect(scripts.length).toBeGreaterThan(0)
    expect(scripts.map((x) => x.text).join(' ')).toContain('Riverside Plumbing')
    for (const x of scripts) expect(x.text).not.toContain('{{')
  })

  it('pronunciation entries the customer wrote are applied to the line before it is spoken', () => {
    const { profile } = spoken(plumber)
    const text = resolveTemplate('Welcome to {{businessName}}.', profile).text
    const said = applyPronunciations(text, { Riverside: 'river side' })
    expect(said).toContain('river side Plumbing')
    expect(text).toContain('Riverside Plumbing')
  })
})
