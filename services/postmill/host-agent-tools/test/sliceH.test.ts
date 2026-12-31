/**
 * Slice H: the `postmill` port, `saveFactoryProjects` and `existingProjectIds`.
 * Everything runs against FAKES: an in-memory stand-in for patch 0050's Postmill service, and an in-memory stand-in for the host's saved-project
 * routes. Nothing reached Postmill, a host, a database, Clerk or MuAPI.
 */
import { describe, expect, it, vi } from 'vitest'
import { createHostAgentTools, type HostAgentToolsConfig } from '../src/module'
import { createPostmillPort, isPostmillServices, unboundPostmillPort, type PostmillInProcessServices } from '../src/postmillPort'
import { createProjectsPort } from '../src/projectsPort'
import { factoryProjectRow, factorySourceId } from '../src/factoryProjectRow'
import { createSmartVideoHttpFor } from '../src/smartvideoHttp'

const ALICE = { orgId: 'org_a', userId: 'user_alice' }
const BOB = { orgId: 'org_b', userId: 'user_bob' }
const VIDEO = 'https://cdn.example.com/finished.mp4'
const identity = ((d: any) => d) as any
const ctx = (a = ALICE) => {
  const m = new Map<string, string>([['organization', JSON.stringify({ id: a.orgId })], ['user', JSON.stringify({ id: a.userId })], ['access', JSON.stringify({ mode: 'user' })]])
  return { requestContext: { get: (k: string) => m.get(k), set: (k: string, v: string) => void m.set(k, v) } }
}

/** What patch 0050's service does, in memory: org-scoped, idempotent by key, draft only. */
function fakePostmill() {
  const rows: Array<{ id: string; orgId: string; key: string; caption: string; videoUrl: string; state: string }> = []
  const calls: Array<{ method: string; orgId: string; req: any }> = []
  const refuse = (code: string, message: string) => Object.assign(new Error(message), { code })
  const svc: PostmillInProcessServices = {
    async createDraft(orgId, req: any) {
      calls.push({ method: 'createDraft', orgId, req })
      for (const k of Object.keys(req)) if (!['videoUrl', 'caption', 'title', 'integrationIds', 'campaignId', 'projectId', 'idempotencyKey'].includes(k)) throw refuse('draft_only', `"${k}" is refused`)
      const hit = rows.find((r) => r.orgId === orgId && r.key === req.idempotencyKey)
      if (hit) return { draftId: hit.id, existing: true }
      const row = { id: `post_${rows.length + 1}`, orgId, key: req.idempotencyKey, caption: req.caption, videoUrl: req.videoUrl, state: 'DRAFT' }
      rows.push(row)
      return { draftId: row.id, groupId: `g${rows.length}`, existing: false }
    },
    async getDraft(orgId, id) {
      calls.push({ method: 'getDraft', orgId, req: id })
      const r = rows.find((x) => x.id === id && x.orgId === orgId && x.state === 'DRAFT')
      return r ? { id: r.id, caption: r.caption, videoUrl: r.videoUrl, status: 'draft' } : null
    },
    async createCampaign(orgId, req: any) {
      calls.push({ method: 'createCampaign', orgId, req })
      if (req.name === 'boom') throw new Error('prisma: connection string postgres://u:secret@db/x')
      return { id: `camp_${calls.length}`, name: req.name }
    },
  }
  return { svc, rows, calls }
}

