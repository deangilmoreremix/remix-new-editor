/**
 * The `muapi` port over services/postmill/muapi (planner, MuapiGenerationAdapter, discoverAccounts). Rules it keeps:
 *
 * - Planning is pure (`planGeneration`, `buildPlanFromRequest`): no key, no network, no money.
 * - Anything that talks to MuAPI needs the CUSTOMER'S OWN MuAPI key through `transportFor(actor)` (customer-owned key; SmartVideo
 *   does not keep it, AG-01). No transport means `muapi_not_connected`: nothing is submitted, nothing is billed.
 * - The tenant is the customer's user id, the same tenant the host approval service signs spend authorizations for, so a plan hash
 *   computed here is the one the approval covers. Jobs live in a tenant-keyed store.
 * - `generate` rebuilds the plan from the request, requires its hash to equal the approved one, and hands the authorization to the
 *   adapter, which validates it again (human approver, window, hash, job count, price) before the single submit.
 * - There is no publish method here.
 */
import { MuapiGenerationAdapter } from '../../muapi/src/generationAdapter'
import { discoverAccounts } from '../../muapi/src/publish/accounts'
import { planGeneration, type GenerationPlan } from '../../muapi/src/planner'
import type { KeyValueStore } from '../../muapi/src/store'
import type { MuapiTransport } from '../../muapi/src/transport'
import type { GenerationRequest } from '../../muapi/src/capabilities'
import { buildPlanFromRequest } from '../../host-core/src/plan'
import { ToolUserError } from '../../agent-tools/permissions'
import type { ActorRef, BatchPlanRequest, BatchPlanSummary, MuapiAccount, MuapiGenerationRequest, MuapiJobStatus, MuapiPlan, MuapiPort } from '../../agent-tools/ports'
import type { SpendAuthorization } from '../../agent-tools/types'

export interface MuapiBindingConfig {
  /** The customer's own MuAPI transport (their key), or null when this server does not hold one. */
  transportFor(actor: ActorRef): Promise<MuapiTransport | null>
  /** Tenant-keyed job store. Durable in production. */
  store: KeyValueStore
  /** The id MuAPI knows this customer by, for account listing. Default: the user id. */
  externalUserId?(actor: ActorRef): string
  now?: () => number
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
const notConnected = () => new ToolUserError('muapi_not_connected', 'MuAPI is not connected for this account on the server. Generate from SmartVideo in the browser, where your own MuAPI key stays.')

export function buildSingleGenerationPlan(tenantId: string, req: MuapiGenerationRequest): GenerationPlan {
  return planGeneration({ tenantId, mode: 'full', rowKeys: ['r0'], perRow: () => toGeneration(req), caps: { maxJobs: 1 } })
}

export function bindMuapiPort(cfg: MuapiBindingConfig): MuapiPort {
  const adapterFor = (actor: ActorRef, transport?: MuapiTransport) =>
    new MuapiGenerationAdapter({ mode: 'full', tenantId: actor.userId, store: cfg.store, transport, clock: cfg.now ? { now: cfg.now } : undefined })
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
        // No key on the server = it cannot run. Say so BEFORE an approval is asked for or spent (the tool consumes the approval
        // right before it calls `generate`).
        const connected = !!(await cfg.transportFor(actor).catch(() => null))
        return {
          planHash: p.planHash, costUsd: p.cost.status === 'known' ? p.cost.totalUsd : null,
          blockers: connected ? p.blockers : ['MuAPI is not connected for this account on the server (your own MuAPI key is needed), so nothing can be generated from here.', ...p.blockers],
        }
      } catch (e) {
        return { planHash: '', costUsd: null, blockers: [e instanceof Error ? e.message.slice(0, 200) : 'The request could not be planned.'] }
      }
    },
    async generate(actor: ActorRef, req: MuapiGenerationRequest, spend: SpendAuthorization, plan: MuapiPlan) {
      const transport = await cfg.transportFor(actor)
      if (!transport) throw notConnected()
      const genPlan = buildSingleGenerationPlan(actor.userId, req)
      if (genPlan.planHash !== plan.planHash) throw new ToolUserError('plan_changed', 'The request no longer matches the approved plan. Nothing was started.')
      const result = await adapterFor(actor, transport).execute(genPlan, spend, { wait: false })
      const job = result.jobs[0]
      if (!job || result.errors.length) throw new ToolUserError('generation_not_started', 'MuAPI did not accept the job. Nothing is known to have been billed; check the job status before trying again.')
      return { jobId: job.jobId, state: job.status === 'queued' ? ('queued' as const) : ('submitted' as const) }
    },
    async jobStatus(actor: ActorRef, jobId: string): Promise<MuapiJobStatus | null> {
      const rec = await adapterFor(actor).getJob(jobId)
      if (!rec || rec.tenantId !== actor.userId) return null
      return { jobId: rec.jobId, status: rec.status as MuapiJobStatus['status'], ...(rec.error ? { failure: rec.error } : {}), outputUrls: rec.outputUrls, estimatedUsd: rec.estimatedUsd, updatedAt: rec.updatedAt }
    },
    async listAccounts(actor: ActorRef): Promise<MuapiAccount[]> {
      const transport = await cfg.transportFor(actor)
      if (!transport) throw notConnected()
      const { accounts } = await discoverAccounts(transport, cfg.externalUserId?.(actor) ?? actor.userId)
      return accounts.map((a) => ({ id: a.id, platform: a.platform, ...(a.name ? { name: a.name } : {}), usable: a.usable }))
    },
  }
}
