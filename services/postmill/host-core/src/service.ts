/**
 * The approval service behind the host endpoints. It is handed an already AUTHENTICATED user id (the host verified the Clerk
 * session) and a parsed JSON body, and answers `{ status, body }`. It never reads a user id, tenant, price, estimate or hash
 * from the body as truth:
 *   - approvedBy / tenantId  = the authenticated user
 *   - contentHash            = recomputed here from the exact content (a client hash is only compared, and a mismatch is refused)
 *   - planHash / cost / jobs = recomputed here by MuAPI's planner (a client planHash is only compared)
 *   - times                  = this server's clock, publish <= 1 h, spend <= 24 h
 * Documents are signed with Ed25519 and recorded for single-use redemption. `handle` THROWS on a persistence failure (the host
 * answers 503): nothing is ever reported approved unless it was recorded.
 */
import { assertValidApproval, DEFAULT_MAX_APPROVAL_TTL_MS } from '../../muapi/src/publish/approval'
import { DEFAULT_MAX_AUTH_TTL_MS, isHumanPrincipal, validateSpendAuthorization, type SpendAuthorization } from '../../muapi/src/spend'
import type { PublishApproval } from '../../muapi/src/publish/types'
import { buildPublishContent } from './content'
import {
  NATIVE_APPROVAL_ACTION, NATIVE_APPROVAL_DEFAULT_TTL_MS, NATIVE_APPROVAL_MAX_TTL_MS, buildNativePublishContent, type NativePublishApproval,
} from '../../muapi/src/publish/nativeContent'
import { NATIVE_ACTION_APPROVAL_ACTIONS, NATIVE_ACTION_DEFAULT_TTL_MS, NATIVE_ACTION_MAX_TTL_MS, buildNativeActionContent, nativeActionSigningKind, type NativeActionApproval, type NativeActionKind } from '../../muapi/src/publish/nativeActionContent'
import { DEFAULT_PLAN_LIMITS, buildPlanFromRequest, type PlanLimits } from './plan'
import { verifyApprovalSignature, type ApprovalSigner } from './signing'
import { docHashOf, type HostApprovalStore } from './store'
import type { ApprovalKind, HttpResult } from './types'
import type { SpendLedger } from './spendLedger'
import { JOB_UNCERTAIN_AFTER_MS, jobStatusForAgent, singlePlanBody, type AgentJob, type AgentJobStore, type AgentSpendRequestStore } from './agentSpend'
import { AGENT_LEDGER_SOURCE, createAgentReservationSweeper, spendLedgerRef } from './agentReservations'

export interface ApprovalLimits extends PlanLimits {
  publishDefaultTtlMs: number
  publishMaxTtlMs: number
  spendDefaultTtlMs: number
  spendMaxTtlMs: number
  /** Highest maxSpendUsd a person can authorize in one approval. */
  maxSpendUsd: number
}
export const DEFAULT_APPROVAL_LIMITS: ApprovalLimits = {
  ...DEFAULT_PLAN_LIMITS,
  publishDefaultTtlMs: 10 * 60_000,
  publishMaxTtlMs: DEFAULT_MAX_APPROVAL_TTL_MS,
  spendDefaultTtlMs: 60 * 60_000,
  spendMaxTtlMs: DEFAULT_MAX_AUTH_TTL_MS,
  maxSpendUsd: 100,
}

export interface ApprovalAuditEvent {
  action: string
  userId: string
  outcome: 'issued' | 'refused' | 'redeemed'
  code?: string
  subject?: string
}

