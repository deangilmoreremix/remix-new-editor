/**
 * Browser-safe client of the host approval endpoint (remix: /.netlify/functions/postmill-approvals, OpenHiggsBolt:
 * /api/postmill/approvals). The server does all signing and recomputation; this only carries requests and responses.
 */
import type { PublishApproval } from '../../muapi/src/publish/types'
import type { SpendAuthorization } from '../../muapi/src/spend'
import type { PublishSummary } from './content'
import type { NativePublishApproval, NativePublishDisplay, NativePublishSummary } from '../../muapi/src/publish/nativeContent'
import type { PlanSummary } from './plan'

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

export function createApprovalClient(opts: ApprovalClientOptions) {
  const doFetch: FetchLike = opts.fetchImpl ?? ((url, init) => fetch(url, init as RequestInit) as any)
  async function post<T>(payload: Record<string, unknown>): Promise<T> {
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
  return {
    approvePublish: (content: Record<string, unknown>, extra: { contentHash?: string; ttlMinutes?: number } = {}) =>
      post<{ ok: true; approval: PublishApproval; summary: PublishSummary }>({ action: 'approve_publish', content, ...extra }),
    /** PUB-02: server-signed Publish Now approval for one native (Bluesky) post. `content` is what the Postmill server's preview returned. */
    approveNativePublish: (content: Record<string, unknown>, extra: { contentHash?: string; display?: NativePublishDisplay; ttlMinutes?: number } = {}) =>
      post<{ ok: true; approval: NativePublishApproval; summary: NativePublishSummary }>({ action: 'approve_native_publish', content, ...extra }),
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

/**
 * MuAPI `verifyApproval` hook for the browser: the SERVER verifies the signature and atomically consumes the approval, so one
 * approval can be used for one Publish Now. (A false answer makes MuAPI refuse with `approval_signature_invalid`.)
 */
export const createRemoteRedeemVerifier = (client: ApprovalClient) => (approval: PublishApproval): Promise<boolean> => client.redeem('publish', approval)
