import { describe, expect, it } from 'vitest'
import { normalizeBeam, validateProfile, mergeProfiles } from '../../research/profile.js'
import { suggestOpportunities } from '../../research/opportunities.js'
import { BEAM_CONTRACT } from './fixtures'

const SITE = 'https://luigis.example'
const withSignals = (extra: Record<string, unknown>) => {
  const resp = JSON.parse(JSON.stringify(BEAM_CONTRACT))
  resp.business_profile = { ...resp.business_profile, ...extra }
  return normalizeBeam(resp, { website: `${SITE}/` })
}
const ids = (p: unknown) => suggestOpportunities(p as never, { now: Date.parse('2026-12-01') }).map((o: { id: string }) => o.id)

describe('what a site publishes about itself becomes sourced facts and evidence-backed ideas (VO-O06, O07, O11, O12, O13)', () => {
  const p = withSignals({
    faqs: [{ question: 'Do you take bookings?', answer: 'Yes, online or by phone.', source_url: `${SITE}/faq` }],
    jobs: [{ title: 'Line cook', posted: '2026-11-01', source_url: `${SITE}/jobs` }],
    menu_items: [{ name: 'Margherita', description: 'Tomato and basil', price: '£9.50', source_url: `${SITE}/menu` }],
    listings: [{ name: '2 bed flat, Headingley', price: '£185000', source_url: `${SITE}/to-let/1` }],
    credentials: [{ kind: 'award', text: 'Best pizza, Leeds Food Awards 2025', source_url: SITE }, { kind: 'rating', text: '4.7 out of 5 from 212 reviews, as published by the business', source_url: SITE }, { kind: 'nonsense', text: 'Odd kind', source_url: SITE }],
  })
  it('keeps each fact with the page it came from, and drops unsafe or empty ones', () => {
    expect(p.faqs[0].value).toMatchObject({ question: 'Do you take bookings?', answer: 'Yes, online or by phone.' }); expect(p.faqs[0].sourceUrl).toBe(`${SITE}/faq`)
    expect(p.jobs[0].value.title).toBe('Line cook'); expect(p.menuItems[0].value).toMatchObject({ name: 'Margherita', price: '£9.50' }); expect(p.listings[0].sourceUrl).toBe(`${SITE}/to-let/1`)
    expect(p.credentials.map((c: { value: { kind: string } }) => c.value.kind)).toEqual(['award', 'rating', 'other']) // an unknown kind is labelled "other", not trusted as a claim
    expect(validateProfile(p)).toEqual([])
    const bad = withSignals({ faqs: [{ question: '', source_url: SITE }, { question: 'Ok?', source_url: 'javascript:alert(1)' }], jobs: [{ title: 'x', source_url: 'file:///etc/passwd' }] })
    expect(bad.faqs.every((f: { sourceUrl: string }) => /^https?:/.test(f.sourceUrl))).toBe(true); expect(bad.jobs.every((j: { sourceUrl: string }) => /^https?:/.test(j.sourceUrl))).toBe(true)
  })
  it('suggests menu, jobs, FAQ, listing and credibility videos from those facts, each with evidence and a "check first" note', () => {
    const list = suggestOpportunities(p, { now: Date.parse('2026-12-01') })
    for (const id of ['VO-O06', 'VO-O07', 'VO-O11', 'VO-O12', 'VO-O13']) {
      const o = list.find((x: { id: string }) => x.id === id); expect(o, id).toBeTruthy(); expect(o.status).toBe('supported'); expect(o.evidence.length).toBeGreaterThan(0)
      expect(o.evidence[0].sourceUrl).toMatch(/^https:/); expect(o.limitations.join(' ')).toMatch(/check|Published by the business|own words|belong to/i)
    }
    expect(list.find((x: { id: string }) => x.id === 'VO-O13').limitations.join(' ')).toMatch(/not checked with the awarding body/)
    expect(list.find((x: { id: string }) => x.id === 'VO-O07').evidence[0].text).toBe('Menu item: Margherita (£9.50)')
  })
  it('nothing is suggested without the facts, and a bare page of that kind still only says a page exists', () => {
    const none = withSignals({})
    expect(ids(none)).not.toEqual(expect.arrayContaining(['VO-O06', 'VO-O13']))
    expect(none.faqs).toEqual([]); expect(none.credentials).toEqual([])
  })
  it('a fact read twice (quick then deep) is not doubled when profiles are merged', () => {
    const merged = mergeProfiles(p, p); expect(merged.faqs).toHaveLength(1); expect(merged.menuItems).toHaveLength(1)
  })
})
