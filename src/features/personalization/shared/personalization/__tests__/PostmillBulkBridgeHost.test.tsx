// @vitest-environment jsdom
import React, { act } from 'react'
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { generateKeyPairSync } from 'node:crypto'
import { PostmillBulkBridgeHost, createTokenIssuer, type PostmillBridgeStatus } from '../PostmillBulkBridgeHost'
import { buildBridgeVerifierConfig } from '../postmillBridgeConfig'
import type { PostmillMasterCatalog } from '../postmillMasters'
import { createHandler as createTokenHandler } from '../../../../../../netlify/functions/postmill-bridge-token.js'
// The bridge's own host runtime and test engine, to prove the real handshake end to end with this component's `issueToken`.
import { createRenderBridgeHost } from '../../../../../../services/postmill/bridge/src/runner'
import { createHostVerifier } from '../../../../../../services/postmill/bridge/src/verifier'
import { fakeBuildProjects, fakeExporter, fakeQueueFactory, envelope, startPayload, type FakeProps } from '../../../../../../services/postmill/bridge/test/helpers'

const durableStarter = vi.hoisted(() => vi.fn((..._args: unknown[]) => () => {}))
vi.mock('../postmillDurableBridge', () => ({ startDurableHostBridge: durableStarter }))

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const PUB = publicKey.export({ type: 'spki', format: 'pem' }) as string
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
const POSTMILL = 'https://social.example'
const config = buildBridgeVerifierConfig('smartvid', PUB, POSTMILL)!

const mounted: Array<{ root: ReturnType<typeof createRoot>; el: HTMLElement }> = []
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
async function mount(props: React.ComponentProps<typeof PostmillBulkBridgeHost>) {
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el); mounted.push({ root, el })
  await act(async () => { root.render(<PostmillBulkBridgeHost {...props} />) })
  await flush()
  return el
}
afterEach(() => { for (const { root, el } of mounted.splice(0)) { act(() => root.unmount()); el.remove() } })
const statusOf = (el: HTMLElement) => el.querySelector('[data-postmill-bridge-status]')?.getAttribute('data-postmill-bridge-status')
const catalog = (n = 1): PostmillMasterCatalog => ({ masters: Array.from({ length: n }, (_, i) => ({ id: `m${i}`, label: `Master ${i}` })), resolve: async () => null })

