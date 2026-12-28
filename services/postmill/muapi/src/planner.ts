/**
 * Generation planning for the three personalization modes.
 *   free   : no generation at all (zero jobs). Anything that tries to generate throws FreeModeGenerationError.
 *   hybrid : ONE shared asset is generated once and referenced by all N projects/rows.
 *   full   : one request per row; identical requests collapse into one job; hard caps are checked against the plan.
 * A plan is pure data: building one never calls the network. Paid execution needs a SpendAuthorization bound to `planHash`.
 */
import { assertTenantId } from './store'
import { hashOf } from './hash'
import { validateGenerationRequest, type GenerationOperation, type GenerationRequest, type ModelCapability } from './capabilities'
import { estimateJobsCost, estimateModelCost, type CostEstimate, type RequestCostEstimate } from './pricing'

export type RunMode = 'free' | 'hybrid' | 'full'

export interface PlannedJob {
  /** Hash of what would be sent. Same request => same fingerprint. */
  fingerprint: string
  /** Tenant-scoped id: same plan fingerprint in the same tenant => same jobId. */
  jobId: string
  model: string
  operation: GenerationOperation
  endpoint: string
  payload: Record<string, unknown>
  verification: ModelCapability['verification']
  estimate: RequestCostEstimate
  /** Rows (projects) that use this job's output. */
  rowKeys: string[]
}

export interface GenerationPlan {
  tenantId: string
  mode: RunMode
  rowCount: number
  jobs: PlannedJob[]
  /** Which job's output each row uses. Hybrid: every row points at the one shared job. */
  rowAssignments: Array<{ rowKey: string; jobId: string }>
  cost: CostEstimate
  /** Why this plan may not run. Empty = it may (given a valid SpendAuthorization for paid modes). */
  blockers: string[]
  warnings: string[]
  /** What a SpendAuthorization approves. Changes if anything that would be sent changes. */
  planHash: string
}

export interface PlanInput {
  tenantId: string
  mode: RunMode
  rowKeys: string[]
  /** Hybrid: the one shared request. */
  shared?: GenerationRequest
  /** Full: the request for each row. */
  perRow?: (rowKey: string, index: number) => GenerationRequest
  caps?: { maxJobs?: number; maxSpendUsd?: number }
  allowUnverified?: boolean
}

export const jobIdFor = (tenantId: string, fingerprint: string): string => `job_${hashOf({ t: tenantId, f: fingerprint }).slice(0, 40)}`

export function planGeneration(input: PlanInput): GenerationPlan {
  assertTenantId(input.tenantId)
  const { tenantId, mode, rowKeys } = input
  const blockers: string[] = []
  const warnings: string[] = []
  const jobs = new Map<string, PlannedJob>()
  const rowAssignments: GenerationPlan['rowAssignments'] = []

  if (new Set(rowKeys).size !== rowKeys.length) blockers.push('Row keys must be unique.')

  const addJob = (req: GenerationRequest, rowKey: string | null, label: string) => {
    const v = validateGenerationRequest(req, { allowUnverified: input.allowUnverified })
    if (!v.ok) {
      blockers.push(...v.errors.map((e) => `${label}: ${e}`))
      return
    }
    warnings.push(...v.value.warnings.map((w) => `${label}: ${w}`))
    const { capability, endpoint, payload } = v.value
    const fingerprint = hashOf({ model: capability.id, operation: capability.operation, endpoint, payload })
    const jobId = jobIdFor(tenantId, fingerprint)
    const job =
      jobs.get(fingerprint) ??
      ({
        fingerprint,
        jobId,
        model: capability.id,
        operation: capability.operation,
        endpoint,
        payload,
        verification: capability.verification,
        estimate: estimateModelCost(capability.id),
        rowKeys: [],
      } satisfies PlannedJob)
    jobs.set(fingerprint, job)
    if (rowKey !== null) {
      job.rowKeys.push(rowKey)
      rowAssignments.push({ rowKey, jobId })
    }
  }

  if (mode === 'free') {
    if (input.shared || input.perRow) warnings.push('Free mode ignores generation requests: nothing will be generated.')
  } else if (mode === 'hybrid') {
    if (!input.shared) blockers.push('Hybrid mode needs one shared generation request.')
    else {
      addJob(input.shared, null, 'Shared asset')
      const only = [...jobs.values()][0]
      if (only) for (const rk of rowKeys) { only.rowKeys.push(rk); rowAssignments.push({ rowKey: rk, jobId: only.jobId }) }
    }
  } else if (mode === 'full') {
    if (!input.perRow) blockers.push('Full AI mode needs a request for each row.')
    else rowKeys.forEach((rk, i) => addJob(input.perRow!(rk, i), rk, `Row ${rk}`))
  } else {
    blockers.push(`Unknown mode ${String(mode)}.`)
  }

  const jobList = [...jobs.values()]
  const cost: CostEstimate = estimateJobsCost(jobList.map((j) => j.model))
  const caps = input.caps ?? {}
  if (caps.maxJobs !== undefined && jobList.length > caps.maxJobs) blockers.push(`The plan needs ${jobList.length} generation jobs; the cap is ${caps.maxJobs}.`)
  if (caps.maxSpendUsd !== undefined) {
    if (cost.status === 'unknown') blockers.push('The price is unknown, so the spend cap cannot be checked.')
    else if (cost.totalUsd > caps.maxSpendUsd) blockers.push(`Estimated cost ${cost.totalUsd.toFixed(2)} USD exceeds the cap of ${caps.maxSpendUsd.toFixed(2)} USD.`)
  }

  const planHash = hashOf({
    tenantId,
    mode,
    jobs: jobList.map((j) => j.fingerprint).sort(),
    rows: [...rowAssignments].sort((a, b) => (a.rowKey < b.rowKey ? -1 : 1)).map((r) => [r.rowKey, r.jobId]),
  })
  return { tenantId, mode, rowCount: rowKeys.length, jobs: jobList, rowAssignments, cost, blockers, warnings, planHash }
}
