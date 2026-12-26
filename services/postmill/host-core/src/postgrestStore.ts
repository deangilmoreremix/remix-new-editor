/**
 * `ApprovalRowStore` over Supabase PostgREST with the SERVICE ROLE key (table `public.postmill_approvals`, see
 * supabase/migrations/20261216120000_postmill_approvals.sql in each host). Both hosts already persist through Supabase, and
 * the single-use guarantee is one conditional PATCH, atomic in Postgres:
 *   PATCH ?kind=eq.K&doc_hash=eq.H&clerk_user_id=eq.U&used_at=is.null&expires_at=gt.NOW   Prefer: return=representation
 * Exactly one concurrent caller gets a row back.
 * Environment: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL / VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY (server only).
 */
import { ApprovalConfigError, type ApprovalKind, type ApprovalRow, type ApprovalRowStore } from './types'

export const APPROVALS_TABLE = 'postmill_approvals'

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>

export interface PostgrestConfig {
  url: string
  serviceKey: string
  fetchImpl?: FetchLike
}

export function postgrestConfigFromEnv(env: Record<string, string | undefined> = process.env): { url: string; serviceKey: string } {
  const url = String(env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '')
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) throw new ApprovalConfigError('SUPABASE_URL is not set to an https origin.')
  if (!serviceKey) throw new ApprovalConfigError('SUPABASE_SERVICE_ROLE_KEY is not set.')
  return { url, serviceKey }
}

const SAFE = /^[A-Za-z0-9_-]{1,200}$/
const toRow = (r: any): ApprovalRow => ({
  kind: r.kind,
  docHash: r.doc_hash,
  userId: r.clerk_user_id,
  subject: r.subject,
  doc: r.doc,
  signature: r.signature,
  issuedAt: r.issued_at,
  expiresAt: r.expires_at,
  usedAt: r.used_at ?? null,
  usedBy: r.used_by ?? null,
})

export function createPostgrestApprovalRows(cfg: PostgrestConfig): ApprovalRowStore {
  const doFetch: FetchLike = cfg.fetchImpl ?? ((url, init) => fetch(url, init as RequestInit) as any)
  const call = async (path: string, method: string, body?: unknown, prefer?: string) => {
    const res = await doFetch(`${cfg.url}/rest/v1/${path}`, {
      method,
      headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, ok: res.ok, data: text ? JSON.parse(text) : null }
  }
  const failed = (what: string, status: number) => Object.assign(new Error(`${what} failed (HTTP ${status})`), { status })
  return {
    async insert(row) {
      const r = await call(APPROVALS_TABLE, 'POST', {
        kind: row.kind, doc_hash: row.docHash, clerk_user_id: row.userId, subject: row.subject, doc: row.doc, signature: row.signature,
        issued_at: row.issuedAt, expires_at: row.expiresAt,
      }, 'return=minimal')
      if (r.status === 409) return false
      if (!r.ok) throw failed('approval insert', r.status)
      return true
    },
    async get(kind, docHash) {
      if (!SAFE.test(docHash)) return null
      const r = await call(`${APPROVALS_TABLE}?kind=eq.${kind}&doc_hash=eq.${docHash}&select=*&limit=1`, 'GET')
      if (!r.ok) throw failed('approval lookup', r.status)
      return Array.isArray(r.data) && r.data[0] ? toRow(r.data[0]) : null
    },
    async findUnused(kind, userId, subject, nowIso) {
      if (!SAFE.test(subject) || !userId || userId.length > 200) return null
      const q = `kind=eq.${kind}&clerk_user_id=eq.${encodeURIComponent(userId)}&subject=eq.${encodeURIComponent(subject)}&used_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}&order=issued_at.desc&select=*&limit=1`
      const r = await call(`${APPROVALS_TABLE}?${q}`, 'GET')
      if (!r.ok) throw failed('approval lookup', r.status)
      return Array.isArray(r.data) && r.data[0] ? toRow(r.data[0]) : null
    },
    async markUsed(kind: ApprovalKind, docHash, userId, nowIso, usedBy) {
      if (!SAFE.test(docHash)) return false
      const q = `kind=eq.${kind}&doc_hash=eq.${docHash}&clerk_user_id=eq.${encodeURIComponent(userId)}&used_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}`
      const r = await call(`${APPROVALS_TABLE}?${q}`, 'PATCH', { used_at: nowIso, used_by: usedBy.slice(0, 80) }, 'return=representation')
      if (!r.ok) throw failed('approval consume', r.status)
      return Array.isArray(r.data) && r.data.length === 1
    },
  }
}
