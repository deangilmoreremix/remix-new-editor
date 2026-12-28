// @vitest-environment node
// AG-01 host side in remix-new-editor: the composition root's `discoverChannels` and the Social page's default discovery.
// STUBS: fetch (the muapi-proxy edge function) and the app's muapi/apiKeyManager modules. Nothing here calls live MuAPI, Supabase or
// Clerk, so none of it is live verification.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { InMemoryKeyValueStore } from '../../services/postmill/muapi/src/store'

vi.mock('../lib/muapi', () => ({ muapi: { proxyUrl: 'https://proj.supabase.co/functions/v1/muapi-proxy', proxyJson: vi.fn() } }))
vi.mock('../lib/apiKeyManager.js', () => ({ apiKeyManager: { getMuapiKey: () => 'saved-key-123' } }))

import { createPostmillHost } from '../lib/postmill/postmillHost'
import { createBrowserChannelDiscovery, readCustomerChannels, currentClerkUserId } from '../lib/postmill/channelDiscovery'

const KEY = 'mu_secret_key_value_9f3'
type Req = { url: string; init: { method?: string; headers?: Record<string, string>; body?: string } }
const reply = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) })
function fakeFetch(handler: (r: Req) => ReturnType<typeof reply> | Promise<ReturnType<typeof reply>>) {
  const calls: Req[] = []
  const f = vi.fn(async (url: string, init?: Req['init']) => { calls.push({ url, init: init ?? {} }); return handler({ url, init: init ?? {} }) })
  return { f: f as never, calls }
}
const accounts = { accounts: [
  { id: 11, platform_name: 'youtube', account_name: 'Main channel' },
  { id: '12', platform_name: 'instagram', username: 'my.insta' },
  { id: 13, platform_name: 'tiktok', account_name: 'Old', status: 'disconnected' },
  { id: 14, platform_name: 'myspace', account_name: 'Nope' },
] }

describe('readCustomerChannels (stub transport)', () => {
  it('no key: no_key and the transport is never called', async () => {
    const transport = { name: 'stub', supportsRemoteCancel: false, submit: vi.fn(), getResult: vi.fn(), getJson: vi.fn() }
    const r = await readCustomerChannels({ transport, externalUserId: 'user_a', getApiKey: () => '' })
    expect(r).toMatchObject({ status: 'no_key', accounts: [], ignored: 0 })
    expect(transport.getJson).not.toHaveBeenCalled()
    expect((await readCustomerChannels({ transport, externalUserId: 'user_a', getApiKey: () => null })).status).toBe('no_key')
    expect((await readCustomerChannels({ transport, externalUserId: 'user_a', getApiKey: () => undefined })).status).toBe('no_key')
  })
  it('no signed-in user: provider_error and the transport is never called', async () => {
    const transport = { name: 'stub', supportsRemoteCancel: false, submit: vi.fn(), getResult: vi.fn(), getJson: vi.fn() }
    expect((await readCustomerChannels({ transport, externalUserId: null, getApiKey: () => KEY })).status).toBe('provider_error')
    expect(transport.getJson).not.toHaveBeenCalled()
  })
})