describe('PostmillBulkBridgeHost', () => {
  it('starts the bridge once with the verifier config, the customer masters and the stored key, and stops it on unmount', async () => {
    const stop = vi.fn()
    const start = vi.fn(() => stop)
    const cat = catalog(2)
    const statuses: PostmillBridgeStatus[] = []
    const el = await mount({ config, loadCatalog: async () => cat, startBridge: start as never, getApiKey: () => 'user-key', getSessionToken: async () => 'clerk-jwt', onStatus: (s) => statuses.push(s) })
    expect(start).toHaveBeenCalledTimes(1)
    const opts = (start.mock.calls[0] as unknown as [Record<string, unknown>])[0] as { verifier: unknown; masters: unknown; getApiKey: () => string | null; resolveMaster: unknown; issueToken: unknown }
    expect(opts.verifier).toBe(config)
    expect(opts.masters).toEqual(cat.masters)
    expect(opts.getApiKey()).toBe('user-key')
    expect(typeof opts.resolveMaster).toBe('function')
    expect(statusOf(el)).toBe('ready')
    expect(statuses).toEqual(['ready'])
    expect(stop).not.toHaveBeenCalled()
    act(() => mounted[0].root.unmount())
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('AG-01: hands the bridge a channel discovery (the given one, or the real default) without calling it until Postmill asks', async () => {
    const start = vi.fn(() => () => {})
    const given = vi.fn(async () => ({ status: 'no_key' as const, accounts: [], ignored: 0, fetchedAt: '2026-12-17T10:00:00.000Z' }))
    await mount({ config, loadCatalog: async () => catalog(1), startBridge: start as never, getApiKey: () => 'k', discoverChannels: given })
    const withGiven = (start.mock.calls[0] as unknown as [{ discoverChannels?: (s?: AbortSignal) => Promise<unknown> }])[0]
    expect(given).not.toHaveBeenCalled()
    await expect(withGiven.discoverChannels!()).resolves.toMatchObject({ status: 'no_key' })
    expect(given).toHaveBeenCalledTimes(1)
    start.mockClear()
    await mount({ config, loadCatalog: async () => catalog(1), startBridge: start as never, getApiKey: () => 'k' })
    expect(typeof (start.mock.calls[0] as unknown as [{ discoverChannels?: unknown }])[0].discoverChannels).toBe('function')
  })

  it('uses the durable batch-store bridge only when asked, with the same options and the embedder\'s reattach', async () => {
    durableStarter.mockClear()
    const reattach = vi.fn(() => null)
    await mount({ config, loadCatalog: async () => catalog(1), durable: { reattach }, getApiKey: () => 'k' })
    expect(durableStarter).toHaveBeenCalledTimes(1)
    const [opts, durable] = durableStarter.mock.calls[0] as unknown as [{ verifier: unknown; masters: unknown[]; getApiKey: () => string | null }, { reattach: unknown }]
    expect(opts.verifier).toBe(config)
    expect(opts.masters).toHaveLength(1)
    expect(opts.getApiKey()).toBe('k')
    expect(durable.reattach).toBe(reattach)
    durableStarter.mockClear()
    await mount({ config, loadCatalog: async () => catalog(1), durable: true })
    // `durable: true` (the SmartSocial mount): a batch that was running when the page reloaded resumes with no dialog, from the shared store.
    const defaults = durableStarter.mock.calls[0][1] as { reattach: (m: { origin: string }) => { source: unknown; origin: string } | null; store: unknown }
    expect(defaults.reattach({ origin: 'https://social.example' })).toEqual({ source: null, origin: 'https://social.example' })
    expect(defaults.store).toBeTruthy()
  })

  it('does not start without a bridge configuration (fails closed) and says so', async () => {
    const start = vi.fn()
    const el = await mount({ config: null, loadCatalog: async () => catalog(), startBridge: start as never })
    expect(start).not.toHaveBeenCalled()
    expect(statusOf(el)).toBe('not-configured')
  })

  it('still starts with no saved videos, and tells the customer what to do', async () => {
    const start = vi.fn(() => () => {})
    const el = await mount({ config, loadCatalog: async () => catalog(0), startBridge: start as never })
    expect(start).toHaveBeenCalledTimes(1)
    expect(statusOf(el)).toBe('no-masters')
    expect(el.textContent).toMatch(/saved personalized video/i)
  })

  it('reports an error, never throws, when the bridge cannot start; and does not start after an unmount', async () => {
    const el = await mount({ config, loadCatalog: async () => catalog(), startBridge: (() => { throw new Error('boom') }) as never })
    expect(statusOf(el)).toBe('error')
    const start = vi.fn(() => () => {})
    let release: (c: PostmillMasterCatalog) => void = () => {}
    const slow = new Promise<PostmillMasterCatalog>((r) => { release = r })
    await mount({ config, loadCatalog: () => slow, startBridge: start as never })
    act(() => mounted[1].root.unmount())
    await act(async () => { release(catalog()); await slow })
    expect(start).not.toHaveBeenCalled()
  })

  it('does not ask for a MuAPI key in Free mode: uploads work without one (the strip says what is true)', async () => {
    const el = await mount({ config, loadCatalog: async () => catalog(), startBridge: (() => () => {}) as never, getApiKey: () => '' })
    expect(el.textContent).not.toMatch(/MuAPI key/)
    expect(el.textContent).not.toMatch(/delivered/)
    expect(el.textContent).toMatch(/carries on from where it stopped/)
  })

  it('hands the bridge the project saver by default, and none when turned off', async () => {
    const start = vi.fn(() => () => {})
    await mount({ config, loadCatalog: async () => catalog(), startBridge: start as never })
    expect(typeof (start.mock.calls[0] as unknown as [{ saveProjects: unknown }])[0].saveProjects).toBe('function')
    const off = vi.fn(() => () => {})
    await mount({ config, loadCatalog: async () => catalog(), startBridge: off as never, saveProjects: false })
    expect((off.mock.calls[0] as unknown as [{ saveProjects: unknown }])[0].saveProjects).toBeUndefined()
  })

  it('does not start the bridge twice for a re-render of the same props', async () => {
    const start = vi.fn(() => () => {})
    const el = await mount({ config, loadCatalog: async () => catalog(), startBridge: start as never })
    await act(async () => { mounted[0].root.render(<PostmillBulkBridgeHost config={config} loadCatalog={async () => catalog()} startBridge={start as never} />) })
    await flush()
    expect(start).toHaveBeenCalledTimes(1)
    expect(statusOf(el)).toBe('ready')
  })
})

describe('createTokenIssuer', () => {
  const ok = (body: unknown) => vi.fn(async () => ({ ok: true, status: 200, json: async () => body }) as never)
  it('posts only appId, origin and batchId (and no spend unless the person approved limits), authenticated as the session; returns token, expiry and the SERVER-granted spend', async () => {
    const fetchImpl = ok({ token: 'tok', expiresAt: 123, spend: { approved: true, maxJobs: 9, maxSpendUsd: 9 }, extra: 'dropped' })
    const issue = createTokenIssuer({ endpoint: '/e', getSessionToken: async () => 'clerk-jwt', fetchImpl })
    const issued = await issue({ appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789', ...{ userId: 'user_evil', scope: ['generate'] } } as never)
    expect(issued).toEqual({ token: 'tok', expiresAt: 123, spend: { approved: true, maxJobs: 9, maxSpendUsd: 9 } })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/e')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer clerk-jwt')
    expect(JSON.parse(init.body as string)).toEqual({ appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789' })
  })
  it('sends the approved limits as a request, and drops a malformed spend from the answer', async () => {
    const fetchImpl = ok({ token: 'tok', expiresAt: 123, spend: { approved: true, maxJobs: -1, maxSpendUsd: 5 } })
    const issued = await createTokenIssuer({ endpoint: '/e', fetchImpl, getSpend: () => ({ maxJobs: 4, maxSpendUsd: 2 }) })({ appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789' })
    expect(issued).toEqual({ token: 'tok', expiresAt: 123 })
    expect(JSON.parse(((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]).body as string)).toEqual({ appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789', spend: { maxJobs: 4, maxSpendUsd: 2 } })
  })
  it('throws on a refusal or a malformed answer (the bridge then tells Postmill the token is unavailable)', async () => {
    const req = { appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789' } as const
    await expect(createTokenIssuer({ endpoint: '/e', fetchImpl: vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }) as never) })(req)).rejects.toThrow(/403/)
    await expect(createTokenIssuer({ endpoint: '/e', fetchImpl: ok({ token: 5 }) })(req)).rejects.toThrow(/unexpected/)
    await expect(createTokenIssuer({ endpoint: '/e', fetchImpl: ok(null) })(req)).rejects.toThrow(/unexpected/)
  })
})

describe('handshake with the real token endpoint and the bridge runner', () => {
  it('hello -> token from the endpoint -> capabilities; a start-batch carrying that token renders; another batch id cannot reuse it', async () => {
    process.env.CLERK_SECRET_KEY = 'sk'; process.env.POSTMILL_BRIDGE_PRIVATE_KEY = PRIV; process.env.POSTMILL_URL = POSTMILL
    const handler = createTokenHandler({ now: () => Date.now() })
    // The endpoint sees the same request the browser would send; Clerk verification is replaced by a fixed, entitled session.
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const authed = (init.headers as Record<string, string>).Authorization === 'Bearer clerk-jwt'
      const r = await handler({ httpMethod: 'POST', body: init.body as string, auth: authed ? { userId: 'user_1', claims: { fea: 'u:smartvideo_full_access' } } : {} })
      return { ok: r.statusCode === 200, status: r.statusCode, json: async () => JSON.parse(r.body) }
    }) as unknown as typeof fetch
    const issueToken = createTokenIssuer({ endpoint: '/e', getSessionToken: async () => 'clerk-jwt', fetchImpl })

    const posted: Array<{ type: string; payload: Record<string, unknown> }> = []
    const exporter = fakeExporter()
    const host = createRenderBridgeHost<FakeProps>({
      verifier: createHostVerifier({ apps: config.apps }),
      issueToken,
      masters: [{ id: 'master-1', label: 'Master one' }],
      resolveMaster: async (mid) => (mid === 'master-1' ? { master: mid, fields: {} } : null),
      buildProjects: fakeBuildProjects, reshapeAspect: (p, aspect) => ({ ...p, aspect }), createQueue: fakeQueueFactory<FakeProps>(), exportVideo: exporter.exportVideo,
      upload: async () => ({ url: 'https://cdn.example/v.mp4' }),
      postTo: (_to, message) => { posted.push(message as never) },
    })
    const win = {}
    const send = (env: unknown) => host.handleEvent({ origin: POSTMILL, data: env, source: win })
    const batch = 'batch_0123456789'
    await send(envelope('hello', { client: 'postmill-bulk-create', protocol: 1 }, { batchId: batch, appId: 'smartvid' }))
    const caps = posted.find((m) => m.type === 'capabilities')!
    expect(caps.payload.modes).toMatchObject({ free: true, hybrid: false, full: false })
    const token = caps.payload.token as string
    expect(typeof token).toBe('string')

    await send(envelope('start-batch', startPayload(), { token, batchId: batch, appId: 'smartvid' }))
    await host.whenIdle()
    expect(posted.filter((m) => m.type === 'row-done' && m.payload.status === 'done')).toHaveLength(3)
    expect(posted.some((m) => m.type === 'row-done' && (m.payload.delivery as { kind: string }).kind === 'uploaded')).toBe(true)

    posted.length = 0
    await send(envelope('start-batch', startPayload(), { token, batchId: 'batch_other_0001', appId: 'smartvid' }))
    expect(posted.filter((m) => m.type === 'row-done')).toHaveLength(0) // token-batch-mismatch: nothing renders
  })

  it('a customer without the entitlement gets no capabilities token', async () => {
    process.env.CLERK_SECRET_KEY = 'sk'; process.env.POSTMILL_BRIDGE_PRIVATE_KEY = PRIV; process.env.POSTMILL_URL = POSTMILL
    const handler = createTokenHandler({ fetchImpl: (async () => ({ ok: true, json: async () => ({ public_metadata: {} }) })) as never })
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      const r = await handler({ httpMethod: 'POST', body: init.body as string, auth: { userId: 'user_2', claims: {} } })
      return { ok: r.statusCode === 200, status: r.statusCode, json: async () => JSON.parse(r.body) }
    }) as unknown as typeof fetch
    const posted: Array<{ type: string; payload: Record<string, unknown> }> = []
    const host = createRenderBridgeHost<FakeProps>({
      verifier: createHostVerifier({ apps: config.apps }), issueToken: createTokenIssuer({ endpoint: '/e', fetchImpl }),
      masters: [], resolveMaster: async () => null, buildProjects: fakeBuildProjects, reshapeAspect: (p) => p, createQueue: fakeQueueFactory<FakeProps>(), exportVideo: fakeExporter().exportVideo,
      postTo: (_to, message) => { posted.push(message as never) },
    })
    await host.handleEvent({ origin: POSTMILL, data: envelope('hello', { client: 'postmill-bulk-create', protocol: 1 }, { batchId: 'batch_0123456789' }), source: {} })
    expect(posted.map((m) => m.type)).toEqual(['error'])
    expect(posted[0].payload.code).toBe('token-unavailable')
  })
})
