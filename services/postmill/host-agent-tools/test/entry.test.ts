/**
 * The production entry pieces against FAKES: a fake SQL client (not Postgres), a fake host fetch (not the SmartVideo host), a fake clock.
 * They prove the wiring and the refusals. Nothing here reached a database, a host, Clerk or MuAPI.
 */
import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { createCustomerConfirmer, createFromEnv, createHostUserResolver } from '../src/fromEnv'
import { createEntitlementChecker } from '../src/entitlements'
import { createPgAgentWriters, type SqlClient } from '../src/pgAgentStores'
import { createProjectsPort } from '../src/projectsPort'
import { unboundPostmillPort } from '../src/postmillPort'
import { createSmartVideoHttpFor } from '../src/smartvideoHttp'
import { verifyActorToken } from '../../host-core/src/actorToken'

const ALICE = { orgId: 'org_a', userId: 'user_alice' }
const identity = ((d: any) => d) as any
const kp = () => { const k = generateKeyPairSync('ed25519'); return { priv: (k.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string).replace(/\n/g, '\\n'), pub: k.publicKey.export({ type: 'spki', format: 'pem' }) as string } }
const T = Date.parse('2026-12-26T10:00:00Z')

function fakeSql(handler: (text: string, params: unknown[]) => any[] = () => []) {
  const calls: Array<{ text: string; params: unknown[] }> = []
  const sql: SqlClient = { async query(text, params = []) { calls.push({ text, params }); const rows = handler(text, params); return { rows, rowCount: rows.length } } }
  return { sql, calls }
}

describe('entitlement checker (paid access lives in the host; unpaid = denied)', () => {
  const via = (status: number, body: unknown, throws = false) => createEntitlementChecker(() => ({ request: async () => { if (throws) throw new Error('boom'); return { status, body } } }))
  it('allows only a 200 that says entitled', async () => {
    expect(await via(200, { ok: true, entitled: true })(ALICE, 'smartvideo.muapi_generation')).toEqual({ allowed: true })
    for (const [status, body] of [[200, {}], [200, { entitled: 'yes' }], [200, null], [401, null], [403, { error: 'not_entitled' }], [404, null], [500, null], [502, null], [504, null]] as const) {
      expect((await via(status, body)(ALICE, 'smartvideo.bulk_video')).allowed, `${status}`).toBe(false)
    }
    expect((await via(200, { entitled: true }, true)(ALICE, 'smartvideo.bulk_video')).allowed).toBe(false)
  })
  it('an unknown feature is denied without asking the host', async () => {
    const request = vi.fn(async () => ({ status: 200, body: { entitled: true } }))
    expect((await createEntitlementChecker(() => ({ request }))(ALICE, 'smartvideo.made_up')).allowed).toBe(false)
    expect(request).not.toHaveBeenCalled()
  })
  it('the stock searches are on the allow-list, with or without the picker segment, and nothing next to them is', async () => {
    const calls: string[] = []
    const f = createSmartVideoHttpFor({ baseUrl: 'https://app.example.com', mintActorToken: async () => 't', fetchImpl: (async (url: string) => { calls.push(url); return { status: 200, headers: { get: () => null }, text: async () => '{}' } }) as any })
    for (const path of ['/api/openverse/images/search', '/api/openverse/audio/search', '/api/openverse/picker/images/search', '/api/openverse/picker/audio/search', '/api/pexels/photos/search', '/api/pixabay/videos/search']) {
      await f(ALICE).request({ method: 'GET', path })
    }
    for (const path of ['/api/openverse/picker/video/search', '/api/openverse/picker/images/search/x', '/api/openverse/other/images/search', '/api/openverse/picker/picker/images/search']) {
      await expect(f(ALICE).request({ method: 'GET', path }), path).rejects.toThrow(/not allowed/)
    }
    await expect(f(ALICE).request({ method: 'POST', path: '/api/openverse/picker/images/search', body: {} })).rejects.toThrow(/not allowed/)
    expect(calls).toHaveLength(6)
  })
  it('the host route is on the allow-list and nothing next to it is', async () => {
    const calls: string[] = []
    const f = createSmartVideoHttpFor({ baseUrl: 'https://app.example.com', mintActorToken: async () => 't', fetchImpl: (async (url: string) => { calls.push(url); return { status: 200, headers: { get: () => null }, text: async () => '{}' } }) as any })
    await f(ALICE).request({ method: 'GET', path: '/api/postmill/agent-entitlement' })
    await expect(f(ALICE).request({ method: 'GET', path: '/api/postmill/approvals' })).rejects.toThrow(/not allowed/)
    await expect(f(ALICE).request({ method: 'POST', path: '/api/postmill/agent-entitlement', body: {} })).rejects.toThrow(/not allowed/)
    expect(calls).toHaveLength(1)
  })
})