describe('the postmill port (patch 0050 services)', () => {
  it('is only a port when the service has the three methods', () => {
    expect(isPostmillServices(fakePostmill().svc)).toBe(true)
    expect(isPostmillServices({ createDraft() {} })).toBe(false)
    expect(isPostmillServices(null)).toBe(false)
    expect(isPostmillServices('x')).toBe(false)
  })
  it('creates a draft for the actor\'s own organization and passes only the draft fields', async () => {
    const f = fakePostmill()
    const port = createPostmillPort(f.svc)
    const out = await port.createDraft(ALICE, { videoUrl: VIDEO, caption: 'c', idempotencyKey: 'k'.repeat(1), date: '2027-01-01', type: 'schedule', publish: true } as any)
    expect(out).toEqual({ draftId: 'post_1', groupId: 'g1' })
    expect(f.calls[0].orgId).toBe('org_a')
    expect(Object.keys(f.calls[0].req).sort()).toEqual(['caption', 'idempotencyKey', 'videoUrl'])
  })
  it('the same request twice is one draft; another organization gets its own', async () => {
    const f = fakePostmill()
    const port = createPostmillPort(f.svc)
    const req = { videoUrl: VIDEO, caption: 'c', idempotencyKey: 'abc' }
    const a1 = await port.createDraft(ALICE, req)
    const a2 = await port.createDraft(ALICE, req)
    const b = await port.createDraft(BOB, req)
    expect(a2.draftId).toBe(a1.draftId)
    expect(b.draftId).not.toBe(a1.draftId)
    expect(f.rows).toHaveLength(2)
    expect(f.rows.every((r) => r.state === 'DRAFT')).toBe(true)
  })
  it('reads only the actor\'s own drafts', async () => {
    const f = fakePostmill()
    const port = createPostmillPort(f.svc)
    const { draftId } = await port.createDraft(ALICE, { videoUrl: VIDEO, caption: 'c', idempotencyKey: 'abc' })
    expect(await port.getDraft(ALICE, draftId)).toMatchObject({ id: draftId, status: 'draft' })
    expect(await port.getDraft(BOB, draftId)).toBeNull()
  })
  it('has no way to publish or schedule, and the planning note stays unbound', async () => {
    const port = createPostmillPort(fakePostmill().svc) as any
    expect(Object.keys(port).sort()).toEqual(['addPlanningEntry', 'createCampaign', 'createDraft', 'getDraft'])
    await expect(port.addPlanningEntry(ALICE, {})).rejects.toMatchObject({ code: 'postmill_not_connected' })
  })
  it('maps a service refusal to a tool error with its code, and hides any other error\'s text', async () => {
    const port = createPostmillPort(fakePostmill().svc)
    // an extra field is stripped here, so reach the service refusal with a service that refuses the bare request
    const refusing = createPostmillPort({ ...fakePostmill().svc, createDraft: async () => { throw Object.assign(new Error('videoUrl must be an https URL.'), { code: 'invalid_video_url' }) } })
    await expect(refusing.createDraft(ALICE, { videoUrl: 'http://x', caption: 'c', idempotencyKey: 'k' })).rejects.toMatchObject({ code: 'invalid_video_url', name: 'ToolUserError' })
    const err: any = await port.createCampaign(ALICE, { name: 'boom' }).catch((e) => e)
    expect(err.code).toBe('postmill_error')
    expect(err.message).not.toMatch(/secret|postgres/)
    const missing = createPostmillPort({ ...fakePostmill().svc, createDraft: async () => { throw new Error('Campaign not found') } })
    await expect(missing.createDraft(ALICE, { videoUrl: VIDEO, caption: 'c', idempotencyKey: 'k', campaignId: 'x' })).rejects.toMatchObject({ code: 'campaign_not_found' })
  })
  it('an actor with no organization is refused before the service is called', async () => {
    const f = fakePostmill()
    await expect(createPostmillPort(f.svc).createDraft({ orgId: '', userId: 'u' }, { videoUrl: VIDEO, caption: 'c', idempotencyKey: 'k' })).rejects.toMatchObject({ code: 'no_auth_context' })
    expect(f.calls).toHaveLength(0)
  })
  it('without the services the port still refuses everything', async () => {
    for (const m of ['createDraft', 'createCampaign', 'addPlanningEntry', 'getDraft'] as const) await expect((unboundPostmillPort as any)[m](ALICE, {})).rejects.toMatchObject({ code: 'postmill_not_connected' })
  })
})

