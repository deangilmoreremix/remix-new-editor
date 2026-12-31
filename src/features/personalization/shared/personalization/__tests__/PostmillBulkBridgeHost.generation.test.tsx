// @vitest-environment jsdom
import React, { act } from 'react'
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { generateKeyPairSync } from 'node:crypto'
import { PostmillBulkBridgeHost, createTokenIssuer } from '../PostmillBulkBridgeHost'
import { buildBridgeVerifierConfig } from '../postmillBridgeConfig'
import { createApprovalStore } from '../bulkGenerationApproval'
import { createSpendSettler } from '../bulkSpendSettle'
import { createBulkGenerate, type ApprovedGeneration, type GenerationProvider, type ModelCatalogLike } from '../bulkGeneration'
import type { PostmillMasterCatalog } from '../postmillMasters'
import { createHandler as createTokenHandler } from '../../../../../../netlify/functions/postmill-bridge-token.js'
import { createInMemoryLedgerStore, createSpendLedger } from '../../../../../../services/postmill/host-core/src/spendLedger'
import { createRenderBridgeHost } from '../../../../../../services/postmill/bridge/src/runner'
import { createHostVerifier } from '../../../../../../services/postmill/bridge/src/verifier'
import { fakeBuildProjects, fakeExporter, fakeQueueFactory, envelope, startPayload, type FakeProps } from '../../../../../../services/postmill/bridge/test/helpers'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const PUB = publicKey.export({ type: 'spki', format: 'pem' }) as string
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
const POSTMILL = 'https://social.example'
const config = buildBridgeVerifierConfig('smartvid', PUB, POSTMILL)!
const catalogOf = (): PostmillMasterCatalog => ({ masters: [{ id: 'master-1', label: 'Master one' }], resolve: async () => null })
const models: ModelCatalogLike = { find: (id, kind) => (kind === 'image' && id === 'img-model' ? { id, inputs: { prompt: {} } } : null) }
const hybrid: ApprovedGeneration = { kind: 'image', model: 'img-model', prompt: 'A bright storefront', target: 'productUrl', unitCostUsd: 0.25 }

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