describe('createPostmillHost().discoverChannels (real proxy transport, stub fetch)', () => {
  const host = (fetchImpl: never, getApiKey: () => string | null = () => KEY) => {
    // The host builds its transport with the global fetch; point it at the stub.
    vi.stubGlobal('fetch', fetchImpl)
    return createPostmillHost({ userId: 'user_alice', store: new InMemoryKeyValueStore(), getApiKey, approvals: { redeem: async () => false } as never })
  }
  beforeEach(() => { vi.unstubAllGlobals() })

  it('reads the accounts through the muapi-proxy with the customer key in the header only, and returns ids, platforms, names, usable', async () => {
    const { f, calls } = fakeFetch(() => reply(200, accounts))
    const snap = await host(f).discoverChannels()
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://proj.supabase.co/functions/v1/muapi-proxy')
    expect(calls[0].init.headers?.['x-api-key']).toBe(KEY)
    expect(JSON.parse(calls[0].init.body ?? '{}')).toMatchObject({ endpoint: 'social/ext/accounts?external_user_id=user_alice', generationType: 'list' })
    expect(snap.status).toBe('ok')
    expect(snap.ignored).toBe(1)
    expect(snap.accounts).toEqual([
      { id: '11', platform: 'youtube', name: 'Main channel', usable: true },
      { id: '12', platform: 'instagram', name: 'my.insta', usable: true },
      { id: '13', platform: 'tiktok', name: 'Old', usable: false },
    ])
    expect(JSON.stringify(snap)).not.toContain(KEY)
  })
  it('uses externalUserId when the host overrides it', async () => {
    const { f, calls } = fakeFetch(() => reply(200, { accounts: [] }))
    vi.stubGlobal('fetch', f)
    const h = createPostmillHost({ userId: 'user_alice', externalUserId: 'ext_override', store: new InMemoryKeyValueStore(), getApiKey: () => KEY, approvals: {} as never })
    expect((await h.discoverChannels()).status).toBe('empty')
    expect(JSON.parse(calls[0].init.body ?? '{}').endpoint).toBe('social/ext/accounts?external_user_id=ext_override')
  })
  it('no key: no_key, fetch never called', async () => {
    const { f, calls } = fakeFetch(() => reply(200, accounts))
    expect((await host(f, () => null).discoverChannels()).status).toBe('no_key')
    expect(calls).toHaveLength(0)
  })
  it.each([[401, 'unauthorized'], [403, 'unauthorized'], [429, 'rate_limited'], [500, 'provider_error'], [503, 'provider_error']])('HTTP %i -> %s, and the body (which may echo the key) never reaches the snapshot', async (status, expected) => {
    const { f } = fakeFetch(() => reply(status, `upstream echoed ${KEY}`))
    const snap = await host(f).discoverChannels()
    expect(snap).toMatchObject({ status: expected, accounts: [] })
    expect(JSON.stringify(snap)).not.toContain(KEY)
  })
  it('a network error is provider_error without the key', async () => {
    const { f } = fakeFetch(() => { throw new Error(`socket hang up ${KEY}`) })
    const snap = await host(f).discoverChannels()
    expect(snap.status).toBe('provider_error')
    expect(JSON.stringify(snap)).not.toContain(KEY)
  })
  it('an aborted read is a provider_error, not an exception', async () => {
    const ctl = new AbortController(); ctl.abort()
    const { f } = fakeFetch(async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }) })
    expect((await host(f).discoverChannels(ctl.signal)).status).toBe('provider_error')
  })
})

describe('createBrowserChannelDiscovery (what the Social page bridge uses)', () => {
  it('uses the saved BYOK key and the Clerk id, once per call', async () => {
    ;(globalThis as { window?: unknown }).window = { Clerk: { user: { id: 'user_clerk_9' } } }
    expect(currentClerkUserId()).toBe('user_clerk_9')
    const { f, calls } = fakeFetch(() => reply(200, accounts))
    const snap = await createBrowserChannelDiscovery({ fetch: f })()
    expect(calls).toHaveLength(1)
    expect(calls[0].init.headers?.['x-api-key']).toBe('saved-key-123')
    expect(JSON.parse(calls[0].init.body ?? '{}').endpoint).toBe('social/ext/accounts?external_user_id=user_clerk_9')
    expect(snap.status).toBe('ok')
    delete (globalThis as { window?: unknown }).window
  })
  it('signed out (no Clerk user): provider_error and no request', async () => {
    delete (globalThis as { window?: unknown }).window
    const { f, calls } = fakeFetch(() => reply(200, accounts))
    expect((await createBrowserChannelDiscovery({ fetch: f })()).status).toBe('provider_error')
    expect(calls).toHaveLength(0)
  })
  it('no saved key: no_key and no request', async () => {
    ;(globalThis as { window?: unknown }).window = { Clerk: { user: { id: 'user_clerk_9' } } }
    const { f, calls } = fakeFetch(() => reply(200, accounts))
    expect((await createBrowserChannelDiscovery({ fetch: f, getApiKey: () => '' })()).status).toBe('no_key')
    expect(calls).toHaveLength(0)
    delete (globalThis as { window?: unknown }).window
  })
})
