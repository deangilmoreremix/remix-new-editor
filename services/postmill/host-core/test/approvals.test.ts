import { describe, expect, it } from 'vitest'
import { MuapiGenerationAdapter } from '../../muapi/src/generationAdapter'
import { MuapiPublishService } from '../../muapi/src/publish/service'
import { InMemoryKeyValueStore } from '../../muapi/src/store'
import { PublishRefusedError } from '../../muapi/src/errors'
import { planGeneration } from '../../muapi/src/planner'
import { FakeTransport, IMG, MODELS, noSleep } from '../../muapi/test/helpers'
import { fakeEngine } from '../../muapi/test/publishHelpers'
import { buildPublishContent } from '../src/content'
import { createLocalApprovalVerifier } from '../src/verifier'
import { loadApprovalPublicKey } from '../src/signing'
import { POST_BODY, makeHost } from './helpers'

const USER = 'user_alice'
const ui = { source: 'publish_now_ui' }
const agent = { source: 'agent_tool' }

async function approve(h: ReturnType<typeof makeHost>, user = USER, body: Record<string, unknown> = {}) {
  const r = await h.service.handle(user, { action: 'approve_publish', content: POST_BODY(), ...body })
  return r
}
const contentFor = (user = USER, over: Record<string, unknown> = {}) => {
  const b = buildPublishContent(POST_BODY(over), user)
  if (!b.ok) throw new Error(b.message)
  return b.content
}

describe('publish approvals: issuing', () => {
  it('signs a human, <=1h, server-hashed Publish Now for the authenticated user', async () => {
    const h = makeHost()
    const r = await approve(h)
    expect(r.status).toBe(200)
    const a = r.body.approval as any
    expect(a).toMatchObject({ postId: 'post-1', approvedBy: USER, action: 'publish_now', platforms: ['youtube', 'tiktok'] })
    expect(a.signature).toMatch(/^[A-Za-z0-9_-]{80,}$/)
    expect(Date.parse(a.expiresAt) - Date.parse(a.approvedAt)).toBeLessThanOrEqual(3_600_000)
    expect(a.contentHash).toBe(buildPublishContent(POST_BODY(), USER).ok && (buildPublishContent(POST_BODY(), USER) as any).contentHash)
    expect((r.body.summary as any)).toMatchObject({ platformLabels: ['YouTube', 'TikTok'], estimatedPublishCostUsd: 0.03 })
    expect(h.rows.rows.size).toBe(1)
  })

  it('ignores a client-supplied approver / tenant and refuses automated callers', async () => {
    const h = makeHost()
    const r = await approve(h, USER, { approvedBy: 'user_bob', tenantId: 'someone-else', content: { ...POST_BODY(), approvedBy: 'user_bob', tenantId: 'someone-else' } })
    expect((r.body.approval as any).approvedBy).toBe(USER)
    expect((await h.service.handle('agent:planner', { action: 'approve_publish', content: POST_BODY() })).status).toBe(401)
  })

  it('refuses a tampered client content hash and anything that looks scheduled', async () => {
    const h = makeHost()
    const bad = await approve(h, USER, { contentHash: 'f'.repeat(64) })
    expect(bad.status).toBe(409)
    expect((bad.body.error as any).code).toBe('content_hash_mismatch')
    expect(h.rows.rows.size).toBe(0)

    const sched = await approve(h, USER, { content: POST_BODY({ publishAt: '2026-12-25T10:00:00Z' }) })
    expect(sched.status).toBe(422)
    expect((sched.body.error as any).code).toBe('scheduled_publish_refused')
    const cal = await approve(h, USER, { content: POST_BODY({ copy: { master: 'x', platforms: {}, calendarSlot: 'tue-9am' } }) })
    expect((cal.body.error as any).code).toBe('scheduled_publish_refused')
  })

  it('rejects a lifetime over one hour and non-https media', async () => {
    const h = makeHost()
    expect((await approve(h, USER, { ttlMinutes: 61 })).status).toBe(400)
    expect((await approve(h, USER, { ttlMinutes: 5 })).status).toBe(200)
    const http = await approve(h, USER, { content: POST_BODY({ asset: { type: 'video', url: 'http://cdn.example.com/v.mp4' } }) })
    expect(http.status).toBe(422)
  })

  it('a changed caption or media produces a different hash (what is shown is what is signed)', async () => {
    const h = makeHost()
    const a = (await approve(h)).body.approval as any
    const b = (await approve(h, USER, { content: POST_BODY({ copy: { master: 'Hello world!', platforms: {} } }) })).body.approval as any
    expect(a.contentHash).not.toBe(b.contentHash)
  })
})