describe('PostmillBulkBridgeHost: paid generation is opt-in', () => {
  it('by default there is no generate hook and no approval panel (Free only)', async () => {
    const start = vi.fn(() => () => {})
    const el = await mount({ config, loadCatalog: async () => catalogOf(), startBridge: start as never, getApiKey: () => 'k' })
    const opts = (start.mock.calls[0] as unknown as [{ generate?: unknown }])[0]
    expect(opts.generate).toBeUndefined()
    expect(el.querySelector('[data-testid="bulk-generation-form"]')).toBeNull()
  })

  it('with generation: a hook is given to the bridge, the panel is shown, and nothing is called until a batch starts', async () => {
    const start = vi.fn(() => () => {})
    const provider = vi.fn<GenerationProvider>(async () => ({ url: 'https://cdn.example.com/a.png' }))
    const el = await mount({ config, loadCatalog: async () => catalogOf(), startBridge: start as never, getApiKey: () => 'k', generation: { catalog: models, provider, store: createApprovalStore() } })
    expect(typeof (start.mock.calls[0] as unknown as [{ generate?: unknown }])[0].generate).toBe('function')
    expect(el.querySelector('[data-testid="bulk-generation-form"]')).not.toBeNull()
    expect(provider).not.toHaveBeenCalled()
  })

  it('the token request carries limits only after the person approved a request', async () => {
    const start = vi.fn(() => () => {})
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ token: 't', expiresAt: 1 }) }) as never)
    const store = createApprovalStore()
    await mount({ config, loadCatalog: async () => catalogOf(), startBridge: start as never, getApiKey: () => 'k', fetchImpl, generation: { catalog: models, provider: null, store } })
    const issue = (start.mock.calls[0] as unknown as [{ issueToken: (r: unknown) => Promise<unknown> }])[0].issueToken
    const req = { appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789' }
    await issue(req)
    expect(JSON.parse(((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]).body as string).spend).toBeUndefined()
    act(() => { store.set({ request: hybrid, spend: { maxJobs: 3, maxSpendUsd: 1 }, approvedAt: 1 }) })
    await issue(req)
    expect(JSON.parse(((fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1]).body as string).spend).toEqual({ maxJobs: 3, maxSpendUsd: 1 })
  })

  // Patch 0148: the panel used to keep showing what the person ASKED for after the server lowered it.
  it('the panel shows the amounts the server approved, not the larger amounts that were requested', async () => {
    const start = vi.fn(() => () => {})
    const grant = { approved: true, maxJobs: 6, maxSpendUsd: 2, authorizationId: 'a1' }
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ token: 't', expiresAt: 1, spend: grant }) }) as never)
    const store = createApprovalStore()
    const el = await mount({ config, loadCatalog: async () => catalogOf(), startBridge: start as never, getApiKey: () => 'k', fetchImpl, generation: { catalog: models, provider: null, store } })
    act(() => { store.set({ request: hybrid, spend: { maxJobs: 40, maxSpendUsd: 50 }, approvedAt: 1 }) })
    // Before Bulk Create asks for a token, only the request is known and the panel says so.
    expect(el.querySelector('[data-testid="bulk-generation-requested"]')!.textContent).toMatch(/You asked for up to 40 jobs and \$50\.00.*can be lower/)
    expect(el.querySelector('[data-testid="bulk-generation-granted"]')).toBeNull()
    const issue = (start.mock.calls[0] as unknown as [{ issueToken: (r: unknown) => Promise<unknown> }])[0].issueToken
    await act(async () => { await issue({ appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789' }) })
    expect(el.querySelector('[data-testid="bulk-generation-granted"]')!.textContent).toBe('Approved by SmartVideo: up to 6 jobs and $2.00.')
    expect(el.querySelector('[data-testid="bulk-generation-lowered"]')!.textContent).toMatch(/You asked for up to 40 jobs and \$50\.00/)
    expect(el.textContent).not.toMatch(/Up to 40 jobs/)
    // The request that is sent to the server is still the original one; only the display changed.
    expect(JSON.parse(((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]).body as string).spend).toEqual({ maxJobs: 40, maxSpendUsd: 50 })
    expect(store.get()!.spend).toEqual({ maxJobs: 40, maxSpendUsd: 50 })
  })

  it('the panel says why nothing was approved when a spend cap was reached, and a granted equal amount shows no "lowered" line', async () => {
    const start = vi.fn(() => () => {})
    let answer: Record<string, unknown> = { token: 't', expiresAt: 1, spendRefused: 'daily_cap' }
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => answer }) as never)
    const store = createApprovalStore()
    const el = await mount({ config, loadCatalog: async () => catalogOf(), startBridge: start as never, getApiKey: () => 'k', fetchImpl, generation: { catalog: models, provider: null, store } })
    act(() => { store.set({ request: hybrid, spend: { maxJobs: 3, maxSpendUsd: 1 }, approvedAt: 1 }) })
    const issue = (start.mock.calls[0] as unknown as [{ issueToken: (r: unknown) => Promise<unknown> }])[0].issueToken
    await act(async () => { await issue({ appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789' }) })
    const refused = el.querySelector('[data-testid="bulk-generation-refused"]')!.textContent!
    expect(refused).toMatch(/^Daily spend limit reached\. Try again tomorrow or contact support\./)
    expect(el.querySelector('[data-testid="bulk-generation-granted"]')).toBeNull()
    answer = { token: 't', expiresAt: 1, spend: { approved: true, maxJobs: 3, maxSpendUsd: 1 } }
    await act(async () => { await issue({ appId: 'smartvid', origin: POSTMILL, batchId: 'batch_0123456789' }) })
    expect(el.querySelector('[data-testid="bulk-generation-refused"]')).toBeNull()
    expect(el.querySelector('[data-testid="bulk-generation-granted"]')!.textContent).toBe('Approved by SmartVideo: up to 3 jobs and $1.00.')
    expect(el.querySelector('[data-testid="bulk-generation-lowered"]')).toBeNull()
  })

  it('the panel only approves a valid request and shows the estimate; approving fills the store, withdrawing clears it', async () => {
    const store = createApprovalStore()
    const el = await mount({ config, loadCatalog: async () => catalogOf(), startBridge: (() => () => {}) as never, getApiKey: () => 'k', generation: { catalog: models, provider: null, store } })
    const submit = () => el.querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(submit().disabled).toBe(true)
    const set = async (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!
      const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
    }
    await set('input[list]', 'img-model')
    await set('textarea', 'A bright storefront')
    await set('input[inputmode="decimal"]', '0.25')
    expect(el.querySelector('[data-testid="bulk-generation-estimate"]')!.textContent).toMatch(/Hybrid 1 job · about \$0\.25/)
    expect(submit().disabled).toBe(false)
    await act(async () => { submit().click() })
    expect(store.get()).toMatchObject({ request: { model: 'img-model', unitCostUsd: 0.25 }, spend: { maxJobs: 10, maxSpendUsd: 5 } })
    expect(el.querySelector('[data-testid="bulk-generation-approved"]')).not.toBeNull()
    await act(async () => { el.querySelector<HTMLButtonElement>('[data-testid="bulk-generation-approved"] button')!.click() })
    expect(store.get()).toBeNull()
  })
})

describe('handshake: the real token endpoint (paid generation on) -> capabilities -> a Hybrid batch', () => {
  const run = async (opts: { env: Record<string, string>; spend: { maxJobs: number; maxSpendUsd: number } | null; ledgerCaps?: { dailyUsd: number; monthlyUsd: number } }) => {
    Object.assign(process.env, { CLERK_SECRET_KEY: 'sk', POSTMILL_BRIDGE_PRIVATE_KEY: PRIV, POSTMILL_URL: POSTMILL, POSTMILL_BRIDGE_PAID_GENERATION: '', POSTMILL_BRIDGE_MAX_JOBS: '', POSTMILL_BRIDGE_MAX_SPEND_USD: '', ...opts.env })
    const handler = createTokenHandler({ now: () => Date.now(), getLedger: () => createSpendLedger({ store: createInMemoryLedgerStore(), caps: opts.ledgerCaps ?? { dailyUsd: 50, monthlyUsd: 100 }, now: Date.now }) })
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      const r = await handler({ httpMethod: 'POST', body: init.body as string, auth: { userId: 'user_1', claims: { fea: 'u:smartvideo_full_access' } } })
      return { ok: r.statusCode === 200, status: r.statusCode, json: async () => JSON.parse(r.body) }
    }) as unknown as typeof fetch
    const calls: string[] = []
    const generate = createBulkGenerate({ getApproved: () => hybrid, catalog: models, provider: async (r) => { calls.push(r.prompt); return { url: 'https://cdn.example.com/gen/1.png' } } })
    const posted: Array<{ type: string; payload: Record<string, unknown> }> = []
    const exporter = fakeExporter()
    const host = createRenderBridgeHost<FakeProps>({
      verifier: createHostVerifier({ apps: config.apps }),
      issueToken: createTokenIssuer({ endpoint: '/e', getSessionToken: async () => 'clerk-jwt', fetchImpl, getSpend: () => opts.spend }),
      masters: [{ id: 'master-1', label: 'Master one' }], resolveMaster: async (mid) => ({ master: mid, fields: {} }),
      buildProjects: fakeBuildProjects, reshapeAspect: (p, aspect) => ({ ...p, aspect }), createQueue: fakeQueueFactory<FakeProps>(), exportVideo: exporter.exportVideo,
      upload: async () => ({ url: 'https://cdn.example/v.mp4' }), generate,
      postTo: (_to, message) => { posted.push(message as never) },
    })
    const send = (env: unknown) => host.handleEvent({ origin: POSTMILL, data: env, source: {} })
    const batch = 'batch_0123456789'
    await send(envelope('hello', { client: 'postmill-bulk-create', protocol: 1 }, { batchId: batch, appId: 'smartvid' }))
    const caps = posted.find((m) => m.type === 'capabilities')!
    return { caps, calls, posted, host, send: (mode: 'free' | 'hybrid' | 'full') => send(envelope('start-batch', startPayload({ mode }), { token: caps.payload.token as string, batchId: batch, appId: 'smartvid' })) }
  }
  const ENV = { POSTMILL_BRIDGE_PAID_GENERATION: '1', POSTMILL_BRIDGE_MAX_JOBS: '5', POSTMILL_BRIDGE_MAX_SPEND_USD: '2' }

  it('the server grants the (clamped) limits; the dialog is offered the paid modes; a Hybrid batch makes one call and renders', async () => {
    const r = await run({ env: ENV, spend: { maxJobs: 50, maxSpendUsd: 20 } })
    expect(r.caps.payload.modes).toMatchObject({ free: true, hybrid: true, full: true })
    expect(r.caps.payload.spendAuthorization).toMatchObject({ approved: true, maxJobs: 5, maxSpendUsd: 2 })
    await r.send('hybrid')
    await r.host.whenIdle()
    expect(r.calls).toEqual(['A bright storefront'])
    expect(r.posted.filter((m) => m.type === 'row-done' && m.payload.status === 'done')).toHaveLength(3)
  })

  it('with the server flag off, or no approved limits, the paid modes are not offered and a paid start is refused with no call', async () => {
    for (const r of [await run({ env: {}, spend: { maxJobs: 5, maxSpendUsd: 2 } }), await run({ env: ENV, spend: null })]) {
      expect(r.caps.payload.modes).toMatchObject({ free: true, hybrid: false, full: false })
      expect(r.caps.payload.spendAuthorization).toBeUndefined()
      await r.send('hybrid')
      expect(r.calls).toEqual([])
      expect(r.posted.filter((m) => m.type === 'error').map((m) => m.payload.code)).toEqual(['spend-not-authorized'])
    }
  })

  // Patch 0148: a spend cap that stops the authorization is explained next to the disabled Hybrid and Full (no amounts, only a short code).
  it('a reached daily cap leaves the paid modes off and tells the dialog why (spendRefused daily_cap, no amount)', async () => {
    const r = await run({ env: ENV, spend: { maxJobs: 5, maxSpendUsd: 2 }, ledgerCaps: { dailyUsd: 1, monthlyUsd: 100 } })
    expect(r.caps.payload.modes).toMatchObject({ free: true, hybrid: false, full: false })
    expect(r.caps.payload.spendAuthorization).toBeUndefined()
    expect(r.caps.payload.spendRefused).toBe('daily_cap')
    expect(JSON.stringify(r.caps.payload)).not.toMatch(/dailyUsd|\bcap\b/i)
    await r.send('hybrid')
    expect(r.calls).toEqual([])
    expect(r.posted.filter((m) => m.type === 'error').map((m) => m.payload.code)).toEqual(['spend-not-authorized'])
  })

  it('a reached monthly cap says monthly_cap; no request, a granted request and the flag off say nothing about a cap', async () => {
    expect((await run({ env: ENV, spend: { maxJobs: 5, maxSpendUsd: 2 }, ledgerCaps: { dailyUsd: 50, monthlyUsd: 1 } })).caps.payload.spendRefused).toBe('monthly_cap')
    for (const r of [await run({ env: ENV, spend: null }), await run({ env: ENV, spend: { maxJobs: 5, maxSpendUsd: 2 } }), await run({ env: {}, spend: { maxJobs: 5, maxSpendUsd: 2 } })]) {
      expect(r.caps.payload.spendRefused).toBeUndefined()
    }
  })

  it('Free still works and calls nothing even with the paid flag on', async () => {
    const r = await run({ env: ENV, spend: { maxJobs: 5, maxSpendUsd: 2 } })
    await r.send('free')
    await r.host.whenIdle()
    expect(r.calls).toEqual([])
    expect(r.posted.filter((m) => m.type === 'row-done' && m.payload.status === 'done')).toHaveLength(3)
  })
})

