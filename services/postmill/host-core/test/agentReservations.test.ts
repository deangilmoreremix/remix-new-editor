import { describe, expect, it } from 'vitest'
import { MODELS, IMG } from '../../muapi/test/helpers'
import { AGENT_REQUEST_TTL_MS, createInMemoryAgentStores, createPostgrestAgentStores, JOB_UNCERTAIN_AFTER_MS, singlePlanBody, type AgentJob } from '../src/agentSpend'
import { AGENT_LEDGER_SOURCE, createAgentReservationSweeper, spendLedgerRef } from '../src/agentReservations'
import { createInMemoryLedgerStore, createPostgrestLedgerStore, createSpendLedger } from '../src/spendLedger'
import { buildPlanFromRequest } from '../src/plan'
import { createAgentSweeperFromEnv } from '../src/config'
import { docHashOf } from '../src/store'
import { makeHost } from './helpers'

// The real approval service, the real ledger and the real agent stores, all in memory (no Supabase, no network).
const USER = 'user_alice'
const OTHER = 'user_bob'
const REQ = { model: MODELS.i2vPriced2, prompt: 'A candle flickers', imageUrls: [IMG], durationSeconds: 5 } as never
const ENV = { POSTMILL_SPEND_DAILY_CAP_USD: '1', POSTMILL_SPEND_MONTHLY_CAP_USD: '5', POSTMILL_AGENT_PAID_GENERATION: '1', SUPABASE_URL: 'https://x.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k' }

function world(extra: Record<string, string> = {}) {
  const stores = createInMemoryAgentStores()
  const ledgerStore = createInMemoryLedgerStore()
  const h = makeHost({ ...ENV, ...extra }, { ledgerStore, agentStores: stores })
  const now = () => h.clock.now()
  const iso = () => new Date(now()).toISOString()
  const usage = async (u = USER) => (await h.ledger!.usage(u)).day.reservedUsd
  /** What the ledger still holds for a customer, whatever the day: unreleased entries (the day bucket moves when the clock does). */
  const held = (u = USER) => Math.round([...ledgerStore.entries.values()].filter((e) => e.userId === u && !e.releasedAt).reduce((n, e) => n + e.amountUsd, 0) * 100) / 100
  /** What the tool does: store the proposal. `prompt` makes it a different plan. */
  async function propose(user = USER, prompt = 'A candle flickers') {
    const request = { ...(REQ as object), prompt } as never
    const built = buildPlanFromRequest(singlePlanBody(request), user)
    if (!built.ok) throw new Error('plan')
    await stores.requests.put({ userId: user, planHash: built.plan.planHash, request, summary: 'Generate video (paid)', quotedUsd: 0.1, status: 'pending', createdAt: iso(), expiresAt: new Date(now() + AGENT_REQUEST_TTL_MS).toISOString() })
    return built.plan.planHash
  }
  async function approve(planHash: string, user = USER, body: Record<string, unknown> = {}) {
    return h.service.handle(user, { action: 'approve_agent_spend', planHash, maxSpendUsd: 0.3, ...body }) as Promise<any>
  }
  /** What the tool does next: consume the approval and queue ONE job for it. */
  async function queue(planHash: string, user = USER) {
    const auth = (await stores.requests.findApproved(user, planHash, iso()))!
    expect(await stores.requests.consume(user, planHash, auth, iso())).toBe(true)
    const row = (await stores.requests.get(user, planHash))!
    const job: AgentJob = { jobId: `job_${planHash.slice(0, 8)}`, userId: user, planHash, authHash: docHashOf('spend', auth), request: row.request, authorization: auth, status: 'queued', outputUrls: [], error: null, estimatedUsd: 0.1, createdAt: iso(), updatedAt: iso() }
    expect(await stores.jobs.enqueue(job)).toBe(true)
    return job
  }
  const call = (action: string, body: Record<string, unknown> = {}, user = USER) => h.service.handle(user, { action, ...body }) as Promise<any>
  return { h, stores, ledgerStore, now, usage, held, propose, approve, queue, call, advance: (ms: number) => h.clock.advance(ms) }
}

