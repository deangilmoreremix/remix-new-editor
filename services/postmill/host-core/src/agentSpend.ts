/**
 * Agent spend requests and agent generation jobs: the two records that connect an agent in Postmill to the customer's approval
 * screen and to the customer's browser.
 *
 * Flow (the key never leaves the browser, see docs/postmill/AGENT_TOOLS_HOOK.md "Slice D"):
 *   1. The agent calls `smartvideoMuapiGenerate`. The tool's plan step stores the FULL request here as a pending spend request
 *      (the tool's own reply carries only the plan hash and a summary; the host needs the whole request to recompute the same hash).
 *   2. The customer opens SmartSocial, sees the request (model, prompt, estimate recomputed by the host, a spending limit they set)
 *      and approves or rejects it. Approving runs the SAME `approve_spend` code with the stored request, so the signed
 *      authorization is for exactly the plan hash the tool computed (`singlePlanBody` below is that mapping, and it is tested).
 *   3. The agent calls the tool again. The tool finds the approval, consumes it once, and hands the job over: it is stored as a
 *      QUEUED job. Nothing is sent to MuAPI from the server.
 *   4. The customer's browser (the SmartSocial page, which holds the customer's own MuAPI key) claims the job, sends the one
 *      request through the existing MuAPI client, and reports the result. The agent reads it with `smartvideoMuapiJobStatus`.
 * A job runs only if its authorization was issued by this host to this user, is unexpired and matches the plan recomputed from the
 * stored request (checked again at claim time), and only one claim can win.
 */
import type { GenerationRequest } from '../../muapi/src/capabilities'
import type { SpendAuthorization } from '../../muapi/src/spend'
import { createPostmillSchemaCaller, type LedgerPostgrestConfig } from './spendLedger'

/** The `buildPlanFromRequest` body of ONE paid job. The tool's plan (`buildSingleGenerationPlan`) is `planGeneration` over the same row key. */
export const SINGLE_ROW_KEY = 'r0'
export function singlePlanBody(request: GenerationRequest): Record<string, unknown> {
  return { mode: 'full', requests: [{ rowKey: SINGLE_ROW_KEY, request }] }
}

export type AgentRequestStatus = 'pending' | 'approved' | 'rejected' | 'consumed'
export interface AgentSpendRequest {
  userId: string
  planHash: string
  request: GenerationRequest
  /** What the tool said it was doing, e.g. "Generate video with kling (paid)". Display only; the screen shows the recomputed plan. */
  summary: string
  /** The quote the tool saw. Display only; the screen shows the host's own recomputation. */
  quotedUsd: number | null
  status: AgentRequestStatus
  /** Set when the customer approved: the host-signed authorization for exactly this plan hash (never sent to a browser or an agent). */
  authorization?: SpendAuthorization | null
  createdAt: string
  expiresAt: string
}
export const AGENT_REQUEST_TTL_MS = 60 * 60_000

/** What the Postmill side may do: propose, and nothing else. */
export interface AgentSpendRequestWriter {
  /** Records a proposal as pending. An approved, unexpired request for the same plan hash is left alone (its authorization exists). */
  put(req: AgentSpendRequest): Promise<void>
  /** The unused, unexpired authorization the customer approved for exactly this plan hash, or null. Read only. */
  findApproved(userId: string, planHash: string, nowIso: string): Promise<SpendAuthorization | null>
  /** Atomic single use on the Postmill side: true for exactly one caller, only for this exact authorization. The host marks its own row used at claim time. */
  consume(userId: string, planHash: string, authorization: SpendAuthorization, nowIso: string): Promise<boolean>
}
/** What the host side does with proposals. */
export interface AgentSpendRequestStore extends AgentSpendRequestWriter {
  listPending(userId: string, nowIso: string): Promise<AgentSpendRequest[]>
  get(userId: string, planHash: string): Promise<AgentSpendRequest | null>
  /** Atomic: true only for the caller that moved a pending, unexpired request to `to`. */
  decide(userId: string, planHash: string, to: 'approved' | 'rejected', nowIso: string, authorization?: SpendAuthorization): Promise<boolean>
  /** Newest requests that still carry a signed authorization (any status), at most `limit`. Read only: the reservation sweep uses it to learn when an unused authorization expires. */
  listWithAuthorization(userId: string, limit: number): Promise<AgentSpendRequest[]>
}

