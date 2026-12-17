/**
 * Builds the approval service from the server environment, failing closed: any missing or malformed key / database setting
 * throws ApprovalConfigError, and the host endpoint answers 503 `not_configured` without signing or storing anything.
 * See signing.ts and postgrestStore.ts for the variable names. Optional tuning (all numbers):
 *   POSTMILL_APPROVAL_MAX_SPEND_USD   highest maxSpendUsd one approval may authorize (default 100)
 *   POSTMILL_APPROVAL_MAX_JOBS        most jobs one plan may have (default 200)
 */
import { createApprovalService, DEFAULT_APPROVAL_LIMITS, type ApprovalAuditEvent, type ApprovalLimits } from './service'
import { createPostgrestApprovalRows, postgrestConfigFromEnv } from './postgrestStore'
import { loadApprovalSigner } from './signing'
import { createApprovalStore } from './store'
import { ApprovalConfigError, type ApprovalRowStore } from './types'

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
}

export function createApprovalServiceFromEnv(env: Env = process.env, opts: CreateFromEnvOptions = {}) {
  const signer = loadApprovalSigner(env)
  const rows = opts.rows ?? createPostgrestApprovalRows({ ...postgrestConfigFromEnv(env), fetchImpl: opts.fetchImpl })
  const store = createApprovalStore(rows, { now: opts.now })
  const service = createApprovalService({ signer, store, now: opts.now, limits: limitsFromEnv(env), audit: opts.audit })
  return { service, store, signer }
}

export { ApprovalConfigError }
