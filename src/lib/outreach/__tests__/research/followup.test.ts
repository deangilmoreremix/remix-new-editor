import { describe, expect, it } from 'vitest'
import { followUpTopics } from '../../research/followup.js'
import { rankProspects } from '../../followUp.js'
import { normalizeBeam } from '../../research/profile.js'
import { BEAM_CONTRACT } from './fixtures'

const now = Date.parse('2026-12-09T12:00:00Z')
const profile = normalizeBeam(BEAM_CONTRACT as never, 'https://acme-plumbing.example', 'deep')

describe('follow-up topics (VO-C09)', () => {
  it('offers nothing when there is no research or nothing was approved', () => {
    expect(followUpTopics(undefined, profile, { now })).toEqual([])
    expect(followUpTopics({ approved: {}, overrides: {} } as never, profile, { now })).toEqual([])
  })
  it('uses only approved or typed facts, and never an expired offer', () => {
    const rec = { approved: { service: 'Drain cleaning', offer: '10% off', offerExpiresAt: '2026-01-01T00:00:00Z' }, overrides: {} } as never
    const t = followUpTopics(rec, null, { now })
    expect(t.map((x) => x.text)).toEqual(['Drain cleaning']) // the ended offer is left out
    expect(followUpTopics({ approved: {}, overrides: { offer: 'Free quote this week' } } as never, null, { now })[0].text).toBe('Free quote this week')
  })
  it('never exceeds the limit and only adds ideas the evidence supports', () => {
    const rec = { approved: { service: 'A', product: 'B', offer: 'C', offerConfirmedAt: new Date(now).toISOString() }, overrides: {} } as never
    expect(followUpTopics(rec, profile, { now, max: 3 }).length).toBeLessThanOrEqual(3)
    expect(followUpTopics(rec, profile, { now, max: 1 })).toHaveLength(1)
  })
  it('does not change the measured follow-up ranking', () => {
    const links = [{ contactId: 'a', name: 'A' }, { contactId: 'b', name: 'B' }]
    const stats = { a: { views: 1 }, b: { views: 3, plays: 2, ctaClicks: 1 } }
    const before = rankProspects(links as never, stats as never, { now }).map((r) => [r.link.contactId, r.score])
    followUpTopics({ approved: { service: 'x' }, overrides: {} } as never, profile, { now })
    expect(rankProspects(links as never, stats as never, { now }).map((r) => [r.link.contactId, r.score])).toEqual(before)
  })
})
