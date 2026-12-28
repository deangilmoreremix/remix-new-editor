/**
 * Browser-safe client of the host approval endpoint (remix: /.netlify/functions/postmill-approvals, OpenHiggsBolt:
 * /api/postmill/approvals). The server does all signing and recomputation; this only carries requests and responses.
 */
import type { PublishApproval } from '../../muapi/src/publish/types'
import type { SpendAuthorization } from '../../muapi/src/spend'
import type { PublishSummary } from './content'
import type { NativeActionApproval, NativeActionDisplay, NativeActionSummary } from '../../muapi/src/publish/nativeActionContent'
import type { NativePublishApproval, NativePublishDisplay, NativePublishSummary } from '../../muapi/src/publish/nativeContent'
import type { PlanSummary } from './plan'
import type { GenerationRequest } from '../../muapi/src/capabilities'
import type { LedgerUsage } from './spendLedger'

export class ApprovalRequestError extends Error {
  constructor(readonly code: string, message: string, readonly status: number, readonly details: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApprovalRequestError'
  }
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; credentials?: 'same-origin' | 'include' }) => Promise<{ status: number; text(): Promise<string> }>

export interface ApprovalClientOptions {
  endpoint: string
  /** Bearer token provider (remix: the Clerk session token). Omit for cookie sessions (OpenHiggsBolt). */
  getToken?: () => Promise<string | null | undefined>
  fetchImpl?: FetchLike
}

function createPoster(opts: ApprovalClientOptions) {
  const doFetch: FetchLike = opts.fetchImpl ?? ((url, init) => fetch(url, init as RequestInit) as any)
  return async function post<T>(payload: Record<string, unknown>): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    const token = opts.getToken ? await opts.getToken() : null
    if (opts.getToken && !token) throw new ApprovalRequestError('not_signed_in', 'Sign in to approve.', 401)
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await doFetch(opts.endpoint, { method: 'POST', headers, body: JSON.stringify(payload), credentials: 'same-origin' })
    const text = await res.text()
    let json: any
    try { json = text ? JSON.parse(text) : {} } catch { json = {} }
    if (res.status >= 200 && res.status < 300 && json?.ok === true) return json as T
    const e = json?.error ?? {}
    const { code, message, ...details } = e
    throw new ApprovalRequestError(String(code || (res.status === 401 ? 'not_signed_in' : 'request_failed')), String(message || `The approval request failed (${res.status}).`), res.status, details)
  }
}

type NativeActionExtra = { contentHash?: string; display?: NativeActionDisplay; ttlMinutes?: number }
type NativeActionResponse = { ok: true; approval: NativeActionApproval; summary: NativeActionSummary }

export function createApprovalClient(opts: ApprovalClientOptions) {
  const post = createPoster(opts)
  return {
    approvePublish: (content: Record<string, unknown>, extra: { contentHash?: string; ttlMinutes?: number } = {}) =>
      post<{ ok: true; approval: PublishApproval; summary: PublishSummary }>({ action: 'approve_publish', content, ...extra }),
    /** PUB-02: server-signed Publish Now approval for one native (Bluesky) post. `content` is what the Postmill server's preview returned. */
    approveNativePublish: (content: Record<string, unknown>, extra: { contentHash?: string; display?: NativePublishDisplay; ttlMinutes?: number } = {}) =>
      post<{ ok: true; approval: NativePublishApproval; summary: NativePublishSummary }>({ action: 'approve_native_publish', content, ...extra }),
    /**
     * PORT-FIX-02: server-signed approvals for ONE exact native action. `content` is what the Postmill server's preview returned (ids, text, items);
     * the host recomputes the hash and signs in a per-action domain. Nothing is performed by these calls.
     */
    approveNativeReply: (content: Record<string, unknown>, extra: NativeActionExtra = {}) => post<NativeActionResponse>({ action: 'approve_native_reply', content, ...extra }),
    approveNativeLike: (content: Record<string, unknown>, extra: NativeActionExtra = {}) => post<NativeActionResponse>({ action: 'approve_native_like', content, ...extra }),
    approveNativeDelete: (content: Record<string, unknown>, extra: NativeActionExtra = {}) => post<NativeActionResponse>({ action: 'approve_native_delete', content, ...extra }),
    approveNativeThread: (content: Record<string, unknown>, extra: NativeActionExtra = {}) => post<NativeActionResponse>({ action: 'approve_native_thread', content, ...extra }),
    previewSpend: (plan: Record<string, unknown>) => post<{ ok: true; plan: PlanSummary; maxSpendUsdLimit: number }>({ action: 'preview_spend', plan }),
    approveSpend: (plan: Record<string, unknown>, extra: { planHash?: string; maxSpendUsd?: number; acceptUnpriced?: boolean; ttlMinutes?: number } = {}) =>
      post<{ ok: true; authorization: SpendAuthorization; signature: string; plan: PlanSummary }>({ action: 'approve_spend', plan, ...extra }),
    redeem: async (kind: 'publish' | 'spend', document: PublishApproval | SpendAuthorization): Promise<boolean> => {
      try {
        await post({ action: 'redeem', kind, document })
        return true
      } catch (e) {
        if (e instanceof ApprovalRequestError && (e.code === 'approval_not_redeemable' || e.code === 'wrong_user')) return false
        throw e
      }
    },
  }
}
export type ApprovalClient = ReturnType<typeof createApprovalClient>

