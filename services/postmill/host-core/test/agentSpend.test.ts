import { describe, expect, it } from 'vitest'
import { AGENT_REQUEST_TTL_MS, createInMemoryAgentStores, createPostgrestAgentStores, jobStatusForAgent, singlePlanBody, type AgentJob } from '../src/agentSpend'
import { buildPlanFromRequest } from '../src/plan'
import { planGeneration } from '../../muapi/src/planner'

const REQ = { model: 'wan2.7-image-to-video', prompt: 'p', imageUrls: ['https://cdn.example.com/a.png'], durationSeconds: 5 }
const T = Date.parse('2026-12-26T10:00:00Z')

describe('agent spend request mapping', () => {
  it('the full plan request built from a stored request has the SAME hash the tool computes (tenant, mode, row key, request)', () => {
    const tool = planGeneration({ tenantId: 'user_a', mode: 'full', rowKeys: ['r0'], perRow: () => REQ, caps: { maxJobs: 1 } })
    const host = buildPlanFromRequest(singlePlanBody(REQ), 'user_a')
    expect(host.ok && host.plan.planHash).toBe(tool.planHash)
    // a different tenant, prompt or model is a different plan
    expect((buildPlanFromRequest(singlePlanBody(REQ), 'user_b') as any).plan.planHash).not.toBe(tool.planHash)
    expect((buildPlanFromRequest(singlePlanBody({ ...REQ, prompt: 'q' }), 'user_a') as any).plan.planHash).not.toBe(tool.planHash)
  })
})

describe('in-memory stores (the contract the database stores follow)', () => {
  const now = () => T
  const base = { userId: 'u', planHash: 'h', request: REQ, summary: 's', quotedUsd: 0.1, status: 'pending' as const, createdAt: new Date(T).toISOString(), expiresAt: new Date(T + AGENT_REQUEST_TTL_MS).toISOString() }
  const auth = { maxSpendUsd: 1, maxJobs: 1, approvedBy: 'u', approvedAt: new Date(T).toISOString(), expiresAt: new Date(T + 60_000).toISOString(), planHash: 'h' }
  it('decide is atomic and an approved request survives a repeated proposal; consume is single use and exact', async () => {
    const { requests } = createInMemoryAgentStores({ now })
    await requests.put(base)
    expect(await requests.decide('u', 'h', 'approved', new Date(T).toISOString(), auth)).toBe(true)
    expect(await requests.decide('u', 'h', 'rejected', new Date(T).toISOString())).toBe(false)
    await requests.put(base) // the agent asks again: the approval is kept
    expect(await requests.findApproved('u', 'h', new Date(T).toISOString())).toEqual(auth)
    expect(await requests.consume('u', 'h', { ...auth, maxSpendUsd: 2 }, new Date(T).toISOString())).toBe(false) // not this exact document
    expect(await requests.consume('u', 'h', auth, new Date(T).toISOString())).toBe(true)
    expect(await requests.consume('u', 'h', auth, new Date(T).toISOString())).toBe(false)
    expect(await requests.findApproved('u', 'h', new Date(T).toISOString())).toBeNull()
    await requests.put(base) // after use, a new proposal is pending again
    expect((await requests.listPending('u', new Date(T).toISOString()))).toHaveLength(1)
  })
  it('an expired authorization is neither found nor consumed, and users never see each other\'s requests', async () => {
    const { requests } = createInMemoryAgentStores({ now })
    await requests.put(base)
    await requests.decide('u', 'h', 'approved', new Date(T).toISOString(), auth)
    const later = new Date(T + 120_000).toISOString()
    expect(await requests.findApproved('u', 'h', later)).toBeNull()
    expect(await requests.consume('u', 'h', auth, later)).toBe(false)
    expect(await requests.listPending('other', new Date(T).toISOString())).toEqual([])
    expect(await requests.get('other', 'h')).toBeNull()
  })
  it('one winner among concurrent claims, and an authorization starts one job', async () => {
    const { jobs } = createInMemoryAgentStores({ now })
    const job: AgentJob = { jobId: 'j1', userId: 'u', planHash: 'h', authHash: 'a1', request: REQ, authorization: auth, status: 'queued', outputUrls: [], error: null, estimatedUsd: 0.1, createdAt: 'c', updatedAt: 'c' }
    expect(await jobs.enqueue(job)).toBe(true)
    expect(await jobs.enqueue({ ...job, jobId: 'j2' })).toBe(false)
    const wins = await Promise.all([jobs.claim('u', 'j1', 'n'), jobs.claim('u', 'j1', 'n'), jobs.claim('other', 'j1', 'n')])
    expect(wins.filter(Boolean)).toHaveLength(1)
    expect(await jobs.finish('u', 'j1', 'running', 'succeeded', { outputUrls: ['https://x.example.com/a'] }, 'n')).toBe(true)
    expect(await jobs.finish('u', 'j1', 'running', 'failed', {}, 'n')).toBe(false)
  })
  it('a running job nobody reported on becomes uncertain, never "failed" (it may have been billed)', () => {
    const j = { status: 'running', updatedAt: new Date(T).toISOString() } as AgentJob
    expect(jobStatusForAgent(j, T + 60_000)).toBe('submitted')
    expect(jobStatusForAgent(j, T + 16 * 60_000)).toBe('uncertain')
  })
})

describe('PostgREST agent stores (a fake server, NOT Supabase)', () => {
  it('use the postmill schema, atomic conditional PATCHes, and never match on an unsafe id', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = []
    const { requests, jobs } = createPostgrestAgentStores({
      url: 'https://x.example.com', serviceKey: 'svc',
      fetchImpl: async (url, init) => { calls.push({ url, ...init }); return { ok: true, status: 200, text: async () => (init.method === 'PATCH' ? JSON.stringify([{}]) : '[]') } },
    })
    expect(await requests.decide('u', 'h1', 'approved', '2026-12-26T10:00:00Z', { maxSpendUsd: 1 } as never)).toBe(true)
    expect(calls[0].url).toContain('status=eq.pending')
    expect(calls[0].url).toContain('expires_at=gt.')
    expect(JSON.parse(calls[0].body!)).toMatchObject({ status: 'approved', authorization: { maxSpendUsd: 1 } })
    expect(await jobs.claim('u', 'j1', 'n')).toBe(true)
    expect(calls[1].url).toContain('status=eq.queued')
    expect(await jobs.claim('u', "j1' or 1=1", 'n')).toBe(false)
    expect(await requests.get('u', 'a b&c')).toBeNull()
    expect(calls).toHaveLength(2)
    expect(calls.every((c) => c.headers['Accept-Profile'] === 'postmill')).toBe(true)
  })
})