export interface ApprovalServiceDeps {
  signer: ApprovalSigner
  store: HostApprovalStore
  now?: () => number
  limits?: Partial<ApprovalLimits>
  audit?: (e: ApprovalAuditEvent) => void
  /**
   * Per-account running spend total (daily and monthly caps). When set, every spend approval reserves its authorized maximum
   * first and is refused when that would pass a cap. Without it only the per-plan limits apply.
   */
  ledger?: SpendLedger
  /** Agent spend approvals and browser-run agent jobs (agentSpend.ts). Without it those actions answer 503 `not_configured`. */
  agent?: { requests: AgentSpendRequestStore; jobs: AgentJobStore; maxSpendUsdPerCall: number }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const err = (status: number, code: string, message: string, extra: Record<string, unknown> = {}): HttpResult => ({ status, body: { ok: false, error: { code, message, ...extra } } })
const iso = (ms: number) => new Date(ms).toISOString()
const isDuplicate = (e: unknown) => e instanceof Error && e.message === 'approval_already_issued'
const cents = (usd: number) => Math.ceil(Math.round(usd * 1e8) / 1e6) / 100

export function createApprovalService(deps: ApprovalServiceDeps) {
  const now = deps.now ?? Date.now
  const limits: ApprovalLimits = { ...DEFAULT_APPROVAL_LIMITS, ...(deps.limits ?? {}) }
  /** Release-on-read of expired or abandoned agent reservations (agentReservations.ts). Only exists when both the ledger and agent jobs are on. */
  const sweeper = deps.ledger && deps.agent
    ? createAgentReservationSweeper({ ledger: deps.ledger, requests: deps.agent.requests, jobs: deps.agent.jobs, maxAuthorizationTtlMs: limits.spendMaxTtlMs, now: deps.now, audit: deps.audit ? (e) => deps.audit!({ action: e.action, userId: e.userId, outcome: 'issued', code: `released_${e.released}` }) : undefined })
    : null
  /** Never throws and never blocks the caller: a failed sweep only leaves budget reserved. */
  const sweep = async (userId: string, force = false) => { try { return sweeper ? await sweeper.sweep(userId, { force }) : null } catch { return null } }

  const ttlFrom = (raw: unknown, def: number, max: number): number | HttpResult => {
    if (raw === undefined || raw === null) return def
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return err(400, 'bad_request', 'ttlMinutes must be a positive number.')
    const ms = Math.round(raw * 60_000)
    if (ms > max) return err(400, 'ttl_too_long', `ttlMinutes can be at most ${Math.floor(max / 60_000)}.`)
    return ms
  }

  async function approvePublish(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    const built = buildPublishContent(body.content ?? body, userId)
    if (!built.ok) return err(422, built.code, built.message, { issues: built.issues })
    if (body.contentHash !== undefined && body.contentHash !== built.contentHash) {
      return err(409, 'content_hash_mismatch', 'The post you were shown is not the post the server sees. Review it and confirm Publish Now again.', { serverContentHash: built.contentHash })
    }
    const ttl = ttlFrom(body.ttlMinutes, limits.publishDefaultTtlMs, limits.publishMaxTtlMs)
    if (typeof ttl !== 'number') return ttl
    const t = now()
    const approval: PublishApproval = {
      postId: built.content.postId,
      platforms: built.summary.platforms,
      contentHash: built.contentHash,
      approvedBy: userId,
      approvedAt: iso(t),
      expiresAt: iso(t + ttl),
      action: 'publish_now',
    }
    approval.signature = deps.signer.sign('publish', approval as unknown as Record<string, unknown>)
    // Self-check with MuAPI's own gate (human, window, hash, platforms) so the host never signs something MuAPI would refuse.
    try {
      await assertValidApproval(approval, built.content, { source: 'publish_now_ui' }, { nowMs: t, maxTtlMs: limits.publishMaxTtlMs })
    } catch (e) {
      return err(422, 'approval_not_issuable', e instanceof Error ? e.message : 'The approval is not valid.')
    }
    try {
      await deps.store.issue('publish', approval, approval.signature)
    } catch (e) {
      if (!isDuplicate(e)) throw e
      return err(409, 'approval_already_issued', 'An identical approval was just issued. Try again.')
    }
    return { status: 200, body: { ok: true, approval, summary: built.summary } }
  }

  /**
   * PUB-02: a Publish Now approval for ONE exact native (Bluesky) post. Same trust rules as `approve_publish`: the approver and the
   * tenant are the authenticated user, the content hash is recomputed here (a client hash is only compared), the window is this
   * server's clock, at most 15 minutes. Signed as kind `publish` with `action: publish_now_native`, so MuAPI's gate refuses it and
   * this gate refuses MuAPI's. Recorded in the same single-use store.
   */
  async function approveNativePublish(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    const raw = isObj(body.content) ? body.content : body
    const display = isObj(body.display) ? body.display : {}
    const built = buildNativePublishContent(raw, userId, { accountName: typeof display.accountName === 'string' ? display.accountName : undefined, accountHandle: typeof display.accountHandle === 'string' ? display.accountHandle : undefined })
    if (!built.ok) return err(422, built.code, built.message, { issues: built.issues })
    if (body.contentHash !== undefined && body.contentHash !== built.contentHash) {
      return err(409, 'content_hash_mismatch', 'The post you were shown is not the post the server sees. Review it and confirm Publish Now again.', { serverContentHash: built.contentHash })
    }
    const ttl = ttlFrom(body.ttlMinutes, Math.min(NATIVE_APPROVAL_DEFAULT_TTL_MS, limits.publishDefaultTtlMs), Math.min(NATIVE_APPROVAL_MAX_TTL_MS, limits.publishMaxTtlMs))
    if (typeof ttl !== 'number') return ttl
    const t = now()
    const c = built.content
    const approval: NativePublishApproval = {
      postId: c.postId,
      provider: c.provider,
      integrationId: c.integrationId,
      organizationId: c.organizationId,
      platforms: [c.provider],
      contentHash: built.contentHash,
      approvedBy: userId,
      approvedAt: iso(t),
      expiresAt: iso(t + ttl),
      action: NATIVE_APPROVAL_ACTION,
    }
    approval.signature = deps.signer.sign('publish', approval as unknown as Record<string, unknown>)
    try {
      await deps.store.issue('publish', approval as never, approval.signature)
    } catch (e) {
      if (!isDuplicate(e)) throw e
      return err(409, 'approval_already_issued', 'An identical approval was just issued. Try again.')
    }
    return { status: 200, body: { ok: true, approval, summary: built.summary } }
  }

  /**
   * PORT-FIX-02: an approval for ONE exact native ACTION (reply, like, delete or thread). Same trust rules as `approve_native_publish`: the
   * approver and tenant are the authenticated user, the content hash is recomputed here (a client hash is only compared), the window is
   * this server's clock and at most 15 minutes. Signed in a per-action domain (`native-action:<kind>`), so neither a publish approval nor an
   * approval of another action can be redeemed for this one. Recorded in the same single-use store (rows keep kind `publish`).
   * Nothing is performed here: the Postmill server verifies the approval and consumes it before it calls the provider.
   */
  async function approveNativeAction(kind: NativeActionKind, userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    const raw = isObj(body.content) ? body.content : body
    const display = isObj(body.display) ? body.display : {}
    const built = buildNativeActionContent(kind, raw, userId, { accountName: typeof display.accountName === 'string' ? display.accountName : undefined, accountHandle: typeof display.accountHandle === 'string' ? display.accountHandle : undefined })
    if (!built.ok) return err(422, built.code, built.message, { issues: built.issues })
    if (body.contentHash !== undefined && body.contentHash !== built.contentHash) {
      return err(409, 'content_hash_mismatch', 'What you were shown is not what the server sees. Review it and confirm again.', { serverContentHash: built.contentHash })
    }
    const ttl = ttlFrom(body.ttlMinutes, Math.min(NATIVE_ACTION_DEFAULT_TTL_MS, limits.publishDefaultTtlMs), Math.min(NATIVE_ACTION_MAX_TTL_MS, limits.publishMaxTtlMs))
    if (typeof ttl !== 'number') return ttl
    const t = now()
    const c = built.content
    const approval: NativeActionApproval = {
      action: NATIVE_ACTION_APPROVAL_ACTIONS[kind],
      provider: c.provider,
      integrationId: c.integrationId,
      organizationId: c.organizationId,
      postId: c.postId,
      targetId: c.targetId,
      contentHash: built.contentHash,
      approvedBy: userId,
      approvedAt: iso(t),
      expiresAt: iso(t + ttl),
      ...(c.kind === 'thread' ? { itemCount: c.items.length } : {}),
    }
    approval.signature = deps.signer.sign(nativeActionSigningKind(kind), approval as unknown as Record<string, unknown>)
    try {
      await deps.store.issue('publish', approval as never, approval.signature)
    } catch (e) {
      if (!isDuplicate(e)) throw e
      return err(409, 'approval_already_issued', 'An identical approval was just issued. Try again.')
    }
    return { status: 200, body: { ok: true, approval, summary: built.summary } }
  }

  function planFor(userId: string, body: Record<string, unknown>) {
    return buildPlanFromRequest(isObj(body.plan) ? body.plan : body, userId, limits)
  }

  async function previewSpend(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    const built = planFor(userId, body)
    if (!built.ok) return err(422, 'plan_invalid', built.message, { issues: built.issues })
    return { status: 200, body: { ok: true, plan: built.summary, maxSpendUsdLimit: limits.maxSpendUsd } }
  }

  async function approveSpend(userId: string, body: Record<string, unknown>, ledgerSource = 'approval'): Promise<HttpResult> {
    const built = planFor(userId, body)
    if (!built.ok) return err(422, 'plan_invalid', built.message, { issues: built.issues })
    const { plan, summary } = built
    if (body.planHash !== undefined && body.planHash !== plan.planHash) {
      return err(409, 'plan_changed', 'The plan changed since you were shown its price. Review the new estimate and approve again.', { plan: summary })
    }
    if (plan.blockers.length) return err(422, 'plan_blocked', `The plan cannot run: ${plan.blockers[0]}`, { plan: summary })
    if (!plan.jobs.length) return err(422, 'plan_empty', 'The plan has no paid jobs to approve.', { plan: summary })

    const capIn = body.maxSpendUsd
    if (capIn !== undefined && (typeof capIn !== 'number' || !Number.isFinite(capIn) || capIn <= 0)) return err(400, 'bad_request', 'maxSpendUsd must be a number greater than 0.')
    let maxSpendUsd: number
    let acceptUnpriced: true | undefined
    if (plan.cost.status === 'known') {
      const floor = cents(plan.cost.totalUsd)
      maxSpendUsd = capIn === undefined ? floor : capIn
      if (maxSpendUsd < plan.cost.totalUsd) return err(422, 'cap_below_estimate', `The plan is estimated at ${plan.cost.totalUsd.toFixed(2)} USD; the limit must be at least that.`, { plan: summary })
    } else {
      if (body.acceptUnpriced !== true) {
        return err(422, 'unpriced_not_accepted', `The price of this plan is unknown (${plan.cost.reason}). Accept unpriced jobs explicitly to continue.`, { plan: summary })
      }
      if (capIn === undefined) return err(422, 'cap_required', 'Unpriced plans need an explicit spending limit.', { plan: summary })
      maxSpendUsd = capIn
      acceptUnpriced = true
    }
    if (maxSpendUsd > limits.maxSpendUsd) return err(422, 'cap_too_high', `One approval can authorize at most ${limits.maxSpendUsd} USD.`)

    const ttl = ttlFrom(body.ttlMinutes, limits.spendDefaultTtlMs, limits.spendMaxTtlMs)
    if (typeof ttl !== 'number') return ttl
    const t = now()
    const authorization: SpendAuthorization = {
      maxSpendUsd,
      maxJobs: plan.jobs.length,
      approvedBy: userId,
      approvedAt: iso(t),
      expiresAt: iso(t + ttl),
      planHash: plan.planHash,
      ...(acceptUnpriced ? { acceptUnpriced } : {}),
    }
    const issues = validateSpendAuthorization(authorization, plan, t, { maxTtlMs: limits.spendMaxTtlMs })
    if (issues.length) return err(422, 'authorization_not_issuable', issues[0], { issues })
    const signature = deps.signer.sign('spend', authorization as unknown as Record<string, unknown>)
    // The running total is checked BEFORE the document is recorded: a refusal signs and stores nothing.
    const ledgerRef = spendLedgerRef(docHashOf('spend', authorization))
    if (deps.ledger) {
      const r = await deps.ledger.reserve({ userId, ref: ledgerRef, amountUsd: maxSpendUsd, source: ledgerSource })
      if (!r.ok) return err(422, r.code, r.message, { usage: r.usage })
    }
    try {
      await deps.store.issue('spend', authorization, signature)
    } catch (e) {
      if (!isDuplicate(e)) {
        if (deps.ledger) await deps.ledger.release(userId, ledgerRef).catch(() => false)
        throw e
      }
      return err(409, 'approval_already_issued', 'An identical authorization was just issued. Try again.')
    }
    return { status: 200, body: { ok: true, authorization, signature, plan: summary, ...(deps.ledger ? { usage: await deps.ledger.usage(userId) } : {}) } }
  }

  async function redeem(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    const kind = body.kind
    const doc = body.document
    if ((kind !== 'publish' && kind !== 'spend') || !isObj(doc)) return err(400, 'bad_request', 'kind (publish | spend) and document are required.')
    if (doc.approvedBy !== userId || !isHumanPrincipal(doc.approvedBy)) return err(403, 'wrong_user', 'This approval was granted to someone else.')
    if (kind === 'publish' && !verifyApprovalSignature('publish', doc, doc.signature, deps.signer.publicKey)) {
      return err(409, 'approval_not_redeemable', 'The approval signature is not valid.')
    }
    const ok = await deps.store.consume(kind as ApprovalKind, doc as never, 'redeem')
    return ok ? { status: 200, body: { ok: true } } : err(409, 'approval_not_redeemable', 'The approval was not issued by this app, was already used, or has expired.')
  }


  // ---- agent spend requests and browser-run jobs (agentSpend.ts) ------------------------------------------------------------
  const notAgent = () => err(503, 'not_configured', 'Agent spend approvals are not switched on for this deployment.')
  const isoNow = () => iso(now())
  const SAFE_ID = /^[A-Za-z0-9_.:@-]{1,200}$/
  const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '')