describe('agent approvals reserve under their own ledger source', () => {
  it('approve_agent_spend tags the reservation `agent`; approve_spend (the bulk dialog) keeps `approval`', async () => {
    const w = world()
    const hash = await w.propose()
    expect((await w.approve(hash)).body.ok).toBe(true)
    const entries = [...w.ledgerStore.entries.values()]
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ source: AGENT_LEDGER_SOURCE, amountUsd: 0.3 })
    expect(entries[0].ref).toBe(spendLedgerRef(docHashOf('spend', (await w.stores.requests.get(USER, hash))!.authorization)))
    await w.call('approve_spend', { plan: singlePlanBody(REQ), maxSpendUsd: 0.2 })
    expect([...w.ledgerStore.entries.values()].map((e) => e.source).sort()).toEqual(['agent', 'approval'])
  })
})

describe('release on read: a queued job nobody claimed', () => {
  it('stays reserved while its authorization is valid, and is given back (once) after it expires, when the customer next opens the screen', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    const job = await w.queue(hash)
    expect(await w.usage()).toBe(0.3)
    w.advance(30 * 60_000) // authorization lives 60 minutes by default
    await w.call('list_agent_spend')
    expect(await w.usage()).toBe(0.3)
    expect((await w.stores.jobs.get(USER, job.jobId))!.status).toBe('queued')
    w.advance(31 * 60_000)
    const res = await w.call('list_agent_spend')
    expect(res.body.ok).toBe(true)
    expect(await w.usage()).toBe(0)
    const after = (await w.stores.jobs.get(USER, job.jobId))!
    expect(after).toMatchObject({ status: 'failed', error: 'authorization_expired' })
    expect([...w.ledgerStore.entries.values()][0].releasedAt).not.toBeNull()
    // idempotent: another sweep (any caller, any instance) gives nothing back twice
    await w.call('list_agent_spend'); await w.call('list_agent_jobs')
    expect(await w.usage()).toBe(0)
    expect((await w.h.ledger!.usage(USER)).month.reservedUsd).toBe(0)
  })
  it('the expired job can no longer be claimed, so a claim racing the sweep cannot run what was released', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    const job = await w.queue(hash)
    w.advance(61 * 60_000)
    await w.call('list_agent_jobs') // sweep
    const claim = await w.call('claim_agent_job', { jobId: job.jobId })
    expect(claim.status).toBe(404)
  })
  it('loses to a claim that already won: a running job keeps its reservation (it may be billed)', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    const job = await w.queue(hash)
    expect((await w.call('claim_agent_job', { jobId: job.jobId })).body.ok).toBe(true)
    w.advance(3 * 60 * 60_000)
    await w.call('list_agent_spend')
    expect((await w.stores.jobs.get(USER, job.jobId))!.status).toBe('running')
    expect(await w.usage()).toBe(0.3)
  })
  it('the sweep compare-and-swap decides: if the job left `queued` first, the sweep releases nothing', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    const job = await w.queue(hash)
    w.advance(61 * 60_000)
    const sweeper = createAgentReservationSweeper({ ledger: w.h.ledger!, requests: w.stores.requests, jobs: { getByAuthHash: w.stores.jobs.getByAuthHash, finish: async () => false }, maxAuthorizationTtlMs: 86_400_000, now: w.now })
    const r = await sweeper.sweep(USER, { force: true })
    expect(r).toMatchObject({ released: 0, expiredJobs: 0, kept: 1 })
    expect(await w.usage()).toBe(0.3)
    expect(job.status).toBe('queued')
  })
})

