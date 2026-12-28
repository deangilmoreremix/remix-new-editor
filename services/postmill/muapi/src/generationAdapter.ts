/**
 * MuAPI media generation adapter.
 *
 * Guarantees:
 *  - Free mode: no transport is retained and every generation entry point throws FreeModeGenerationError.
 *  - Any paid call needs a SpendAuthorization bound to the exact plan (planHash), unexpired, within maxJobs / maxSpendUsd.
 *  - Durable, tenant-scoped job records; the same plan fingerprint in the same tenant is the same jobId and is sent once.
 *  - A submit whose outcome is unknown becomes `uncertain` and is never re-sent without an explicit acknowledgement.
 *  - Retries are capped; every attempt is counted against the authorization.
 *  - Remote cancel is not available in either existing MuAPI client: cancel is local-only and says so (`remoteMayStillRun`).
 * Nothing here was verified against live MuAPI.
 */
import { FreeModeGenerationError, JobStateError, BudgetExceededError, SpendAuthorizationError, ValidationFailedError, MuapiAdapterError } from './errors'
import { type JobEvent, type JobRecord, type JobStatus, type LedgerEntry, type LedgerKind, type UsageTotals, jobKey, jobPrefix, ledgerPrefix, listLedger, loadJob, totalsOf } from './jobs'
import { planGeneration, type GenerationPlan, type PlanInput, type PlannedJob, type RunMode } from './planner'
import { type SpendAuthorization, validateSpendAuthorization } from './spend'
import { KeyedMutex, assertTenantId, iso, systemClock, type Clock, type KeyValueStore } from './store'
import {
  MuapiHttpError,
  classifySubmitFailure,
  extractOutputUrls,
  extractRequestId,
  findStaticOutput,
  remoteState,
  type MuapiTransport,
} from './transport'

export const DEFAULT_MAX_ATTEMPTS = 3 // one first attempt + two retries
const MAX_EVENTS = 50

export interface AdapterOptions {
  mode: RunMode
  tenantId: string
  store: KeyValueStore
  /** Required for hybrid/full. Ignored (and dropped) in free mode. */
  transport?: MuapiTransport
  clock?: Clock
  sleep?: (ms: number) => Promise<void>
  /** Attempts per job including the first (default 3). */
  maxAttempts?: number
  maxAuthTtlMs?: number
}

export interface RowResult {
  rowKey: string
  jobId: string
  status: JobStatus
  outputUrls: string[]
}

export interface ExecutionResult {
  planHash: string
  jobs: JobRecord[]
  rows: RowResult[]
  errors: Array<{ jobId: string; code: string; message: string }>
  reusedJobIds: string[]
  usage: UsageTotals
}

export interface WaitOptions {
  intervalMs?: number
  maxPolls?: number
  signal?: AbortSignal
}

const TERMINAL: ReadonlySet<JobStatus> = new Set(['succeeded', 'failed', 'cancelled', 'uncertain'])
const sanitize = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 300)

export class MuapiGenerationAdapter {
  readonly mode: RunMode
  readonly tenantId: string
  private readonly store: KeyValueStore
  private readonly transport: MuapiTransport | null
  private readonly clock: Clock
  private readonly sleep: (ms: number) => Promise<void>
  private readonly maxAttempts: number
  private readonly maxAuthTtlMs?: number
  private readonly mutex = new KeyedMutex()
  private ledgerSeq = 0

  constructor(opts: AdapterOptions) {
    assertTenantId(opts.tenantId)
    this.mode = opts.mode
    this.tenantId = opts.tenantId
    this.store = opts.store
    // Free mode holds no way to reach MuAPI at all: the guard below is belt, this is braces.
    this.transport = opts.mode === 'free' ? null : opts.transport ?? null
    this.clock = opts.clock ?? systemClock
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    this.maxAttempts = opts.maxAttempts ?? DEFAULT_MAX_ATTEMPTS
    this.maxAuthTtlMs = opts.maxAuthTtlMs
  }

  // ---- guards ------------------------------------------------------------------------------------------------------

  private assertMayGenerate(what: string): MuapiTransport {
    if (this.mode === 'free') throw new FreeModeGenerationError(what)
    if (!this.transport) throw new MuapiAdapterError('transport_missing', `No MuAPI transport is configured (${what}).`)
    return this.transport
  }