describe('publish approvals: MuAPI verifies and consumes them', () => {
  const setup = () => {
    const h = makeHost()
    const verifyApproval = createLocalApprovalVerifier({ publicKey: loadApprovalPublicKey(h.env), store: h.store, now: () => h.clock.now() })
    const fe = fakeEngine()
    const service = new MuapiPublishService({ store: new InMemoryKeyValueStore(), engine: fe.engine, requireDiscoveredAccounts: false, clock: h.clock, verifyApproval })
    return { h, fe, service }
  }

  it('round trip: server-signed approval publishes through an agent_tool trigger, and only once (single use)', async () => {
    const { h, fe, service } = setup()
    const a = (await approve(h)).body.approval as any
    // agent-tools consumes before calling the publish port
    expect(await h.store.consume('publish', a)).toBe(true)
    const res = await service.publishNow({ content: contentFor(), approval: a, trigger: agent })
    expect(res.results.map((r) => r.status)).toEqual(['published', 'published'])
    expect(fe.publishCalls).toHaveLength(2)
    // replay: the approval cannot be redeemed again
    expect(await h.store.consume('publish', a)).toBe(false)
  })

  it('a hand-made approval (no host signature) cannot publish from an agent', async () => {
    const { h, service } = setup()
    const a = { ...((await approve(h)).body.approval as any) }
    delete a.signature
    await expect(service.publishNow({ content: contentFor(), approval: a, trigger: agent })).rejects.toMatchObject({ reason: 'approval_signature_invalid' })
  })

  it('a signature minted for another document, or tampered fields, are rejected', async () => {
    const { h, service } = setup()
    const a = (await approve(h)).body.approval as any
    const other = (await approve(h, USER, { content: POST_BODY({ postId: 'post-2' }) })).body.approval as any
    // swap in another approval's signature
    await expect(service.publishNow({ content: contentFor(), approval: { ...a, signature: other.signature }, trigger: agent })).rejects.toBeInstanceOf(PublishRefusedError)
    // widen the platforms / move the expiry: signature no longer matches
    const wide = { ...a, platforms: [...a.platforms, 'x'] }
    await expect(service.publishNow({ content: contentFor(), approval: wide, trigger: agent })).rejects.toBeInstanceOf(PublishRefusedError)
    const longer = { ...a, expiresAt: new Date(Date.parse(a.expiresAt) + 1000).toISOString() }
    await expect(service.publishNow({ content: contentFor(), approval: longer, trigger: agent })).rejects.toBeInstanceOf(PublishRefusedError)
  })

  it('post edited after approval: MuAPI refuses (content hash), nothing is sent', async () => {
    const { h, fe, service } = setup()
    const a = (await approve(h)).body.approval as any
    const edited = contentFor(USER, { copy: { master: 'Changed after approval', platforms: {} } })
    await expect(service.publishNow({ content: edited, approval: a, trigger: agent })).rejects.toMatchObject({ reason: 'approval_mismatch' })
    expect(fe.publishCalls).toHaveLength(0)
  })

  it('expired approvals are refused by MuAPI and cannot be consumed', async () => {
    const { h, fe, service } = setup()
    const a = (await approve(h, USER, { ttlMinutes: 5 })).body.approval as any
    h.clock.advance(6 * 60_000)
    await expect(service.publishNow({ content: contentFor(), approval: a, trigger: agent })).rejects.toMatchObject({ reason: 'approval_expired' })
    expect(await h.store.consume('publish', a)).toBe(false)
    expect(fe.publishCalls).toHaveLength(0)
  })

  it('an approval this host never recorded is refused even with a valid-looking signature copy', async () => {
    const { h, service } = setup()
    const a = (await approve(h)).body.approval as any
    h.rows.rows.clear() // e.g. restored from another environment
    await expect(service.publishNow({ content: contentFor(), approval: a, trigger: agent })).rejects.toMatchObject({ reason: 'approval_signature_invalid' })
  })
})