describe('release on read: an approval nobody turned into a job', () => {
  it('is given back after its authorization expires, not before', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    w.advance(59 * 60_000)
    await w.call('list_agent_spend')
    expect(await w.usage()).toBe(0.3)
    w.advance(2 * 60_000)
    await w.call('list_agent_spend')
    expect(await w.usage()).toBe(0)
  })
  it('a later approval can use the budget an expired, unused one held (the sweep runs before the cap check)', async () => {
    const w = world()
    const first = await w.propose(USER, 'one')
    expect((await w.approve(first, USER, { maxSpendUsd: 0.9 })).body.ok).toBe(true)
    const second = await w.propose(USER, 'two')
    expect((await w.approve(second, USER, { maxSpendUsd: 0.5 })).body.error.code).toBe('daily_cap') // still reserved: 0.9 + 0.5 > 1
    w.advance(61 * 60_000)
    const third = await w.propose(USER, 'three')
    const ok = await w.approve(third, USER, { maxSpendUsd: 0.5 })
    expect(ok.body.ok).toBe(true)
    expect(await w.usage()).toBe(0.5)
  })
  it('when the request row was replaced by a later proposal, the latest an authorization can live bounds it (created + max lifetime)', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    w.stores.requests.all.clear() // the authorization's row is gone
    w.advance(23 * 60 * 60_000)
    await w.call('list_agent_spend')
    expect(w.held()).toBe(0.3)
    w.advance(2 * 60 * 60_000)
    await w.call('list_agent_spend')
    expect(w.held()).toBe(0)
    expect((await w.h.ledger!.usage(USER)).month.reservedUsd).toBe(0)
  })
  it('an approval that lost the race to another window is released at once', async () => {
    const w = world()
    const hash = await w.propose()
    const real = w.stores.requests.decide
    w.stores.requests.decide = async () => false
    const res = await w.approve(hash)
    w.stores.requests.decide = real
    expect(res.status).toBe(409)
    expect(await w.usage()).toBe(0)
  })
})

describe('what the sweep never touches', () => {
  it('bulk-dialog (approval) and bridge reservations, other customers, and live approvals', async () => {
    const w = world()
    await w.call('approve_spend', { plan: singlePlanBody(REQ), maxSpendUsd: 0.2 })
    await w.h.ledger!.reserve({ userId: USER, ref: 'bridge:abc', amountUsd: 0.1, source: 'bridge' })
    const mine = await w.propose(USER, 'mine'); await w.approve(mine)
    const theirs = await w.propose(OTHER, 'theirs'); await w.approve(theirs, OTHER)
    w.advance(61 * 60_000)
    await w.call('list_agent_spend') // alice: expires only alice's own agent reservation
    expect(await w.usage(USER)).toBeCloseTo(0.3, 5) // 0.2 approval + 0.1 bridge stay
    expect(await w.usage(OTHER)).toBe(0.3) // bob's is bob's to sweep
    await w.call('list_agent_spend', {}, OTHER)
    expect(await w.usage(OTHER)).toBe(0)
  })
  it('an unreadable authorization expiry is never treated as expired', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    const job = await w.queue(hash)
    ;(w.stores.jobs.all.get(job.jobId)!.authorization as any).expiresAt = 'not a date'
    w.advance(48 * 60 * 60_000)
    await w.call('list_agent_jobs')
    expect(w.held()).toBe(0.3)
    expect((await w.stores.jobs.get(USER, job.jobId))!.status).toBe('queued')
  })
  it('a store error never fails the call and never releases anything it could not verify', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    w.advance(61 * 60_000)
    w.ledgerStore.listUnreleased = async () => { throw new Error('db down') }
    const res = await w.call('list_agent_spend')
    expect(res.status).toBe(200)
    expect(await w.usage()).toBe(0.3)
    const sweeper = createAgentReservationSweeper({ ledger: w.h.ledger!, requests: w.stores.requests, jobs: w.stores.jobs, maxAuthorizationTtlMs: 1, now: w.now })
    expect((await sweeper.sweep(USER, { force: true })).error).toBe(true)
  })
  it('is throttled per customer unless forced (the panel polls), and a forced approve still sweeps', async () => {
    const w = world()
    const calls: string[] = []
    const real = w.ledgerStore.listUnreleased
    w.ledgerStore.listUnreleased = async (u, s, n) => { calls.push(u); return real(u, s, n) }
    await w.call('list_agent_spend'); await w.call('list_agent_spend'); await w.call('list_agent_jobs')
    expect(calls).toHaveLength(1)
    w.advance(31_000)
    await w.call('list_agent_spend')
    expect(calls).toHaveLength(2)
    const hash = await w.propose()
    await w.approve(hash) // force
    expect(calls).toHaveLength(3)
    expect(await w.h.service.sweepAgentReservations(USER)).toMatchObject({ skipped: true })
    expect((await w.h.service.sweepAgentReservations(USER, { force: true }))!.skipped).toBeUndefined()
  })
})

