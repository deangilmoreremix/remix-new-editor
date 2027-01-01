/**
 * The composition root against its real neighbours: the agent-tools bundle, host-core's approval service and store, and the MuAPI
 * adapter with a FAKE transport. Nothing here reaches a network, a database, Clerk, MuAPI or a model. It proves the wiring, not the
 * live services.
 */
import { describe, expect, it, vi } from 'vitest'
import { IMG } from '../../muapi/test/helpers'
import { createInMemoryAgentStores } from '../../host-core/src/agentSpend'
import { createInMemoryLedgerStore } from '../../host-core/src/spendLedger'
import { makeHost } from '../../host-core/test/helpers'
import { createSmartVideoHttpFor } from '../src/smartvideoHttp'
import { bindMuapiPort, buildSingleGenerationPlan } from '../src/muapiPort'
import { buildHostDeps, createHostAgentTools, type HostAgentToolsConfig } from '../src/module'

const ALICE = { orgId: 'org_a', userId: 'user_alice' }
const BOB = { orgId: 'org_b', userId: 'user_bob' }
const ctx = (a = ALICE, extra: Record<string, string> = {}) => {
  const m = new Map<string, string>([['organization', JSON.stringify({ id: a.orgId })], ['user', JSON.stringify({ id: a.userId })], ['access', JSON.stringify({ mode: 'user' })], ...Object.entries(extra)])
  return { requestContext: { get: (k: string) => m.get(k), set: (k: string, v: string) => void m.set(k, v) } }
}
const identity = ((d: any) => d) as any

type Call = { url: string; method: string; headers: Record<string, string>; body?: string; redirect: string }
function fakeFetch(handler: (c: Call) => { status?: number; body?: unknown; text?: string; headers?: Record<string, string> } | Promise<any>) {
  const calls: Call[] = []
  const fetchImpl = async (url: string, init: any) => {
    const c = { url, method: init.method, headers: init.headers, body: init.body, redirect: init.redirect }
    calls.push(c)
    const r: any = await handler(c)
    return { status: r.status ?? 200, headers: { get: (n: string) => r.headers?.[n.toLowerCase()] ?? null }, text: async () => r.text ?? JSON.stringify(r.body ?? {}) }
  }
  return { calls, fetchImpl }
}
const tokens = (a: { userId: string }) => `tok_for_${a.userId}`