describe('through the tool bundle: draft only, never published', () => {
  function bundleFor(postmill: unknown, extra: Partial<HostAgentToolsConfig> = {}) {
    const fetchImpl = async (url: string) => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify(url.includes('landing-pages') ? { pages: [{ id: 'p', video_url: VIDEO }] } : url.includes('assets/library') ? { assets: [] } : {}) })
    const cfg: HostAgentToolsConfig = {
      smartvideo: { baseUrl: 'https://app.example.com', mintActorToken: async (a) => `t_${a.userId}`, fetchImpl: fetchImpl as any },
      approvals: { consume: async () => false, findApprovedSpend: async () => null },
      projects: { buildFactoryProjects: vi.fn() as any, getMaster: vi.fn(async () => ({})) },
      postmill: unboundPostmillPort,
      muapi: {} as any,
      checkFeature: async () => ({ allowed: true }),
      resolveHost: async () => ['93.184.216.34'],
      ...extra,
    }
    return createHostAgentTools(cfg)({ createTool: identity, postmill })
  }
  const ARGS = { videoUrl: VIDEO, caption: 'Our new reel' }

  it('the hook-provided service replaces the refusing port: a draft is created, not scheduled, not published', async () => {
    const f = fakePostmill()
    const { tools } = await bundleFor(f.svc)
    const out: any = await tools.smartvideoPostmillDraftCreate.execute(ARGS, ctx())
    expect(out).toMatchObject({ status: 'ok', state: 'draft', scheduled: false, published: false, videoVerified: true })
    expect(f.rows).toHaveLength(1)
    expect(f.rows[0]).toMatchObject({ orgId: 'org_a', state: 'DRAFT' })
    // a retry (same arguments) does not make a second draft
    const again: any = await tools.smartvideoPostmillDraftCreate.execute(ARGS, ctx())
    expect(again.draftId).toBe(out.draftId)
    expect(f.rows).toHaveLength(1)
  })
  it('a schedule or publish field never reaches the service (the tool input is strict)', async () => {
    const f = fakePostmill()
    const { tools } = await bundleFor(f.svc)
    for (const extra of [{ date: '2027-01-01T00:00:00Z' }, { type: 'schedule' }, { publishNow: true }, { scheduledAt: '2027-01-01T00:00:00Z' }]) {
      const out: any = await tools.smartvideoPostmillDraftCreate.execute({ ...ARGS, ...extra }, ctx())
      expect(out.status, JSON.stringify(extra)).not.toBe('ok')
    }
    expect(f.calls.filter((c) => c.method === 'createDraft')).toHaveLength(0)
  })
  it('no tool and no port method publishes', async () => {
    const { tools } = await bundleFor(fakePostmill().svc)
    expect(Object.keys(tools).filter((n) => /publish|schedule|post(now)?$/i.test(n.replace('smartvideoPostmillDraftCreate', '').replace('smartvideoPostmillDraftGet', '')))).toEqual([])
  })
  it('two customers: each draft is theirs, and one cannot read the other\'s', async () => {
    const f = fakePostmill()
    const { tools } = await bundleFor(f.svc)
    const a: any = await tools.smartvideoPostmillDraftCreate.execute(ARGS, ctx(ALICE))
    const b: any = await tools.smartvideoPostmillDraftCreate.execute(ARGS, ctx(BOB))
    expect(a.draftId).not.toBe(b.draftId)
    expect(f.rows.map((r) => r.orgId).sort()).toEqual(['org_a', 'org_b'])
    const read: any = await tools.smartvideoPostmillDraftGet.execute({ draftId: a.draftId }, ctx(BOB))
    expect(read).toMatchObject({ status: 'error', code: 'draft_not_found' })
    expect((await tools.smartvideoPostmillDraftGet.execute({ draftId: a.draftId }, ctx(ALICE)) as any).draft).toMatchObject({ id: a.draftId, caption: 'Our new reel' })
  })
  it('a video that is not the customer\'s finished export is refused before any draft', async () => {
    const f = fakePostmill()
    const { tools } = await bundleFor(f.svc)
    const out: any = await tools.smartvideoPostmillDraftCreate.execute({ videoUrl: 'https://cdn.example.com/other.mp4', caption: 'x' }, ctx())
    expect(out.status).not.toBe('ok')
    expect(f.rows).toHaveLength(0)
  })
  it('without the service the tools answer "not connected" (nothing is faked)', async () => {
    const { tools } = await bundleFor(undefined)
    const out: any = await tools.smartvideoPostmillDraftCreate.execute(ARGS, ctx())
    expect(out.status).not.toBe('ok')
    expect(JSON.stringify(out)).toMatch(/not connected/i)
  })
})

