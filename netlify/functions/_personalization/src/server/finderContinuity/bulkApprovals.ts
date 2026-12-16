/**
 * Request validation and row mapping for the bulk-approvals route: what a person decided for each business in a
 * bulk personalization run. Pure, so every rule is unit-tested without a server or database.
 *
 * Imports are relative on purpose: the same file is mirrored byte for byte under netlify/functions/_personalization.
 * The review itself is cleaned by the SAME function the browser store uses, so the server can never keep a photo or
 * override the browser would have dropped.
 */
import { cleanReview } from '../../shared/personalization/bulkReviewStore'

export interface ApprovalSourceVideo { id: string; title: string; roles: string[] }
export interface ApprovalWrite {
  host: string
  campaignId: string
  sourceVideo: ApprovalSourceVideo | null
  review: ReturnType<typeof cleanReview>
  plan: Record<string, unknown> | null
  approved: boolean
  approvedAt: string | null
  /** The revision the caller last saw for this business; 0 means "I have never seen it". */
  expectedRevision: number
}
export interface ApprovalView {
  host: string
  campaignId: string
  sourceVideo: ApprovalSourceVideo | null
  review: ReturnType<typeof cleanReview>
  plan: Record<string, unknown> | null
  approved: boolean
  approvedAt: string | null
  revision: number
  updatedAt: string
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string }
export const MAX_APPROVALS_PER_CALL = 100

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const hasControl = (s: string) => /[\u0000-\u001f\u007f]/.test(s)
const clip = (v: unknown, n: number): string => (typeof v === 'string' && !hasControl(v) ? v.trim().slice(0, n) : '')
const HOST_RE = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/
const isoOrNull = (v: unknown): string | null => {
  if (typeof v !== 'string') return null
  const t = Date.parse(v)
  return Number.isFinite(t) ? new Date(Math.min(t, Date.now())).toISOString() : null
}

export function cleanHost(v: unknown): string | null {
  const h = typeof v === 'string' ? v.trim().toLowerCase().replace(/^www\./, '') : ''
  return h && HOST_RE.test(h) ? h : null
}

export function cleanSourceVideo(v: unknown): ApprovalSourceVideo | null {
  if (!isRecord(v)) return null
  const id = clip(v.id, 80)
  if (!id) return null
  const roles = Array.isArray(v.roles) ? v.roles.map((r) => clip(r, 40)).filter(Boolean).slice(0, 20) : []
  return { id, title: clip(v.title, 200), roles }
}

const URL_KEY = /(^|[a-z])(url|sourcepage|src|href)$/i
/**
 * The approved-plan snapshot is stored as sent, but only after a deep clamp: bounded depth, array length and string
 * length, and any link-like field must be an https URL or it is dropped. Nothing outside plain JSON survives.
 */
export function cleanPlanSnapshot(v: unknown, depth = 0): Record<string, unknown> | null {
  if (!isRecord(v)) return null
  const clamp = (x: unknown, d: number, key: string): unknown => {
    if (x === null || typeof x === 'boolean') return x
    if (typeof x === 'number') return Number.isFinite(x) ? x : undefined
    if (typeof x === 'string') {
      const s = x.slice(0, 500)
      if (URL_KEY.test(key) && !/^https:\/\/\S{1,480}$/i.test(s)) return undefined
      return s
    }
    if (d >= 4) return undefined
    if (Array.isArray(x)) return x.slice(0, 50).map((i) => clamp(i, d + 1, key)).filter((i) => i !== undefined)
    if (isRecord(x)) {
      const out: Record<string, unknown> = {}
      for (const [k, val] of Object.entries(x).slice(0, 40)) {
        if (k.length > 40 || hasControl(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue
        const c = clamp(val, d + 1, k)
        if (c !== undefined) out[k] = c
      }
      return out
    }
    return undefined
  }
  const out = clamp(v, depth, '') as Record<string, unknown>
  return Object.keys(out).length > 0 ? out : null
}

export function validateApprovalWrites(body: unknown): Result<ApprovalWrite[]> {
  if (!isRecord(body) || !Array.isArray(body.items)) return { ok: false, error: 'Body must be an object with an items array' }
  if (body.items.length === 0 || body.items.length > MAX_APPROVALS_PER_CALL) return { ok: false, error: `items must hold 1 to ${MAX_APPROVALS_PER_CALL} businesses` }
  const out: ApprovalWrite[] = []
  const seen = new Set<string>()
  for (const raw of body.items) {
    if (!isRecord(raw)) return { ok: false, error: 'Every item must be an object' }
    const host = cleanHost(raw.host)
    if (!host) return { ok: false, error: 'Every item needs a valid website host' }
    if (seen.has(host)) return { ok: false, error: `Host ${host} appears twice in one call` }
    seen.add(host)
    const rev = raw.expectedRevision === undefined ? 0 : raw.expectedRevision
    if (typeof rev !== 'number' || !Number.isInteger(rev) || rev < 0 || rev > 1_000_000) return { ok: false, error: 'expectedRevision must be a whole number from 0' }
    const review = cleanReview(raw.review)
    // "Approved" is derived from the cleaned review, never taken from the caller: an approval needs its signature.
    const approved = Boolean(review.approvedSig)
    out.push({
      host,
      campaignId: clip(raw.campaignId, 80),
      sourceVideo: cleanSourceVideo(raw.sourceVideo),
      review,
      plan: cleanPlanSnapshot(raw.plan),
      approved,
      approvedAt: approved ? isoOrNull(review.approvedAt) ?? isoOrNull(raw.approvedAt) ?? new Date().toISOString() : null,
      expectedRevision: rev,
    })
  }
  return { ok: true, value: out }
}

/** Public shape of a stored row. The review is cleaned again on the way out, so a hand-edited row cannot leak odd data. */
export function approvalFromRow(row: Record<string, unknown>): ApprovalView {
  return {
    host: String(row.host ?? ''),
    campaignId: String(row.campaign_id ?? ''),
    sourceVideo: cleanSourceVideo(row.source_video),
    review: cleanReview(row.review),
    plan: isRecord(row.plan) ? row.plan : null,
    approved: row.approved === true,
    approvedAt: typeof row.approved_at === 'string' ? row.approved_at : null,
    revision: typeof row.revision === 'number' ? row.revision : 1,
    updatedAt: String(row.updated_at ?? ''),
  }
}

export interface ApprovalOutcome { host: string; result: 'ok' | 'conflict'; current: ApprovalView | null }

/** Maps what the put_many RPC returned. A malformed entry is treated as a conflict, never as success. */
export function outcomesFromRpc(data: unknown): ApprovalOutcome[] {
  if (!Array.isArray(data)) return []
  return data.map((d) => {
    const o = isRecord(d) ? d : {}
    const row = isRecord(o.row) ? o.row : null
    return {
      host: String(o.host ?? ''),
      result: o.result === 'ok' ? 'ok' : 'conflict',
      current: row ? approvalFromRow(row) : null,
    }
  })
}