describe('smartvideoFor: the host API as one customer', () => {
  const make = (handler: Parameters<typeof fakeFetch>[0], over: Record<string, unknown> = {}) => {
    const f = fakeFetch(handler)
    return { ...f, forActor: createSmartVideoHttpFor({ baseUrl: 'https://app.example.com', mintActorToken: async (a) => tokens(a), fetchImpl: f.fetchImpl as any, ...over }) }
  }
  it('sends the actor\'s own bearer token to the fixed origin, never follows redirects, and returns parsed JSON', async () => {
    const h = make(() => ({ body: { pages: [] } }))
    const res = await h.forActor(ALICE).request({ method: 'GET', path: '/api/landing-pages' })
    expect(res).toEqual({ status: 200, body: { pages: [] }, headers: undefined })
    expect(h.calls[0]).toMatchObject({ url: 'https://app.example.com/api/landing-pages', method: 'GET', redirect: 'manual' })
    expect(h.calls[0].headers.Authorization).toBe('Bearer tok_for_user_alice')
  })
  it('two customers never share a token: each call mints for its own actor', async () => {
    const h = make(() => ({ body: {} }))
    await h.forActor(ALICE).request({ method: 'GET', path: '/api/landing-pages' })
    await h.forActor(BOB).request({ method: 'GET', path: '/api/landing-pages' })
    expect(h.calls.map((c) => c.headers.Authorization)).toEqual(['Bearer tok_for_user_alice', 'Bearer tok_for_user_bob'])
  })
  it('no token (or a failing minter) means no request at all', async () => {
    const none = make(() => ({}), { mintActorToken: async () => null })
    expect((await none.forActor(ALICE).request({ method: 'GET', path: '/api/landing-pages' })).status).toBe(401)
    expect(none.calls).toHaveLength(0)
    const boom = make(() => ({}), { mintActorToken: async () => { throw new Error('clerk down: sk_live_secret') } })
    expect((await boom.forActor(ALICE).request({ method: 'GET', path: '/api/landing-pages' })).status).toBe(401)
    expect(boom.calls).toHaveLength(0)
  })
  it('refuses any route or method that is not on the list, and a query cannot change the origin', async () => {
    const h = make(() => ({}))
    const c = h.forActor(ALICE)
    for (const req of [
      { method: 'GET', path: '/api/personalization/leads' }, { method: 'GET', path: '/api/landing-pages/abc' }, { method: 'GET', path: '//evil.example/api/landing-pages' },
      { method: 'GET', path: 'https://evil.example/api/landing-pages' }, { method: 'POST', path: '/api/landing-pages' }, { method: 'POST', path: '/api/outreach/campaigns' },
      { method: 'GET', path: '/api/personalization/find-businesses' }, { method: 'DELETE', path: '/api/landing-pages' },
    ] as any[]) await expect(c.request(req), `${req.method} ${req.path}`).rejects.toThrow(/not allowed/)
    expect(h.calls).toHaveLength(0)
  })
  it('allows exactly one POST: the free discovery search, with a JSON body', async () => {
    const h = make(() => ({ body: { ok: true, businesses: [] } }))
    await h.forActor(ALICE).request({ method: 'POST', path: '/api/personalization/find-businesses', body: { niche: 'cafe', location: 'Leeds' } })
    expect(h.calls[0]).toMatchObject({ method: 'POST', body: JSON.stringify({ niche: 'cafe', location: 'Leeds' }) })
    expect(h.calls[0].headers['Content-Type']).toBe('application/json')
  })
  it('a redirect is returned as is (not followed), an oversized body is a 502, a network failure is a generic 504 with no detail', async () => {
    expect((await make(() => ({ status: 302, text: '' })).forActor(ALICE).request({ method: 'GET', path: '/api/landing-pages' })).status).toBe(302)
    expect((await make(() => ({ text: 'x'.repeat(100) }), { maxBytes: 10 }).forActor(ALICE).request({ method: 'GET', path: '/api/landing-pages' })).status).toBe(502)
    const down = make(() => { throw new Error('connect ECONNREFUSED 10.0.0.1 token=tok_for_user_alice') })
    const r = await down.forActor(ALICE).request({ method: 'GET', path: '/api/landing-pages' })
    expect(r).toEqual({ status: 504, body: null })
  })
  it('passes Retry-After through and nothing else from the response headers', async () => {
    const h = make(() => ({ status: 429, headers: { 'retry-after': '30', 'set-cookie': 'a=b' } }))
    expect((await h.forActor(ALICE).request({ method: 'GET', path: '/api/landing-pages' })).headers).toEqual({ 'retry-after': '30' })
  })
  it('refuses an insecure, credentialed or path-carrying base URL, and an actor without ids', () => {
    for (const baseUrl of ['http://app.example.com', 'https://u:p@app.example.com', 'https://app.example.com/x', 'https://app.example.com/?a=1', 'nope']) {
      expect(() => createSmartVideoHttpFor({ baseUrl, mintActorToken: async () => 't' }), baseUrl).toThrow()
    }
    expect(() => createSmartVideoHttpFor({ baseUrl: 'http://localhost:3000', mintActorToken: async () => 't' })).toThrow()
    expect(() => createSmartVideoHttpFor({ baseUrl: 'http://localhost:3000', mintActorToken: async () => 't', allowInsecureLocalhost: true })).not.toThrow()
    const f = createSmartVideoHttpFor({ baseUrl: 'https://app.example.com', mintActorToken: async () => 't' })
    expect(() => f({ orgId: '', userId: 'u' })).toThrow()
    expect(() => f({ orgId: 'o', userId: 'x y' })).toThrow()
  })
})