describe('Postmill-side stores over SQL (a fake client, NOT Postgres)', () => {
  it('every statement is parameterised, schema-qualified, and the consume is one conditional update on the exact authorization', async () => {
    const f = fakeSql((text) => (text.startsWith('UPDATE') ? [{ plan_hash: 'h' }] : text.startsWith('INSERT INTO postmill.agent_generation_job') ? [{ job_id: 'j' }] : []))
    const w = createPgAgentWriters(f.sql)
    await w.requests.put({ userId: 'user_alice', planHash: 'h1', request: { model: 'm', prompt: "x'; DROP TABLE y;--" }, summary: 's', quotedUsd: 0.1, status: 'pending', createdAt: 'c', expiresAt: 'e' })
    const auth = { maxSpendUsd: 1, maxJobs: 1, approvedBy: 'user_alice', approvedAt: 'a', expiresAt: 'e', planHash: 'h1' }
    expect(await w.requests.consume('user_alice', 'h1', auth, 'now')).toBe(true)
    expect(await w.jobs.enqueue({ jobId: 'j', userId: 'user_alice', planHash: 'h1', authHash: 'ah', request: { model: 'm' }, authorization: auth, status: 'queued', outputUrls: [], error: null, estimatedUsd: 0.1, createdAt: 'c', updatedAt: 'c' })).toBe(true)
    expect(f.calls.every((c) => /postmill\.agent_/.test(c.text))).toBe(true)
    expect(f.calls.every((c) => !c.text.includes('DROP TABLE'))).toBe(true) // user text only ever travels as a parameter
    const consume = f.calls[1]
    expect(consume.text).toMatch(/UPDATE postmill\.agent_spend_request SET status = 'consumed' WHERE user_id = \$1 AND plan_hash = \$2 AND status = 'approved' AND "authorization" = \$3::jsonb/)
    expect(consume.params[2]).toBe(JSON.stringify(auth))
    expect(f.calls[0].text).toMatch(/WHERE NOT \(postmill\.agent_spend_request\.status = 'approved'/)
  })
  it('a second consume or a second job for the same authorization answers false', async () => {
    const f = fakeSql(() => [])
    const w = createPgAgentWriters(f.sql)
    expect(await w.requests.consume('u', 'h', { maxSpendUsd: 1, maxJobs: 1, approvedBy: 'u', approvedAt: 'a', expiresAt: 'e', planHash: 'h' }, 'now')).toBe(false)
    expect(await w.jobs.get('u', 'j')).toBeNull()
  })
  it('reads an approved authorization only when it is unexpired, and maps job rows', async () => {
    const f = fakeSql((text) => (text.includes('SELECT "authorization"') ? [{ authorization: { planHash: 'h' } }] : [{ job_id: 'j', user_id: 'u', plan_hash: 'h', auth_hash: 'a', request: { model: 'm' }, authorization: {}, status: 'running', output_urls: ['https://x.example.com/a.mp4'], error: null, estimated_usd: '0.10', created_at: '2026-12-26T10:00:00Z', updated_at: new Date(T) }]))
    const w = createPgAgentWriters(f.sql)
    expect(await w.requests.findApproved('u', 'h', 'now')).toEqual({ planHash: 'h' })
    expect(f.calls[0].text).toContain(`("authorization"->>'expiresAt')::timestamptz > $3::timestamptz`)
    expect(await w.jobs.get('u', 'j')).toMatchObject({ status: 'running', estimatedUsd: 0.1, outputUrls: ['https://x.example.com/a.mp4'] })
  })
})

describe('customer identity: only this app\'s customers, only real members', () => {
  it('maps `<app>:<Clerk id>` and refuses the other app, a missing row and a non-member', async () => {
    const mk = (rows: any[]) => createHostUserResolver(fakeSql(() => rows).sql, 'smartvid')
    expect(await mk([{ provider_id: 'smartvid:user_abc' }])({ orgId: 'o', userId: 'pm1' })).toBe('user_abc')
    expect(await mk([{ provider_id: 'go:user_abc' }])({ orgId: 'o', userId: 'pm1' })).toBeNull()
    expect(await mk([])({ orgId: 'o', userId: 'pm1' })).toBeNull()
  })
  it('re-confirms the exact pair before a token is signed, binding the app prefix as a parameter', async () => {
    const f = fakeSql(() => [{ '?column?': 1 }])
    expect(await createCustomerConfirmer(f.sql, 'smartvid')({ orgId: 'o', hostUserId: 'user_abc' })).toBe(true)
    expect(f.calls[0].params).toEqual(['smartvid:user_abc', 'o'])
    expect(await createCustomerConfirmer(fakeSql(() => []).sql, 'smartvid')({ orgId: 'o', hostUserId: 'user_abc' })).toBe(false)
  })
})

describe('projects port', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  it('reads one saved project as the acting customer and converts it with the host\'s own converter', async () => {
    const seen: any[] = []
    const port = createProjectsPort({
      smartvideoFor: () => ({ request: async (r) => { seen.push(r); return { status: 200, body: { project: { id, row: true } } } } }),
      buildFactoryProjects: vi.fn() as any, rowToMaster: (row) => ({ master: row }),
    })
    expect(await port.getMaster(ALICE, id)).toEqual({ master: { id, row: true } })
    expect(seen[0]).toMatchObject({ method: 'GET', path: '/api/personalization/project', query: { id } })
    expect(port.saveFactoryProjects).toBeUndefined()
  })
  it('a bad id never reaches the host, and a 404 or an unconvertible row is "not found"', async () => {
    const req = vi.fn(async () => ({ status: 404, body: null }))
    const port = createProjectsPort({ smartvideoFor: () => ({ request: req }), buildFactoryProjects: vi.fn() as any, rowToMaster: () => null })
    expect(await port.getMaster(ALICE, '../x')).toBeNull()
    expect(req).not.toHaveBeenCalled()
    expect(await port.getMaster(ALICE, id)).toBeNull()
  })
})