  private assertAuthorized(plan: GenerationPlan, auth: SpendAuthorization | null | undefined): void {
    if (plan.tenantId !== this.tenantId) throw new SpendAuthorizationError(['The plan belongs to a different tenant.'])
    if (plan.mode !== this.mode) throw new SpendAuthorizationError([`The plan was made for ${plan.mode} mode; this adapter runs ${this.mode}.`])
    const issues = validateSpendAuthorization(auth, plan, this.clock.now(), { maxTtlMs: this.maxAuthTtlMs })
    if (issues.length) throw new SpendAuthorizationError(issues)
  }

  // ---- planning (pure) ---------------------------------------------------------------------------------------------

  plan(input: Omit<PlanInput, 'tenantId' | 'mode'>): GenerationPlan {
    return planGeneration({ ...input, tenantId: this.tenantId, mode: this.mode })
  }

  // ---- ledger ------------------------------------------------------------------------------------------------------

  private async append(kind: LedgerKind, rec: JobRecord, note?: string): Promise<void> {
    const at = this.clock.now()
    const id = `${String(at).padStart(15, '0')}-${String(++this.ledgerSeq).padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`
    const entry: LedgerEntry = {
      id,
      tenantId: this.tenantId,
      at: iso(at),
      kind,
      jobId: rec.jobId,
      planHash: rec.planHash,
      attempt: rec.attempts,
      estimatedUsd: rec.estimatedUsd,
      requestId: rec.requestId,
      note,
    }
    await this.store.put(`${ledgerPrefix(this.tenantId)}${id}`, JSON.stringify(entry))
  }

  async usage(planHash?: string): Promise<UsageTotals> {
    return totalsOf(await listLedger(this.store, this.tenantId), planHash)
  }

  async ledger(): Promise<LedgerEntry[]> {
    return listLedger(this.store, this.tenantId)
  }

  // ---- records -----------------------------------------------------------------------------------------------------

  private async save(rec: JobRecord, event?: { type: string; detail?: string }): Promise<JobRecord> {
    const now = iso(this.clock.now())
    const next: JobRecord = { ...rec, updatedAt: now, events: event ? [...rec.events, { at: now, ...event } satisfies JobEvent].slice(-MAX_EVENTS) : rec.events }
    await this.store.put(jobKey(this.tenantId, rec.jobId), JSON.stringify(next))
    return next
  }

  async getJob(jobId: string): Promise<JobRecord | undefined> {
    return loadJob(this.store, this.tenantId, jobId)
  }

  async listJobs(): Promise<JobRecord[]> {
    const out: JobRecord[] = []
    for (const k of await this.store.list(jobPrefix(this.tenantId))) {
      const raw = await this.store.get(k)
      if (raw) out.push(JSON.parse(raw) as JobRecord)
    }
    return out
  }

  // ---- submit ------------------------------------------------------------------------------------------------------

  /** Send one planned job exactly once. Same fingerprint in this tenant => the saved record, no second call. */
  async submitJob(plan: GenerationPlan, jobId: string, auth: SpendAuthorization, opts: { signal?: AbortSignal } = {}): Promise<{ record: JobRecord; reused: boolean }> {
    const transport = this.assertMayGenerate('submitJob')
    this.assertAuthorized(plan, auth)
    const job = plan.jobs.find((j) => j.jobId === jobId)
    if (!job) throw new ValidationFailedError(['This job is not part of the authorized plan.'], 'job')

    const claim = await this.mutex.run(`submit:${this.tenantId}`, async () => {
      const existing = await loadJob(this.store, this.tenantId, job.jobId)
      if (existing) {
        await this.append('reuse', existing)
        return { existing, record: undefined }
      }
      const now = iso(this.clock.now())
      const fresh: JobRecord = {
        jobId: job.jobId,
        tenantId: this.tenantId,
        fingerprint: job.fingerprint,
        planHash: plan.planHash,
        model: job.model,
        operation: job.operation,
        endpoint: job.endpoint,
        payload: job.payload,
        status: 'queued',
        previousRequestIds: [],
        outputUrls: [],
        attempts: 0,
        maxAttempts: this.maxAttempts,
        estimatedUsd: job.estimate.status === 'listed' ? job.estimate.usd : null,
        pollErrors: 0,
        createdAt: now,
        updatedAt: now,
        events: [{ at: now, type: 'queued' }],
      }
      if (!(await this.store.putIfAbsent(jobKey(this.tenantId, job.jobId), JSON.stringify(fresh)))) {
        const raced = (await loadJob(this.store, this.tenantId, job.jobId))!
        await this.append('reuse', raced)
        return { existing: raced, record: undefined }
      }
      return { existing: undefined, record: await this.reserve(fresh, auth) }
    })
    if (claim.existing) return { record: claim.existing, reused: true }
    return { record: await this.dispatch(transport, claim.record!, opts.signal), reused: false }
  }