// The daily-cap fix: the unused part of a batch reservation goes back when the batch's paid step is over (bulkSpendSettle.ts, endpoint `{ release }`).
describe('settling: the real token endpoint and ledger, the real settler, a Hybrid batch', () => {
  const ENV = { POSTMILL_BRIDGE_PAID_GENERATION: '1', POSTMILL_BRIDGE_MAX_JOBS: '5', POSTMILL_BRIDGE_MAX_SPEND_USD: '2' }
  const setup = (caps = { dailyUsd: 5, monthlyUsd: 100 }, who = 'user_1') => {
    Object.assign(process.env, { CLERK_SECRET_KEY: 'sk', POSTMILL_BRIDGE_PRIVATE_KEY: PRIV, POSTMILL_URL: POSTMILL, ...ENV })
    const ledger = createSpendLedger({ store: createInMemoryLedgerStore(), caps, now: Date.now })
    let up = true
    const handler = createTokenHandler({ now: () => Date.now(), getLedger: () => ledger })
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      if (!up) throw new Error('offline')
      const r = await handler({ httpMethod: 'POST', body: init.body as string, auth: { userId: who, claims: { fea: 'u:smartvideo_full_access' } } })
      return { ok: r.statusCode === 200, status: r.statusCode, json: async () => JSON.parse(r.body) }
    }) as unknown as typeof fetch
    const store = new Map<string, string>()
    const settler = createSpendSettler({ endpoint: '/e', getSessionToken: async () => 'jwt', fetchImpl, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v) } } })
    const calls: string[] = []
    let approved: ApprovedGeneration | null = hybrid
    const generate = createBulkGenerate({ getApproved: () => approved, catalog: models, provider: async (r) => { calls.push(r.prompt); return { url: 'https://cdn.example.com/gen/1.png' } }, settle: settler })
    const posted: Array<{ type: string; payload: Record<string, unknown> }> = []
    const host = createRenderBridgeHost<FakeProps>({
      verifier: createHostVerifier({ apps: config.apps }),
      issueToken: createTokenIssuer({ endpoint: '/e', getSessionToken: async () => 'jwt', fetchImpl, getSpend: () => ({ maxJobs: 5, maxSpendUsd: 2 }), onSpendAnswer: (a) => { if (a.spend?.authorizationId) settler.open({ authorizationId: a.spend.authorizationId, maxSpendUsd: a.spend.maxSpendUsd }) }, beforeSpendRequest: () => settler.flush() }),
      masters: [{ id: 'master-1', label: 'Master one' }], resolveMaster: async (mid) => ({ master: mid, fields: {} }),
      buildProjects: fakeBuildProjects, reshapeAspect: (p, aspect) => ({ ...p, aspect }), createQueue: fakeQueueFactory<FakeProps>(), exportVideo: fakeExporter().exportVideo,
      upload: async () => ({ url: 'https://cdn.example/v.mp4' }), generate, postTo: (_to, message) => { posted.push(message as never) },
    })
    const open = async (batch: string) => {
      await host.handleEvent({ origin: POSTMILL, data: envelope('hello', { client: 'postmill-bulk-create', protocol: 1 }, { batchId: batch, appId: 'smartvid' }), source: {} })
      const caps = [...posted].reverse().find((m) => m.type === 'capabilities')!
      return { caps, start: () => host.handleEvent({ origin: POSTMILL, data: envelope('start-batch', startPayload({ mode: 'hybrid' }), { token: caps.payload.token as string, batchId: batch, appId: 'smartvid' }), source: {} }) }
    }
    return { ledger, settler, calls, posted, host, open, setApproved: (a: ApprovedGeneration | null) => { approved = a }, offline: () => { up = false }, online: () => { up = true } }
  }

  it('a Hybrid batch that made one 0.25 USD request leaves 0.25 reserved, not the approved 2 USD; the next approvals fit', async () => {
    const t = setup({ dailyUsd: 5, monthlyUsd: 100 })
    const b1 = await t.open('batch_aaaaaaaa1')
    expect((await t.ledger.usage('user_1')).day.reservedUsd).toBe(2)
    await b1.start(); await t.host.whenIdle()
    expect(t.calls).toHaveLength(1)
    expect((await t.ledger.usage('user_1')).day.reservedUsd).toBe(0.25)
    // Before the fix a third dialog open (2 USD each) was refused here: 3 x 2 > 5. Now three batches fit with room to spare
    // (the second and third reuse the asset the first one paid for, so they charge nothing and give back everything).
    for (const id of ['batch_aaaaaaaa2', 'batch_aaaaaaaa3']) { const b = await t.open(id); expect(b.caps.payload.spendRefused).toBeUndefined(); await b.start(); await t.host.whenIdle() }
    expect(t.calls).toHaveLength(1)
    expect((await t.ledger.usage('user_1')).day.reservedUsd).toBe(0.25)
    expect(t.settler.records()).toEqual([])
  })

  it('a paid batch refused before anything was sent (no approved request) still gives its whole reservation back', async () => {
    const t = setup()
    t.setApproved(null)
    const b = await t.open('batch_bbbbbbbb1')
    expect((await t.ledger.usage('user_1')).day.reservedUsd).toBe(2)
    await b.start(); await t.host.whenIdle()
    expect(t.calls).toHaveLength(0)
    expect(t.posted.filter((m) => m.type === 'error').map((m) => m.payload.code)).toContain('generation-failed')
    expect((await t.ledger.usage('user_1')).day.reservedUsd).toBe(0)
  })

  it('an over-spend request is still refused by the cap after earlier batches settled', async () => {
    const t = setup({ dailyUsd: 2, monthlyUsd: 100 })
    const b1 = await t.open('batch_cccccccc1'); await b1.start(); await t.host.whenIdle()
    expect((await t.ledger.usage('user_1')).day.reservedUsd).toBe(0.25)
    const b2 = await t.open('batch_cccccccc2') // asks for 2 USD, only 1.75 left of the day
    expect(b2.caps.payload.spendRefused).toBe('daily_cap')
    expect(b2.caps.payload.modes).toMatchObject({ hybrid: false, full: false })
  })

  it('offline when the batch ends: the amount stays reserved and recorded, and the next token request settles it first', async () => {
    const t = setup({ dailyUsd: 5, monthlyUsd: 100 })
    const b1 = await t.open('batch_dddddddd1')
    t.offline()
    await b1.start(); await t.host.whenIdle()
    expect((await t.ledger.usage('user_1')).day.reservedUsd).toBe(2)
    expect(t.settler.records()).toEqual([expect.objectContaining({ closed: true, spentUsd: 0.25 })])
    t.online()
    const b2 = await t.open('batch_dddddddd2')
    expect(b2.caps.payload.spendAuthorization).toBeDefined()
    expect((await t.ledger.usage('user_1')).day.reservedUsd).toBe(2.25) // 0.25 spent by batch 1, 2 reserved for batch 2
  })

  it('a different customer\'s settler cannot touch this customer\'s reservation', async () => {
    const mine = setup(undefined, 'user_1')
    const b = await mine.open('batch_eeeeeeee1')
    const id = (b.caps.payload.spendAuthorization as { authorizationId: string }).authorizationId
    const res = await createTokenHandler({ now: () => Date.now(), getLedger: () => mine.ledger })({ httpMethod: 'POST', body: JSON.stringify({ release: { authorizationId: id, spentUsd: 0 } }), auth: { userId: 'user_2', claims: { fea: 'u:smartvideo_full_access' } } })
    expect(res.statusCode).toBe(404)
    expect((await mine.ledger.usage('user_1')).day.reservedUsd).toBe(2)
  })
})