describe('jobs refused or abandoned before anything was sent give the budget back', () => {
  it('a claim after expiry, and a plan that no longer matches, release; a tampered authorization does not', async () => {
    const w = world()
    const a = await w.propose(USER, 'a'); await w.approve(a, USER, { maxSpendUsd: 0.2 })
    const ja = await w.queue(a)
    w.advance(61 * 60_000)
    const r = await w.call('claim_agent_job', { jobId: ja.jobId })
    expect(r.body.error.reason).toBe('authorization_expired')
    expect(await w.usage()).toBe(0)

    const b = await w.propose(USER, 'b'); await w.approve(b, USER, { maxSpendUsd: 0.2 })
    const jb = await w.queue(b)
    ;(w.stores.jobs.all.get(jb.jobId)!.request as any).prompt = 'edited after approval'
    expect((await w.call('claim_agent_job', { jobId: jb.jobId })).body.error.reason).toBe('plan_mismatch')
    expect(await w.usage()).toBe(0)

    const c = await w.propose(USER, 'c'); await w.approve(c, USER, { maxSpendUsd: 0.2 })
    const jc = await w.queue(c)
    ;(w.stores.jobs.all.get(jc.jobId)!.authorization as any).approvedBy = 'someone_else'
    expect((await w.call('claim_agent_job', { jobId: jc.jobId })).body.error.reason).toBe('authorization_user')
    expect(await w.usage()).toBe(0.2) // conservative: suspicious, stays reserved
  })
  it('a crash between "mark failed" and "release" is healed by the next sweep', async () => {
    const w = world()
    const hash = await w.propose()
    await w.approve(hash)
    const job = await w.queue(hash)
    await w.stores.jobs.finish(USER, job.jobId, 'queued', 'failed', { error: 'plan_mismatch' }, new Date(w.now()).toISOString()) // the release never happened
    expect(await w.usage()).toBe(0.3)
    w.advance(31_000) // the panel's own polling is throttled to one sweep per 30 seconds per customer
    await w.call('list_agent_spend', {})
    expect(await w.usage()).toBe(0)
  })
  it('a job reported failed AFTER running keeps its reservation; not_started gives it back', async () => {
    const w = world()
    const a = await w.propose(USER, 'a'); await w.approve(a, USER, { maxSpendUsd: 0.2 })
    const ja = await w.queue(a)
    await w.call('claim_agent_job', { jobId: ja.jobId })
    await w.call('report_agent_job', { jobId: ja.jobId, outcome: 'failed', error: 'generation_failed' })
    w.advance(5 * 60 * 60_000)
    await w.call('list_agent_spend')
    expect(await w.usage()).toBe(0.2)
    const b = await w.propose(USER, 'b'); await w.approve(b, USER, { maxSpendUsd: 0.2 })
    const jb = await w.queue(b)
    await w.call('claim_agent_job', { jobId: jb.jobId })
    await w.call('report_agent_job', { jobId: jb.jobId, outcome: 'not_started', error: 'no_muapi_key' })
    expect(await w.usage()).toBe(0.2)
  })
})

