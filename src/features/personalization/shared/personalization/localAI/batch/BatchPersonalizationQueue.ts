/**
 * Batch personalization queue: many prospect records, one job each, run in the user's browser.
 *
 * - Memory-limited: `concurrency` jobs at a time (default 1, because the local models are heavy).
 * - Pause / resume (running jobs finish, no new ones start), cancel (aborts running jobs), retry (automatic up to `maxRetries`, or by hand).
 * - Duplicate records (same email, or same business + website) are skipped and reported, not processed twice.
 * - Checkpoints: the job list is saved after every change. After a reload `restore()` brings back finished jobs and turns jobs that were
 *   mid-run into queued ones. Nothing continues after the browser is closed: the person reopens the page and presses Resume.
 * Pure logic with injected storage, so it is unit-tested without a browser. The job result must be small and JSON-safe (use a key for big media).
 */
import type { VariableProfile } from '../../registry/variableRegistry'

export interface BatchRecord { id: string; profile: VariableProfile; label?: string; /** Overrides how duplicates are detected (see recordFingerprint). */ fingerprint?: string }

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'duplicate'

export interface BatchJob<R = unknown> {
  id: string
  recordId: string
  label: string
  status: JobStatus
  attempts: number
  error?: string
  result?: R
  /** For `duplicate`: the record this one repeats. */
  duplicateOf?: string
  progress?: string
}

export type QueueState = 'idle' | 'running' | 'paused' | 'cancelled' | 'finished'

export interface QueueSnapshot<R = unknown> { version: 1; state: QueueState; jobs: Array<BatchJob<R>> }

export interface QueueStore<R = unknown> {
  load(): Promise<QueueSnapshot<R> | null>
  save(s: QueueSnapshot<R>): Promise<void>
  clear(): Promise<void>
}

export interface JobContext { signal: AbortSignal; attempt: number; onProgress: (message: string) => void }
export type Processor<R> = (record: BatchRecord, ctx: JobContext) => Promise<R>

export interface QueueOptions<R> {
  processor: Processor<R>
  store?: QueueStore<R>
  concurrency?: number
  maxRetries?: number
  /** Records of a restored queue (needed to re-run jobs that were not finished). */
  resolveRecord?: (recordId: string) => BatchRecord | undefined
}

export function memoryQueueStore<R = unknown>(): QueueStore<R> & { last: QueueSnapshot<R> | null } {
  const s = { last: null as QueueSnapshot<R> | null, async load() { return s.last }, async save(x: QueueSnapshot<R>) { s.last = JSON.parse(JSON.stringify(x)) }, async clear() { s.last = null } }
  return s
}

/** IndexedDB-backed store (idb-keyval); falls back to memory when IndexedDB is unavailable. */
export function idbQueueStore<R = unknown>(name: string): QueueStore<R> {
  const mem = memoryQueueStore<R>()
  const key = `personalization-batch:${name}`
  const usable = typeof indexedDB !== 'undefined'
  return {
    async load() { if (!usable) return mem.load(); try { return (await (await import('idb-keyval')).get<QueueSnapshot<R>>(key)) ?? null } catch { return mem.load() } },
    async save(s) { if (!usable) return mem.save(s); try { await (await import('idb-keyval')).set(key, s) } catch { await mem.save(s) } },
    async clear() { await mem.clear(); if (!usable) return; try { await (await import('idb-keyval')).del(key) } catch { /* ignore */ } },
  }
}

const host = (u: string) => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).host.replace(/^www\./, '').toLowerCase() } catch { return u.trim().toLowerCase() } }
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/** Same person or business: the same email, else the same business name + website host, else the same id. */
export function recordFingerprint(r: BatchRecord): string {
  if (r.fingerprint) return r.fingerprint
  const v = (r.profile?.variables ?? {}) as Record<string, unknown>
  const email = norm(v.email)
  if (email) return `email:${email}`
  const biz = norm(v.businessName ?? v.company ?? v.companyName)
  const site = v.website ? host(String(v.website)) : ''
  if (biz && site) return `biz:${biz}|${site}`
  if (biz) return `biz:${biz}`
  return `id:${r.id}`
}

export class BatchPersonalizationQueue<R = unknown> {
  private jobs: Array<BatchJob<R>> = []
  private records = new Map<string, BatchRecord>()
  private state: QueueState = 'idle'
  private running = new Map<string, AbortController>()
  private listeners = new Set<() => void>()
  private saving: Promise<void> = Promise.resolve()
  private readonly concurrency: number
  private readonly maxRetries: number

  constructor(private opts: QueueOptions<R>) {
    this.concurrency = Math.max(1, opts.concurrency ?? 1)
    this.maxRetries = Math.max(0, opts.maxRetries ?? 1)
  }

  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  getState(): QueueState { return this.state }
  getJobs(): ReadonlyArray<BatchJob<R>> { return this.jobs }
  counts() {
    const c = { queued: 0, running: 0, done: 0, failed: 0, cancelled: 0, duplicate: 0, total: this.jobs.length }
    for (const j of this.jobs) c[j.status]++
    return c
  }