/** What the approval screen shows for one proposal an agent made (all recomputed by the server from the stored request). */
export interface AgentSpendView {
  planHash: string
  summary: string
  request: { model: string; prompt: string; aspectRatio?: string; resolution?: string; durationSeconds?: number; inputUrls: string[] }
  plan: PlanSummary
  createdAt: string
  expiresAt: string
}
/** A job this browser took and never reported on: the customer says whether it ran (the panel's "It ran" / "It did not run"). */
export interface AgentUncertainJob { jobId: string; planHash: string; startedAt: string; estimatedUsd: number | null; maxSpendUsd: number | null; model: string; prompt: string }
export interface AgentJobToRun { jobId: string; planHash: string; request: GenerationRequest; authorization: SpendAuthorization; plan: PlanSummary }

/**
 * The approval screen's and the job runner's calls (host-core approval service, actions list_agent_spend ... report_agent_job). Same
 * transport and errors as createApprovalClient. The signed authorization is never in an approve answer: it stays on the server until the
 * customer's browser claims the one job it belongs to.
 */
export function createAgentSpendClient(opts: ApprovalClientOptions) {
  const call = createPoster(opts)
  return {
    list: () => call<{ ok: true; requests: AgentSpendView[]; uncertainJobs?: AgentUncertainJob[]; maxSpendUsdPerCall: number; maxSpendUsdLimit: number; usage: LedgerUsage | null }>({ action: 'list_agent_spend' }),
    approve: (planHash: string, maxSpendUsd?: number) => call<{ ok: true; plan: PlanSummary; expiresAt: string; maxSpendUsd: number; usage: LedgerUsage | null }>({ action: 'approve_agent_spend', planHash, ...(maxSpendUsd === undefined ? {} : { maxSpendUsd }) }),
    reject: (planHash: string) => call<{ ok: true }>({ action: 'reject_agent_spend', planHash }),
    listJobs: () => call<{ ok: true; jobs: Array<{ jobId: string; planHash: string; status: string; createdAt: string }> }>({ action: 'list_agent_jobs' }),
    claimJob: (jobId: string) => call<{ ok: true; job: AgentJobToRun }>({ action: 'claim_agent_job', jobId }),
    resolveJob: (jobId: string, outcome: 'not_started' | 'ran') => call<{ ok: true; status: string; budget: 'released' | 'kept'; usage?: LedgerUsage }>({ action: 'resolve_agent_job', jobId, outcome }),
    reportJob: (jobId: string, outcome: 'succeeded' | 'failed' | 'not_started', extra: { outputUrls?: string[]; error?: string } = {}) => call<{ ok: true; status: string }>({ action: 'report_agent_job', jobId, outcome, ...extra }),
  }
}
export type AgentSpendClient = ReturnType<typeof createAgentSpendClient>

/**
 * MuAPI `verifyApproval` hook for the browser: the SERVER verifies the signature and atomically consumes the approval, so one
 * approval can be used for one Publish Now. (A false answer makes MuAPI refuse with `approval_signature_invalid`.)
 */
export const createRemoteRedeemVerifier = (client: ApprovalClient) => (approval: PublishApproval): Promise<boolean> => client.redeem('publish', approval)