describe('uncertain running jobs: reserved until the customer says what happened', () => {
  async function running(w: ReturnType<typeof world>) {
    const hash = await w.propose()
    await w.approve(hash)
    const job = await w.queue(hash)
    await w.call('claim_agent_job', { jobId: job.jobId })
    return job
  }
  it('are listed for the approval panel only after the uncertain age, with their budget still counted', async () => {
    const w = world()
    const job = await running(w)
    expect((await w.call('list_agent_spend')).body.uncertainJobs).toEqual([])
    w.advance(JOB_UNCERTAIN_AFTER_MS + 60_000)
    const list = (await w.call('list_agent_spend')).body
    expect(list.uncertainJobs).toHaveLength(1)
    expect(list.uncertainJobs[0]).toMatchObject({ jobId: job.jobId, maxSpendUsd: 0.3, model: MODELS.i2vPriced2, prompt: 'A candle flickers' })
    expect(JSON.stringify(list)).not.toContain('signature')
    expect(JSON.stringify(list.uncertainJobs)).not.toContain('authorization')
    expect(await w.usage()).toBe(0.3) // no sweep and no time releases it
    w.advance(48 * 60 * 60_000)
    await w.call('list_agent_spend')
    expect(w.held()).toBe(0.3) // two days on, still counted: nothing but the customer releases it
    expect([...w.ledgerStore.entries.values()][0].releasedAt).toBeNull()
  })
  it('"did not run" closes the job and frees the budget once; "ran" closes it and keeps the budget', async () => {
    const w = world()
    const job = await running(w)
    w.advance(JOB_UNCERTAIN_AFTER_MS + 60_000)
    const freed = await w.call('resolve_agent_job', { jobId: job.jobId, outcome: 'not_started' })
    expect(freed.body).toMatchObject({ ok: true, status: 'failed', budget: 'released' })
    expect(await w.usage()).toBe(0)
    expect((await w.stores.jobs.get(USER, job.jobId))).toMatchObject({ status: 'failed', error: 'marked_not_started' })
    expect((await w.call('resolve_agent_job', { jobId: job.jobId, outcome: 'not_started' })).status).toBe(404) // already closed: no second release

    const hash = await w.propose(USER, 'second')
    await w.approve(hash)
    const j2 = await w.queue(hash)
    await w.call('claim_agent_job', { jobId: j2.jobId })
    w.advance(JOB_UNCERTAIN_AFTER_MS + 60_000)
    const kept = await w.call('resolve_agent_job', { jobId: j2.jobId, outcome: 'ran' })
    expect(kept.body).toMatchObject({ ok: true, budget: 'kept' })
    expect(await w.usage()).toBe(0.3)
    expect((await w.stores.jobs.get(USER, j2.jobId))).toMatchObject({ status: 'failed', error: 'marked_ran' })
    expect((await w.call('list_agent_spend')).body.uncertainJobs).toEqual([])
  })
  it('refuses a job that is not uncertain yet, another customer\'s job, a queued job, a bad outcome and a missing id; and a report that arrives first wins', async () => {
    const w = world()
    const job = await running(w)
    expect((await w.call('resolve_agent_job', { jobId: job.jobId, outcome: 'not_started' })).body.error.code).toBe('job_not_uncertain')
    w.advance(JOB_UNCERTAIN_AFTER_MS + 60_000)
    expect((await w.call('resolve_agent_job', { jobId: job.jobId, outcome: 'not_started' }, OTHER)).status).toBe(404)
    expect((await w.call('resolve_agent_job', { jobId: job.jobId, outcome: 'maybe' })).status).toBe(400)
    expect((await w.call('resolve_agent_job', { outcome: 'ran' })).status).toBe(400)
    expect((await w.call('resolve_agent_job', { jobId: "x'; drop", outcome: 'ran' })).status).toBe(400)
    expect(await w.usage()).toBe(0.3)
    const hash = await w.propose(USER, 'q'); await w.approve(hash, USER, { maxSpendUsd: 0.2 })
    const q = await w.queue(hash)
    expect((await w.call('resolve_agent_job', { jobId: q.jobId, outcome: 'not_started' })).status).toBe(404)
    // the browser reports at the last moment: the swap decides
    const real = w.stores.jobs.finish
    w.stores.jobs.finish = async (...a) => { await real('user_alice', job.jobId, 'running', 'succeeded', { outputUrls: ['https://x.example.com/a.mp4'] }, new Date(w.now()).toISOString()); return real(...a) }
    expect((await w.call('resolve_agent_job', { jobId: job.jobId, outcome: 'not_started' })).status).toBe(409)
    expect(await w.usage()).toBe(0.5)
  })
  it('is off without the agent switch', async () => {
    const h = makeHost({ POSTMILL_SPEND_DAILY_CAP_USD: '5', SUPABASE_URL: 'https://x.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k' }, { ledgerStore: createInMemoryLedgerStore() })
    expect((await h.service.handle(USER, { action: 'resolve_agent_job', jobId: 'x', outcome: 'ran' }) as any).status).toBe(503)
    expect(await h.service.sweepAgentReservations(USER)).toBeNull()
  })
})

