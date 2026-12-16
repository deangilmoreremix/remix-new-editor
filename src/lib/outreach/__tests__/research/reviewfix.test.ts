import { afterEach, describe, expect, it } from 'vitest'
import { createRunner } from '../../research/runner.js'
import { normalizeBeam } from '../../research/profile.js'
import { followUpTopics } from '../../research/followup.js'
import { siteStatus, siteKey, contactProfile, registerTokenSource } from '../../draft.js'
import { resolveLineFor } from '../../../editor/personalize/perContact.js'
import { BEAM_CONTRACT, NOW } from './fixtures'

// Findings from the review of the research pipeline, each with the case that failed before the fix.
const contact = (id: string, website: string) => ({ id, firstName: 'A', lastName: id, email: `${id}@x.example`, company: 'Co', website, address: '' })
const body = { providerAttempts: ['scrapling_beam'], result: { ...BEAM_CONTRACT, discovered_assets: [] } }

type Svc = { start?: (site: string) => unknown; follow?: (id: string, o: any) => Promise<unknown> | unknown }
function setup(contacts: any[], svc: Svc = {}, extra: Record<string, unknown> = {}) {
  let research: Record<string, any> = {}; const store = new Map<string, any>(); let clock = NOW
  const calls = { start: [] as string[], follow: [] as string[], cancel: [] as string[] }
  const client = {
    // The service issues its OWN job id; it does not use the one the app sent.
    start: async ({ website }: { website: string }) => { calls.start.push(website); return (svc.start?.(website) as any) ?? { ok: true, jobId: `srv-${calls.start.length}` } },
    follow: async (id: string, o: any) => { calls.follow.push(id); return (await svc.follow?.(id, o)) ?? { state: 'complete', body } },
    cancel: async (id: string) => { calls.cancel.push(id); return { ok: true } },
  }
  let n = 0
  const runner = createRunner({ client: client as never, getResearch: () => research, setResearch: (r: any) => { research = r }, getContacts: () => contacts, cache: { get: (k: string) => store.get(k) ?? null, set: (k: string, v: any) => { store.set(k, v) } }, newJobId: () => `local${++n}`, now: () => clock, ...extra } as never)
  return { runner, calls, store, get research() { return research }, set research(v) { research = v }, tick: (ms: number) => { clock += ms } }
}
const untilAbort = (_id: string, o: any) => new Promise((res) => { o?.signal?.addEventListener('abort', () => res({ state: 'cancelled' })) })

describe('the runner keeps the id the service issued', () => {
  it('Stop cancels the SERVICE job id, not the local one', async () => {
    const t = setup([contact('1', 'https://a.example')], { follow: untilAbort })
    const run = t.runner.run({ depth: 'deep' })
    for (let i = 0; i < 20 && !t.research['1']?.serviceJobId; i++) await new Promise((r) => setTimeout(r, 2))
    expect(t.research['1']).toMatchObject({ jobId: 'local1', serviceJobId: 'srv-1' })
    await t.runner.stop(); await run
    expect(t.calls.cancel).toEqual(['srv-1'])
    expect(t.research['1'].status).toBe('cancelled')
  })
  it('Resume follows the service job, not the local id', async () => {
    let first = true
    const t = setup([contact('1', 'https://a.example')], { follow: () => { if (first) { first = false; return { state: 'resumable', error: 'lost contact' } } return { state: 'complete', body } } })
    await t.runner.run({ depth: 'deep' })
    expect(t.research['1']).toMatchObject({ status: 'resumable', serviceJobId: 'srv-1' })
    await t.runner.resume(['1'], 'deep')
    expect(t.calls.follow).toEqual(['srv-1', 'srv-1'])
    expect(t.research['1'].status).toBe('complete')
  })
})

describe('progress notes are never the end of a scan', () => {
  it('a "complete" progress note from the client does not finish the record before its result is installed', async () => {
    const t = setup([contact('1', 'https://a.example')], { follow: async (_id: string, o: any) => { o.onUpdate({ status: 'complete', pagesCrawled: 3 }); return { state: 'complete', body } } })
    await t.runner.run({ depth: 'deep' })
    expect(t.research['1'].status).toBe('complete')
    expect(t.research['1'].snapshot).toMatchObject({ ref: 'a.example' })
    expect(t.runner.profileOf(t.research['1'])).not.toBeNull() // before the fix this was null: "Done" with nothing researched
  })
})

describe('a start the service refused', () => {
  it('is failed (so Retry failed starts it again), with the wait it asked for, and is not offered as Resume', async () => {
    const t = setup([contact('1', 'https://a.example')], { start: () => ({ ok: false, status: 429, error: 'too many requests, try again shortly', retryable: true, retryAfter: 30 }) })
    await t.runner.run({ depth: 'deep' })
    expect(t.research['1'].status).toBe('failed')
    expect(t.research['1'].error).toMatch(/30 seconds/)
    expect(await t.runner.resume(['1'])).toEqual({ resumed: [] })
    expect(t.calls.follow).toHaveLength(0)
  })
})

