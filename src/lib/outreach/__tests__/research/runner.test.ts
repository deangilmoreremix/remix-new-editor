import { describe, it, expect } from 'vitest'
import { createResearchClient, resultToProfile, STATUS_MAP, POLL_STEPS_MS, MAX_NETWORK_ERRORS } from '../../research/client.js'
import { createRunner } from '../../research/runner.js'
import { BEAM_CONTRACT, NOW } from './fixtures'

const resp = (status: number, body: object, headers: Record<string, string> = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k: string) => headers[k] ?? null }, json: async () => body })

describe('the discovery client', () => {
  const mk = (handler: (url: string, init?: RequestInit) => Promise<unknown>, extra = {}) => {
    const sleeps: number[] = []; let t = 0
    return { sleeps, client: createResearchClient({ fetchImpl: handler as never, sleep: async (ms: number) => { sleeps.push(ms); t += ms }, now: () => t, ...extra }) }
  }
  it('starts a job with the contract the personalization modal uses, and reuses the job id', async () => {
    let sent: { url?: string; body?: Record<string, unknown> } = {}
    const { client } = mk(async (url, init) => { sent = { url, body: JSON.parse(String(init?.body)) }; return resp(202, { ok: true, status: 'pending', jobId: 'srv1' }) })
    const r = await client.start({ website: 'https://acme.example', depth: 'deep', categories: ['logo'], jobId: 'mine' })
    expect(sent.url).toBe('/api/personalization/discover-assets')
    expect(sent.body).toEqual({ websiteUrl: 'https://acme.example', depth: 'deep', categories: ['logo'], jobId: 'mine' })
    expect(r).toMatchObject({ ok: true, jobId: 'srv1', cached: false })
  })
  it('reports busy / rate-limited as retryable with the wait the service asked for, and a refusal as final', async () => {
    expect(await mk(async () => resp(429, {}, { 'Retry-After': '30' })).client.start({ website: 'x' })).toMatchObject({ ok: false, status: 429, retryable: true, retryAfter: 30 })
    expect(await mk(async () => resp(503, { error: 'busy' })).client.start({ website: 'x' })).toMatchObject({ retryable: true, retryAfter: 60 })
    expect(await mk(async () => resp(400, { error: 'Invalid website URL format' })).client.start({ website: 'x' })).toMatchObject({ ok: false, retryable: false, error: 'Invalid website URL format' })
    expect(await mk(async () => { throw new Error('offline') }).client.start({ website: 'x' })).toMatchObject({ ok: false, retryable: true })
  })
  it('follows a job with backing-off waits and reports the page count it was given, not a percentage', async () => {
    const answers = [{ status: 'pending' }, { status: 'running', pagesCrawled: 3 }, { status: 'running', pagesCrawled: 8 }, { status: 'complete', pagesCrawled: 9, result: { discoveredAssets: [] } }]
    const { client, sleeps } = mk(async () => resp(200, answers.shift()!))
    const seen: unknown[] = []
    const out = await client.follow('j', { onUpdate: (u: unknown) => seen.push(u) })
    expect(out.state).toBe('complete')
    expect(seen).toEqual([{ status: 'queued', pagesCrawled: 0 }, { status: 'running', pagesCrawled: 3 }, { status: 'running', pagesCrawled: 8 }, { status: 'complete', pagesCrawled: 9 }])
    expect(sleeps).toEqual(POLL_STEPS_MS.slice(0, 3))
  })
  it('turns lost contact into "resumable", a missing job into a failure, and a service error into the service’s message', async () => {
    const lost = mk(async () => { throw new Error('offline') })
    expect((await lost.client.follow('j')).state).toBe('resumable')
    expect(lost.sleeps).toHaveLength(MAX_NETWORK_ERRORS - 1)
    expect(await mk(async () => resp(404, {})).client.follow('j')).toMatchObject({ state: 'failed', error: expect.stringMatching(/expired/) })
    expect(await mk(async () => resp(200, { status: 'error', errorMessage: 'blocked by site' })).client.follow('j')).toMatchObject({ state: 'failed', error: 'blocked by site' })
  })
  it('stops waiting after the wait limit with a resumable job rather than abandoning it', async () => {
    const { client } = mk(async () => resp(200, { status: 'running' }))
    expect((await client.follow('j')).state).toBe('resumable')
  })
  it('stops when aborted, and cancel reports whether the service accepted', async () => {
    const ac = new AbortController(); ac.abort()
    expect((await mk(async () => resp(200, { status: 'running' })).client.follow('j', { signal: ac.signal })).state).toBe('cancelled')
    let method = ''; let url = ''; let sent = ''
    const { client } = mk(async (u, init) => { method = String(init?.method); url = String(u); sent = String(init?.body); return resp(200, {}) })
    expect(await client.cancel('j')).toEqual({ ok: true, status: 200 }); expect(method).toBe('POST'); expect(url).toMatch(/\/discover-assets\/cancel$/); expect(JSON.parse(sent)).toEqual({ jobId: 'j' })
    expect(await mk(async () => { throw new Error('x') }).client.cancel('j')).toEqual({ ok: false, status: 0 })
  })
  it('maps service statuses', () => { expect(STATUS_MAP).toMatchObject({ pending: 'queued', running: 'running', complete: 'complete', error: 'failed' }) })
  it('says so when a deep scan silently ran as a quick one', () => {
    const quickOnly = resultToProfile({ providerAttempts: ['legacy'], result: { discoveredAssets: [] } }, { website: 'https://acme.example', depth: 'deep' })
    expect(quickOnly.degraded).toMatch(/quick scan was used/)
    const deep = resultToProfile({ providerAttempts: ['scrapling_beam'], result: BEAM_CONTRACT }, { website: 'https://acme-plumbing.example/', depth: 'deep' })
    expect(deep.degraded).toBe('')
    expect(resultToProfile({ providerAttempts: [], result: {} }, { website: 'https://acme.example', depth: 'quick' }).degraded).toBe('')
  })
})

