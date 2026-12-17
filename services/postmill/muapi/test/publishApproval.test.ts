import { describe, expect, it } from 'vitest'
import { assertExplicitTrigger, assertValidApproval, computeContentHash, createPublishNowApproval, findScheduleMarkers, PublishRefusedError, type PublishApproval, type PublishTrigger } from '../src'
import { FakeClock } from './helpers'
import { content, humanApproval } from './publishHelpers'

const clock = new FakeClock()
const ui: PublishTrigger = { source: 'publish_now_ui' }
const check = (a: PublishApproval | null | undefined, c = content(), t = ui, extra: { verifyApproval?: (a: PublishApproval) => boolean } = {}) =>
  assertValidApproval(a, c, t, { nowMs: clock.now(), ...extra })
const reason = async (p: Promise<void>) => (await p.then(() => null, (e) => e)) as PublishRefusedError | null

describe('content hash', () => {
  it('is stable and changes with media, text, destinations and settings, but not with key order or extras', () => {
    const base = computeContentHash(content())
    expect(computeContentHash(content())).toBe(base)
    expect(computeContentHash(content({ extra: 1 } as any))).toBe(base)
    expect(computeContentHash(content({ asset: { type: 'video', url: 'https://cdn.example.com/other.mp4' } }))).not.toBe(base)
    expect(computeContentHash(content({ copy: { master: 'Changed', platforms: {} } }))).not.toBe(base)
    expect(computeContentHash(content({ destinations: [{ id: 'x', platform: 'youtube', accountId: '102', enabled: true }] }))).not.toBe(base)
    expect(computeContentHash(content({ destinations: [{ id: 'x', platform: 'youtube', accountId: '101', enabled: true, settings: { privacy: 'private' } }] }))).not.toBe(base)
    expect(computeContentHash(content({ postId: 'post-2' }))).not.toBe(base)
    expect(computeContentHash(content({ tenantId: 'tenant-b' }))).not.toBe(base)
    // disabled destinations are not part of what goes out
    const withOff = content()
    withOff.destinations.push({ id: 'off', platform: 'x', accountId: '9', enabled: false })
    expect(computeContentHash(withOff)).toBe(base)
  })
})