describe('Stop and changed websites during a batch', () => {
  it('Stop starts no further crawls from the waiting queue', async () => {
    const t = setup([contact('1', 'https://a.example'), contact('2', 'https://b.example'), contact('3', 'https://c.example')], { follow: untilAbort }, { maxParallel: 1 })
    const run = t.runner.run({ depth: 'deep' })
    for (let i = 0; i < 20 && !t.calls.follow.length; i++) await new Promise((r) => setTimeout(r, 2))
    await t.runner.stop(); await run
    expect(t.calls.start).toEqual(['https://a.example']) // b and c never started
    expect(t.research['2']).toBeUndefined()
  })
  it('a contact whose website changed while it waited is not started from the old crawl', async () => {
    const list = [contact('1', 'https://a.example'), contact('2', 'https://shared.example'), contact('3', 'https://shared.example')]
    const t = setup(list, { follow: () => { list[2].website = 'https://moved.example'; return { state: 'complete', body } } }, { maxParallel: 1 })
    await t.runner.run({ depth: 'deep' })
    expect(t.calls.start).toEqual(['https://a.example', 'https://shared.example'])
    expect(t.research['3']).toBeUndefined() // it now belongs to another business: not given the old one's result
    expect(t.research['2'].snapshot.ref).toBe('shared.example')
  })
})

describe('the stored result', () => {
  it('an expired deeper result is replaced by the fresh quick one; a valid deeper one is kept', async () => {
    const t = setup([contact('1', 'https://a.example')])
    t.store.set('a.example', { website: 'https://a.example', depth: 'complete_profile', categories: [], fetchedAt: new Date(NOW - 60 * 24 * 3600e3).toISOString(), profile: { marker: 'old' } })
    await t.runner.run({ depth: 'quick' })
    expect(t.store.get('a.example').profile.marker).toBeUndefined()
    expect(t.store.get('a.example').depth).toBe('quick')
    const kept = setup([contact('1', 'https://a.example')])
    kept.store.set('a.example', { website: 'https://a.example', depth: 'complete_profile', categories: [], fetchedAt: new Date(NOW - 3600e3).toISOString(), profile: { marker: 'deep' } })
    await kept.runner.run({ depth: 'quick', refresh: true })
    expect(kept.store.get('a.example').profile.marker).toBe('deep')
  })
})

describe('offers the worker found', () => {
  it('the worker’s top-level offers keep their page, method, confidence and end date', () => {
    const p = normalizeBeam({ pages_crawled: 3, discovered_assets: [], business_profile: { name: 'Acme', website: 'https://a.example', extracted_at: '2026-12-01T00:00:00Z',
      offers: [{ text: '10% off boilers', source_url: 'https://a.example/deals', method: 'json-ld', confidence: 0.9, valid_until: '2030-01-01' }, { text: 'Free quote', source_url: 'https://a.example/', method: 'page-text', confidence: 0.5, valid_until: 'soon' }],
      brand: { source_url: 'https://a.example/', offers: ['free quote', 'Spring sale'] } } }, { website: 'https://a.example' })
    expect(p.offers.map((o: any) => o.value.title)).toEqual(['10% off boilers', 'Free quote', 'Spring sale']) // the same promotion is not listed twice
    expect(p.offers[0]).toMatchObject({ sourceUrl: 'https://a.example/deals', method: 'json-ld', value: { expiresAt: '2030-01-01' } })
    expect(p.offers[1].value.expiresAt).toBeUndefined() // a date that is not a date is not an end date
  })
})

describe('follow-up topics', () => {
  it('an offer whose end date has passed is not suggested, a typed one without an end date is', () => {
    const now = Date.parse('2026-12-09T00:00:00Z')
    expect(followUpTopics({ overrides: { offer: '10% off' }, approved: { offerExpiresAt: '2026-01-01T00:00:00Z' } } as never, null, { now }).map((t) => t.label)).not.toContain('Their offer')
    expect(followUpTopics({ overrides: { offer: '10% off' }, approved: {} } as never, null, { now }).map((t) => t.label)).toContain('Their offer')
  })
})

describe('the chosen page and the spoken greeting', () => {
  afterEach(() => registerTokenSource(null))
  it('a captured chosen page counts as a ready background even if the home page capture failed', () => {
    const c = { id: '1', website: 'https://a.example', backgroundPage: 'https://a.example/boilers' }
    const home = siteKey(c.website)
    const draft = { siteShots: { 'page:https://a.example/boilers': 'https://cdn.example/p.jpg' }, siteErrors: { [home]: 'x' } } as never
    expect(siteStatus(draft, c as never)).toBe('own')
    expect(siteStatus({ siteShots: {}, siteErrors: { [home]: 'x' } } as never, c as never)).toBe('error') // no page capture: unchanged
  })
  it('approved research values reach the voice profile, and the contact’s own fields win', () => {
    registerTokenSource(() => ({ product: 'tankless heaters', company: 'Researched Co' }))
    const profile = contactProfile({ id: '1', firstName: 'Ann', company: 'Real Co', website: 'https://a.example' } as never)
    expect(resolveLineFor('Hi {{firstName}} at {{company}}: {{product}}', profile as never)).toBe('Hi Ann at Real Co: tankless heaters') // before the fix this prospect was skipped
    registerTokenSource(null)
    expect(resolveLineFor('Hi {{firstName}}: {{product}}', contactProfile({ id: '1', firstName: 'Ann' } as never) as never)).toBeNull() // nothing approved: still left out
  })
})