export type AgentJobStatus = 'queued' | 'running' | 'succeeded' | 'failed'
export interface AgentJob {
  jobId: string
  userId: string
  planHash: string
  /** `docHashOf('spend', authorization)`: one authorization starts at most one job (unique in the table). */
  authHash: string
  request: GenerationRequest
  authorization: SpendAuthorization
  status: AgentJobStatus
  outputUrls: string[]
  /** A short code, never a provider message. */
  error: string | null
  estimatedUsd: number | null
  createdAt: string
  updatedAt: string
}
export interface AgentJobWriter {
  /** False when this authorization already started a job. */
  enqueue(job: AgentJob): Promise<boolean>
  get(userId: string, jobId: string): Promise<AgentJob | null>
}
export interface AgentJobStore extends AgentJobWriter {
  listOpen(userId: string): Promise<AgentJob[]>
  /** The one job a given authorization started (auth_hash is unique), or null. */
  getByAuthHash(userId: string, authHash: string): Promise<AgentJob | null>
  /** Atomic queued -> running: true for exactly one caller. */
  claim(userId: string, jobId: string, nowIso: string): Promise<boolean>
  /** Atomic running (or queued, for a refusal) -> final. */
  finish(userId: string, jobId: string, from: 'queued' | 'running', to: 'succeeded' | 'failed', patch: { outputUrls?: string[]; error?: string | null }, nowIso: string): Promise<boolean>
}

/** A job that has been running this long without a report may or may not have been billed: the agent is told `uncertain`. */
export const JOB_UNCERTAIN_AFTER_MS = 15 * 60_000

export function jobStatusForAgent(job: AgentJob, nowMs: number): 'queued' | 'submitted' | 'succeeded' | 'failed' | 'uncertain' {
  if (job.status === 'queued') return 'queued'
  if (job.status === 'succeeded') return 'succeeded'
  if (job.status === 'failed') return 'failed'
  return nowMs - Date.parse(job.updatedAt) > JOB_UNCERTAIN_AFTER_MS ? 'uncertain' : 'submitted'
}

const sortKeys = (v: unknown): unknown => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sortKeys(x)])) : v)

// ---- in memory (TESTS AND LOCAL DEV ONLY) -----------------------------------------------------------------------------------
export function createInMemoryAgentStores(opts: { now?: () => number } = {}) {
  const now = opts.now ?? Date.now
  const reqs = new Map<string, AgentSpendRequest>()
  const jobs = new Map<string, AgentJob>()
  const rk = (u: string, h: string) => `${u}|${h}`
  const requests: AgentSpendRequestStore & { all: Map<string, AgentSpendRequest> } = {
    all: reqs,
    async put(r) {
      const k = rk(r.userId, r.planHash)
      const prev = reqs.get(k)
      // An approved request stays approved (its authorization exists); anything else is replaced by the new proposal.
      if (prev && prev.status === 'approved' && Date.parse(prev.expiresAt) > now()) return
      reqs.set(k, { ...r, status: 'pending' })
    },
    async findApproved(u, h, nowIso) {
      const r = reqs.get(rk(u, h))
      if (!r || r.status !== 'approved' || !r.authorization || !(Date.parse(r.authorization.expiresAt) > Date.parse(nowIso))) return null
      return { ...r.authorization }
    },
    async consume(u, h, auth, nowIso) {
      const r = reqs.get(rk(u, h))
      if (!r || r.status !== 'approved' || !r.authorization || !(Date.parse(r.authorization.expiresAt) > Date.parse(nowIso))) return false
      if (JSON.stringify(sortKeys(r.authorization)) !== JSON.stringify(sortKeys(auth))) return false
      r.status = 'consumed'
      return true
    },
    async listPending(u, nowIso) { return [...reqs.values()].filter((r) => r.userId === u && r.status === 'pending' && Date.parse(r.expiresAt) > Date.parse(nowIso)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map((r) => ({ ...r })) },
    async get(u, h) { const r = reqs.get(rk(u, h)); return r ? { ...r } : null },
    async listWithAuthorization(u, limit) { return [...reqs.values()].filter((r) => r.userId === u && !!r.authorization).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, limit).map((r) => ({ ...r })) },
    async decide(u, h, to, nowIso, authorization) {
      const r = reqs.get(rk(u, h))
      if (!r || r.status !== 'pending' || !(Date.parse(r.expiresAt) > Date.parse(nowIso))) return false
      r.status = to
      if (to === 'approved') r.authorization = authorization ?? null
      return true
    },
  }
  const store: AgentJobStore & { all: Map<string, AgentJob> } = {
    all: jobs,
    async enqueue(j) {
      for (const x of jobs.values()) if (x.authHash === j.authHash) return false
      if (jobs.has(j.jobId)) return false
      jobs.set(j.jobId, { ...j }); return true
    },
    async get(u, id) { const j = jobs.get(id); return j && j.userId === u ? { ...j } : null },
    async listOpen(u) { return [...jobs.values()].filter((j) => j.userId === u && (j.status === 'queued' || j.status === 'running')).map((j) => ({ ...j })) },
    async getByAuthHash(u, h) { for (const j of jobs.values()) if (j.userId === u && j.authHash === h) return { ...j }; return null },
    async claim(u, id, nowIso) { const j = jobs.get(id); if (!j || j.userId !== u || j.status !== 'queued') return false; j.status = 'running'; j.updatedAt = nowIso; return true },
    async finish(u, id, from, to, patch, nowIso) {
      const j = jobs.get(id)
      if (!j || j.userId !== u || j.status !== from) return false
      j.status = to; j.outputUrls = patch.outputUrls ?? j.outputUrls; j.error = patch.error ?? null; j.updatedAt = nowIso
      return true
    },
  }
  return { requests, jobs: store }
}

