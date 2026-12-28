/** Durable job records and the usage ledger (types, keys, store codec, totals). */
import type { GenerationOperation } from './catalogTypes'
import type { KeyValueStore } from './store'

export type JobStatus =
  | 'queued' // recorded, nothing sent yet, not counted against the budget
  | 'submitting' // reserved against the budget, request in flight
  | 'submitted' // MuAPI accepted it (requestId held); polling decides the rest
  | 'succeeded'
  | 'failed' // see `failure`
  | 'cancelled'
  | 'uncertain' // the submit outcome is unknown: it may exist and be billed. Never re-sent without an explicit acknowledgement.

export type JobFailure = 'rejected' | 'remote' | 'integrity' | 'empty_output' | 'cancelled' | 'not_found'

export interface JobEvent {
  at: string
  type: string
  detail?: string
}

export interface JobRecord {
  jobId: string
  tenantId: string
  fingerprint: string
  planHash: string
  model: string
  operation: GenerationOperation
  endpoint: string
  payload: Record<string, unknown>
  status: JobStatus
  failure?: JobFailure
  error?: string
  requestId?: string
  previousRequestIds: string[]
  outputUrls: string[]
  attempts: number
  maxAttempts: number
  /** null = no price exists in the repo for this model. */
  estimatedUsd: number | null
  /** True after a local-only cancel: MuAPI may still run (and bill) the job. */
  remoteMayStillRun?: boolean
  pollErrors: number
  createdAt: string
  updatedAt: string
  events: JobEvent[]
}

export type LedgerKind = 'reserve' | 'release' | 'complete' | 'fail' | 'reuse' | 'cancel'

export interface LedgerEntry {
  id: string
  tenantId: string
  at: string
  kind: LedgerKind
  jobId: string
  planHash: string
  attempt: number
  /** Estimated from repo prices only; null when unknown. Never an invoice. */
  estimatedUsd: number | null
  requestId?: string
  note?: string
}

export interface UsageTotals {
  /** Reservations not released (jobs that count against maxJobs). */
  jobsCounted: number
  /** Sum of known estimates of counted jobs. */
  estimatedSpendUsd: number
  unpricedJobs: number
  completed: number
  failed: number
  reused: number
}

export const jobKey = (tenantId: string, jobId: string) => `t/${tenantId}/job/${jobId}`
export const jobPrefix = (tenantId: string) => `t/${tenantId}/job/`
export const ledgerPrefix = (tenantId: string) => `t/${tenantId}/ledger/`

export async function loadJob(store: KeyValueStore, tenantId: string, jobId: string): Promise<JobRecord | undefined> {
  const raw = await store.get(jobKey(tenantId, jobId))
  return raw ? (JSON.parse(raw) as JobRecord) : undefined
}

export async function listLedger(store: KeyValueStore, tenantId: string): Promise<LedgerEntry[]> {
  const keys = await store.list(ledgerPrefix(tenantId))
  const out: LedgerEntry[] = []
  for (const k of keys) {
    const raw = await store.get(k)
    if (raw) out.push(JSON.parse(raw) as LedgerEntry)
  }
  return out
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6

export function totalsOf(entries: LedgerEntry[], planHash?: string): UsageTotals {
  const rows = planHash ? entries.filter((e) => e.planHash === planHash) : entries
  const t: UsageTotals = { jobsCounted: 0, estimatedSpendUsd: 0, unpricedJobs: 0, completed: 0, failed: 0, reused: 0 }
  for (const e of rows) {
    if (e.kind === 'reserve' || e.kind === 'release') {
      const sign = e.kind === 'reserve' ? 1 : -1
      t.jobsCounted += sign
      if (e.estimatedUsd === null) t.unpricedJobs += sign
      else t.estimatedSpendUsd += sign * e.estimatedUsd
    } else if (e.kind === 'complete') t.completed++
    else if (e.kind === 'fail') t.failed++
    else if (e.kind === 'reuse') t.reused++
  }
  t.estimatedSpendUsd = round6(t.estimatedSpendUsd)
  return t
}
