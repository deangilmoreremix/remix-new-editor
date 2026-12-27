/**
 * Release-on-read sweep for the budget an AI agent's paid job reserved (Slice I). No timer, no scheduled function, no always-on process: the
 * host runs `sweep(userId)` whenever the customer opens SmartSocial (list_agent_spend / list_agent_jobs), approves an agent request, or asks for
 * a paid bridge token. A service that sleeps when idle needs nothing else, because nothing can run while the customer is away and nothing is
 * lost: an unused reservation only ever counted against that customer's own caps, and the caps are per UTC day and month anyway.
 *
 * What is swept (only reservations tagged source `agent`, made by `approve_agent_spend`; bulk-dialog and bridge reservations are never touched):
 *   - a QUEUED job whose authorization has expired: it can never be claimed (the claim refuses an expired authorization), so nothing was sent.
 *     It is moved queued -> failed `authorization_expired` by compare-and-swap, and only the caller that wins that swap releases. A claim racing
 *     the sweep either wins the swap first (the job is running, the sweep keeps the reservation) or loses it (the claim is refused).
 *   - an approval nobody turned into a job (the agent never asked again, or the process stopped between the single-use mark and the queue):
 *     released once its authorization has expired, because nothing can start with it any more. The expiry comes from the request row that still
 *     holds the authorization; when that row is gone (replaced by a later proposal) it is the latest an authorization can live,
 *     created + the maximum authorization lifetime.
 *   - a job that was refused or abandoned BEFORE anything reached the provider (`authorization_expired`, `plan_mismatch`,
 *     `authorization_not_redeemable`, `not_started`, `marked_not_started`) whose release did not complete (a crash between the two writes).
 * What is NEVER swept: a RUNNING job (claimed, not reported). It may have been billed, so the budget stays reserved until the customer says
 * what happened (the `resolve_agent_job` action and the approval panel), exactly like a job reported `failed`.
 *
 * Idempotent and safe to run concurrently from any number of instances: every release goes through the ledger's `releaseEntry`
 * (`WHERE released_at IS NULL`), so each reservation is given back at most once; every state change is a conditional update. A store error
 * never makes the sweep wrong, it only means nothing more is released this time (the safe direction), and `sweep` never throws.
 */
import type { SpendLedger } from './spendLedger'
import type { AgentJobStore, AgentSpendRequestStore } from './agentSpend'
import { docHashOf } from './store'

/** Reservations made by `approve_agent_spend` carry this source in the ledger (the table's CHECK already allows it). */
export const AGENT_LEDGER_SOURCE = 'agent'
/** The ledger reference every spend authorization uses (service.ts): one reservation per signed authorization. */
export const spendLedgerRef = (authHash: string) => `spend:${authHash}`.slice(0, 120)
const REF_PREFIX = 'spend:'

/** Job error codes that mean "nothing reached the provider": the reservation is safe to give back. */
export const PRE_RUN_ERRORS: ReadonlySet<string> = new Set(['authorization_expired', 'plan_mismatch', 'authorization_not_redeemable', 'not_started', 'marked_not_started'])

export interface SweepResult {
  /** Reservations given back by THIS call. */
  released: number
  /** Queued jobs this call expired (a subset of what was released). */
  expiredJobs: number
  /** Reservations looked at and kept (still usable, running, or already used). */
  kept: number
  /** True when the sweep was skipped because it ran a moment ago for this customer. */
  skipped?: boolean
  /** True when a store error stopped the sweep early (nothing wrong was released). */
  error?: boolean
}

export interface AgentReservationSweeperDeps {
  ledger: SpendLedger
  requests: Pick<AgentSpendRequestStore, 'listWithAuthorization'>
  jobs: Pick<AgentJobStore, 'getByAuthHash' | 'finish'>
  /** Longest an authorization can live (ApprovalLimits.spendMaxTtlMs). Bounds the expiry of an approval whose request row is gone. */
  maxAuthorizationTtlMs: number
  now?: () => number
  /** Least time between two sweeps for one customer in this process unless forced. The panel polls every few seconds. */
  minIntervalMs?: number
  audit?: (e: { action: 'sweep_agent_reservations'; userId: string; released: number; expiredJobs: number }) => void
}

const SWEEP_BATCH = 50
const REQUEST_BATCH = 100

export function createAgentReservationSweeper(deps: AgentReservationSweeperDeps) {
  const now = deps.now ?? Date.now
  const minInterval = deps.minIntervalMs ?? 30_000
  const lastRun = new Map<string, number>()

  async function sweep(userId: string, opts: { force?: boolean } = {}): Promise<SweepResult> {
    const result: SweepResult = { released: 0, expiredJobs: 0, kept: 0 }
    const start = now()
    const last = lastRun.get(userId)
    if (!opts.force && last !== undefined && start - last >= 0 && start - last < minInterval) return { ...result, skipped: true }
    lastRun.set(userId, start)
    if (lastRun.size > 2000) for (const k of lastRun.keys()) { lastRun.delete(k); if (lastRun.size <= 1000) break }
    try {
      const entries = await deps.ledger.openEntries(userId, AGENT_LEDGER_SOURCE, SWEEP_BATCH)
      if (entries.length === 0) return result
      let expiries: Map<string, number> | null = null
      const expiryOf = async (authHash: string): Promise<number | null> => {
        if (!expiries) {
          expiries = new Map()
          for (const r of await deps.requests.listWithAuthorization(userId, REQUEST_BATCH)) {
            if (!r.authorization) continue
            const ms = Date.parse(String(r.authorization.expiresAt))
            if (Number.isFinite(ms)) expiries.set(docHashOf('spend', r.authorization), ms)
          }
        }
        return expiries.get(authHash) ?? null
      }
      for (const e of entries) {
        if (!e.ref.startsWith(REF_PREFIX)) { result.kept++; continue }
        const authHash = e.ref.slice(REF_PREFIX.length)
        const t = now()
        const job = await deps.jobs.getByAuthHash(userId, authHash)
        let release = false
        if (job) {
          if (job.status === 'queued') {
            const exp = Date.parse(String(job.authorization?.expiresAt))
            // A missing or unreadable expiry is never treated as expired.
            if (Number.isFinite(exp) && exp <= t) {
              // Compare and swap: the claim can no longer win once the authorization is past its expiry, and if it already did the job is running.
              if (await deps.jobs.finish(userId, job.jobId, 'queued', 'failed', { error: 'authorization_expired' }, new Date(t).toISOString())) { release = true; result.expiredJobs++ }
            }
          } else if (job.status === 'failed' && job.error && PRE_RUN_ERRORS.has(job.error)) {
            release = true
          }
        } else {
          const known = await expiryOf(authHash)
          const exp = known ?? (Date.parse(e.createdAt) + deps.maxAuthorizationTtlMs)
          if (Number.isFinite(exp) && exp <= t) release = true
        }
        if (release && (await deps.ledger.release(userId, e.ref))) result.released++
        else if (!release) result.kept++
      }
    } catch {
      result.error = true
    }
    if (result.released > 0) deps.audit?.({ action: 'sweep_agent_reservations', userId, released: result.released, expiredJobs: result.expiredJobs })
    return result
  }

  return { sweep }
}
export type AgentReservationSweeper = ReturnType<typeof createAgentReservationSweeper>
