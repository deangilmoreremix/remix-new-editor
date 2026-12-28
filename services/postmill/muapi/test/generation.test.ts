import { describe, expect, it } from 'vitest'
import {
  BudgetExceededError,
  FreeModeGenerationError,
  JobStateError,
  MuapiGenerationAdapter,
  MuapiHttpError,
  MuapiNetworkError,
  SpendAuthorizationError,
  InMemoryKeyValueStore,
  type AdapterOptions,
} from '../src'
import { FakeClock, FakeTransport, IMG, MODELS, authFor, completed, noSleep } from './helpers'

function setup(over: Partial<AdapterOptions> = {}) {
  const clock = new FakeClock()
  const transport = new FakeTransport()
  const store = new InMemoryKeyValueStore()
  const adapter = new MuapiGenerationAdapter({ mode: 'hybrid', tenantId: 't1', store, transport, clock, sleep: noSleep, ...over })
  return { clock, transport, store, adapter }
}
const rows = ['r1', 'r2', 'r3']
const sharedImage = { model: MODELS.t2i, prompt: 'shared hero' }
const video = { model: MODELS.i2vPriced, prompt: 'move', imageUrls: [IMG], durationSeconds: 8 }

describe('Free mode hard guard', () => {
  it('throws on every generation entry point and never touches the transport, even when one is supplied', async () => {
    const { adapter, transport, clock } = setup({ mode: 'free' })
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    expect(plan.jobs).toHaveLength(0)
    const auth = authFor(plan, clock)
    await expect(adapter.submitJob(plan, 'job_x', auth)).rejects.toBeInstanceOf(FreeModeGenerationError)
    await expect(adapter.execute(plan, auth)).rejects.toBeInstanceOf(FreeModeGenerationError)
    await expect(adapter.pollJob('job_x')).rejects.toBeInstanceOf(FreeModeGenerationError)
    await expect(adapter.waitForJob('job_x')).rejects.toBeInstanceOf(FreeModeGenerationError)
    await expect(adapter.cancelJob('job_x')).rejects.toBeInstanceOf(FreeModeGenerationError)
    await expect(adapter.retryJob(plan, 'job_x', auth)).rejects.toBeInstanceOf(FreeModeGenerationError)
    expect(transport.totalCalls).toBe(0)
  })
  it('is blocked even with a fully valid authorization from a paid-mode plan', async () => {
    const paid = setup({ mode: 'hybrid' })
    const paidPlan = paid.adapter.plan({ rowKeys: rows, shared: sharedImage })
    const free = setup({ mode: 'free', tenantId: 't1' })
    await expect(free.adapter.execute(paidPlan, authFor(paidPlan, free.clock))).rejects.toBeInstanceOf(FreeModeGenerationError)
    expect(free.transport.totalCalls).toBe(0)
  })
})

describe('paid calls need a SpendAuthorization', () => {
  it('refuses without one, with a wrong plan, expired, or from another tenant/mode', async () => {
    const { adapter, transport, clock } = setup()
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const jobId = plan.jobs[0].jobId
    await expect(adapter.submitJob(plan, jobId, null as any)).rejects.toBeInstanceOf(SpendAuthorizationError)
    await expect(adapter.submitJob(plan, jobId, authFor(plan, clock, { planHash: 'x' }))).rejects.toThrow(/different plan/)
    await expect(adapter.submitJob(plan, jobId, authFor(plan, clock, { expiresAt: new Date(clock.now() - 5).toISOString() }))).rejects.toThrow(/expired/)
    const other = setup({ tenantId: 't2' })
    await expect(other.adapter.submitJob(plan, jobId, authFor(plan, other.clock))).rejects.toThrow(/different tenant/)
    const fullAdapter = setup({ mode: 'full' })
    await expect(fullAdapter.adapter.submitJob(plan, jobId, authFor(plan, fullAdapter.clock))).rejects.toThrow(/hybrid mode; this adapter runs full/)
    expect(transport.totalCalls).toBe(0)
  })
  it('refuses a plan with blockers or a job outside the plan', async () => {
    const { adapter, transport, clock } = setup()
    const bad = adapter.plan({ rowKeys: rows, shared: { model: 'nope' } })
    await expect(adapter.execute(bad, authFor(bad, clock))).rejects.toThrow(/blockers/)
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    await expect(adapter.submitJob(plan, 'job_other', authFor(plan, clock))).rejects.toThrow(/not part of the authorized plan/)
    expect(transport.totalCalls).toBe(0)
  })
})

