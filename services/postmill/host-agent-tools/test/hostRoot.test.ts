/**
 * The composition root against its real neighbours: the agent-tools bundle, host-core's approval service and store, and the MuAPI
 * adapter with a FAKE transport. Nothing here reaches a network, a database, Clerk, MuAPI or a model. It proves the wiring, not the
 * live services.
 */
import { describe, expect, it, vi } from 'vitest'
import { InMemoryKeyValueStore } from '../../muapi/src/store'
import { FakeTransport, FakeClock, IMG } from '../../muapi/test/helpers'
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

describe('MuAPI port: plans are pure, anything remote needs the customer\'s own key', () => {
  const REQ = { kind: 'video' as const, model: 'wan2.7-image-to-video', prompt: 'A candle flickers', inputUrls: [IMG], params: { durationSeconds: 5 } }
  const clock = new FakeClock()
  const make = (transport: FakeTransport | null) => {
    const store = new InMemoryKeyValueStore()
    return { store, port: bindMuapiPort({ transportFor: async () => transport, store, now: () => clock.now() }) }
  }
  it('plans and prices without any transport, and the hash is the one the host approval service signs for the same request', async () => {
    const { port } = make(null)
    const p = await port.plan(ALICE, REQ)
    expect(p.costUsd).toBe(0.1)
    expect(p.blockers).toHaveLength(1) // only the missing key; the plan itself is valid
    expect(p.blockers[0]).toMatch(/MuAPI is not connected/)
    expect((await make(new FakeTransport()).port.plan(ALICE, REQ)).blockers).toEqual([])
    const h = makeHost()
    const approved = (await h.service.handle(ALICE.userId, { action: 'approve_spend', plan: { mode: 'full', requests: [{ rowKey: 'r0', request: { model: REQ.model, prompt: REQ.prompt, imageUrls: [IMG], durationSeconds: 5 } }] }, maxSpendUsd: 0.5 })).body.authorization as any
    expect(approved.planHash).toBe(p.planHash)
    // another customer's plan for the same request is a different plan (the tenant is part of the hash)
    expect((await port.plan(BOB, REQ)).planHash).not.toBe(p.planHash)
  })
  it('an unpriced model reports an unknown price, never a guess', async () => {
    const { port } = make(null)
    expect((await port.plan(ALICE, { kind: 'image', model: 'bytedance-seedream-v3', prompt: 'a cup' })).costUsd).toBeNull()
  })
  it('generate without the customer\'s key starts nothing; with it, one approved job is submitted once', async () => {
    const none = make(null)
    const plan = await none.port.plan(ALICE, REQ)
    const spend = { maxSpendUsd: 0.5, maxJobs: 1, approvedBy: ALICE.userId, approvedAt: new Date(clock.now() - 1000).toISOString(), expiresAt: new Date(clock.now() + 600_000).toISOString(), planHash: plan.planHash }
    await expect(none.port.generate(ALICE, REQ, spend, plan)).rejects.toMatchObject({ code: 'muapi_not_connected' })
    const t = new FakeTransport()
    const ok = make(t)
    const res = await ok.port.generate(ALICE, REQ, spend, plan)
    expect(res.jobId).toMatch(/^job_/)
    expect(t.submitCalls).toHaveLength(1)
    // a changed request no longer matches the approved hash
    await expect(ok.port.generate(ALICE, { ...REQ, prompt: 'something else' }, spend, plan)).rejects.toMatchObject({ code: 'plan_changed' })
    expect(t.submitCalls).toHaveLength(1)
    // job status is tenant scoped
    expect(await ok.port.jobStatus(ALICE, res.jobId)).toMatchObject({ jobId: res.jobId })
    expect(await ok.port.jobStatus(BOB, res.jobId)).toBeNull()
  })
  it('an authorization from someone who is not the tenant is refused by the adapter before any submit', async () => {
    const t = new FakeTransport()
    const { port } = make(t)
    const plan = await port.plan(ALICE, REQ)
    const bad = { maxSpendUsd: 0.5, maxJobs: 1, approvedBy: 'agent:planner', approvedAt: new Date(clock.now() - 1000).toISOString(), expiresAt: new Date(clock.now() + 600_000).toISOString(), planHash: plan.planHash }
    await expect(port.generate(ALICE, REQ, bad, plan)).rejects.toBeTruthy()
    expect(t.submitCalls).toHaveLength(0)
  })
  it('lists accounts only through the customer\'s own transport', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => ({ accounts: [{ id: 'a1', platform: 'instagram', name: 'Acme' }] })
    expect(await make(t).port.listAccounts(ALICE)).toHaveLength(1)
    expect(t.jsonCalls[0]).toContain(encodeURIComponent('user_alice'))
    await expect(make(null).port.listAccounts(ALICE)).rejects.toMatchObject({ code: 'muapi_not_connected' })
  })
  it('batch plans (Hybrid and Full AI) are priced, not started', async () => {
    const { port } = make(null)
    const s = await port.planBatch(ALICE, { mode: 'hybrid', rowKeys: ['a', 'b'], shared: { kind: 'image', model: 'bytedance-seedream-v3', prompt: 'hero' } })
    expect(s).toMatchObject({ mode: 'hybrid', rowCount: 2, jobCount: 1, totalUsd: null })
    expect(s.unknownModels).toContain('bytedance-seedream-v3')
    expect(buildSingleGenerationPlan('user_alice', REQ).jobs).toHaveLength(1)
  })
})