// ---------------------------------------------------------------- runner with a fake service
const contact = (id: string, website: string, over = {}) => ({ id, firstName: 'A', lastName: id, email: `${id}@x.example`, company: 'Co', website, address: '', ...over })
function setup(contacts: ReturnType<typeof contact>[], svc: Partial<Record<string, unknown>> = {}) {
  let research: Record<string, any> = {}; const store = new Map<string, any>(); const calls: { start: string[]; follow: string[]; cancel: string[] } = { start: [], follow: [], cancel: [] }
  let n = 0; let clock = NOW
  const client = {
    start: async ({ website, jobId }: { website: string; jobId: string }) => { calls.start.push(website); return (svc.start as any)?.(website, jobId) ?? { ok: true, jobId } },
    follow: async (jobId: string) => { calls.follow.push(jobId); return (svc.follow as any)?.(jobId) ?? { state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: { ...BEAM_CONTRACT, discovered_assets: [] } } } },
    cancel: async (jobId: string) => { calls.cancel.push(jobId); return { ok: true, status: 200 } },
  }
  const runner = createRunner({ client: client as never, getResearch: () => research, setResearch: (r: any) => { research = r }, getContacts: () => contacts, cache: { get: (k: string) => store.get(k) ?? null, set: (k: string, v: any) => { store.set(k, v) } }, newJobId: () => `job${++n}`, now: () => clock })
  return { runner, calls, store, get research() { return research }, set research(v) { research = v }, tick: (ms: number) => { clock += ms } }
}

describe('running research for prospects', () => {
  it('crawls ONLY the selected, eligible prospects, one crawl per business shared by its contacts', async () => {
    const t = setup([contact('1', 'https://shared.example'), contact('2', 'https://shared.example'), contact('3', 'https://solo.example'), contact('4', ''), contact('5', 'https://unselected.example')])
    const r = await t.runner.run({ selectedIds: ['1', '2', '3', '4'], depth: 'deep' })
    expect(r.ran).toBe(true)
    expect(t.calls.start.sort()).toEqual(['https://shared.example', 'https://solo.example'])
    expect(Object.keys(t.research).sort()).toEqual(['1', '2', '3'])
    expect(t.research['1'].jobId).toBe(t.research['2'].jobId) // shared public crawl
    expect(t.research['1'].snapshot.ref).toBe('shared.example')
    expect(t.runner.profileOf(t.research['1'])).toBeDefined() // the profile is stored once per business and shared by both contacts
    expect(t.runner.profileOf(t.research['1'])).toBe(t.runner.profileOf(t.research['2']))
    expect(t.research['5']).toBeUndefined() // never queued
    expect(r.skipped).toEqual([{ contactId: '4', reason: 'no website' }])
  })
  it('a valid stored result dispatches NO new crawl, and a shallow one does not satisfy a deeper request', async () => {
    const t = setup([contact('1', 'https://a.example'), contact('2', 'https://b.example')])
    await t.runner.run({ depth: 'deep' }); expect(t.calls.start).toHaveLength(2)
    t.research = {}
    await t.runner.run({ depth: 'deep' }); expect(t.calls.start).toHaveLength(2) // second pass: cache hit, nothing dispatched
    expect(t.research['1'].snapshot.fromCache).toBe(true)
    t.research = {}
    await t.runner.run({ depth: 'complete_profile' }); expect(t.calls.start).toHaveLength(4) // deeper than what is stored
    t.research = {}; t.tick(30 * 24 * 3600e3)
    await t.runner.run({ depth: 'deep' }); expect(t.calls.start).toHaveLength(6) // stale
  })
  it('marks a quick result as partial when a deeper scan was asked for but did not run', async () => {
    const t = setup([contact('1', 'https://a.example')], { follow: () => ({ state: 'complete', body: { providerAttempts: ['legacy'], result: { discoveredAssets: [] } } }) })
    await t.runner.run({ depth: 'deep' })
    expect(t.research['1']).toMatchObject({ status: 'partial', snapshot: { degraded: expect.stringMatching(/quick scan was used/), ref: 'a.example' } })
  })
  it('shows a start the service did not accept as failed (there is no job to resume), and one failure never stops the others', async () => {
    const t = setup([contact('1', 'https://busy.example'), contact('2', 'https://bad.example'), contact('3', 'https://fine.example')], { start: (w: string) => (w.includes('busy') ? { ok: false, retryable: true, error: 'the research service is busy' } : w.includes('bad') ? { ok: false, retryable: false, error: 'refused' } : { ok: true, jobId: 'x' }) })
    await t.runner.run({})
    expect(t.research['1']).toMatchObject({ status: 'failed', error: 'the research service is busy' }) // retry starts it again; Resume would poll a job that does not exist
    expect(t.research['2']).toMatchObject({ status: 'failed', error: 'refused' })
    expect(t.research['3'].status).toBe('complete')
  })
  it('never exceeds the parallel limit', async () => {
    let active = 0, peak = 0
    const t = setup(Array.from({ length: 8 }, (_, i) => contact(String(i + 1), `https://s${i}.example`)), { follow: async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return { state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: BEAM_CONTRACT } } } })
    await t.runner.run({})
    expect(peak).toBeLessThanOrEqual(3); expect(peak).toBeGreaterThan(1)
  })
  it('refuses a batch over the limit before starting anything', async () => {
    const t = setup([contact('1', 'https://a.example'), contact('2', 'https://b.example')])
    const r = await t.runner.run({ maxBatch: 1 })
    expect(r).toMatchObject({ ran: false, reason: 'over the batch limit' }); expect(t.calls.start).toHaveLength(0)
  })
})

