/**
 * Builds the approval service from the server environment, failing closed: any missing or malformed key / database setting
 * throws ApprovalConfigError, and the host endpoint answers 503 `not_configured` without signing or storing anything.
 * See signing.ts and postgrestStore.ts for the variable names. Optional tuning (all numbers):
 *   POSTMILL_APPROVAL_MAX_SPEND_USD   highest maxSpendUsd one approval may authorize (default 100)
 *   POSTMILL_APPROVAL_MAX_JOBS        most jobs one plan may have (default 200)
 *   POSTMILL_SPEND_DAILY_CAP_USD      per-customer cap on USD authorized in one UTC day (spendLedger.ts); at least one of the two
 *   POSTMILL_SPEND_MONTHLY_CAP_USD    enables the per-account ledger (table postmill.spend_ledger_*, migration 0005)
 *   POSTMILL_AGENT_PAID_GENERATION=1  turns on agent spend approvals and browser-run agent jobs. Needs a ledger cap; without one it stays off.
 *   POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL   highest authorization for ONE agent request (default 5, the tool's own default cap)
 */
import { createApprovalService, DEFAULT_APPROVAL_LIMITS, type ApprovalAuditEvent, type ApprovalLimits } from './service'
import { createPostgrestApprovalRows, postgrestConfigFromEnv } from './postgrestStore'
import { loadApprovalSigner } from './signing'
import { createApprovalStore } from './store'
import { ApprovalConfigError, type ApprovalRowStore } from './types'
import { createPostgrestLedgerStore, createSpendLedger, ledgerCapsFromEnv, type SpendLedger, type SpendLedgerStore } from './spendLedger'
import { createPostgrestAgentStores, type AgentJobStore, type AgentSpendRequestStore } from './agentSpend'
import { createAgentReservationSweeper, type AgentReservationSweeper } from './agentReservations'

type Env = Record<string, string | undefined>

const num = (v: string | undefined, def: number): number => {
  const n = Number(v)
  return v !== undefined && v !== '' && Number.isFinite(n) && n > 0 ? n : def
}

export function limitsFromEnv(env: Env): ApprovalLimits {
  return { ...DEFAULT_APPROVAL_LIMITS, maxSpendUsd: num(env.POSTMILL_APPROVAL_MAX_SPEND_USD, DEFAULT_APPROVAL_LIMITS.maxSpendUsd), maxJobs: num(env.POSTMILL_APPROVAL_MAX_JOBS, DEFAULT_APPROVAL_LIMITS.maxJobs) }
}

export interface CreateFromEnvOptions {
  /** Test seam / alternative persistence. Production leaves this out and gets the Supabase PostgREST store. */
  rows?: ApprovalRowStore
  fetchImpl?: Parameters<typeof createPostgrestApprovalRows>[0]['fetchImpl']
  now?: () => number
  audit?: (e: ApprovalAuditEvent) => void
  /** Test seams. Production leaves them out and gets the Supabase PostgREST stores over the `postmill` schema. */
  ledgerStore?: SpendLedgerStore
  agentStores?: { requests: AgentSpendRequestStore; jobs: AgentJobStore }
}

export function createApprovalServiceFromEnv(env: Env = process.env, opts: CreateFromEnvOptions = {}) {
  const signer = loadApprovalSigner(env)
  const rows = opts.rows ?? createPostgrestApprovalRows({ ...postgrestConfigFromEnv(env), fetchImpl: opts.fetchImpl })
  const store = createApprovalStore(rows, { now: opts.now })
  // Optional parts. They never make the publish / spend approvals unavailable: a part that is not configured is simply absent.
  const caps = ledgerCapsFromEnv(env)
  let ledger: SpendLedger | undefined
  let pg: ReturnType<typeof postgrestConfigFromEnv> | undefined
  if (caps) {
    pg = opts.ledgerStore ? undefined : postgrestConfigFromEnv(env)
    ledger = createSpendLedger({ store: opts.ledgerStore ?? createPostgrestLedgerStore({ ...pg!, fetchImpl: opts.fetchImpl }), caps, now: opts.now })
  }
  const agentOn = String(env.POSTMILL_AGENT_PAID_GENERATION ?? '').trim() === '1' && !!ledger
  const perCall = num(env.POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL, 5)
  const agent = agentOn
    ? { ...(opts.agentStores ?? createPostgrestAgentStores({ ...(pg ?? postgrestConfigFromEnv(env)), fetchImpl: opts.fetchImpl })), maxSpendUsdPerCall: perCall }
    : undefined
  const service = createApprovalService({ signer, store, now: opts.now, limits: limitsFromEnv(env), audit: opts.audit, ledger, agent })
  return { service, store, signer, ledger }
}

export { ApprovalConfigError }

/**
 * The agent reservation sweep for a route that has its own ledger (the paid bridge-token mint): null unless agent paid generation is on and a
 * ledger exists, so a deployment without it behaves exactly as before. Same stores and rules as the approval service's own sweep.
 */
export function createAgentSweeperFromEnv(env: Env, ledger: SpendLedger | null | undefined, opts: Pick<CreateFromEnvOptions, 'fetchImpl' | 'now' | 'agentStores'> = {}): AgentReservationSweeper | null {
  if (!ledger || String(env.POSTMILL_AGENT_PAID_GENERATION ?? '').trim() !== '1') return null
  const stores = opts.agentStores ?? createPostgrestAgentStores({ ...postgrestConfigFromEnv(env), fetchImpl: opts.fetchImpl })
  return createAgentReservationSweeper({ ledger, requests: stores.requests, jobs: stores.jobs, maxAuthorizationTtlMs: limitsFromEnv(env).spendMaxTtlMs, now: opts.now })
}