  /** What the person sees for one request: recomputed here from the stored request, never from what the agent said. */
  function describeRequest(userId: string, r: { planHash: string; summary: string; request: any; createdAt: string; expiresAt: string }) {
    const built = buildPlanFromRequest(singlePlanBody(r.request), userId, limits)
    if (!built.ok || built.plan.planHash !== r.planHash) return null
    const q = r.request
    return {
      planHash: r.planHash,
      summary: clip(r.summary, 200),
      request: {
        model: clip(q.model, 120), prompt: clip(q.prompt, 1000), aspectRatio: clip(q.aspectRatio, 20) || undefined, resolution: clip(q.resolution, 20) || undefined,
        durationSeconds: typeof q.durationSeconds === 'number' ? q.durationSeconds : undefined, inputUrls: Array.isArray(q.imageUrls) ? q.imageUrls.slice(0, 4).map((u: unknown) => clip(u, 300)) : [],
      },
      plan: built.summary,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    }
  }

  const uncertainView = (j: AgentJob) => ({
    jobId: j.jobId, planHash: j.planHash, startedAt: j.updatedAt, estimatedUsd: j.estimatedUsd, maxSpendUsd: typeof j.authorization?.maxSpendUsd === 'number' ? j.authorization.maxSpendUsd : null,
    model: clip((j.request as { model?: unknown })?.model, 120), prompt: clip((j.request as { prompt?: unknown })?.prompt, 200),
  })