  /** Budget check + 'submitting' + ledger reserve, inside the tenant mutex so concurrent submits cannot overspend. */
  private async reserve(rec: JobRecord, auth: SpendAuthorization): Promise<JobRecord> {
    const totals = totalsOf(await listLedger(this.store, this.tenantId), rec.planHash)
    if (totals.jobsCounted + 1 > auth.maxJobs) {
      await this.dropIfFresh(rec)
      throw new BudgetExceededError(`The authorized maximum of ${auth.maxJobs} generation job(s) has been reached.`)
    }
    if (rec.estimatedUsd !== null && totals.estimatedSpendUsd + rec.estimatedUsd > auth.maxSpendUsd + 1e-9) {
      await this.dropIfFresh(rec)
      throw new BudgetExceededError(`Sending this job would exceed the authorized ${auth.maxSpendUsd.toFixed(2)} USD limit.`)
    }
    const next = await this.save({ ...rec, status: 'submitting', attempts: rec.attempts + 1 }, { type: 'reserved' })
    await this.append('reserve', next)
    return next
  }

  /** A budget-blocked first attempt leaves no record (so it can be submitted later under a bigger authorization). */
  private async dropIfFresh(rec: JobRecord): Promise<void> {
    if (rec.attempts === 0) await this.store.delete(jobKey(this.tenantId, rec.jobId))
  }

  private async dispatch(transport: MuapiTransport, rec: JobRecord, signal?: AbortSignal): Promise<JobRecord> {
    let resp: unknown
    try {
      resp = await transport.submit(rec.endpoint, rec.payload, { signal, purpose: rec.operation })
    } catch (err) {
      if (classifySubmitFailure(err) === 'rejected') {
        const failed = await this.save({ ...rec, status: 'failed', failure: 'rejected', error: sanitize(err) }, { type: 'rejected', detail: sanitize(err) })
        await this.append('release', failed, 'MuAPI rejected the request; nothing was started')
        return failed
      }
      return this.save({ ...rec, status: 'uncertain', error: sanitize(err) }, { type: 'uncertain', detail: 'submit outcome unknown' })
    }
    const requestId = extractRequestId(resp)
    const urls = extractOutputUrls(resp)
    if (requestId) {
      const early = remoteState(resp).state === 'completed' && urls.length ? urls : undefined
      const accepted = await this.save({ ...rec, status: 'submitted', requestId, error: undefined }, { type: 'accepted', detail: requestId })
      return early ? this.finishSuccess(accepted, early) : accepted
    }
    if (urls.length && remoteState(resp).state !== 'failed') return this.finishSuccess(rec, urls)
    return this.save({ ...rec, status: 'uncertain', error: 'MuAPI replied without a request id or output.' }, { type: 'uncertain', detail: 'no request id' })
  }

  private async finishSuccess(rec: JobRecord, urls: string[]): Promise<JobRecord> {
    const bad = findStaticOutput(urls)
    if (bad) {
      const failed = await this.save({ ...rec, status: 'failed', failure: 'integrity', error: 'MuAPI returned a placeholder/demo result instead of a real generation.' }, { type: 'integrity_failed' })
      await this.append('fail', failed, 'output integrity')
      return failed
    }
    const done = await this.save({ ...rec, status: 'succeeded', outputUrls: urls, error: undefined }, { type: 'succeeded' })
    await this.append('complete', done)
    return done
  }

  // ---- poll / wait -------------------------------------------------------------------------------------------------