/** The host's saved-project routes, in memory: per-bearer-user rows, list filtered by sourceId (or the degraded unfiltered list). */
function fakeHost(opts: { degradedList?: boolean; listStatus?: number; postStatus?: number } = {}) {
  const rows: any[] = []
  const calls: Array<{ method: string; url: string; user: string; body?: any }> = []
  const fetchImpl = async (url: string, init: any) => {
    const user = String(init.headers.Authorization).replace('Bearer t_', '')
    const u = new URL(url)
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ method: init.method, url: u.pathname + u.search, user, body })
    const reply = (status: number, b: unknown) => ({ status, headers: { get: () => null }, text: async () => JSON.stringify(b) })
    if (u.pathname !== '/api/personalization/project') return reply(404, {})
    if (init.method === 'GET') {
      if (opts.listStatus) return reply(opts.listStatus, {})
      const mine = rows.filter((r) => r.clerk_user_id === user)
      const want = u.searchParams.get('sourceId')
      return reply(200, { projects: want && !opts.degradedList ? mine.filter((r) => r.source?.id === want) : mine })
    }
    if (opts.postStatus) return reply(opts.postStatus, {})
    const row = { ...body.project, id: `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, '0')}`, clerk_user_id: user }
    rows.push(row)
    return reply(200, { ok: true, project: row })
  }
  return { rows, calls, fetchImpl }
}
const FP = (n: number) => ({ id: `master1:fp${n}`, idempotencyKey: `fp${n}`, label: `Biz ${n}`, inputProps: { videoUrl: VIDEO, posterUrl: null, isImageSource: false, audioUrl: null, settings: { layers: [], width: 1080, height: 1920 }, brand: { businessName: `Biz ${n}`, headline: 'H', offer: 'O', cta: 'C', phone: '1', website: 'w.example.com', logoUrl: null, productUrl: null, serviceUrl: null } } })
function projectsFor(h: ReturnType<typeof fakeHost>, withStore = true) {
  const smartvideoFor = createSmartVideoHttpFor({ baseUrl: 'https://app.example.com', mintActorToken: async (a) => `t_${a.userId}`, fetchImpl: h.fetchImpl as any })
  return createProjectsPort({ smartvideoFor, buildFactoryProjects: vi.fn() as any, rowToMaster: () => null, withStore })
}

