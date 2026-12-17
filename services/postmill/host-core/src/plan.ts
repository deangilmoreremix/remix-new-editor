/**
 * Server-side recomputation of a paid generation plan. The client sends WHAT it wants generated (models, prompts, rows); the
 * price, job count and `planHash` are always computed here by MuAPI's own planner. Any cost / estimate / total the client sends
 * is never read.
 */
import type { GenerationRequest } from '../../muapi/src/capabilities'
import { planGeneration, type GenerationPlan } from '../../muapi/src/planner'

export interface PlanLimits {
  maxJobs: number
  maxRows: number
}
export const DEFAULT_PLAN_LIMITS: PlanLimits = { maxJobs: 200, maxRows: 500 }

export interface PlanSummary {
  planHash: string
  mode: 'hybrid' | 'full'
  rowCount: number
  jobCount: number
  jobs: Array<{ model: string; operation: string; rows: number; price: { status: 'listed'; usd: number } | { status: 'unknown'; reason: string } }>
  cost: { status: 'known'; totalUsd: number } | { status: 'unknown'; reason: string; unknownModels: string[]; knownSubtotalUsd: number }
  warnings: string[]
  blockers: string[]
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const ROW_KEY = /^[A-Za-z0-9_.:@ -]{1,100}$/

/** Keep only the fields of a GenerationRequest; everything else the client sent is dropped. */
export function pickGenerationRequest(raw: unknown): GenerationRequest | null {
  if (!isObj(raw) || typeof raw.model !== 'string' || !raw.model) return null
  const out: GenerationRequest = { model: raw.model }
  if (typeof raw.operation === 'string') out.operation = raw.operation as GenerationRequest['operation']
  if (typeof raw.prompt === 'string') out.prompt = raw.prompt
  if (Array.isArray(raw.imageUrls)) out.imageUrls = raw.imageUrls.filter((u): u is string => typeof u === 'string')
  if (typeof raw.lastImageUrl === 'string') out.lastImageUrl = raw.lastImageUrl
  if (typeof raw.aspectRatio === 'string') out.aspectRatio = raw.aspectRatio
  if (typeof raw.resolution === 'string') out.resolution = raw.resolution
  if (typeof raw.durationSeconds === 'number') out.durationSeconds = raw.durationSeconds
  if (isObj(raw.params)) {
    const p: Record<string, string | number | boolean> = {}
    for (const [k, v] of Object.entries(raw.params)) if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') p[k] = v
    out.params = p
  }
  return out
}

export type BuildPlanResult = { ok: true; plan: GenerationPlan; summary: PlanSummary } | { ok: false; message: string; issues: string[] }

export function summarizePlan(plan: GenerationPlan): PlanSummary {
  return {
    planHash: plan.planHash,
    mode: plan.mode as 'hybrid' | 'full',
    rowCount: plan.rowCount,
    jobCount: plan.jobs.length,
    jobs: plan.jobs.map((j) => ({
      model: j.model,
      operation: j.operation,
      rows: j.rowKeys.length,
      price: j.estimate.status === 'listed' ? { status: 'listed', usd: j.estimate.usd } : { status: 'unknown', reason: j.estimate.reason },
    })),
    cost:
      plan.cost.status === 'known'
        ? { status: 'known', totalUsd: plan.cost.totalUsd }
        : { status: 'unknown', reason: plan.cost.reason, unknownModels: plan.cost.unknownModels, knownSubtotalUsd: plan.cost.knownSubtotalUsd },
    warnings: plan.warnings,
    blockers: plan.blockers,
  }
}

/**
 * Body: { mode: 'hybrid'|'full', rows: string[] (hybrid) , shared: GenerationRequest (hybrid)
 *         | requests: Array<{ rowKey, request }> (full) }
 */
export function buildPlanFromRequest(body: unknown, tenantId: string, limits: PlanLimits = DEFAULT_PLAN_LIMITS): BuildPlanResult {
  const bad = (message: string, issues: string[] = [message]): BuildPlanResult => ({ ok: false, message, issues })
  if (!isObj(body)) return bad('The request must be an object.')
  const mode = body.mode
  if (mode !== 'hybrid' && mode !== 'full') return bad('mode must be hybrid or full: free mode generates nothing, so there is nothing to approve.')
  try {
    if (mode === 'hybrid') {
      const shared = pickGenerationRequest(body.shared)
      if (!shared) return bad('Hybrid mode needs one shared generation request.')
      const rowKeys = Array.isArray(body.rows) ? body.rows.filter((r): r is string => typeof r === 'string') : []
      if (!rowKeys.length || rowKeys.length !== (body.rows as unknown[]).length || rowKeys.length > limits.maxRows || !rowKeys.every((k) => ROW_KEY.test(k))) {
        return bad(`rows must list 1-${limits.maxRows} row keys.`)
      }
      const plan = planGeneration({ tenantId, mode, rowKeys, shared, caps: { maxJobs: limits.maxJobs } })
      return { ok: true, plan, summary: summarizePlan(plan) }
    }
    const list = Array.isArray(body.requests) ? body.requests : []
    if (!list.length || list.length > limits.maxRows) return bad(`requests must list 1-${limits.maxRows} rows.`)
    const byRow = new Map<string, GenerationRequest>()
    for (const item of list) {
      if (!isObj(item) || typeof item.rowKey !== 'string' || !ROW_KEY.test(item.rowKey)) return bad('Each request needs a valid rowKey.')
      const req = pickGenerationRequest(item.request)
      if (!req) return bad(`Row ${item.rowKey} needs a generation request with a model.`)
      if (byRow.has(item.rowKey)) return bad('Row keys must be unique.')
      byRow.set(item.rowKey, req)
    }
    const rowKeys = [...byRow.keys()]
    const plan = planGeneration({ tenantId, mode, rowKeys, perRow: (rk) => byRow.get(rk) as GenerationRequest, caps: { maxJobs: limits.maxJobs } })
    return { ok: true, plan, summary: summarizePlan(plan) }
  } catch (e) {
    return bad(`The plan could not be built: ${e instanceof Error ? e.message.slice(0, 200) : 'invalid request'}.`)
  }
}