describe('hybrid: one shared asset, N rows', () => {
  it('sends ONE request and maps the same output to every row', async () => {
    const { adapter, transport, clock } = setup()
    transport.resultImpl = () => completed(['https://cdn.muapi.ai/assets/hero.png'])
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const res = await adapter.execute(plan, authFor(plan, clock), { wait: true })
    expect(transport.submitCalls).toHaveLength(1)
    expect(transport.submitCalls[0].purpose).toBe('text-to-image')
    expect(res.errors).toEqual([])
    expect(res.rows).toEqual(rows.map((rowKey) => ({ rowKey, jobId: plan.jobs[0].jobId, status: 'succeeded', outputUrls: ['https://cdn.muapi.ai/assets/hero.png'] })))
    expect(res.usage).toMatchObject({ jobsCounted: 1, completed: 1 })
  })
})

describe('full: per-row plan with caps', () => {
  it('sends one request per distinct row and stops at the authorized job limit', async () => {
    const { adapter, transport, clock } = setup({ mode: 'full' })
    const plan = adapter.plan({ rowKeys: rows, perRow: (rk) => ({ model: MODELS.t2i, prompt: `for ${rk}` }) })
    const res = await adapter.execute(plan, authFor(plan, clock, { maxJobs: 3 }))
    expect(transport.submitCalls).toHaveLength(3)
    expect(res.usage.jobsCounted).toBe(3)
    // a bigger plan than the authorization is refused before anything is sent
    const t2 = new FakeTransport()
    const big = setup({ mode: 'full' })
    const bigPlan = big.adapter.plan({ rowKeys: rows, perRow: (rk) => ({ model: MODELS.t2i, prompt: `x ${rk}` }) })
    await expect(big.adapter.execute(bigPlan, authFor(bigPlan, big.clock, { maxJobs: 2 }))).rejects.toThrow(/only 2 are authorized/)
    expect(t2.totalCalls + big.transport.totalCalls).toBe(0)
  })
  it('enforces the spend limit at run time from the ledger, not only at plan time', async () => {
    const { adapter, transport, clock } = setup({ mode: 'full' })
    transport.resultImpl = () => ({ status: 'failed', error: 'x' })
    const plan = adapter.plan({ rowKeys: ['a'], perRow: () => video }) // 0.30 per attempt
    const auth = authFor(plan, clock, { maxSpendUsd: 0.5, maxJobs: 10 })
    await adapter.submitJob(plan, plan.jobs[0].jobId, auth)
    await adapter.pollJob(plan.jobs[0].jobId)
    // plan-level check passes (0.30 <= 0.50) but a second paid attempt would bring the ledger to 0.60
    await expect(adapter.retryJob(plan, plan.jobs[0].jobId, auth)).rejects.toThrow(BudgetExceededError)
    expect(transport.submitCalls).toHaveLength(1)
    expect((await adapter.usage(plan.planHash)).estimatedSpendUsd).toBe(0.3)
  })
  it('a budget-blocked first send leaves no record, so it can run later under a larger authorization', async () => {
    const { adapter, transport, clock } = setup({ mode: 'full' })
    transport.resultImpl = () => ({ status: 'failed', error: 'x' })
    const plan = adapter.plan({ rowKeys: ['a', 'b'], perRow: (rk) => ({ ...video, prompt: rk }) })
    const [j1, j2] = plan.jobs
    const auth = authFor(plan, clock, { maxJobs: 2, maxSpendUsd: 10 })
    await adapter.submitJob(plan, j1.jobId, auth)
    await adapter.pollJob(j1.jobId)
    await adapter.retryJob(plan, j1.jobId, auth) // the retry used the second authorized job
    await expect(adapter.submitJob(plan, j2.jobId, auth)).rejects.toThrow(/maximum of 2 generation job/)
    expect(transport.submitCalls).toHaveLength(2)
    expect(await adapter.getJob(j2.jobId)).toBeUndefined()
    const bigger = authFor(plan, clock, { maxJobs: 3, maxSpendUsd: 10 })
    expect((await adapter.submitJob(plan, j2.jobId, bigger)).record.status).toBe('submitted')
  })
})