describe('the sweeper for routes with their own ledger (the paid bridge-token mint)', () => {
  it('exists only when agent paid generation is on and a ledger exists, and shares the rules', async () => {
    const ledger = createSpendLedger({ store: createInMemoryLedgerStore(), caps: { dailyUsd: 1, monthlyUsd: null } })
    expect(createAgentSweeperFromEnv({}, ledger)).toBeNull()
    expect(createAgentSweeperFromEnv({ POSTMILL_AGENT_PAID_GENERATION: '1' }, null)).toBeNull()
    const stores = createInMemoryAgentStores()
    const sweeper = createAgentSweeperFromEnv(ENV, ledger, { agentStores: stores })
    expect(sweeper).not.toBeNull()
    expect(await sweeper!.sweep(USER, { force: true })).toEqual({ released: 0, expiredJobs: 0, kept: 0 })
  })
})

describe('PostgREST (a fake server, NOT Supabase): the sweep reads are scoped, bounded and read only', () => {
  it('list unreleased agent entries, job by authorization hash and requests that hold an authorization', async () => {
    const calls: Array<{ url: string; method: string }> = []
    const fetchImpl = async (url: string, init: { method: string }) => { calls.push({ url, method: init.method }); return { ok: true, status: 200, text: async () => '[]' } }
    const cfg = { url: 'https://x.example.com', serviceKey: 'svc', fetchImpl: fetchImpl as never }
    expect(await createPostgrestLedgerStore(cfg).listUnreleased('u1', 'agent', 50)).toEqual([])
    const { jobs, requests } = createPostgrestAgentStores(cfg)
    expect(await jobs.getByAuthHash('u1', 'a'.repeat(64))).toBeNull()
    expect(await requests.listWithAuthorization('u1', 100)).toEqual([])
    expect(calls.map((c) => c.method)).toEqual(['GET', 'GET', 'GET'])
    for (const part of ['user_id=eq.u1', 'source=eq.agent', 'released_at=is.null', 'order=created_at.asc', 'limit=50']) expect(calls[0].url).toContain(part)
    expect(calls[1].url).toContain(`auth_hash=eq.${'a'.repeat(64)}`)
    expect(calls[2].url).toContain('authorization=not.is.null')
    // an unsafe value never reaches the database
    expect(await jobs.getByAuthHash('u1', "x' or 1=1")).toBeNull()
    expect(await createPostgrestLedgerStore(cfg).listUnreleased('u1', "agent' or 1=1", 5)).toEqual([])
    expect(calls).toHaveLength(3)
  })
  it('a database error is an error (the sweep treats it as "release nothing")', async () => {
    const cfg = { url: 'https://x.example.com', serviceKey: 'svc', fetchImpl: (async () => ({ ok: false, status: 503, text: async () => '' })) as never }
    await expect(createPostgrestLedgerStore(cfg).listUnreleased('u', 'agent', 5)).rejects.toThrow(/HTTP 503/)
  })
})