  async function listAgentSpend(userId: string): Promise<HttpResult> {
    if (!deps.agent) return notAgent()
    await sweep(userId)
    const pending = await deps.agent.requests.listPending(userId, isoNow())
    const requests = pending.map((r) => describeRequest(userId, r)).filter((x): x is NonNullable<typeof x> => !!x)
    // Jobs the browser took and never reported on: the customer decides what happened (resolve_agent_job). Their budget stays reserved until then.
    const uncertainJobs = (await deps.agent.jobs.listOpen(userId)).filter((j) => jobStatusForAgent(j, now()) === 'uncertain').map(uncertainView)
    return { status: 200, body: { ok: true, requests, uncertainJobs, maxSpendUsdPerCall: deps.agent.maxSpendUsdPerCall, maxSpendUsdLimit: limits.maxSpendUsd, usage: deps.ledger ? await deps.ledger.usage(userId) : null } }
  }

  async function approveAgentSpend(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    if (!deps.agent) return notAgent()
    const planHash = body.planHash
    if (typeof planHash !== 'string' || !SAFE_ID.test(planHash)) return err(400, 'bad_request', 'planHash is required.')
    // Expired, never-used reservations are given back first, so an old one cannot be what makes this approval pass a cap.
    await sweep(userId, true)
    const stored = await deps.agent.requests.get(userId, planHash)
    if (!stored || stored.status !== 'pending' || !(Date.parse(stored.expiresAt) > now())) return err(404, 'request_not_found', 'That request is gone, was already decided, or has expired. Ask the agent to try again.')
    const seen = describeRequest(userId, stored)
    if (!seen) return err(409, 'plan_changed', 'The request no longer matches its price. Ask the agent to try again.')
    // The tool refuses an authorization above its per-call cap, so one that high would only strand the request: refuse it here, clearly.
    const cap = deps.agent.maxSpendUsdPerCall
    const capIn = body.maxSpendUsd
    if (capIn !== undefined && typeof capIn === 'number' && capIn > cap) return err(422, 'cap_too_high', `An agent request can be authorized for at most ${cap.toFixed(2)} USD.`, { plan: seen.plan })
    if (capIn === undefined && seen.plan.cost.status === 'known' && cents(seen.plan.cost.totalUsd) > cap) return err(422, 'cap_too_high', `This request is estimated above the ${cap.toFixed(2)} USD limit for one agent request.`, { plan: seen.plan })
    const res = await approveSpend(userId, { plan: singlePlanBody(stored.request), planHash, ...(capIn !== undefined ? { maxSpendUsd: capIn } : {}), ...(body.ttlMinutes !== undefined ? { ttlMinutes: body.ttlMinutes } : {}) }, AGENT_LEDGER_SOURCE)
    if (res.body.ok !== true) return res
    // The signed document goes into the request row for the agent's single-use claim, and is NOT sent to the browser: a browser that never
    // holds it cannot spend it through any other path.
    const auth = res.body.authorization as SpendAuthorization
    if (!(await deps.agent.requests.decide(userId, planHash, 'approved', isoNow(), auth))) {
      // The signed document was never stored on a request, so nothing can use it: give its reservation back at once.
      if (deps.ledger) await deps.ledger.release(userId, spendLedgerRef(docHashOf('spend', auth))).catch(() => false)
      return err(409, 'request_not_found', 'That request was decided in another window. Nothing more was done.')
    }
    return { status: 200, body: { ok: true, plan: res.body.plan, expiresAt: auth.expiresAt, maxSpendUsd: auth.maxSpendUsd, ...(res.body.usage ? { usage: res.body.usage } : {}) } }
  }