  async pollJob(jobId: string, opts: { signal?: AbortSignal } = {}): Promise<JobRecord> {
    const transport = this.assertMayGenerate('pollJob')
    const rec = await loadJob(this.store, this.tenantId, jobId)
    if (!rec) throw new JobStateError('job_not_found', 'No such job in this tenant.')
    if (!rec.requestId || (rec.status !== 'submitted' && rec.status !== 'uncertain')) return rec
    let raw: unknown
    try {
      raw = await transport.getResult(rec.requestId, { signal: opts.signal })
    } catch (err) {
      if (err instanceof MuapiHttpError) {
        const detail = (err.body as { detail?: { status?: string; error?: string } } | undefined)?.detail
        if (detail && typeof detail === 'object' && String(detail.status).toLowerCase() === 'failed') {
          const failed = await this.save({ ...rec, status: 'failed', failure: 'remote', error: sanitize(detail.error ?? 'The generation failed.') }, { type: 'remote_failed' })
          await this.append('fail', failed, 'remote failure')
          return failed
        }
        if (err.status === 404) return this.save({ ...rec, status: 'uncertain', failure: 'not_found', error: 'MuAPI no longer knows this request (it may have expired).' }, { type: 'not_found' })
        if (err.status >= 500 || err.status === 429) return this.save({ ...rec, pollErrors: rec.pollErrors + 1 }, { type: 'poll_error', detail: String(err.status) })
        throw err
      }
      // network / timeout while polling: the job itself is unaffected
      return this.save({ ...rec, pollErrors: rec.pollErrors + 1 }, { type: 'poll_error', detail: sanitize(err) })
    }
    const st = remoteState(raw)
    if (st.state === 'failed') {
      const failed = await this.save({ ...rec, status: 'failed', failure: 'remote', error: sanitize(st.error) }, { type: 'remote_failed' })
      await this.append('fail', failed, 'remote failure')
      return failed
    }
    if (st.state === 'completed') {
      const urls = extractOutputUrls(raw)
      if (!urls.length) {
        const failed = await this.save({ ...rec, status: 'failed', failure: 'empty_output', error: 'MuAPI reported completion without any output.' }, { type: 'empty_output' })
        await this.append('fail', failed, 'empty output')
        return failed
      }
      return this.finishSuccess({ ...rec, status: 'submitted' }, urls)
    }
    return this.save({ ...rec, status: rec.status === 'uncertain' ? 'submitted' : rec.status, pollErrors: 0 })
  }

  async waitForJob(jobId: string, opts: WaitOptions = {}): Promise<JobRecord> {
    const interval = opts.intervalMs ?? 2000
    const max = opts.maxPolls ?? 120
    for (let i = 0; i < max; i++) {
      if (opts.signal?.aborted) break
      const rec = await this.pollJob(jobId, { signal: opts.signal })
      if (TERMINAL.has(rec.status) && !(rec.status === 'uncertain' && rec.requestId && rec.failure !== 'not_found')) return rec
      await this.sleep(interval)
    }
    const last = await this.getJob(jobId)
    if (last && TERMINAL.has(last.status)) return last
    throw new JobStateError('poll_timeout', 'The generation is still running. It was not cancelled: check it again later.')
  }

  // ---- cancel ------------------------------------------------------------------------------------------------------

  async cancelJob(jobId: string): Promise<{ record: JobRecord; remoteCancelled: boolean; remoteMayStillRun: boolean }> {
    const transport = this.assertMayGenerate('cancelJob')
    return this.mutex.run(`job:${this.tenantId}:${jobId}`, async () => {
      const rec = await loadJob(this.store, this.tenantId, jobId)
      if (!rec) throw new JobStateError('job_not_found', 'No such job in this tenant.')
      if (rec.status === 'succeeded' || rec.status === 'failed' || rec.status === 'cancelled') {
        throw new JobStateError('job_not_cancellable', `A ${rec.status} job cannot be cancelled.`)
      }
      if (rec.status === 'queued') {
        const c = await this.save({ ...rec, status: 'cancelled', failure: 'cancelled' }, { type: 'cancelled', detail: 'before sending' })
        return { record: c, remoteCancelled: false, remoteMayStillRun: false }
      }
      if (transport.supportsRemoteCancel && transport.cancel && rec.requestId) {
        await transport.cancel(rec.requestId)
        const c = await this.save({ ...rec, status: 'cancelled', failure: 'cancelled', remoteMayStillRun: false }, { type: 'cancelled', detail: 'remote' })
        await this.append('cancel', c)
        return { record: c, remoteCancelled: true, remoteMayStillRun: false }
      }
      // No MuAPI cancel route exists in the existing clients: stop tracking locally, keep the spend counted, and say so.
      const c = await this.save(
        { ...rec, status: 'cancelled', failure: 'cancelled', remoteMayStillRun: true },
        { type: 'cancelled', detail: 'local only: MuAPI offers no cancel; the job may still run and be billed' },
      )
      await this.append('cancel', c, 'local cancel only')
      return { record: c, remoteCancelled: false, remoteMayStillRun: true }
    })
  }

  // ---- retry -------------------------------------------------------------------------------------------------------