const REQ = { kind: 'video' as const, model: 'wan2.7-image-to-video', prompt: 'A candle flickers', inputUrls: [IMG], params: { durationSeconds: 5 } }
const GEN = { model: REQ.model, prompt: REQ.prompt, imageUrls: [IMG], durationSeconds: 5 }

/** One in-memory world standing in for the database both sides share: the host approval service and the Postmill-side writers use the SAME stores. */
function world(over: { paid?: boolean; env?: Record<string, string> } = {}) {
  let clockOf: () => number = () => Date.now()
  const stores = createInMemoryAgentStores({ now: () => clockOf() })
  const ledgerStore = createInMemoryLedgerStore()
  const host = makeHost({ POSTMILL_SPEND_DAILY_CAP_USD: '1', POSTMILL_SPEND_MONTHLY_CAP_USD: '5', POSTMILL_AGENT_PAID_GENERATION: '1', POSTMILL_SUPABASE_FAKE: '1', SUPABASE_URL: 'https://x.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k', ...(over.env ?? {}) }, { ledgerStore, agentStores: stores })
  clockOf = () => host.clock.now()
  const port = bindMuapiPort({ requests: stores.requests, jobs: stores.jobs, paidGeneration: over.paid ?? true, now: () => host.clock.now() })
  return { host, stores, ledgerStore, port }
}

describe('MuAPI port: the customer\'s key never reaches the server', () => {
  it('plans and prices with no key anywhere, records the FULL request as a pending proposal, and its hash is the one the host signs for the same request', async () => {
    const w = world()
    const p = await w.port.plan(ALICE, REQ)
    expect(p).toMatchObject({ costUsd: 0.1, blockers: [] })
    const pending = await w.stores.requests.listPending(ALICE.userId, new Date(w.host.clock.now()).toISOString())
    expect(pending).toHaveLength(1)
    expect(pending[0]).toMatchObject({ planHash: p.planHash, quotedUsd: 0.1, request: GEN })
    // the host's recomputation from the stored request = the tool's hash
    const listed: any = await w.host.service.handle(ALICE.userId, { action: 'list_agent_spend' })
    expect(listed.body.requests[0].planHash).toBe(p.planHash)
    // another customer's plan for the same request is a different plan (the tenant is part of the hash)
    expect((await w.port.plan(BOB, REQ)).planHash).not.toBe(p.planHash)
    expect((await w.stores.requests.listPending(ALICE.userId, new Date(w.host.clock.now()).toISOString()))).toHaveLength(1)
  })
  it('paid generation switched off: the plan is blocked, nothing is recorded', async () => {
    const w = world({ paid: false })
    const p = await w.port.plan(ALICE, REQ)
    expect(p.blockers[0]).toMatch(/switched off/)
    expect(w.stores.requests.all.size).toBe(0)
  })
  it('an unpriced model reports an unknown price and records nothing, never a guess', async () => {
    const w = world()
    const p = await w.port.plan(ALICE, { kind: 'image', model: 'bytedance-seedream-v3', prompt: 'a cup' })
    expect(p.costUsd).toBeNull()
    expect(w.stores.requests.all.size).toBe(0)
  })
  it('a proposal that cannot be recorded blocks the plan (nobody could approve it)', async () => {
    const w = world()
    const port = bindMuapiPort({ requests: { ...w.stores.requests, put: async () => { throw new Error('db down') } }, jobs: w.stores.jobs, paidGeneration: true })
    expect((await port.plan(ALICE, REQ)).blockers[0]).toMatch(/could not be recorded/)
  })
  it('generate never calls MuAPI: it queues one job; a changed request, or a second use of the same authorization, queues nothing', async () => {
    const w = world()
    const plan = await w.port.plan(ALICE, REQ)
    const spend = { maxSpendUsd: 0.5, maxJobs: 1, approvedBy: ALICE.userId, approvedAt: new Date(w.host.clock.now() - 1000).toISOString(), expiresAt: new Date(w.host.clock.now() + 600_000).toISOString(), planHash: plan.planHash }
    await expect(w.port.generate(ALICE, { ...REQ, prompt: 'something else' }, spend, plan)).rejects.toMatchObject({ code: 'plan_changed' })
    const res = await w.port.generate(ALICE, REQ, spend, plan)
    expect(res).toMatchObject({ state: 'queued' })
    expect(w.stores.jobs.all.size).toBe(1)
    await expect(w.port.generate(ALICE, REQ, spend, plan)).rejects.toMatchObject({ code: 'generation_not_started' })
    expect(w.stores.jobs.all.size).toBe(1)
    // job status is tenant scoped; a job nobody reported on stays 'queued'
    expect(await w.port.jobStatus(ALICE, res.jobId)).toMatchObject({ jobId: res.jobId, status: 'queued' })
    expect(await w.port.jobStatus(BOB, res.jobId)).toBeNull()
  })
  it('listing MuAPI accounts needs the key, so it is refused here', async () => {
    await expect(world().port.listAccounts(ALICE)).rejects.toMatchObject({ code: 'muapi_not_connected' })
  })
  it('batch plans (Hybrid and Full AI) are priced, not started', async () => {
    const s = await world().port.planBatch(ALICE, { mode: 'hybrid', rowKeys: ['a', 'b'], shared: { kind: 'image', model: 'bytedance-seedream-v3', prompt: 'hero' } })
    expect(s).toMatchObject({ mode: 'hybrid', rowCount: 2, jobCount: 1, totalUsd: null })
    expect(buildSingleGenerationPlan('user_alice', REQ).jobs).toHaveLength(1)
  })
})