  async function rejectAgentSpend(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    if (!deps.agent) return notAgent()
    const planHash = body.planHash
    if (typeof planHash !== 'string' || !SAFE_ID.test(planHash)) return err(400, 'bad_request', 'planHash is required.')
    const ok = await deps.agent.requests.decide(userId, planHash, 'rejected', isoNow())
    return ok ? { status: 200, body: { ok: true } } : err(404, 'request_not_found', 'That request is gone, was already decided, or has expired.')
  }

  const jobView = (j: AgentJob) => ({ jobId: j.jobId, planHash: j.planHash, status: jobStatusForAgent(j, now()), createdAt: j.createdAt })

  async function listAgentJobs(userId: string): Promise<HttpResult> {
    if (!deps.agent) return notAgent()
    await sweep(userId)
    const open = await deps.agent.jobs.listOpen(userId)
    return { status: 200, body: { ok: true, jobs: open.filter((j) => j.status === 'queued').map(jobView) } }
  }

  /** Hands ONE queued job to the customer's browser, after re-checking everything the server can: nothing is sent from here. */
  async function claimAgentJob(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    if (!deps.agent) return notAgent()
    const jobId = body.jobId
    if (typeof jobId !== 'string' || !SAFE_ID.test(jobId)) return err(400, 'bad_request', 'jobId is required.')
    const job = await deps.agent.jobs.get(userId, jobId)
    if (!job || job.status !== 'queued') return err(404, 'job_not_found', 'That job is not waiting to run.')
    const t = now()
    const auth = job.authorization
    const built = buildPlanFromRequest(singlePlanBody(job.request), userId, limits)
    const reason =
      auth?.approvedBy !== userId ? 'authorization_user'
      : !(Date.parse(String(auth.expiresAt)) > t) ? 'authorization_expired'
      : !built.ok || built.plan.planHash !== job.planHash || auth.planHash !== job.planHash ? 'plan_mismatch'
      : docHashOf('spend', auth) !== job.authHash ? 'authorization_mismatch'
      : null
    if (reason || !built.ok) {
      await deps.agent.jobs.finish(userId, jobId, 'queued', 'failed', { error: reason ?? 'plan_mismatch' }, iso(t))
      // Refused before anything was handed to a browser: nothing was sent, so the reservation goes back (expiry and a request that no longer matches its plan).
      if ((reason === 'authorization_expired' || reason === 'plan_mismatch') && deps.ledger) await deps.ledger.release(userId, spendLedgerRef(job.authHash)).catch(() => false)
      return err(409, 'job_not_runnable', 'This job can no longer run, so nothing was sent.', { reason })
    }
    if (!(await deps.agent.jobs.claim(userId, jobId, iso(t)))) return err(409, 'job_already_claimed', 'Another window already took this job.')
    // The host's own single-use mark: the row must be one this host issued to this user, unexpired and unused. Only the one claim that won
    // above gets here, so the authorization can start at most one job on any path.
    if (!(await deps.store.consume('spend', auth, 'agent_job'))) {
      await deps.agent.jobs.finish(userId, jobId, 'running', 'failed', { error: 'authorization_not_redeemable' }, iso(t))
      if (deps.ledger) await deps.ledger.release(userId, spendLedgerRef(job.authHash)).catch(() => false)
      return err(409, 'job_not_runnable', 'This job can no longer run, so nothing was sent.', { reason: 'authorization_not_redeemable' })
    }
    // The browser rebuilds the plan itself from the request and the same MuAPI planner; the authorization is the one the host signed.
    return { status: 200, body: { ok: true, job: { jobId, planHash: job.planHash, request: job.request, authorization: auth, plan: built.summary } } }
  }