  /** A new, capped attempt for a failed job (or an uncertain one when the caller accepts a possible duplicate charge). */
  async retryJob(plan: GenerationPlan, jobId: string, auth: SpendAuthorization, opts: { acknowledgeUncertain?: boolean; signal?: AbortSignal } = {}): Promise<JobRecord> {
    const transport = this.assertMayGenerate('retryJob')
    this.assertAuthorized(plan, auth)
    if (!plan.jobs.some((j) => j.jobId === jobId)) throw new ValidationFailedError(['This job is not part of the authorized plan.'], 'job')
    const claimed = await this.mutex.run(`submit:${this.tenantId}`, async () => {
      const rec = await loadJob(this.store, this.tenantId, jobId)
      if (!rec) throw new JobStateError('job_not_found', 'No such job in this tenant.')
      if (rec.status === 'uncertain') {
        if (!opts.acknowledgeUncertain) {
          throw new JobStateError('retry_uncertain_blocked', 'The outcome of this job is unknown: it may already exist and be billed. Check it first, or retry with acknowledgeUncertain to accept a possible duplicate charge.')
        }
      } else if (rec.status !== 'failed' || rec.failure === 'cancelled') {
        throw new JobStateError('job_not_retryable', `A ${rec.status} job is not retried.`)
      }
      if (rec.attempts >= rec.maxAttempts) throw new JobStateError('retry_cap_reached', `This job already used its ${rec.maxAttempts} attempts.`)
      const reset: JobRecord = {
        ...rec,
        planHash: plan.planHash,
        previousRequestIds: rec.requestId ? [...rec.previousRequestIds, rec.requestId] : rec.previousRequestIds,
        requestId: undefined,
        status: 'queued',
        failure: undefined,
        error: undefined,
        pollErrors: 0,
      }
      return this.reserve(reset, auth)
    })
    return this.dispatch(transport, claimed, opts.signal)
  }

  // ---- whole plan --------------------------------------------------------------------------------------------------

  /**
   * Run every job of an authorized plan (jobs already recorded are reused, never re-sent) and map outputs back to rows.
   * Hybrid: one job, all rows share its output. Per-job failures are reported in `errors`; guard failures throw.
   */
  async execute(plan: GenerationPlan, auth: SpendAuthorization, opts: { wait?: boolean; waitOptions?: WaitOptions; signal?: AbortSignal } = {}): Promise<ExecutionResult> {
    this.assertMayGenerate('execute')
    this.assertAuthorized(plan, auth)
    const errors: ExecutionResult['errors'] = []
    const reusedJobIds: string[] = []
    const jobs: JobRecord[] = []
    for (const job of plan.jobs) {
      try {
        const { record, reused } = await this.submitJob(plan, job.jobId, auth, { signal: opts.signal })
        if (reused) reusedJobIds.push(job.jobId)
        jobs.push(opts.wait ? await this.waitForJob(record.jobId, { ...opts.waitOptions, signal: opts.signal }) : record)
      } catch (err) {
        if (err instanceof MuapiAdapterError) errors.push({ jobId: job.jobId, code: err.code, message: err.message })
        else throw err
        const rec = await this.getJob(job.jobId)
        if (rec) jobs.push(rec)
      }
    }
    return { planHash: plan.planHash, jobs, rows: rowsOf(plan, jobs), errors, reusedJobIds, usage: await this.usage(plan.planHash) }
  }

  /** Crash recovery: a job left `submitting` for longer than `olderThanMs` may or may not have reached MuAPI, so it becomes `uncertain`. */
  async recover(olderThanMs = 5 * 60_000): Promise<JobRecord[]> {
    const out: JobRecord[] = []
    for (const rec of await this.listJobs()) {
      if (rec.status === 'submitting' && this.clock.now() - Date.parse(rec.updatedAt) >= olderThanMs) {
        out.push(await this.save({ ...rec, status: 'uncertain', error: 'Interrupted while sending; the outcome is unknown.' }, { type: 'recovered_uncertain' }))
      }
    }
    return out
  }
}

export function rowsOf(plan: GenerationPlan, jobs: JobRecord[]): RowResult[] {
  const byId = new Map(jobs.map((j) => [j.jobId, j]))
  return plan.rowAssignments.map(({ rowKey, jobId }) => {
    const j = byId.get(jobId)
    return { rowKey, jobId, status: j?.status ?? 'queued', outputUrls: j?.outputUrls ?? [] }
  })
}

export type { PlannedJob }