describe('redeem endpoint (browser path): wrong user, replay, expiry', () => {
  it('consumes once; second use, other user, expired and forged are all refused', async () => {
    const h = makeHost()
    const a = (await approve(h)).body.approval as any
    expect((await h.service.handle('user_bob', { action: 'redeem', kind: 'publish', document: a })).status).toBe(403)
    expect(h.rows.rows.size).toBe(1)
    expect([...h.rows.rows.values()][0].usedAt).toBeNull()
    expect((await h.service.handle(USER, { action: 'redeem', kind: 'publish', document: a })).status).toBe(200)
    const again = await h.service.handle(USER, { action: 'redeem', kind: 'publish', document: a })
    expect(again.status).toBe(409)
    expect((again.body.error as any).code).toBe('approval_not_redeemable')

    const forged = { ...a, contentHash: 'a'.repeat(64) }
    expect((await h.service.handle(USER, { action: 'redeem', kind: 'publish', document: forged })).status).toBe(409)

    const b = (await approve(h, USER, { ttlMinutes: 1, content: POST_BODY({ postId: 'post-9' }) })).body.approval as any
    h.clock.advance(2 * 60_000)
    expect((await h.service.handle(USER, { action: 'redeem', kind: 'publish', document: b })).status).toBe(409)
  })

  it('concurrent redemptions have exactly one winner', async () => {
    const h = makeHost()
    const a = (await approve(h)).body.approval as any
    const rs = await Promise.all(Array.from({ length: 8 }, () => h.service.handle(USER, { action: 'redeem', kind: 'publish', document: a })))
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1)
  })
})