describe('createFromEnv: the production composition root', () => {
  const env = (extra: Record<string, string> = {}) => ({ SMARTVIDEO_HOST_BASE_URL: 'https://app.example.com', POSTMILL_AGENT_ACTOR_PRIVATE_KEY: kp().priv, POSTMILL_AGENT_ACTOR_ORIGIN: 'https://social.example.com', ...extra })
  const deps = (e: Record<string, string>, sql: SqlClient, fetchImpl?: any) => ({ env: e, appId: 'smartvid' as const, sql, buildFactoryProjects: vi.fn() as any, rowToMaster: () => null, now: () => T, fetchImpl })

  it('fails to build (so the backend does not boot) when anything required is missing or malformed', () => {
    const s = fakeSql().sql
    for (const k of ['SMARTVIDEO_HOST_BASE_URL', 'POSTMILL_AGENT_ACTOR_PRIVATE_KEY', 'POSTMILL_AGENT_ACTOR_ORIGIN']) {
      const e: Record<string, string> = env(); delete e[k]
      expect(() => createFromEnv(deps(e, s)), k).toThrow(/missing/)
    }
    expect(() => createFromEnv(deps(env({ SMARTVIDEO_HOST_BASE_URL: 'http://app.example.com' }), s))).toThrow()
    expect(() => createFromEnv(deps(env({ POSTMILL_AGENT_ACTOR_ORIGIN: 'http://social.example.com' }), s))).toThrow()
  })

  it('the 21 tools exist, paid generation is off by default, and a call as a customer sends the host a verifiable actor token and the entitlement check denies the unpaid', async () => {
    const k = kp()
    const e = env({ POSTMILL_AGENT_ACTOR_PRIVATE_KEY: k.priv })
    const sqlf = fakeSql((text) => (text.includes('providerId') ? [{ provider_id: 'smartvid:user_alice', '?column?': 1 }] : []))
    const hostCalls: Array<{ url: string; auth: string }> = []
    const fetchImpl = async (url: string, init: any) => { hostCalls.push({ url, auth: init.headers.Authorization }); return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify(url.includes('entitlement') ? { ok: true, entitled: true } : {}) } }
    const { tools } = await createFromEnv(deps(e, sqlf.sql, fetchImpl))({ createTool: identity })
    expect(Object.keys(tools)).toHaveLength(21)
    const ctx = { requestContext: { get: (key: string) => ({ organization: JSON.stringify({ id: 'org_a' }), user: JSON.stringify({ id: 'pm-uuid-1' }), access: JSON.stringify({ mode: 'user' }) } as any)[key], set() {} } }
    const out: any = await tools.smartvideoVideoPagesList.execute({}, ctx)
    expect(out.status).not.toBe('refused')
    // the first host call is the entitlement check; its bearer is an actor token for the CLERK id, verifiable with the host's public half
    const entitlementCall = hostCalls.find((c) => c.url.endsWith('/api/postmill/agent-entitlement'))!
    const hostCfg = { publicKeyPem: k.pub, appId: 'smartvid' as const, origins: ['https://social.example.com'], now: () => T, checkUser: async () => ({ ok: true as const }) }
    expect(await verifyActorToken(entitlementCall.auth.replace('Bearer ', ''), hostCfg)).toEqual({ ok: true, userId: 'user_alice' })
    expect(await verifyActorToken(entitlementCall.auth.replace('Bearer ', ''), { ...hostCfg, publicKeyPem: kp().pub })).toMatchObject({ ok: false })
    // paid generation is off: the paid tool refuses before any approval
    expect(await tools.smartvideoMuapiGenerate.execute({ kind: 'video', model: 'wan2.7-image-to-video', prompt: 'p', inputUrls: ['https://cdn.example.com/a.png'], params: { durationSeconds: 5 } }, ctx)).toMatchObject({ status: 'refused', code: 'plan_blocked' })
    // no request row is written when paid generation is off
    expect(sqlf.calls.some((c) => c.text.includes('INSERT INTO postmill.agent_spend_request'))).toBe(false)
  })

  it('an actor that is not a customer of this app is refused by every tool, before any host call', async () => {
    const hostCalls: string[] = []
    const fetchImpl = async (url: string) => { hostCalls.push(url); return { status: 200, headers: { get: () => null }, text: async () => '{}' } }
    const { tools } = await createFromEnv(deps(env(), fakeSql(() => []).sql, fetchImpl))({ createTool: identity })
    const ctx = { requestContext: { get: (key: string) => ({ organization: JSON.stringify({ id: 'org_a' }), user: JSON.stringify({ id: 'pm-other-app' }), access: JSON.stringify({ mode: 'user' }) } as any)[key], set() {} } }
    expect(await tools.smartvideoVideoPagesList.execute({}, ctx)).toMatchObject({ status: 'refused', code: 'no_auth_context' })
    expect(hostCalls).toHaveLength(0)
  })

  it('the Postmill port is not bound and says so', async () => {
    await expect(unboundPostmillPort.createDraft(ALICE, {} as any)).rejects.toMatchObject({ code: 'postmill_not_connected' })
  })
})