  private emit() {
    for (const l of [...this.listeners]) l()
    const snap: QueueSnapshot<R> = { version: 1, state: this.state, jobs: this.jobs.map((j) => ({ ...j })) }
    this.saving = this.saving.then(() => this.opts.store?.save(snap)).catch(() => undefined)
  }
  /** Resolves when the latest checkpoint has been written. */
  flush(): Promise<void> { return this.saving }

  /** Add records. Returns how many were queued and which were skipped as duplicates (of an earlier record or of each other). */
  add(records: BatchRecord[]): { queued: number; duplicates: Array<{ id: string; of: string }> } {
    const seen = new Map<string, string>()
    for (const j of this.jobs) if (j.status !== 'duplicate') { const r = this.records.get(j.recordId); if (r) seen.set(recordFingerprint(r), j.recordId) }
    const duplicates: Array<{ id: string; of: string }> = []
    let queued = 0
    for (const r of records) {
      if (this.records.has(r.id)) continue // the very same record added twice
      this.records.set(r.id, r)
      const fp = recordFingerprint(r)
      const first = seen.get(fp)
      const label = r.label ?? String((r.profile?.variables as Record<string, unknown> | undefined)?.businessName ?? r.id)
      if (first) {
        duplicates.push({ id: r.id, of: first })
        this.jobs.push({ id: `job-${this.jobs.length + 1}`, recordId: r.id, label, status: 'duplicate', attempts: 0, duplicateOf: first })
      } else {
        seen.set(fp, r.id); queued++
        this.jobs.push({ id: `job-${this.jobs.length + 1}`, recordId: r.id, label, status: 'queued', attempts: 0 })
      }
    }
    this.emit()
    return { queued, duplicates }
  }

  /** Start, or resume after pause / restore. */
  start(): void {
    if (this.state === 'cancelled') return
    this.state = 'running'
    this.emit()
    this.pump()
  }
  resume(): void { if (this.state === 'paused' || this.state === 'idle') this.start() }
  /** Running jobs finish; no new job starts until resume(). */
  pause(): void { if (this.state === 'running') { this.state = 'paused'; this.emit() } }

  /** Abort running jobs and mark everything unfinished as cancelled. */
  cancel(): void {
    this.state = 'cancelled'
    for (const c of this.running.values()) c.abort()
    for (const j of this.jobs) if (j.status === 'queued') j.status = 'cancelled'
    this.emit()
  }

  /** Put failed (and cancelled) jobs back in the queue with a fresh retry budget. */
  retryFailed(): number {
    let n = 0
    for (const j of this.jobs) if (j.status === 'failed' || j.status === 'cancelled') { j.status = 'queued'; j.attempts = 0; j.error = undefined; n++ }
    if (n && (this.state === 'cancelled' || this.state === 'finished')) this.state = 'paused'
    this.emit()
    return n
  }

  /** Reload a saved queue. Finished jobs are kept; jobs that were running become queued. The queue comes back paused. */
  async restore(): Promise<boolean> {
    const snap = await this.opts.store?.load()
    if (!snap || snap.version !== 1) return false
    this.jobs = snap.jobs.map((j) => (j.status === 'running' ? { ...j, status: 'queued' as const, progress: undefined } : { ...j }))
    for (const j of this.jobs) { const r = this.opts.resolveRecord?.(j.recordId); if (r) this.records.set(j.recordId, r) }
    this.state = this.jobs.some((j) => j.status === 'queued') ? 'paused' : 'finished'
    this.emit()
    return true
  }

  private pump(): void {
    if (this.state !== 'running') return
    while (this.running.size < this.concurrency) {
      const job = this.jobs.find((j) => j.status === 'queued')
      if (!job) break
      void this.run(job)
    }
    if (this.running.size === 0 && !this.jobs.some((j) => j.status === 'queued') && this.state === 'running') { this.state = 'finished'; this.emit() }
  }

  private async run(job: BatchJob<R>): Promise<void> {
    const record = this.records.get(job.recordId)
    if (!record) { job.status = 'failed'; job.error = 'The record is no longer available.'; this.emit(); this.pump(); return }
    const ctl = new AbortController()
    this.running.set(job.id, ctl)
    job.status = 'running'; job.attempts++; job.error = undefined; job.progress = undefined
    this.emit()
    try {
      const result = await this.opts.processor(record, { signal: ctl.signal, attempt: job.attempts, onProgress: (m) => { job.progress = m; this.emit() } })
      if (ctl.signal.aborted) { job.status = 'cancelled' } else { job.status = 'done'; job.result = result }
    } catch (e) {
      if (ctl.signal.aborted) job.status = 'cancelled'
      else {
        job.error = e instanceof Error ? e.message : String(e)
        job.status = job.attempts <= this.maxRetries ? 'queued' : 'failed' // automatic retry while budget remains
      }
    } finally {
      job.progress = undefined
      this.running.delete(job.id)
      this.emit()
      this.pump()
    }
  }
}