describe('spend authorizations', () => {
  const full = (n = 2) => ({ mode: 'full', requests: Array.from({ length: n }, (_, i) => ({ rowKey: `r${i}`, request: { model: MODELS.i2vPriced2, prompt: `p${i}`, imageUrls: [IMG], durationSeconds: 5 } })) })
  const unpriced = { mode: 'hybrid', rows: ['a', 'b'], shared: { model: MODELS.t2i, prompt: 'hero' } }

  it('recomputes price, jobs and planHash on the server; client numbers are never read', async () => {
    const h = makeHost()
    const body = { action: 'approve_spend', plan: { ...full(), costUsd: 0.0001, estimate: { totalUsd: 0 }, totalUsd: 0, maxJobs: 99, planHash: undefined }, costUsd: 0.0001, estimateUsd: 0, maxJobs: 99, tenantId: 'other' }
    const r = await h.service.handle(USER, body)
    expect(r.status).toBe(200)
    const auth = r.body.authorization as any
    const server = planGeneration({ tenantId: USER, mode: 'full', rowKeys: ['r0', 'r1'], perRow: (rk) => ({ model: MODELS.i2vPriced2, prompt: `p${rk.slice(1)}`, imageUrls: [IMG], durationSeconds: 5 }) })
    expect(auth).toMatchObject({ approvedBy: USER, planHash: server.planHash, maxJobs: 2, maxSpendUsd: 0.2 })
    expect((r.body.plan as any).cost).toEqual({ status: 'known', totalUsd: 0.2 })
    expect(auth.acceptUnpriced).toBeUndefined()
    expect(Object.keys(auth).sort()).toEqual(['approvedAt', 'approvedBy', 'expiresAt', 'maxJobs', 'maxSpendUsd', 'planHash'])
  })

  it('a limit below the server estimate is refused, and a stale planHash returns the new plan', async () => {
    const h = makeHost()
    const low = await h.service.handle(USER, { action: 'approve_spend', plan: full(), maxSpendUsd: 0.05 })
    expect(low.status).toBe(422)
    expect((low.body.error as any).code).toBe('cap_below_estimate')
    const stale = await h.service.handle(USER, { action: 'approve_spend', plan: full(), planHash: 'deadbeef' })
    expect(stale.status).toBe(409)
    expect((stale.body.error as any).plan.planHash).toMatch(/^[0-9a-f]{64}$/)
    expect(h.rows.rows.size).toBe(0)
  })

  it('flags unknown prices and needs explicit acceptance AND a limit', async () => {
    const h = makeHost()
    const prev = await h.service.handle(USER, { action: 'preview_spend', plan: unpriced })
    expect((prev.body.plan as any).cost.status).toBe('unknown')
    expect((prev.body.plan as any).jobs[0].price.status).toBe('unknown')
    const noAccept = await h.service.handle(USER, { action: 'approve_spend', plan: unpriced, maxSpendUsd: 5 })
    expect((noAccept.body.error as any).code).toBe('unpriced_not_accepted')
    const noCap = await h.service.handle(USER, { action: 'approve_spend', plan: unpriced, acceptUnpriced: true })
    expect((noCap.body.error as any).code).toBe('cap_required')
    const ok = await h.service.handle(USER, { action: 'approve_spend', plan: unpriced, acceptUnpriced: true, maxSpendUsd: 5 })
    expect((ok.body.authorization as any)).toMatchObject({ acceptUnpriced: true, maxJobs: 1, maxSpendUsd: 5 })
  })

  it('caps one approval at the host limit and its lifetime at 24h', async () => {
    const h = makeHost({ POSTMILL_APPROVAL_MAX_SPEND_USD: '1' })
    expect(((await h.service.handle(USER, { action: 'approve_spend', plan: unpriced, acceptUnpriced: true, maxSpendUsd: 2 })).body.error as any).code).toBe('cap_too_high')
    expect((await h.service.handle(USER, { action: 'approve_spend', plan: full(), ttlMinutes: 24 * 60 + 1 })).status).toBe(400)
  })

  it('the issued authorization runs the MuAPI adapter once and is single use', async () => {
    const h = makeHost()
    const r = await h.service.handle(USER, { action: 'approve_spend', plan: full() })
    const auth = r.body.authorization as any
    const transport = new FakeTransport()
    const adapter = new MuapiGenerationAdapter({ mode: 'full', tenantId: USER, store: new InMemoryKeyValueStore(), transport, clock: h.clock, sleep: noSleep })
    const plan = adapter.plan({ rowKeys: ['r0', 'r1'], perRow: (rk) => ({ model: MODELS.i2vPriced2, prompt: `p${rk.slice(1)}`, imageUrls: [IMG], durationSeconds: 5 }) })
    expect(plan.planHash).toBe(auth.planHash)
    // redeem (browser path) then execute
    expect((await h.service.handle(USER, { action: 'redeem', kind: 'spend', document: auth })).status).toBe(200)
    const out = await adapter.execute(plan, auth)
    expect(out.errors).toEqual([])
    expect(transport.submitCalls).toHaveLength(2)
    expect((await h.service.handle(USER, { action: 'redeem', kind: 'spend', document: auth })).status).toBe(409)
    expect(await h.store.consume('spend', auth)).toBe(false)
  })

  it('another user cannot redeem it, and an edited document is not redeemable', async () => {
    const h = makeHost()
    const auth = (await h.service.handle(USER, { action: 'approve_spend', plan: full() })).body.authorization as any
    expect((await h.service.handle('user_bob', { action: 'redeem', kind: 'spend', document: auth })).status).toBe(403)
    expect(await h.store.consume('spend', { ...auth, maxSpendUsd: 99 })).toBe(false)
    expect(await h.store.consume('spend', { ...auth, maxJobs: 50 })).toBe(false)
    expect(await h.store.consume('spend', auth)).toBe(true)
  })

  it('refuses free mode and unknown models', async () => {
    const h = makeHost()
    expect((await h.service.handle(USER, { action: 'approve_spend', plan: { mode: 'free', rows: ['a'] } })).status).toBe(422)
    const bad = await h.service.handle(USER, { action: 'approve_spend', plan: { mode: 'hybrid', rows: ['a'], shared: { model: 'nope', prompt: 'x' } } })
    expect((bad.body.error as any).code).toBe('plan_blocked')
  })
})

describe('fail closed', () => {
  it('no signing key / bad key / no database config => nothing is created', async () => {
    const { createApprovalServiceFromEnv } = await import('../src/config')
    expect(() => createApprovalServiceFromEnv({}, {})).toThrow(/POSTMILL_APPROVAL_SIGNING_KEY/)
    expect(() => createApprovalServiceFromEnv({ POSTMILL_APPROVAL_SIGNING_KEY: 'not a key' }, {})).toThrow(/valid PKCS8/)
    const { generateKeyPairSync } = await import('node:crypto')
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
    expect(() => createApprovalServiceFromEnv({ POSTMILL_APPROVAL_SIGNING_KEY: rsa }, {})).toThrow(/Ed25519/)
    const { newKeyEnv } = await import('./helpers')
    expect(() => createApprovalServiceFromEnv(newKeyEnv(), {})).toThrow(/SUPABASE_URL/)
    expect(() => createApprovalServiceFromEnv({ ...newKeyEnv(), SUPABASE_URL: 'https://x.supabase.co' }, {})).toThrow(/SERVICE_ROLE/)
  })
})
