// @vitest-environment node
// The composition root (src/lib/postmill/postmillHost.ts) with this app's REAL publishOne / buildPublishPayload and MuAPI's real
// publish service, against fakes for the network only: the muapi-proxy (proxyJson) and the approvals endpoint (a real approval
// service over in-memory rows, reached through the real browser client). Nothing live: no MuAPI, no Clerk, no Supabase.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { InMemoryKeyValueStore } from '../../services/postmill/muapi/src/store'
import { createApprovalClient } from '../../services/postmill/host-core/src/client'
import { createApprovalServiceFromEnv, createInMemoryApprovalRows } from '../../services/postmill/host-core/src/server'
import { buildPublishContent } from '../../services/postmill/host-core/src/content'

const h = vi.hoisted(() => ({ proxyJson: vi.fn() }))
vi.mock('../lib/muapi', () => ({ muapi: { proxyUrl: 'https://proj.supabase.co/functions/v1/muapi-proxy', proxyJson: h.proxyJson } }))
vi.mock('../lib/apiKeyManager.js', () => ({ apiKeyManager: { getMuapiKey: () => 'mu_key' } }))

import { createPostmillHost } from '../lib/postmill/postmillHost'
import { createProxyPublishDeps, withHttpStatus } from '../lib/postmill/proxyPublishDeps'

const { privateKey } = generateKeyPairSync('ed25519')
const ENV = { POSTMILL_APPROVAL_SIGNING_KEY: (privateKey.export({ type: 'pkcs8', format: 'pem' }) as string).replace(/\n/g, '\\n') }
const USER = 'user_alice'
const POST = {
  postId: 'post-1',
  asset: { type: 'video', url: 'https://cdn.example.com/v.mp4' },
  copy: { master: 'Hello', platforms: {}, title: 'My title' },
  destinations: [{ id: 'd', platform: 'youtube', accountId: '101', enabled: true }],
}

function setup() {
  const svc = createApprovalServiceFromEnv(ENV, { rows: createInMemoryApprovalRows() })
  const fetchImpl = async (_url: string, init: { body: string }) => {
    const res = await svc.service.handle(USER, JSON.parse(init.body))
    return { status: res.status, text: async () => JSON.stringify(res.body) }
  }
  const approvals = createApprovalClient({ endpoint: '/fake', getToken: async () => 'tok', fetchImpl })
  const host = createPostmillHost({ userId: USER, approvals, store: new InMemoryKeyValueStore(), getApiKey: () => 'mu_key' })
  const content = () => {
    const b = buildPublishContent(POST, USER)
    if (!b.ok) throw new Error(b.message)
    return b.content
  }
  return { host, approvals, content }
}

beforeEach(() => {
  h.proxyJson.mockReset()
  // submit -> request id, poll -> completed with the YouTube url
  h.proxyJson.mockImplementation(async (endpoint: string) => (endpoint.startsWith('predictions/') ? { status: 'completed', output: { url: 'https://www.youtube.com/watch?v=abcdefghijk' } } : { request_id: 'req_1' }))
})