// ---- PostgREST (host side, service role, schema `postmill`) -------------------------------------------------------------------
const failed = (what: string, status: number) => Object.assign(new Error(`${what} failed (HTTP ${status})`), { status })
const enc = encodeURIComponent
const SAFE = /^[A-Za-z0-9_.:@-]{1,200}$/

const toRequest = (r: any): AgentSpendRequest => ({ userId: r.user_id, planHash: r.plan_hash, request: r.request, summary: r.summary, authorization: r.authorization ?? null, quotedUsd: r.quoted_usd === null || r.quoted_usd === undefined ? null : Number(r.quoted_usd), status: r.status, createdAt: r.created_at, expiresAt: r.expires_at })
const toJob = (r: any): AgentJob => ({
  jobId: r.job_id, userId: r.user_id, planHash: r.plan_hash, authHash: r.auth_hash, request: r.request, authorization: r.authorization, status: r.status,
  outputUrls: Array.isArray(r.output_urls) ? r.output_urls : [], error: r.error ?? null, estimatedUsd: r.estimated_usd === null || r.estimated_usd === undefined ? null : Number(r.estimated_usd),
  createdAt: r.created_at, updatedAt: r.updated_at,
})

export function createPostgrestAgentStores(cfg: LedgerPostgrestConfig) {
  const call = createPostmillSchemaCaller(cfg)
  const requests: AgentSpendRequestStore = {
    async put(r) {
      // Upsert on (user_id, plan_hash); an approved, unexpired row is left alone (ignore-duplicates), anything else is replaced.
      const existing = await call(`agent_spend_request?user_id=eq.${enc(r.userId)}&plan_hash=eq.${enc(r.planHash)}&select=status,expires_at&limit=1`, 'GET')
      if (!existing.ok) throw failed('agent request read', existing.status)
      const row = Array.isArray(existing.data) ? (existing.data[0] as { status: string; expires_at: string } | undefined) : undefined
      const body = { user_id: r.userId, plan_hash: r.planHash, request: r.request, summary: r.summary, quoted_usd: r.quotedUsd, status: 'pending', created_at: r.createdAt, expires_at: r.expiresAt }
      if (!row) {
        const ins = await call('agent_spend_request', 'POST', body, 'return=minimal')
        if (!ins.ok && ins.status !== 409) throw failed('agent request insert', ins.status)
        return
      }
      if (row.status === 'approved' && Date.parse(row.expires_at) > Date.now()) return
      const upd = await call(`agent_spend_request?user_id=eq.${enc(r.userId)}&plan_hash=eq.${enc(r.planHash)}`, 'PATCH', body, 'return=minimal')
      if (!upd.ok) throw failed('agent request update', upd.status)
    },
    async findApproved() { return null },   // host side never needs it; the Postmill side reads through pgAgentStores
    async consume() { return false },

    async listPending(u, nowIso) {
      const r = await call(`agent_spend_request?user_id=eq.${enc(u)}&status=eq.pending&expires_at=gt.${enc(nowIso)}&order=created_at.desc&limit=20&select=*`, 'GET')
      if (!r.ok) throw failed('agent request list', r.status)
      return Array.isArray(r.data) ? r.data.map(toRequest) : []
    },
    async get(u, h) {
      if (!SAFE.test(h)) return null
      const r = await call(`agent_spend_request?user_id=eq.${enc(u)}&plan_hash=eq.${enc(h)}&select=*&limit=1`, 'GET')
      if (!r.ok) throw failed('agent request read', r.status)
      return Array.isArray(r.data) && r.data[0] ? toRequest(r.data[0]) : null
    },
    async listWithAuthorization(u, limit) {
      const r = await call(`agent_spend_request?user_id=eq.${enc(u)}&authorization=not.is.null&order=created_at.desc&limit=${Math.max(1, Math.min(100, Math.floor(limit)))}&select=*`, 'GET')
      if (!r.ok) throw failed('agent request list', r.status)
      return Array.isArray(r.data) ? r.data.map(toRequest) : []
    },
    async decide(u, h, to, nowIso, authorization) {
      if (!SAFE.test(h)) return false
      const r = await call(`agent_spend_request?user_id=eq.${enc(u)}&plan_hash=eq.${enc(h)}&status=eq.pending&expires_at=gt.${enc(nowIso)}`, 'PATCH', { status: to, ...(to === 'approved' ? { authorization: authorization ?? null } : {}) }, 'return=representation')
      if (!r.ok) throw failed('agent request decide', r.status)
      return Array.isArray(r.data) && r.data.length === 1
    },
  }
  const jobs: AgentJobStore = {
    async enqueue(j) {
      const r = await call('agent_generation_job', 'POST', {
        job_id: j.jobId, user_id: j.userId, plan_hash: j.planHash, auth_hash: j.authHash, request: j.request, authorization: j.authorization,
        status: 'queued', output_urls: [], estimated_usd: j.estimatedUsd, created_at: j.createdAt, updated_at: j.updatedAt,
      }, 'return=minimal')
      if (r.status === 409) return false
      if (!r.ok) throw failed('agent job insert', r.status)
      return true
    },
    async get(u, id) {
      if (!SAFE.test(id)) return null
      const r = await call(`agent_generation_job?user_id=eq.${enc(u)}&job_id=eq.${enc(id)}&select=*&limit=1`, 'GET')
      if (!r.ok) throw failed('agent job read', r.status)
      return Array.isArray(r.data) && r.data[0] ? toJob(r.data[0]) : null
    },
    async listOpen(u) {
      const r = await call(`agent_generation_job?user_id=eq.${enc(u)}&status=in.(queued,running)&order=created_at.asc&limit=20&select=*`, 'GET')
      if (!r.ok) throw failed('agent job list', r.status)
      return Array.isArray(r.data) ? r.data.map(toJob) : []
    },
    async getByAuthHash(u, h) {
      if (!SAFE.test(h)) return null
      const r = await call(`agent_generation_job?user_id=eq.${enc(u)}&auth_hash=eq.${enc(h)}&select=*&limit=1`, 'GET')
      if (!r.ok) throw failed('agent job read', r.status)
      return Array.isArray(r.data) && r.data[0] ? toJob(r.data[0]) : null
    },
    async claim(u, id, nowIso) {
      if (!SAFE.test(id)) return false
      const r = await call(`agent_generation_job?user_id=eq.${enc(u)}&job_id=eq.${enc(id)}&status=eq.queued`, 'PATCH', { status: 'running', updated_at: nowIso }, 'return=representation')
      if (!r.ok) throw failed('agent job claim', r.status)
      return Array.isArray(r.data) && r.data.length === 1
    },
    async finish(u, id, from, to, patch, nowIso) {
      if (!SAFE.test(id)) return false
      const r = await call(`agent_generation_job?user_id=eq.${enc(u)}&job_id=eq.${enc(id)}&status=eq.${from}`, 'PATCH', { status: to, output_urls: patch.outputUrls ?? [], error: patch.error ?? null, updated_at: nowIso }, 'return=representation')
      if (!r.ok) throw failed('agent job finish', r.status)
      return Array.isArray(r.data) && r.data.length === 1
    },
  }
  return { requests, jobs }
}