describe('dedupe by fingerprint, tenant scoped', () => {
  it('the same plan twice is one MuAPI call and the same jobId', async () => {
    const { adapter, transport, clock } = setup()
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const auth = authFor(plan, clock)
    const a = await adapter.submitJob(plan, plan.jobs[0].jobId, auth)
    const b = await adapter.submitJob(adapter.plan({ rowKeys: ['x', 'y'], shared: sharedImage }), plan.jobs[0].jobId, authFor(adapter.plan({ rowKeys: ['x', 'y'], shared: sharedImage }), clock))
    expect(a.reused).toBe(false)
    expect(b.reused).toBe(true)
    expect(a.record.jobId).toBe(b.record.jobId)
    expect(transport.submitCalls).toHaveLength(1)
    expect((await adapter.usage()).reused).toBe(1)
    expect((await adapter.usage()).jobsCounted).toBe(1)
  })
  it('concurrent submits of the same job send exactly once', async () => {
    const { adapter, transport, clock } = setup()
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const auth = authFor(plan, clock)
    const results = await Promise.all(Array.from({ length: 8 }, () => adapter.submitJob(plan, plan.jobs[0].jobId, auth)))
    expect(transport.submitCalls).toHaveLength(1)
    expect(results.filter((r) => !r.reused)).toHaveLength(1)
    expect(new Set(results.map((r) => r.record.jobId)).size).toBe(1)
  })
  it('different tenants never share a job, even with the same request and store', async () => {
    const store = new InMemoryKeyValueStore()
    const clock = new FakeClock()
    const transport = new FakeTransport()
    const mk = (tenantId: string) => new MuapiGenerationAdapter({ mode: 'hybrid', tenantId, store, transport, clock, sleep: noSleep })
    const a = mk('tenant-a')
    const b = mk('tenant-b')
    const pa = a.plan({ rowKeys: rows, shared: sharedImage })
    const pb = b.plan({ rowKeys: rows, shared: sharedImage })
    await a.submitJob(pa, pa.jobs[0].jobId, authFor(pa, clock))
    await b.submitJob(pb, pb.jobs[0].jobId, authFor(pb, clock))
    expect(transport.submitCalls).toHaveLength(2)
    expect(pa.jobs[0].jobId).not.toBe(pb.jobs[0].jobId)
    expect(await a.getJob(pb.jobs[0].jobId)).toBeUndefined()
    expect((await a.listJobs()).map((j) => j.tenantId)).toEqual(['tenant-a'])
    expect((await b.usage()).jobsCounted).toBe(1)
  })
})