describe('the whole root: agent tool -> host approval -> paid job', () => {
  function setup(opts: { transport?: FakeTransport | null; feature?: boolean } = {}) {
    const host = makeHost()
    const f = fakeFetch((c) => (c.url.includes('/api/landing-pages') ? { body: { pages: [{ id: 'p1', title: 'T', video_url: 'https://cdn.example.com/finished.mp4', published: false, view_count: 0, updated_at: 'x' }] } } : c.url.includes('/api/assets/library') ? { body: { assets: [] } } : { body: {} }))
    const transport = opts.transport === undefined ? new FakeTransport() : opts.transport
    const store = new InMemoryKeyValueStore()
    const createDraft = vi.fn(async () => ({ draftId: 'd1' }))
    const cfg: HostAgentToolsConfig = {
      smartvideo: { baseUrl: 'https://app.example.com', mintActorToken: async (a) => tokens(a), fetchImpl: f.fetchImpl as any },
      approvals: host.store,
      projects: { buildFactoryProjects: vi.fn() as any, getMaster: vi.fn(async () => ({})) },
      postmill: { createDraft, createCampaign: vi.fn() as any, addPlanningEntry: vi.fn() as any, getDraft: vi.fn() as any },
      muapi: bindMuapiPort({ transportFor: async () => transport, store, now: () => host.clock.now() }),
      checkFeature: opts.feature === false ? async () => ({ allowed: false, reason: 'plan' }) : async () => ({ allowed: true }),
      maxSpendUsdPerCall: 5,
      now: () => host.clock.now(),
    }
    return { host, f, transport, createDraft, cfg, bundle: createHostAgentTools(cfg)({ createTool: identity }) }
  }
  const ARGS = { kind: 'video', model: 'wan2.7-image-to-video', prompt: 'A candle flickers', inputUrls: [IMG], params: { durationSeconds: 5 } }

  it('asks first, the person approves the exact plan in the host with a stated maximum, then ONE job runs in a fresh context; replay is refused', async () => {
    const s = setup()
    const { tools } = await s.bundle
    const first: any = await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())
    expect(first).toMatchObject({ status: 'spend_authorization_required', executed: false, request: { quotedCostUsd: 0.1 } })
    expect(s.transport!.submitCalls).toHaveLength(0)
    // the person's explicit approval, with a maximum, through the host approval service (no agent can call this)
    const approved: any = await s.host.service.handle(ALICE.userId, { action: 'approve_spend', plan: { mode: 'full', requests: [{ rowKey: 'r0', request: { model: ARGS.model, prompt: ARGS.prompt, imageUrls: [IMG], durationSeconds: 5 } }] }, maxSpendUsd: 0.25 })
    expect(approved.body.authorization.planHash).toBe(first.request.planHash)
    // another customer's identical request cannot use it
    expect(await tools.smartvideoMuapiGenerate.execute(ARGS, ctx(BOB))).toMatchObject({ status: 'spend_authorization_required' })
    const done: any = await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())
    expect(done.status).toBe('ok')
    expect(s.transport!.submitCalls).toHaveLength(1)
    expect(await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())).toMatchObject({ status: 'spend_authorization_required' })
    expect(s.transport!.submitCalls).toHaveLength(1)
  })
  it('an approval whose maximum is below the quote does not run', async () => {
    const s = setup()
    const { tools } = await s.bundle
    const r: any = await s.host.service.handle(ALICE.userId, { action: 'approve_spend', plan: { mode: 'full', requests: [{ rowKey: 'r0', request: { model: ARGS.model, prompt: ARGS.prompt, imageUrls: [IMG], durationSeconds: 5 } }] }, maxSpendUsd: 0.05 })
    expect(r.status).toBe(422) // the host refuses a limit below its own estimate, so there is nothing to find
    expect(await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())).toMatchObject({ status: 'spend_authorization_required' })
    expect(s.transport!.submitCalls).toHaveLength(0)
  })
  it('without the customer\'s own MuAPI key nothing is asked for or submitted, and an approval already given is NOT used up', async () => {
    const s = setup({ transport: null })
    const { tools } = await s.bundle
    await s.host.service.handle(ALICE.userId, { action: 'approve_spend', plan: { mode: 'full', requests: [{ rowKey: 'r0', request: { model: ARGS.model, prompt: ARGS.prompt, imageUrls: [IMG], durationSeconds: 5 } }] }, maxSpendUsd: 0.25 })
    expect(await tools.smartvideoMuapiGenerate.execute(ARGS, ctx())).toMatchObject({ status: 'refused', code: 'plan_blocked' })
    const rows = [...s.host.rows.rows.values()]
    expect(rows).toHaveLength(1)
    expect(rows[0].usedAt).toBeNull()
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
