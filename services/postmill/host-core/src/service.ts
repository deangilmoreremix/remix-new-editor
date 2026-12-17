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
import { DEFAULT_PLAN_LIMITS, buildPlanFromRequest, type PlanLimits } from './plan'
import { verifyApprovalSignature, type ApprovalSigner } from './signing'
import type { HostApprovalStore } from './store'
import type { ApprovalKind, HttpResult } from './types'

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
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const err = (status: number, code: string, message: string, extra: Record<string, unknown> = {}): HttpResult => ({ status, body: { ok: false, error: { code, message, ...extra } } })
const iso = (ms: number) => new Date(ms).toISOString()
const isDuplicate = (e: unknown) => e instanceof Error && e.message === 'approval_already_issued'
const cents = (usd: number) => Math.ceil(Math.round(usd * 1e8) / 1e6) / 100

export function createApprovalService(deps: ApprovalServiceDeps) {
  const now = deps.now ?? Date.now
  const limits: ApprovalLimits = { ...DEFAULT_APPROVAL_LIMITS, ...(deps.limits ?? {}) }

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

  function planFor(userId: string, body: Record<string, unknown>) {
    return buildPlanFromRequest(isObj(body.plan) ? body.plan : body, userId, limits)
  }

  async function previewSpend(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
    const built = planFor(userId, body)
    if (!built.ok) return err(422, 'plan_invalid', built.message, { issues: built.issues })
    return { status: 200, body: { ok: true, plan: built.summary, maxSpendUsdLimit: limits.maxSpendUsd } }
  }

  async function approveSpend(userId: string, body: Record<string, unknown>): Promise<HttpResult> {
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
    try {
      await deps.store.issue('spend', authorization, signature)
    } catch (e) {
      if (!isDuplicate(e)) throw e
      return err(409, 'approval_already_issued', 'An identical authorization was just issued. Try again.')
    }
    return { status: 200, body: { ok: true, authorization, signature, plan: summary } }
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

  return {
    limits,
    async handle(userId: string, body: unknown): Promise<HttpResult> {
      if (typeof userId !== 'string' || !isHumanPrincipal(userId)) return err(401, 'not_signed_in', 'Sign in first.')
      if (!isObj(body)) return err(400, 'bad_request', 'The body must be a JSON object.')
      const action = typeof body.action === 'string' ? body.action : ''
      let res: HttpResult
      try {
        if (action === 'approve_publish') res = await approvePublish(userId, body)
        else if (action === 'approve_native_publish') res = await approveNativePublish(userId, body)
        else if (action === 'preview_spend') res = await previewSpend(userId, body)
        else if (action === 'approve_spend') res = await approveSpend(userId, body)
        else if (action === 'redeem') res = await redeem(userId, body)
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