describe('submit outcomes', () => {
  it('a definitive MuAPI rejection releases the reservation and can be retried', async () => {
    const { adapter, transport, clock } = setup()
    transport.submitImpl = () => {
      throw new MuapiHttpError(402, 'insufficient credits')
    }
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const auth = authFor(plan, clock)
    const { record } = await adapter.submitJob(plan, plan.jobs[0].jobId, auth)
    expect(record).toMatchObject({ status: 'failed', failure: 'rejected', attempts: 1 })
    expect((await adapter.usage(plan.planHash)).jobsCounted).toBe(0)
    transport.submitImpl = (_c, n) => ({ request_id: `ok_${n}` })
    const retried = await adapter.retryJob(plan, plan.jobs[0].jobId, auth)
    expect(retried).toMatchObject({ status: 'submitted', attempts: 2, requestId: 'ok_2' })
  })
  it('a timeout / 5xx / network error is UNCERTAIN, stays counted, and is never silently re-sent', async () => {
    for (const err of [new MuapiNetworkError('timeout', 't'), new MuapiHttpError(502, 'bad gateway'), new MuapiNetworkError('network', 'n')]) {
      const { adapter, transport, clock } = setup()
      transport.submitImpl = () => {
        throw err
      }
      const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
      const auth = authFor(plan, clock)
      const { record } = await adapter.submitJob(plan, plan.jobs[0].jobId, auth)
      expect(record.status).toBe('uncertain')
      expect((await adapter.usage(plan.planHash)).jobsCounted).toBe(1)
      // submitting the same plan again reuses the uncertain record: no second MuAPI call
      const again = await adapter.submitJob(plan, plan.jobs[0].jobId, auth)
      expect(again.reused).toBe(true)
      expect(transport.submitCalls).toHaveLength(1)
      await expect(adapter.retryJob(plan, plan.jobs[0].jobId, auth)).rejects.toMatchObject({ code: 'retry_uncertain_blocked' })
      // with explicit acknowledgement of a possible duplicate charge it goes again, counted as a new attempt
      transport.submitImpl = () => ({ request_id: 'second' })
      const forced = await adapter.retryJob(plan, plan.jobs[0].jobId, auth, { acknowledgeUncertain: true })
      expect(forced).toMatchObject({ status: 'submitted', attempts: 2, requestId: 'second' })
      expect((await adapter.usage(plan.planHash)).jobsCounted).toBe(2)
    }
  })
  it('a reply with neither request id nor output is uncertain, not a success', async () => {
    const { adapter, transport, clock } = setup()
    transport.submitImpl = () => ({ status: 'queued' })
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const { record } = await adapter.submitJob(plan, plan.jobs[0].jobId, authFor(plan, clock))
    expect(record.status).toBe('uncertain')
  })
  it('an immediate completed reply is a success with its outputs', async () => {
    const { adapter, transport, clock } = setup()
    transport.submitImpl = () => ({ status: 'completed', outputs: ['https://cdn.muapi.ai/assets/a.png'] })
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const { record } = await adapter.submitJob(plan, plan.jobs[0].jobId, authFor(plan, clock))
    expect(record).toMatchObject({ status: 'succeeded', outputUrls: ['https://cdn.muapi.ai/assets/a.png'] })
  })
})

describe('status polling', () => {
  async function submitted() {
    const s = setup()
    const plan = s.adapter.plan({ rowKeys: rows, shared: sharedImage })
    const { record } = await s.adapter.submitJob(plan, plan.jobs[0].jobId, authFor(plan, s.clock))
    return { ...s, plan, jobId: record.jobId }
  }
  it('moves to succeeded with outputs and writes a ledger completion', async () => {
    const { adapter, transport, jobId } = await submitted()
    expect((await adapter.pollJob(jobId)).status).toBe('submitted')
    transport.resultImpl = () => completed(['https://cdn.muapi.ai/assets/a.png'])
    const rec = await adapter.pollJob(jobId)
    expect(rec).toMatchObject({ status: 'succeeded', outputUrls: ['https://cdn.muapi.ai/assets/a.png'] })
    expect((await adapter.ledger()).map((e) => e.kind)).toEqual(['reserve', 'complete'])
    expect(await adapter.pollJob(jobId)).toMatchObject({ status: 'succeeded' }) // terminal: no further calls
    expect(transport.resultCalls).toHaveLength(2)
  })
  it('records remote failures (status field and the 4xx detail shape) and keeps the spend counted', async () => {
    const a = await submitted()
    a.transport.resultImpl = () => ({ status: 'failed', error: 'content policy' })
    expect(await a.adapter.pollJob(a.jobId)).toMatchObject({ status: 'failed', failure: 'remote', error: 'content policy' })
    expect((await a.adapter.usage(a.plan.planHash)).jobsCounted).toBe(1)

    const b = await submitted()
    b.transport.resultImpl = () => {
      throw new MuapiHttpError(422, 'x', { detail: { status: 'failed', error: 'bad input' } })
    }
    expect(await b.adapter.pollJob(b.jobId)).toMatchObject({ status: 'failed', failure: 'remote', error: 'bad input' })
  })
  it('treats placeholder/demo outputs and empty completions as failures', async () => {
    const a = await submitted()
    a.transport.resultImpl = () => completed(['https://cdn.muapi.ai/muapi/demo/x.png'])
    expect(await a.adapter.pollJob(a.jobId)).toMatchObject({ status: 'failed', failure: 'integrity' })
    const b = await submitted()
    b.transport.resultImpl = () => completed([])
    expect(await b.adapter.pollJob(b.jobId)).toMatchObject({ status: 'failed', failure: 'empty_output' })
  })
  it('keeps the job running through transient poll errors; 404 becomes uncertain; auth errors surface', async () => {
    const a = await submitted()
    for (const err of [new MuapiNetworkError('network', 'x'), new MuapiHttpError(503, 'x'), new MuapiHttpError(429, 'x')]) {
      a.transport.resultImpl = () => {
        throw err
      }
      expect(await a.adapter.pollJob(a.jobId)).toMatchObject({ status: 'submitted' })
    }
    expect((await a.adapter.getJob(a.jobId))!.pollErrors).toBe(3)
    a.transport.resultImpl = () => {
      throw new MuapiHttpError(404, 'gone')
    }
    expect(await a.adapter.pollJob(a.jobId)).toMatchObject({ status: 'uncertain', failure: 'not_found' })

    const b = await submitted()
    b.transport.resultImpl = () => {
      throw new MuapiHttpError(401, 'bad key')
    }
    await expect(b.adapter.pollJob(b.jobId)).rejects.toBeInstanceOf(MuapiHttpError)
    expect((await b.adapter.getJob(b.jobId))!.status).toBe('submitted')
  })
  it('waitForJob polls until done, and times out WITHOUT cancelling or failing the job', async () => {
    const a = await submitted()
    let n = 0
    a.transport.resultImpl = () => (++n < 3 ? { status: 'processing' } : completed(['https://cdn.muapi.ai/assets/a.png']))
    expect((await a.adapter.waitForJob(a.jobId)).status).toBe('succeeded')
    expect(n).toBe(3)

    const b = await submitted()
    await expect(b.adapter.waitForJob(b.jobId, { maxPolls: 3 })).rejects.toMatchObject({ code: 'poll_timeout' })
    expect((await b.adapter.getJob(b.jobId))!.status).toBe('submitted')
  })
})

