/**
 * Runs the paid jobs an AI agent queued AFTER the customer approved them on the SmartVideo screen (AgentSpendApprovalPanel).
 * This is the only place the customer's MuAPI key is used for agent generation, and it is the customer's own browser: the key never goes to
 * the server (docs/postmill/AGENT_TOOLS_HOOK.md, Slice D). Per queued job:
 *   1. ask the host to CLAIM it (the host re-checks user, expiry and plan hash, marks its own approval used and hands back the authorization);
 *   2. rebuild the plan from the request locally and refuse unless it hashes to the approved plan hash (a request edited in transit is never sent);
 *   3. run it through `execute` (production: the existing MuAPI generation adapter, which validates the authorization again);
 *   4. report the outcome. No key, or a plan that does not match = `not_started` (the host gives the reserved budget back); anything that may have
 *      reached the provider and did not finish cleanly = `failed` (the reservation is kept: it may have been billed).
 * One job at a time, never in parallel. Identical in remix-new-editor and OpenHiggsBolt.
 */
import { ApprovalRequestError, type AgentJobToRun, type AgentSpendClient } from '../../../../../services/postmill/host-core/src/client'
import { buildPlanFromRequest } from '../../../../../services/postmill/host-core/src/plan'
import { singlePlanBody } from '../../../../../services/postmill/host-core/src/agentSpend'
import type { GenerationPlan } from '../../../../../services/postmill/muapi/src/planner'
import type { SpendAuthorization } from '../../../../../services/postmill/muapi/src/spend'

export interface AgentJobExecution { status: string; outputUrls: string[]; errorCode?: string }
export type AgentJobExecutor = (plan: GenerationPlan, authorization: SpendAuthorization) => Promise<AgentJobExecution>

export interface AgentJobOutcome { jobId: string; reported: 'succeeded' | 'failed' | 'not_started' | 'unreported'; detail?: string }

export interface AgentJobRunnerOptions {
  client: Pick<AgentSpendClient, 'listJobs' | 'claimJob' | 'reportJob'>
  /** The customer's id (Clerk): the tenant the plan hash is bound to. A function is read at run time; null = not signed in, nothing is claimed. */
  tenantId: string | (() => string | null)
  /** null = the customer has no MuAPI key in this browser. */
  getApiKey: () => string | null | undefined
  execute: AgentJobExecutor
}

export function createAgentJobRunner(o: AgentJobRunnerOptions) {
  let busy = false
  const tenant = () => (typeof o.tenantId === 'function' ? o.tenantId() : o.tenantId)
  async function runOne(jobId: string): Promise<AgentJobOutcome> {
    let job: AgentJobToRun
    try {
      job = (await o.client.claimJob(jobId)).job
    } catch (e) {
      // Not claimable (already running elsewhere, expired, tampered): nothing was sent from here.
      return { jobId, reported: 'unreported', detail: e instanceof ApprovalRequestError ? e.code : 'claim_failed' }
    }
    const report = async (outcome: 'succeeded' | 'failed' | 'not_started', extra: { outputUrls?: string[]; error?: string } = {}): Promise<AgentJobOutcome> => {
      try { await o.client.reportJob(jobId, outcome, extra) } catch { return { jobId, reported: 'unreported', detail: outcome } }
      return { jobId, reported: outcome, detail: extra.error }
    }
    const built = buildPlanFromRequest(singlePlanBody(job.request), tenant() ?? '')
    if (!built.ok || built.plan.planHash !== job.planHash || job.authorization.planHash !== job.planHash) return report('not_started', { error: 'plan_mismatch' })
    if (!o.getApiKey()) return report('not_started', { error: 'no_muapi_key' })
    let run: AgentJobExecution
    try {
      run = await o.execute(built.plan, job.authorization)
    } catch {
      // It may have reached MuAPI before failing: reported as failed so the budget stays reserved.
      return report('failed', { error: 'generation_failed' })
    }
    if (run.status === 'succeeded' && run.outputUrls.length) return report('succeeded', { outputUrls: run.outputUrls })
    return report('failed', { error: /^[a-z0-9_]{1,40}$/.test(run.errorCode ?? '') ? run.errorCode : 'generation_failed' })
  }
  return {
    /** Claim and run every queued job, one after another. A second call while one is running does nothing. */
    async runQueued(): Promise<AgentJobOutcome[]> {
      if (busy) return []
      if (!tenant()) return []
      busy = true
      try {
        const { jobs } = await o.client.listJobs()
        const out: AgentJobOutcome[] = []
        for (const j of jobs) out.push(await runOne(j.jobId))
        return out
      } finally { busy = false }
    },
  }
}
export type AgentJobRunner = ReturnType<typeof createAgentJobRunner>