describe('the whole root: agent tool -> approval screen -> queued job -> customer\'s browser', () => {
  function setup(opts: { feature?: boolean; paid?: boolean } = {}) {
    const w = world({ paid: opts.paid })
    const f = fakeFetch((c) => (c.url.includes('/api/landing-pages') ? { body: { pages: [{ id: 'p1', title: 'T', video_url: 'https://cdn.example.com/finished.mp4', published: false, view_count: 0, updated_at: 'x' }] } } : c.url.includes('/api/assets/library') ? { body: { assets: [] } } : { body: {} }))
    const createDraft = vi.fn(async () => ({ draftId: 'd1' }))
    const nowIso = () => new Date(w.host.clock.now()).toISOString()
    const cfg: HostAgentToolsConfig = {
      smartvideo: { baseUrl: 'https://app.example.com', mintActorToken: async (a) => tokens(a), fetchImpl: f.fetchImpl as any },
      // The Postmill side's approvals are the rows the host approval screen wrote into the shared request table (pgAgentStores in production).
      approvals: { consume: async (_k, d: any) => w.stores.requests.consume(d.approvedBy, d.planHash, d, nowIso()), findApprovedSpend: async (u, h) => w.stores.requests.findApproved(u, h, nowIso()) },
      projects: { buildFactoryProjects: vi.fn() as any, getMaster: vi.fn(async () => ({})) },
      postmill: { createDraft, createCampaign: vi.fn() as any, addPlanningEntry: vi.fn() as any, getDraft: vi.fn() as any },
      muapi: w.port,
      checkFeature: opts.feature === false ? async () => ({ allowed: false, reason: 'plan' }) : async () => ({ allowed: true }),
      maxSpendUsdPerCall: 5,
      now: () => w.host.clock.now(),
    }
    return { w, f, createDraft, cfg, bundle: createHostAgentTools(cfg)({ createTool: identity }) }
  }
  const ARGS = { kind: 'video', model: 'wan2.7-image-to-video', prompt: 'A candle flickers', inputUrls: [IMG], params: { durationSeconds: 5 } }

  it('asks first; the person approves THAT request on the screen (the hash matches); the next call queues exactly one job; the browser claims and reports; replay is refused', async () => {
    const s = setup()
    const { tools } = await s.bundle
    const first: any = await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())
    expect(first).toMatchObject({ status: 'spend_authorization_required', executed: false, request: { quotedCostUsd: 0.1 } })
    expect(s.w.stores.jobs.all.size).toBe(0)

    // The approval screen: it lists the request, recomputed by the host, and approves it by plan hash with a limit the person chose.
    const listed: any = await s.w.host.service.handle(ALICE.userId, { action: 'list_agent_spend' })
    expect(listed.body.requests).toHaveLength(1)
    expect(listed.body.requests[0]).toMatchObject({ planHash: first.request.planHash, request: { model: ARGS.model, prompt: ARGS.prompt }, plan: { cost: { status: 'known', totalUsd: 0.1 } } })
    // nobody else sees it, and nobody else can approve it
    expect((await s.w.host.service.handle(BOB.userId, { action: 'list_agent_spend' }) as any).body.requests).toHaveLength(0)
    expect((await s.w.host.service.handle(BOB.userId, { action: 'approve_agent_spend', planHash: first.request.planHash }) as any).status).toBe(404)
    const approved: any = await s.w.host.service.handle(ALICE.userId, { action: 'approve_agent_spend', planHash: first.request.planHash, maxSpendUsd: 0.25 })
    expect(approved.body).toMatchObject({ ok: true, maxSpendUsd: 0.25 })
    expect(approved.body.authorization).toBeUndefined() // the signed document never goes to the browser
    expect(await s.w.host.ledger!.usage(ALICE.userId)).toMatchObject({ day: { reservedUsd: 0.25 } })

    // another customer's identical request cannot use it
    expect(await tools.smartvideoMuapiGenerate.execute(ARGS, ctx(BOB))).toMatchObject({ status: 'spend_authorization_required' })
    const done: any = await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())
    expect(done).toMatchObject({ status: 'ok', jobState: 'queued', finished: false })
    expect(s.w.stores.jobs.all.size).toBe(1)
    // the same approval cannot start a second job
    expect(await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())).toMatchObject({ status: 'spend_authorization_required' })
    expect(s.w.stores.jobs.all.size).toBe(1)

    // The customer's browser (key stays there): lists, claims, runs, reports. Another user cannot claim it.
    expect((await s.w.host.service.handle(BOB.userId, { action: 'claim_agent_job', jobId: done.jobId }) as any).status).toBe(404)
    const open: any = await s.w.host.service.handle(ALICE.userId, { action: 'list_agent_jobs' })
    expect(open.body.jobs).toHaveLength(1)
    const claimed: any = await s.w.host.service.handle(ALICE.userId, { action: 'claim_agent_job', jobId: done.jobId })
    expect(claimed.status).toBe(200)
    expect(claimed.body.job.authorization).toMatchObject({ approvedBy: ALICE.userId, planHash: first.request.planHash })
    expect((await s.w.host.service.handle(ALICE.userId, { action: 'claim_agent_job', jobId: done.jobId }) as any).status).toBe(404) // already running
    expect(await tools.smartvideoMuapiJobStatus.execute({ jobId: done.jobId }, ctx())).toMatchObject({ job: { state: 'submitted', finished: false } })
    const rep: any = await s.w.host.service.handle(ALICE.userId, { action: 'report_agent_job', jobId: done.jobId, outcome: 'succeeded', outputUrls: ['https://cdn.example.com/out.mp4?sig=abc'] })
    expect(rep.body).toMatchObject({ ok: true, status: 'succeeded' })
    const st: any = await tools.smartvideoMuapiJobStatus.execute({ jobId: done.jobId }, ctx())
    expect(st.job).toMatchObject({ state: 'succeeded', finished: true, outputUrls: ['https://cdn.example.com/out.mp4'] }) // the tool strips the query
    // the host's own approval row was marked used at claim time: the authorization cannot be redeemed anywhere else
    expect([...s.w.host.rows.rows.values()][0].usedAt).not.toBeNull()
  })

  it('an approval above the per-request cap, or past the daily cap, is refused on the screen and signs nothing', async () => {
    const s = setup()
    const { tools } = await s.bundle
    const first: any = await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())
    const high: any = await s.w.host.service.handle(ALICE.userId, { action: 'approve_agent_spend', planHash: first.request.planHash, maxSpendUsd: 6 })
    expect(high.body.error.code).toBe('cap_too_high')
    // daily cap is 1 USD in this world: a second request pushing the day past it is refused
    const ok: any = await s.w.host.service.handle(ALICE.userId, { action: 'approve_agent_spend', planHash: first.request.planHash, maxSpendUsd: 0.9 })
    expect(ok.body.ok).toBe(true)
    const other = { ...ARGS, prompt: 'A second candle' }
    const second: any = await tools.smartvideoMuapiGenerate.execute(other, ctx())
    const over: any = await s.w.host.service.handle(ALICE.userId, { action: 'approve_agent_spend', planHash: second.request.planHash, maxSpendUsd: 0.5 })
    expect(over.status).toBe(422)
    expect(over.body.error.code).toBe('daily_cap')
    expect([...s.w.host.rows.rows.values()]).toHaveLength(1)
  })

  it('a rejected request cannot be approved afterwards, and an agent cannot approve anything', async () => {
    const s = setup()
    const { tools } = await s.bundle
    const first: any = await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())
    expect((await s.w.host.service.handle(ALICE.userId, { action: 'reject_agent_spend', planHash: first.request.planHash }) as any).status).toBe(200)
    expect((await s.w.host.service.handle(ALICE.userId, { action: 'approve_agent_spend', planHash: first.request.planHash }) as any).status).toBe(404)
    // an agent id is not a human principal for the approval service
    expect((await s.w.host.service.handle('agent:planner', { action: 'approve_agent_spend', planHash: first.request.planHash }) as any).status).toBe(401)
    expect(await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())).toMatchObject({ status: 'spend_authorization_required' })
    expect(s.w.stores.jobs.all.size).toBe(0)
  })

  it('a job whose request or authorization was tampered with does not reach the browser, and a never-started report gives the reservation back', async () => {
    const s = setup()
    const { tools } = await s.bundle
    const first: any = await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())
    await s.w.host.service.handle(ALICE.userId, { action: 'approve_agent_spend', planHash: first.request.planHash, maxSpendUsd: 0.25 })
    const done: any = await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())
    // a compromised Postmill side edits the queued request after approval
    s.w.stores.jobs.all.get(done.jobId)!.request = { ...GEN, prompt: 'something the person never saw' }
    const res: any = await s.w.host.service.handle(ALICE.userId, { action: 'claim_agent_job', jobId: done.jobId })
    expect(res.status).toBe(409)
    expect(res.body.error.reason).toBe('plan_mismatch')
    expect(s.w.stores.jobs.all.get(done.jobId)!.status).toBe('failed')

    // a fresh approved job that never reached MuAPI (no key in the browser) is reported not_started: its reservation is released
    const other = { ...ARGS, prompt: 'Another candle' }
    const f2: any = await tools.smartvideoMuapiGenerate.execute(other, ctx())
    await s.w.host.service.handle(ALICE.userId, { action: 'approve_agent_spend', planHash: f2.request.planHash, maxSpendUsd: 0.25 })
    const j2: any = await tools.smartvideoMuapiGenerate.execute(other, ctx())
    const before = (await s.w.host.ledger!.usage(ALICE.userId)).day.reservedUsd
    await s.w.host.service.handle(ALICE.userId, { action: 'claim_agent_job', jobId: j2.jobId })
    await s.w.host.service.handle(ALICE.userId, { action: 'report_agent_job', jobId: j2.jobId, outcome: 'not_started' })
    expect((await s.w.host.ledger!.usage(ALICE.userId)).day.reservedUsd).toBeCloseTo(before - 0.25, 5)
    expect(await tools.smartvideoMuapiJobStatus.execute({ jobId: j2.jobId }, ctx())).toMatchObject({ job: { state: 'failed' } })
  })

  it('paid generation off: the tool refuses before any approval is asked for', async () => {
    const s = setup({ paid: false })
    const { tools } = await s.bundle
    expect(await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())).toMatchObject({ status: 'refused', code: 'plan_blocked' })
    expect(s.w.stores.requests.all.size).toBe(0)
  })

  it('features are denied unless the host says so, and no check configured denies everything', async () => {
    const denied = await setup({ feature: false }).bundle
    expect(await denied.tools.smartvideoVideoPagesList.execute({}, ctx())).toMatchObject({ status: 'refused', code: 'not_entitled' })
    const cfg = { ...setup().cfg, checkFeature: undefined }
    const none = await createHostAgentTools(cfg)({ createTool: identity })
    expect(await none.tools.smartvideoMediaLibraryList.execute({}, ctx())).toMatchObject({ status: 'refused', code: 'not_entitled' })
  })
  it('a Postmill draft is created only from a video in the customer\'s own library or pages, as a draft, and nothing publishes', async () => {
    const s = setup()
    const { tools } = await s.bundle
    const bad: any = await tools.smartvideoPostmillDraftCreate.execute({ videoUrl: 'https://cdn.example.com/other.mp4', caption: 'Hi' }, ctx())
    expect(bad).toMatchObject({ status: 'error', code: 'video_not_completed' })
    expect(s.createDraft).not.toHaveBeenCalled()
    const ok: any = await tools.smartvideoPostmillDraftCreate.execute({ videoUrl: 'https://cdn.example.com/finished.mp4', caption: 'Hi' }, ctx())
    expect(ok).toMatchObject({ status: 'ok', state: 'draft', scheduled: false, published: false, videoVerified: true })
    expect(s.createDraft).toHaveBeenCalledTimes(1)
    expect(s.f.calls.every((c) => c.headers.Authorization === 'Bearer tok_for_user_alice')).toBe(true)
  })
  it('the guard maps the Postmill user to the host customer once, and refuses an actor with no mapping', async () => {
    const s = setup()
    const seen: string[] = []
    const cfg: HostAgentToolsConfig = {
      ...s.cfg,
      resolveActor: async (a) => (a.userId === 'pm-uuid-1' ? { orgId: a.orgId, userId: 'user_alice' } : null),
      checkFeature: async (a) => { seen.push(a.userId); return { allowed: true } },
    }
    const { tools } = await createHostAgentTools(cfg)({ createTool: identity })
    await tools.smartvideoVideoPagesList.execute({}, ctx({ orgId: 'org_a', userId: 'pm-uuid-1' }))
    expect(seen).toEqual(['user_alice'])
    expect(await tools.smartvideoVideoPagesList.execute({}, ctx({ orgId: 'org_a', userId: 'pm-someone-else' }))).toMatchObject({ status: 'refused', code: 'no_auth_context' })
    expect(s.f.calls.every((c) => c.headers.Authorization === 'Bearer tok_for_user_alice')).toBe(true)
  })
  it('the bundle has no publishing tool or class, and a bad configuration stops the boot', async () => {
    const { tools, policies } = await setup().bundle
    expect(Object.keys(tools)).toHaveLength(21)
    expect(Object.values(policies).every((p) => ['read', 'write', 'paid'].includes(p.sideEffect))).toBe(true)
    const cfg = setup().cfg
    expect(() => createHostAgentTools({ ...cfg, maxSpendUsdPerCall: 0 })).toThrow()
    expect(() => createHostAgentTools({ ...cfg, approvals: undefined as any })).toThrow(/approvals/)
    expect(() => createHostAgentTools({ ...cfg, smartvideo: { ...cfg.smartvideo, baseUrl: 'http://x.example.com' } })).toThrow()
    expect(buildHostDeps(cfg).findApprovedSpend).toBeTypeOf('function')
  })
})
