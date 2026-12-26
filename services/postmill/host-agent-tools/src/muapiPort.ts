/**
 * The `muapi` port. THE CUSTOMER'S MUAPI KEY NEVER REACHES THIS PROCESS, by design (AG-01): SmartVideo does not store it, and the
 * Postmill backend must not be able to spend with it. So nothing here talks to MuAPI for a generation. Design (slice D):
 *
 * - Planning is pure (`planGeneration`, `buildPlanFromRequest`): no key, no network, no money.
 * - `plan` records the FULL request as a pending spend request (host-core/agentSpend.ts) so the customer's approval screen can show
 *   it and sign an authorization for exactly this plan hash. The tool's own reply carries only the hash, summary and quote.
 * - `generate` runs only after the tool consumed a host-issued, single-use SpendAuthorization. It does NOT call MuAPI: it queues
 *   ONE job holding the request and that authorization. The customer's browser (SmartSocial page, which holds their own key)
 *   claims the job, sends the one request through the existing MuAPI client and reports the result.
 * - `jobStatus` reads that job. A job that was claimed and never reported is `uncertain` after 15 minutes (it may have been billed).
 * - Paid generation by agents is OFF unless `paidGeneration` is true (POSTMILL_AGENT_PAID_GENERATION=1 with a spend ledger). Off, or
 *   without a stored proposal, `plan` returns a blocker and the tool refuses before any approval is asked for.
 * - `listAccounts` needs the key, so it answers `muapi_not_connected`: connected accounts are read in the browser (bridge
 *   `channels.snapshot`), never here.
 * - There is no publish method here.
 */
import { createHash } from 'node:crypto'
import { planGeneration, type GenerationPlan } from '../../muapi/src/planner'
import type { GenerationRequest } from '../../muapi/src/capabilities'
import { buildPlanFromRequest } from '../../host-core/src/plan'
import { docHashOf } from '../../host-core/src/store'
import { AGENT_REQUEST_TTL_MS, jobStatusForAgent, type AgentJobWriter, type AgentSpendRequestWriter } from '../../host-core/src/agentSpend'
import { ToolUserError } from '../../agent-tools/permissions'
import type { ActorRef, BatchPlanRequest, BatchPlanSummary, MuapiAccount, MuapiGenerationRequest, MuapiJobStatus, MuapiPlan, MuapiPort } from '../../agent-tools/ports'
import type { SpendAuthorization } from '../../agent-tools/types'

export interface MuapiBindingConfig {
  /** Where proposals go (the Postmill-side writer over the shared database). */
  requests: AgentSpendRequestWriter
  /** Where approved jobs are queued and read back. */
  jobs: AgentJobWriter
  /** Operator switch + ledger present. False: every paid plan is blocked. */
  paidGeneration: boolean
  now?: () => number
  newJobId?: () => string
}
/** `durationSeconds`, `aspectRatio` and `resolution` are first-class fields of MuAPI's request; the tool carries them in `params`. */
const toGeneration = (r: MuapiGenerationRequest): GenerationRequest => {
  const { durationSeconds, aspectRatio, resolution, ...rest } = r.params ?? {}
  return {
    model: r.model, prompt: r.prompt,
    ...(r.inputUrls?.length ? { imageUrls: r.inputUrls } : {}),
    ...(typeof durationSeconds === 'number' ? { durationSeconds } : {}),
    ...(typeof aspectRatio === 'string' ? { aspectRatio } : {}),
    ...(typeof resolution === 'string' ? { resolution } : {}),
    ...(Object.keys(rest).length ? { params: rest } : {}),
  }
}
const notConnected = () => new ToolUserError('muapi_not_connected', 'Your MuAPI account is only reachable from SmartVideo in your browser, where your own key stays. Connected accounts cannot be listed from here.')

export function buildSingleGenerationPlan(tenantId: string, req: MuapiGenerationRequest): GenerationPlan {
  return planGeneration({ tenantId, mode: 'full', rowKeys: ['r0'], perRow: () => toGeneration(req), caps: { maxJobs: 1 } })
}