  async function reportAgentJob(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    if (!deps.agent) return notAgent()
    const jobId = body.jobId
    const outcome = body.outcome
    if (typeof jobId !== 'string' || !SAFE_ID.test(jobId) || (outcome !== 'succeeded' && outcome !== 'failed' && outcome !== 'not_started')) return err(400, 'bad_request', 'jobId and outcome (succeeded | failed | not_started) are required.')
    const job = await deps.agent.jobs.get(userId, jobId)
    if (!job || job.status !== 'running') return err(404, 'job_not_found', 'That job is not running.')
    const urls = Array.isArray(body.outputUrls) ? body.outputUrls.filter((u): u is string => typeof u === 'string' && u.length <= 2048).flatMap((u) => { try { const x = new URL(u); if (x.protocol !== 'https:') return []; x.username = ''; x.password = ''; return [x.toString()] } catch { return [] } }).slice(0, 10) : []
    const code = typeof body.error === 'string' && /^[a-z0-9_]{1,40}$/.test(body.error) ? body.error : 'generation_failed'
    const to: 'succeeded' | 'failed' = outcome === 'succeeded' && urls.length ? 'succeeded' : 'failed'
    const error = to === 'succeeded' ? null : outcome === 'succeeded' ? 'no_output' : outcome === 'not_started' ? 'not_started' : code
    if (!(await deps.agent.jobs.finish(userId, jobId, 'running', to, { outputUrls: to === 'succeeded' ? urls : [], error }, isoNow()))) return err(409, 'job_not_running', 'That job already finished.')
    // Only a request that never reached the provider gives its reservation back: a failed call may still have been billed.
    if (outcome === 'not_started' && deps.ledger) await deps.ledger.release(userId, spendLedgerRef(job.authHash)).catch(() => false)
    return { status: 200, body: { ok: true, status: to } }
  }