describe('Publish Now approval', () => {
  it('accepts a current, human approval for exactly this content', async () => {
    expect(await reason(check(humanApproval(content(), clock)))).toBeNull()
  })
  it('is required', async () => {
    expect((await reason(check(null)))?.reason).toBe('approval_missing')
    expect((await reason(check(undefined)))?.reason).toBe('approval_missing')
  })
  it('must be a publish_now action: calendar / schedule / auto approvals are refused', async () => {
    for (const action of ['calendar', 'schedule', 'auto', 'publish_later', undefined]) {
      expect((await reason(check(humanApproval(content(), clock, { action: action as any }))))?.reason, String(action)).toBe('approval_not_publish_now')
    }
  })
  it('must name a human approver', async () => {
    for (const who of ['', 'agent:claude', 'system', 'mcp', 'cron', 'calendar:auto', 'autopost', 'bot']) {
      expect((await reason(check(humanApproval(content(), clock, { approvedBy: who }))))?.reason, who).toBe('approval_not_human')
    }
  })
  it('expires, cannot be future-dated, and cannot be open-ended', async () => {
    const c = content()
    expect((await reason(check(humanApproval(c, clock, { approvedAt: new Date(clock.now() - 600_000).toISOString(), expiresAt: new Date(clock.now() - 1).toISOString() }))))?.reason).toBe('approval_expired')
    expect((await reason(check(humanApproval(c, clock, { approvedAt: new Date(clock.now() + 600_000).toISOString(), expiresAt: new Date(clock.now() + 900_000).toISOString() }))))?.reason).toBe('approval_invalid')
    expect((await reason(check(humanApproval(c, clock, { expiresAt: new Date(clock.now() + 24 * 3600_000).toISOString() }))))?.reason).toBe('approval_invalid')
    expect((await reason(check(humanApproval(c, clock, { expiresAt: 'whenever' }))))?.reason).toBe('approval_invalid')
  })
  it('is bound to the post, its exact content, and its platforms', async () => {
    const c = content()
    const a = humanApproval(c, clock)
    expect((await reason(check(a, content({ postId: 'post-2' }))))?.reason).toBe('approval_mismatch')
    expect((await reason(check(a, content({ copy: { master: 'edited after approval', platforms: {} } }))))?.message).toMatch(/changed after it was approved/)
    const two = content({ destinations: [...c.destinations, { id: 'd2', platform: 'tiktok', accountId: '7', enabled: true }] })
    expect((await reason(check(createPublishNowApproval(c, { approvedBy: 'user_alice', nowMs: clock.now() }), two)))?.reason).toBe('approval_mismatch')
    expect((await reason(check({ ...humanApproval(two, clock), platforms: ['youtube'] }, two)))?.message).toMatch(/does not cover: tiktok/)
  })
  it('agent / SDK / MCP triggers can only use an approval the host signed', async () => {
    const a = humanApproval(content(), clock)
    for (const source of ['agent_tool', 'sdk', 'mcp']) {
      const t = { source }
      expect((await reason(check(a, content(), t)))?.reason, `${source} unsigned, no verifier`).toBe('approval_signature_invalid')
      expect((await reason(check({ ...a, signature: 'forged' }, content(), t)))?.reason, `${source} no verifier`).toBe('approval_signature_invalid')
      expect((await reason(check({ ...a, signature: 'forged' }, content(), t, { verifyApproval: () => false })))?.reason, `${source} bad signature`).toBe('approval_signature_invalid')
      expect((await reason(check(a, content(), t, { verifyApproval: () => true })))?.reason, `${source} missing signature`).toBe('approval_signature_invalid')
      expect(await reason(check({ ...a, signature: 'good' }, content(), t, { verifyApproval: (x) => x.signature === 'good' })), `${source} signed`).toBeNull()
    }
    // when a verifier exists the UI path is checked too
    expect((await reason(check(a, content(), ui, { verifyApproval: () => false })))?.reason).toBe('approval_signature_invalid')
  })
})

describe('triggers', () => {
  it('only the explicit sources pass; calendar, schedule and automatic sources are refused', () => {
    for (const source of ['publish_now_ui', 'sdk', 'agent_tool', 'mcp']) expect(() => assertExplicitTrigger({ source })).not.toThrow()
    for (const source of ['calendar', 'calendar_slot', 'schedule', 'scheduler', 'cron', 'autopost', 'autopost-process', 'webhook', 'queue', 'missing_post_finder', 'timer']) {
      expect(() => assertExplicitTrigger({ source }), source).toThrow(expect.objectContaining({ reason: 'scheduled_publish_refused' }))
    }
    for (const source of ['', 'something-new', 'postmill']) {
      expect(() => assertExplicitTrigger({ source }), source).toThrow(expect.objectContaining({ reason: 'automatic_trigger_refused' }))
    }
    expect(() => assertExplicitTrigger(undefined)).toThrow(expect.objectContaining({ reason: 'automatic_trigger_refused' }))
  })
})

describe('schedule markers', () => {
  it('finds schedule / calendar / automation fields anywhere in the content', () => {
    expect(findScheduleMarkers(content())).toEqual([])
    expect(findScheduleMarkers({ a: { scheduledAt: '2027-01-01T00:00:00Z' } })).toEqual(['$.a.scheduledAt'])
    expect(findScheduleMarkers({ publish_date: '2027-01-01' })).toEqual(['$.publish_date'])
    expect(findScheduleMarkers({ destinations: [{ settings: { calendarDate: '2027-01-01' } }] })).toEqual(['$.destinations.0.settings.calendarDate'])
    expect(findScheduleMarkers({ autoPost: true })).toEqual(['$.autoPost'])
    expect(findScheduleMarkers({ recurring: { every: 'week' } })).toEqual(['$.recurring'])
  })
  it('ignores empty / false values (nothing is scheduled)', () => {
    expect(findScheduleMarkers({ scheduledAt: null, publishDate: '', autoPost: false, recurring: [] })).toEqual([])
  })
})