export function bindMuapiPort(cfg: MuapiBindingConfig): MuapiPort {
  const now = cfg.now ?? Date.now
  const newJobId = cfg.newJobId ?? (() => `aj_${createHash('sha256').update(`${Math.random()}:${now()}:${Math.random()}`).digest('hex').slice(0, 24)}`)
  return {
    async planBatch(actor: ActorRef, req: BatchPlanRequest): Promise<BatchPlanSummary> {
      const body = req.mode === 'hybrid'
        ? { mode: 'hybrid', rows: req.rowKeys, shared: req.shared ? toGeneration(req.shared) : undefined }
        : { mode: 'full', requests: (req.requests ?? []).map((r) => ({ rowKey: r.rowKey, request: toGeneration(r.request) })) }
      const built = buildPlanFromRequest(body, actor.userId)
      if (!built.ok) throw new ToolUserError('plan_rejected', built.message.slice(0, 300))
      const s = built.summary
      return {
        planHash: s.planHash, mode: s.mode, rowCount: s.rowCount, jobCount: s.jobCount,
        totalUsd: s.cost.status === 'known' ? s.cost.totalUsd : null,
        unknownModels: s.cost.status === 'unknown' ? s.cost.unknownModels : [], warnings: s.warnings, blockers: s.blockers,
      }
    },
    async plan(actor: ActorRef, req: MuapiGenerationRequest): Promise<MuapiPlan> {
      try {
        const p = buildSingleGenerationPlan(actor.userId, req)
        const costUsd = p.cost.status === 'known' ? p.cost.totalUsd : null
        if (!cfg.paidGeneration) {
          return { planHash: p.planHash, costUsd, blockers: ['Paid generation by an agent is switched off for this account. Generate from SmartVideo in the browser.', ...p.blockers] }
        }
        if (p.blockers.length || costUsd === null) return { planHash: p.planHash, costUsd, blockers: p.blockers }
        // Record the proposal so the customer can approve this exact request. If it cannot be recorded, nobody could approve it: block now.
        try {
          const t = now()
          await cfg.requests.put({
            userId: actor.userId, planHash: p.planHash, request: toGeneration(req), summary: `Generate ${req.kind} with ${req.model} (paid)`.slice(0, 200), quotedUsd: costUsd,
            status: 'pending', createdAt: new Date(t).toISOString(), expiresAt: new Date(t + AGENT_REQUEST_TTL_MS).toISOString(),
          })
        } catch {
          return { planHash: p.planHash, costUsd, blockers: ['The request could not be recorded for approval, so nothing can be generated right now.'] }
        }
        return { planHash: p.planHash, costUsd, blockers: [] }
      } catch (e) {
        return { planHash: '', costUsd: null, blockers: [e instanceof Error ? e.message.slice(0, 200) : 'The request could not be planned.'] }
      }
    },
    async generate(actor: ActorRef, req: MuapiGenerationRequest, spend: SpendAuthorization, plan: MuapiPlan) {
      if (!cfg.paidGeneration) throw new ToolUserError('generation_not_started', 'Paid generation by an agent is switched off. Nothing was started.')
      const genPlan = buildSingleGenerationPlan(actor.userId, req)
      if (genPlan.planHash !== plan.planHash) throw new ToolUserError('plan_changed', 'The request no longer matches the approved plan. Nothing was started.')
      const t = new Date(now()).toISOString()
      const jobId = newJobId()
      const queued = await cfg.jobs.enqueue({
        jobId, userId: actor.userId, planHash: genPlan.planHash, authHash: docHashOf('spend', spend), request: toGeneration(req), authorization: spend as never,
        status: 'queued', outputUrls: [], error: null, estimatedUsd: genPlan.cost.status === 'known' ? genPlan.cost.totalUsd : null, createdAt: t, updatedAt: t,
      })
      if (!queued) throw new ToolUserError('generation_not_started', 'This approval already started a job. Nothing new was started.')
      // Accepted, not finished: it runs in the customer's browser, which holds their MuAPI key.
      return { jobId, state: 'queued' as const }
    },
    async jobStatus(actor: ActorRef, jobId: string): Promise<MuapiJobStatus | null> {
      const j = await cfg.jobs.get(actor.userId, jobId)
      if (!j || j.userId !== actor.userId) return null
      return { jobId: j.jobId, status: jobStatusForAgent(j, now()), ...(j.error ? { failure: j.error } : {}), outputUrls: j.outputUrls, estimatedUsd: j.estimatedUsd, updatedAt: j.updatedAt }
    },
    async listAccounts(_actor: ActorRef): Promise<MuapiAccount[]> {
      throw notConnected()
    },
  }
}