describe('cancel', () => {
  it('is local-only when MuAPI offers no cancel: it says the job may still run and keeps the spend counted', async () => {
    const { adapter, transport, clock } = setup()
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const { record } = await adapter.submitJob(plan, plan.jobs[0].jobId, authFor(plan, clock))
    const out = await adapter.cancelJob(record.jobId)
    expect(out).toMatchObject({ remoteCancelled: false, remoteMayStillRun: true, record: { status: 'cancelled', remoteMayStillRun: true } })
    expect(transport.cancelCalls).toHaveLength(0)
    expect((await adapter.usage(plan.planHash)).jobsCounted).toBe(1)
    await expect(adapter.cancelJob(record.jobId)).rejects.toMatchObject({ code: 'job_not_cancellable' })
    // a cancelled job is not retried or polled
    expect((await adapter.pollJob(record.jobId)).status).toBe('cancelled')
    await expect(adapter.retryJob(plan, record.jobId, authFor(plan, clock))).rejects.toBeInstanceOf(JobStateError)
  })
  it('uses the transport cancel only when the transport really supports it', async () => {
    const { adapter, transport, clock } = setup()
    ;(transport as any).supportsRemoteCancel = true
    transport.cancel = async (id) => {
      transport.cancelCalls.push(id)
    }
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const { record } = await adapter.submitJob(plan, plan.jobs[0].jobId, authFor(plan, clock))
    const out = await adapter.cancelJob(record.jobId)
    expect(out).toMatchObject({ remoteCancelled: true, remoteMayStillRun: false })
    expect(transport.cancelCalls).toEqual([record.requestId])
  })
  it('cannot cancel a finished job', async () => {
    const { adapter, transport, clock } = setup()
    transport.submitImpl = () => ({ status: 'completed', outputs: ['https://cdn.muapi.ai/assets/a.png'] })
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    const { record } = await adapter.submitJob(plan, plan.jobs[0].jobId, authFor(plan, clock))
    await expect(adapter.cancelJob(record.jobId)).rejects.toMatchObject({ code: 'job_not_cancellable' })
  })
})