describe('cancel, resume and retry', () => {
  it('cancel stops queued work and tells the service; a finished record is never overwritten', async () => {
    let release: (v: unknown) => void = () => {}
    const t = setup([contact('1', 'https://slow.example'), contact('2', 'https://done.example')], { follow: (id: string) => (id === 'job1' ? new Promise((r) => { release = r }) : { state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: BEAM_CONTRACT } }) })
    const running = t.runner.run({ depth: 'deep' })
    await new Promise((r) => setTimeout(r, 20))
    const stopped = await t.runner.stop()
    release({ state: 'cancelled' }); await running
    expect(stopped.stopped).toContain('1')
    expect(t.research['1'].status).toBe('cancelled')
    expect(t.calls.cancel).toContain('job1')
    expect(t.research['2'].status).toBe('complete') // the finished prospect is untouched by the stop
  })
  it('after a reload, work becomes resumable and resuming follows the SAME job: no second crawl is started', async () => {
    const t = setup([contact('1', 'https://a.example')])
    t.research = { 1: { contactId: '1', identity: 'a.example', depth: 'deep', jobId: 'jobX', status: 'running', approved: {}, overrides: {}, rejectedAssets: [], selectedBackground: null, snapshot: null } }
    t.runner.onReload()
    expect(t.research['1'].status).toBe('resumable')
    const r = await t.runner.resume()
    expect(r.resumed).toEqual(['1']); expect(t.calls.start).toHaveLength(0); expect(t.calls.follow).toEqual(['jobX'])
    expect(t.research['1'].status).toBe('complete')
  })
  it('retries only failed prospects and never rescans finished ones', async () => {
    let fail = true
    const t = setup([contact('1', 'https://ok.example'), contact('2', 'https://flaky.example')], { start: (w: string) => (w.includes('flaky') && fail ? { ok: false, retryable: false, error: 'refused' } : { ok: true, jobId: 'x' }) })
    await t.runner.run({}); expect(t.research['2'].status).toBe('failed'); expect(t.calls.start).toHaveLength(2)
    fail = false
    const r = await t.runner.retryFailed()
    expect(r.retried).toEqual(['2']); expect(t.calls.start).toEqual(['https://ok.example', 'https://flaky.example', 'https://flaky.example'])
    expect(t.research['2']).toMatchObject({ status: 'complete', attempts: 2 })
    expect((await t.runner.retryFailed()).retried).toEqual([])
  })
  it('keeps what the user decided across a retry', async () => {
    const t = setup([contact('1', 'https://flaky.example')], { start: () => ({ ok: false, retryable: false, error: 'refused' }) })
    await t.runner.run({})
    t.research = { ...t.research, 1: { ...t.research['1'], overrides: { businessName: 'Mine' }, rejectedAssets: ['u'] } }
    await t.runner.retryFailed()
    expect(t.research['1']).toMatchObject({ overrides: { businessName: 'Mine' }, rejectedAssets: ['u'] })
  })
})