  /**
   * The customer settles a job their browser took and never reported on (status `uncertain`: running for more than JOB_UNCERTAIN_AFTER_MS).
   *   `not_started`  the customer is sure nothing was sent: the job is closed as failed and its budget is given back.
   *   `ran`          it was (or may have been) sent: the job is closed as failed, the budget stays counted for that day and month.
   * Only a running job past the uncertain age can be settled, so an active job in another tab cannot be released from under it, and only
   * by the authenticated owner. Compare-and-swap: a report that arrives first wins and this answers 409.
   */
  async function resolveAgentJob(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    if (!deps.agent) return notAgent()
    const jobId = body.jobId
    const outcome = body.outcome
    if (typeof jobId !== 'string' || !SAFE_ID.test(jobId) || (outcome !== 'not_started' && outcome !== 'ran')) return err(400, 'bad_request', 'jobId and outcome (not_started | ran) are required.')
    const job = await deps.agent.jobs.get(userId, jobId)
    if (!job || job.status !== 'running') return err(404, 'job_not_found', 'That job is not waiting for an answer.')
    if (jobStatusForAgent(job, now()) !== 'uncertain') return err(409, 'job_not_uncertain', `That job started less than ${Math.round(JOB_UNCERTAIN_AFTER_MS / 60_000)} minutes ago. Give it time to report before you decide.`)
    const error = outcome === 'not_started' ? 'marked_not_started' : 'marked_ran'
    if (!(await deps.agent.jobs.finish(userId, jobId, 'running', 'failed', { error }, isoNow()))) return err(409, 'job_not_running', 'That job already finished.')
    if (outcome === 'not_started' && deps.ledger) await deps.ledger.release(userId, spendLedgerRef(job.authHash)).catch(() => false)
    return { status: 200, body: { ok: true, status: 'failed', budget: outcome === 'not_started' ? 'released' : 'kept', ...(deps.ledger ? { usage: await deps.ledger.usage(userId) } : {}) } }
  }

