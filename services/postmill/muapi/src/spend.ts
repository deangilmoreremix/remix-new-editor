/**
 * SpendAuthorization: the explicit, time-boxed, plan-bound approval required for ANY paid generation call.
 * It approves one exact plan (`planHash`), at most `maxJobs` jobs and at most `maxSpendUsd` of estimated spend, until `expiresAt`.
 */
import type { GenerationPlan } from './planner'

export interface SpendAuthorization {
  maxSpendUsd: number
  maxJobs: number
  approvedBy: string
  /** ISO-8601 */
  approvedAt: string
  /** ISO-8601 */
  expiresAt: string
  planHash: string
  /**
   * The approver accepts jobs whose price is unknown (no price exists in the repo). Without this, an unpriced plan is blocked
   * because the spend limit could not be checked. `maxJobs` still bounds the exposure.
   */
  acceptUnpriced?: boolean
}

export const DEFAULT_MAX_AUTH_TTL_MS = 24 * 60 * 60 * 1000
const CLOCK_SKEW_MS = 60_000
export const AUTOMATED_PRINCIPAL = /^(system|agent|mcp|sdk|cron|scheduler|calendar|autopost|auto|bot|service|postmill|webhook|automation|unknown|anonymous)([:/_.-]|$)/i

export const isHumanPrincipal = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && !AUTOMATED_PRINCIPAL.test(v.trim())

/** Every reason the authorization does not cover this plan right now. Empty = valid. */
export function validateSpendAuthorization(
  auth: SpendAuthorization | null | undefined,
  plan: GenerationPlan,
  nowMs: number,
  opts: { maxTtlMs?: number } = {},
): string[] {
  if (!auth || typeof auth !== 'object') return ['A spend authorization is required for paid generation.']
  const issues: string[] = []
  if (!isHumanPrincipal(auth.approvedBy)) issues.push('The authorization must name the person who approved it (approvedBy).')
  const approvedAt = Date.parse(auth.approvedAt)
  const expiresAt = Date.parse(auth.expiresAt)
  if (!Number.isFinite(approvedAt)) issues.push('approvedAt is not a valid date.')
  if (!Number.isFinite(expiresAt)) issues.push('expiresAt is not a valid date.')
  if (Number.isFinite(approvedAt) && approvedAt > nowMs + CLOCK_SKEW_MS) issues.push('approvedAt is in the future.')
  if (Number.isFinite(expiresAt) && expiresAt <= nowMs) issues.push('The authorization has expired.')
  if (Number.isFinite(approvedAt) && Number.isFinite(expiresAt)) {
    if (expiresAt <= approvedAt) issues.push('expiresAt must be after approvedAt.')
    else if (expiresAt - approvedAt > (opts.maxTtlMs ?? DEFAULT_MAX_AUTH_TTL_MS)) issues.push('The authorization lasts longer than the allowed maximum.')
  }
  if (!Number.isFinite(auth.maxJobs) || !Number.isInteger(auth.maxJobs) || auth.maxJobs < 1) issues.push('maxJobs must be a whole number of at least 1.')
  if (!Number.isFinite(auth.maxSpendUsd) || auth.maxSpendUsd <= 0) issues.push('maxSpendUsd must be greater than 0.')
  if (typeof auth.planHash !== 'string' || auth.planHash !== plan.planHash) issues.push('The authorization was given for a different plan (planHash does not match).')
  if (plan.blockers.length) issues.push(`The plan has blockers: ${plan.blockers[0]}`)
  if (Number.isInteger(auth.maxJobs) && plan.jobs.length > auth.maxJobs) issues.push(`The plan needs ${plan.jobs.length} jobs; only ${auth.maxJobs} are authorized.`)
  if (plan.cost.status === 'known') {
    if (Number.isFinite(auth.maxSpendUsd) && plan.cost.totalUsd > auth.maxSpendUsd) {
      issues.push(`Estimated cost ${plan.cost.totalUsd.toFixed(2)} USD exceeds the authorized ${auth.maxSpendUsd.toFixed(2)} USD.`)
    }
  } else if (!auth.acceptUnpriced) {
    issues.push('The price of this plan is unknown, so the spend limit cannot be checked. The approver must accept unpriced jobs explicitly.')
  }
  return issues
}