describe('saveFactoryProjects / existingProjectIds over the host\'s saved-project store', () => {
  it('is bound only when asked for', () => {
    const p = projectsFor(fakeHost(), false)
    expect(p.saveFactoryProjects).toBeUndefined()
    expect(p.existingProjectIds).toBeUndefined()
    expect(typeof projectsFor(fakeHost()).saveFactoryProjects).toBe('function')
  })
  it('saves each project once as the customer, with the factory id in source.id', async () => {
    const h = fakeHost()
    const p = projectsFor(h)
    const out = await p.saveFactoryProjects!(ALICE, 'master1', [FP(1), FP(2)])
    expect(out.savedIds).toEqual(['master1:fp1', 'master1:fp2'])
    expect(h.rows).toHaveLength(2)
    expect(h.rows[0]).toMatchObject({ clerk_user_id: 'user_alice', source: { id: 'bulk:master1:fp1', originStudio: 'bulk-create-agent', masterId: 'master1' }, client: { businessName: 'Biz 1' }, status: 'idle', outputType: 'prompt' })
    expect(h.rows[0].generation.previewVideo).toMatchObject({ url: VIDEO })
    expect(h.rows[0].id).toMatch(/^0000/) // server-minted; the request carried no id
    expect(h.calls.filter((c) => c.method === 'POST').every((c) => c.body.project.id === null && c.user === 'user_alice')).toBe(true)
  })
  it('re-running the same batch creates nothing and reports the same ids', async () => {
    const h = fakeHost()
    const p = projectsFor(h)
    await p.saveFactoryProjects!(ALICE, 'master1', [FP(1), FP(2)])
    const again = await p.saveFactoryProjects!(ALICE, 'master1', [FP(1), FP(2), FP(3)])
    expect(again.savedIds).toEqual(['master1:fp1', 'master1:fp2', 'master1:fp3'])
    expect(h.rows).toHaveLength(3)
    expect(h.calls.filter((c) => c.method === 'POST')).toHaveLength(3)
  })
  it('concurrent identical saves make one row', async () => {
    const h = fakeHost()
    const p = projectsFor(h)
    await Promise.all([p.saveFactoryProjects!(ALICE, 'master1', [FP(1)]), p.saveFactoryProjects!(ALICE, 'master1', [FP(1)])])
    expect(h.rows).toHaveLength(1)
  })
  it('existingProjectIds answers for this customer only (tenant isolation) and ignores unknown ids', async () => {
    const h = fakeHost()
    const p = projectsFor(h)
    await p.saveFactoryProjects!(ALICE, 'master1', [FP(1), FP(2)])
    expect(await p.existingProjectIds!(ALICE, ['master1:fp1', 'master1:fp2', 'master1:nope', 'master1:fp1'])).toEqual(['master1:fp1', 'master1:fp2'])
    expect(await p.existingProjectIds!(BOB, ['master1:fp1'])).toEqual([])
    // Bob saving the same batch creates his own rows and never touches Alice's
    await p.saveFactoryProjects!(BOB, 'master1', [FP(1)])
    expect(h.rows.map((r) => r.clerk_user_id).sort()).toEqual(['user_alice', 'user_alice', 'user_bob'])
  })
  it('a list that ignores the source filter (degraded host) is not mistaken for a hit', async () => {
    const h = fakeHost({ degradedList: true })
    const p = projectsFor(h)
    await p.saveFactoryProjects!(ALICE, 'master1', [FP(1)])
    expect(await p.existingProjectIds!(ALICE, ['master1:fp2'])).toEqual([])
    expect(await p.existingProjectIds!(ALICE, ['master1:fp1'])).toEqual(['master1:fp1'])
  })
  it('a project of another origin with the same source id is not a hit', async () => {
    const h = fakeHost()
    h.rows.push({ id: 'x', clerk_user_id: 'user_alice', source: { id: 'bulk:master1:fp1', originStudio: 'something-else' } })
    expect(await projectsFor(h).existingProjectIds!(ALICE, ['master1:fp1'])).toEqual([])
  })
  it('fails closed when the store cannot be read or does not accept the write (never "saved", never "none exist")', async () => {
    for (const status of [401, 403, 404, 500, 504]) {
      const h = fakeHost({ listStatus: status })
      await expect(projectsFor(h).saveFactoryProjects!(ALICE, 'master1', [FP(1)])).rejects.toMatchObject({ code: 'projects_unavailable' })
      await expect(projectsFor(h).existingProjectIds!(ALICE, ['master1:fp1'])).rejects.toMatchObject({ code: 'projects_unavailable' })
      expect(h.rows).toHaveLength(0)
    }
    const h = fakeHost({ postStatus: 401 })
    await expect(projectsFor(h).saveFactoryProjects!(ALICE, 'master1', [FP(1)])).rejects.toMatchObject({ code: 'projects_not_saved' })
    expect(h.rows).toHaveLength(0)
  })
  it('an unusable id is skipped, and more than 200 projects is refused before any request', async () => {
    const h = fakeHost()
    const p = projectsFor(h)
    expect((await p.saveFactoryProjects!(ALICE, 'master1', [{ ...FP(1), id: '' }, { ...FP(2), id: 'x'.repeat(400) }])).savedIds).toEqual([])
    await expect(p.saveFactoryProjects!(ALICE, 'master1', Array.from({ length: 201 }, (_, i) => FP(i)))).rejects.toMatchObject({ code: 'too_many_projects' })
    expect(h.calls).toHaveLength(0)
  })
  it('the row never carries an id, a user id or a secret, and image sources keep no previewVideo', () => {
    const row: any = factoryProjectRow('m', { ...FP(1), inputProps: { ...FP(1).inputProps, isImageSource: true } })
    expect(row.id).toBeNull()
    expect(JSON.stringify(row)).not.toMatch(/clerk|token|secret/i)
    expect(row.generation.previewVideo).toBeNull()
    expect(row.source.sourceMedia).toBe(VIDEO)
    expect(factorySourceId('a:b')).toBe('bulk:a:b')
    expect(factorySourceId('')).toBeNull()
  })
  it('the host client allows exactly this one new POST route', async () => {
    const f = createSmartVideoHttpFor({ baseUrl: 'https://app.example.com', mintActorToken: async () => 't', fetchImpl: (async () => ({ status: 200, headers: { get: () => null }, text: async () => '{}' })) as any })
    await f(ALICE).request({ method: 'POST', path: '/api/personalization/project', body: { project: {} } })
    for (const path of ['/api/personalization/project/x', '/api/personalization/projects', '/api/personalization/project?id=1']) await expect(f(ALICE).request({ method: 'POST', path })).rejects.toThrow(/not allowed/)
  })
})