  return {
    limits,
    /** Release expired or abandoned agent reservations for this customer (also run by list/approve). Never throws; null when agent spending is off. Used by the paid bridge-token mint. */
    sweepAgentReservations: (userId: string, opts: { force?: boolean } = {}) => sweep(userId, opts.force === true),
    async handle(userId: string, body: unknown): Promise<HttpResult> {
      if (typeof userId !== 'string' || !isHumanPrincipal(userId)) return err(401, 'not_signed_in', 'Sign in first.')
      if (!isObj(body)) return err(400, 'bad_request', 'The body must be a JSON object.')
      const action = typeof body.action === 'string' ? body.action : ''
      let res: HttpResult
      try {
        if (action === 'approve_publish') res = await approvePublish(userId, body)
        else if (action === 'approve_native_publish') res = await approveNativePublish(userId, body)
        else if (action === 'approve_native_reply') res = await approveNativeAction('reply', userId, body)
        else if (action === 'approve_native_like') res = await approveNativeAction('like', userId, body)
        else if (action === 'approve_native_delete') res = await approveNativeAction('delete', userId, body)
        else if (action === 'approve_native_thread') res = await approveNativeAction('thread', userId, body)
        else if (action === 'preview_spend') res = await previewSpend(userId, body)
        else if (action === 'approve_spend') res = await approveSpend(userId, body)
        else if (action === 'redeem') res = await redeem(userId, body)
        else if (action === 'list_agent_spend') res = await listAgentSpend(userId)
        else if (action === 'approve_agent_spend') res = await approveAgentSpend(userId, body)
        else if (action === 'reject_agent_spend') res = await rejectAgentSpend(userId, body)
        else if (action === 'list_agent_jobs') res = await listAgentJobs(userId)
        else if (action === 'claim_agent_job') res = await claimAgentJob(userId, body)
        else if (action === 'report_agent_job') res = await reportAgentJob(userId, body)
        else if (action === 'resolve_agent_job') res = await resolveAgentJob(userId, body)
        else res = err(400, 'unknown_action', 'Unknown action.')
      } catch (e) {
        // Persistence / infrastructure failure: nothing was approved. The host maps a throw to 503; no detail is returned.
        deps.audit?.({ action, userId, outcome: 'refused', code: 'store_error' })
        throw e
      }
      const okBody = res.body.ok === true
      const errCode = !okBody ? String((res.body.error as { code?: string } | undefined)?.code ?? '') : undefined
      const subject = okBody
        ? String((res.body.approval as { postId?: string } | undefined)?.postId ?? (res.body.authorization as { planHash?: string } | undefined)?.planHash ?? '')
        : undefined
      deps.audit?.({ action, userId, outcome: okBody ? (action === 'redeem' ? 'redeemed' : 'issued') : 'refused', code: errCode, subject })
      return res
    },
  }
}