describe('Postmill host composition root', () => {
  it('publishes through the real publishOne with a server-signed approval, once', async () => {
    const { host, approvals, content } = setup()
    const { approval } = await approvals.approvePublish(POST as never)
    const res = await host.publishApproved(content(), approval)
    expect(res.results[0]).toMatchObject({ platform: 'youtube', status: 'published', externalId: 'abcdefghijk', attempted: true })
    const submit = h.proxyJson.mock.calls.find((c) => c[0] === 'youtube-publish')
    expect(submit?.[1]).toMatchObject({ method: 'POST', params: { account_id: 101, media_url: 'https://cdn.example.com/v.mp4', title: 'My title' } })
    expect(h.proxyJson.mock.calls.filter((c) => c[0] === 'youtube-publish')).toHaveLength(1)
  })

  it('replaying the same approval is refused and sends nothing', async () => {
    const { host, approvals, content } = setup()
    const { approval } = await approvals.approvePublish(POST as never)
    await host.publishApproved(content(), approval)
    h.proxyJson.mockClear()
    await expect(host.publishApproved(content(), approval)).rejects.toMatchObject({ reason: 'approval_signature_invalid' })
    expect(h.proxyJson).not.toHaveBeenCalled()
  })

  it('no approval, or a post edited after approval: refused before any network call', async () => {
    const { host, approvals, content } = setup()
    await expect(host.publishApproved(content(), null as never)).rejects.toMatchObject({ reason: 'approval_missing' })
    const { approval } = await approvals.approvePublish(POST as never)
    const edited = buildPublishContent({ ...POST, copy: { ...POST.copy, title: 'Changed' } }, USER)
    if (!edited.ok) throw new Error('x')
    await expect(host.publishApproved(edited.content, approval)).rejects.toMatchObject({ reason: 'approval_mismatch' })
    expect(h.proxyJson).not.toHaveBeenCalled()
  })

  it('a 5xx on submit is "uncertain" (may be live), a 4xx is a definite rejection', async () => {
    const a = setup()
    h.proxyJson.mockRejectedValueOnce(new Error('Social API failed: 502 Bad Gateway - upstream'))
    const r1 = await a.host.publishApproved(a.content(), (await a.approvals.approvePublish(POST as never)).approval)
    expect(r1.results[0].status).toBe('uncertain')

    const b = setup()
    h.proxyJson.mockRejectedValueOnce(new Error('Social API failed: 400 Bad Request - bad account'))
    const r2 = await b.host.publishApproved(b.content(), (await b.approvals.approvePublish(POST as never)).approval)
    expect(r2.results[0].status).toBe('failed')
  })

  it('the spend path redeems the authorization on the server before the adapter runs (single use)', async () => {
    const { host, approvals } = setup()
    const plan = { mode: 'hybrid', rows: ['a'], shared: { model: 'wan2.7-image-to-video', prompt: 'p', imageUrls: ['https://cdn.example.com/a.png'], durationSeconds: 5 } }
    const { authorization } = await approvals.approveSpend(plan)
    const { buildPlanFromRequest } = await import('../../services/postmill/host-core/src/plan')
    const built = buildPlanFromRequest(plan, USER)
    if (!built.ok) throw new Error('plan')
    const hybridHost = createPostmillHost({ userId: USER, mode: 'hybrid', approvals, store: new InMemoryKeyValueStore(), getApiKey: () => 'mu_key' })
    void host
    const out = await hybridHost.executePaid(built.plan, authorization, { wait: false })
    expect(out.errors).toEqual([])
    await expect(hybridHost.executePaid(built.plan, authorization, { wait: false })).rejects.toThrow(/already used|expired/)
  })
})

describe('proxy publish deps', () => {
  it('parses an HTTP status out of the proxy client message', () => {
    expect((withHttpStatus(new Error('Social API failed: 404 Not Found - x')) as { status?: number }).status).toBe(404)
    expect((withHttpStatus(new Error('boom')) as { status?: number }).status).toBeUndefined()
  })
  it('a platform rejection while polling is marked rejected (nothing went live)', async () => {
    const deps = createProxyPublishDeps({ proxyJson: async () => ({ status: 'failed', error: 'Video too long' }), sleep: async () => undefined })
    await expect(deps.poll('k', 'r1')).rejects.toMatchObject({ isRejected: true, message: 'Video too long' })
  })
  it('retries transient poll errors and fails fast on a 4xx', async () => {
    let n = 0
    const ok = createProxyPublishDeps({ proxyJson: async () => { if (++n < 3) throw new Error('Social API failed: 503 x'); return { status: 'completed', output: { url: 'u' } } }, sleep: async () => undefined })
    expect((await ok.poll('k', 'r1')).output.url).toBe('u')
    const bad = createProxyPublishDeps({ proxyJson: async () => { throw new Error('Social API failed: 401 nope') }, sleep: async () => undefined })
    await expect(bad.poll('k', 'r1')).rejects.toMatchObject({ status: 401 })
  })
})