describe('controlled retry', () => {
  it('is capped, counts every attempt against the authorization, and only applies to failed jobs', async () => {
    const { adapter, transport, clock } = setup({ maxAttempts: 3 })
    transport.submitImpl = (_c, n) => ({ request_id: `req_${n}` })
    transport.resultImpl = () => ({ status: 'failed', error: 'flaky' })
    const plan = adapter.plan({ rowKeys: rows, shared: video })
    const auth = authFor(plan, clock, { maxJobs: 10, maxSpendUsd: 10 })
    const jobId = plan.jobs[0].jobId
    await adapter.submitJob(plan, jobId, auth)
    await expect(adapter.retryJob(plan, jobId, auth)).rejects.toMatchObject({ code: 'job_not_retryable' }) // still submitted
    await adapter.pollJob(jobId)
    const r2 = await adapter.retryJob(plan, jobId, auth)
    expect(r2).toMatchObject({ attempts: 2, requestId: 'req_2', previousRequestIds: ['req_1'] })
    await adapter.pollJob(jobId)
    const r3 = await adapter.retryJob(plan, jobId, auth)
    expect(r3.attempts).toBe(3)
    await adapter.pollJob(jobId)
    await expect(adapter.retryJob(plan, jobId, auth)).rejects.toMatchObject({ code: 'retry_cap_reached' })
    expect(transport.submitCalls).toHaveLength(3)
    expect((await adapter.usage(plan.planHash)).jobsCounted).toBe(3)
    expect((await adapter.usage(plan.planHash)).estimatedSpendUsd).toBeCloseTo(0.9, 6)
  })
  it('a retry is refused when it would exceed the authorized job or spend limit', async () => {
    const { adapter, transport, clock } = setup()
    transport.resultImpl = () => ({ status: 'failed', error: 'x' })
    const plan = adapter.plan({ rowKeys: rows, shared: video })
    const auth = authFor(plan, clock, { maxJobs: 1, maxSpendUsd: 0.3 })
    await adapter.submitJob(plan, plan.jobs[0].jobId, auth)
    await adapter.pollJob(plan.jobs[0].jobId)
    await expect(adapter.retryJob(plan, plan.jobs[0].jobId, auth)).rejects.toBeInstanceOf(BudgetExceededError)
    expect(transport.submitCalls).toHaveLength(1)
    expect((await adapter.getJob(plan.jobs[0].jobId))!.status).toBe('failed') // unchanged by the refused retry
  })
})

describe('usage ledger and recovery', () => {
  it('records reserve / complete / reuse and totals per plan', async () => {
    const { adapter, transport, clock } = setup()
    transport.resultImpl = () => completed(['https://cdn.muapi.ai/assets/a.png'])
    const plan = adapter.plan({ rowKeys: rows, shared: video })
    const auth = authFor(plan, clock)
    await adapter.execute(plan, auth, { wait: true })
    await adapter.execute(plan, auth)
    const kinds = (await adapter.ledger()).map((e) => e.kind)
    expect(kinds).toEqual(['reserve', 'complete', 'reuse'])
    expect(await adapter.usage(plan.planHash)).toEqual({ jobsCounted: 1, estimatedSpendUsd: 0.3, unpricedJobs: 0, completed: 1, failed: 0, reused: 1 })
    expect(await adapter.usage('other-plan')).toMatchObject({ jobsCounted: 0 })
  })
  it('unpriced jobs are counted as jobs but never given an invented price', async () => {
    const { adapter, clock } = setup()
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    expect(plan.cost.status).toBe('unknown')
    await adapter.execute(plan, authFor(plan, clock))
    expect(await adapter.usage(plan.planHash)).toMatchObject({ jobsCounted: 1, unpricedJobs: 1, estimatedSpendUsd: 0 })
  })
  it('recover() turns an interrupted submit into uncertain, never into a resend', async () => {
    const { adapter, transport, store, clock } = setup()
    const plan = adapter.plan({ rowKeys: rows, shared: sharedImage })
    let release!: () => void
    transport.submitImpl = () => new Promise((r) => (release = () => r({ request_id: 'late' })))
    const pending = adapter.submitJob(plan, plan.jobs[0].jobId, authFor(plan, clock))
    await new Promise((r) => setTimeout(r, 5))
    expect((await adapter.getJob(plan.jobs[0].jobId))!.status).toBe('submitting')
    clock.advance(10 * 60_000)
    const recovered = await adapter.recover()
    expect(recovered.map((j) => j.status)).toEqual(['uncertain'])
    release()
    await pending
    expect(transport.submitCalls).toHaveLength(1)
    void store
  })
})
