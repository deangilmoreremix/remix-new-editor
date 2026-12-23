/**
 * Channel discovery and row mapping (AG-01). EVERYTHING here is a STUB: a fake MuapiTransport / a fake `fetch` stands in for MuAPI.
 * Nothing in this file talks to MuAPI, and none of it counts as live verification.
 */
import { describe, expect, it, vi } from 'vitest'
import { createDirectMuapiTransport, createProxyMuapiTransport, MuapiAuthError, MuapiHttpError, MuapiNetworkError } from '../src/transport'
import { PLATFORM_CAPABILITIES, PLATFORM_IDS } from '../src/publish/capabilities'
import {
  CHANNEL_PLATFORMS, MAX_CHANNELS, channelRowId, classifyChannelError, discoverChannels, isAuthoritativeStatus, toChannelRows, toChannelSnapshot,
} from '../src/publish/channels'
import { FakeTransport } from './helpers'

const NOW = () => new Date('2026-12-17T10:00:00.000Z')
const acct = (id: unknown, platform: string, extra: Record<string, unknown> = {}) => ({ id, platform_name: platform, account_name: `${platform} ${id}`, ...extra })

describe('discoverChannels (fake transport)', () => {
  it('returns several accounts with platform, name and usability, and reads exactly one URL', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => ({ accounts: [acct(11, 'youtube'), acct('12', 'Instagram'), acct(13, 'tiktok', { username: undefined, account_name: undefined, name: 'TT' })] })
    const r = await discoverChannels(t, 'user_clerk_1', { now: NOW })
    expect(t.jsonCalls).toEqual(['social/ext/accounts?external_user_id=user_clerk_1'])
    expect(r.status).toBe('ok')
    expect(r.accounts).toEqual([
      { id: '11', platform: 'youtube', name: 'youtube 11', usable: true },
      { id: '12', platform: 'instagram', name: 'Instagram 12', usable: true },
      { id: '13', platform: 'tiktok', name: 'TT', usable: true },
    ])
    expect(r.fetchedAt).toBe('2026-12-17T10:00:00.000Z')
    expect(isAuthoritativeStatus(r.status)).toBe(true)
  })

  it('an empty answer is `empty` (authoritative), for every list shape the existing client reads', async () => {
    for (const body of [{ accounts: [] }, { data: [] }, []]) {
      const t = new FakeTransport()
      t.jsonImpl = () => body
      const r = await discoverChannels(t, 'u', { now: NOW })
      expect(r.status).toBe('empty')
      expect(r.accounts).toEqual([])
      expect(isAuthoritativeStatus(r.status)).toBe(true)
    }
  })

  it('an answer that is not a list is a provider error, never "no accounts"', async () => {
    for (const body of [{ results: [acct(1, 'youtube')] }, {}, null, 'oops', { accounts: 'x' }]) {
      const t = new FakeTransport()
      t.jsonImpl = () => body
      const r = await discoverChannels(t, 'u', { now: NOW })
      expect(r.status, JSON.stringify(body)).toBe('provider_error')
      expect(isAuthoritativeStatus(r.status)).toBe(false)
    }
  })

  it('a non-empty list from which nothing is readable (renamed fields) is a provider error', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => ({ accounts: [{ identifier: 1, kind: 'youtube' }, { identifier: 2, kind: 'x' }] })
    expect((await discoverChannels(t, 'u', { now: NOW })).status).toBe('provider_error')
  })

  it('no key: MuapiAuthError becomes `no_key` and the REAL transports make no network call', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => { throw new MuapiAuthError() }
    expect((await discoverChannels(t, 'u', { now: NOW })).status).toBe('no_key')

    const fetch = vi.fn()
    for (const transport of [
      createDirectMuapiTransport({ getApiKey: () => '', fetch: fetch as never }),
      createDirectMuapiTransport({ getApiKey: () => '   ', fetch: fetch as never }),
      createProxyMuapiTransport({ getApiKey: () => null, proxyUrl: 'https://proxy.example/muapi', fetch: fetch as never }),
    ]) {
      const r = await discoverChannels(transport, 'u', { now: NOW })
      expect(r.status).toBe('no_key')
      expect(r.accounts).toEqual([])
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    [401, 'unauthorized'],
    [403, 'unauthorized'],
    [429, 'rate_limited'],
    [500, 'provider_error'],
    [502, 'provider_error'],
    [503, 'provider_error'],
    [404, 'provider_error'],
  ] as const)('HTTP %i maps to %s and is not authoritative', async (status, expected) => {
    const t = new FakeTransport()
    t.jsonImpl = () => { throw new MuapiHttpError(status, `MuAPI request failed (${status})`) }
    const r = await discoverChannels(t, 'u', { now: NOW })
    expect(r.status).toBe(expected)
    expect(r.accounts).toEqual([])
    expect(isAuthoritativeStatus(r.status)).toBe(false)
  })

  it('network errors, timeouts, aborts and unexpected exceptions are provider errors', async () => {
    for (const err of [new MuapiNetworkError('network', 'down'), new MuapiNetworkError('timeout', 't'), new MuapiNetworkError('aborted', 'a'), new MuapiNetworkError('protocol', 'p'), new TypeError('boom'), 'a string']) {
      const t = new FakeTransport()
      t.jsonImpl = () => { throw err }
      const r = await discoverChannels(t, 'u', { now: NOW })
      expect(r.status).toBe('provider_error')
    }
    expect(classifyChannelError(undefined)).toBe('provider_error')
  })

  it('through the REAL transports with a fake fetch: 401 / 429 / 500 / network failure, and the key is never in the result', async () => {
    const KEY = 'sk-test-0123456789abcdef0123456789abcdef'
    const mk = (res: { status: number; body: string } | Error) => {
      const fetch = vi.fn(async () => { if (res instanceof Error) throw res; return { ok: res.status < 300, status: res.status, text: async () => res.body } })
      return { fetch, direct: createDirectMuapiTransport({ getApiKey: () => KEY, fetch: fetch as never }), proxy: createProxyMuapiTransport({ getApiKey: () => KEY, proxyUrl: 'https://proxy.example/muapi', fetch: fetch as never }) }
    }
    const cases: Array<[Parameters<typeof mk>[0], string]> = [
      [{ status: 401, body: `{"error":"bad key ${KEY}"}` }, 'unauthorized'],
      [{ status: 429, body: `{"error":"slow down ${KEY}"}` }, 'rate_limited'],
      [{ status: 500, body: `<html>${KEY}</html>` }, 'provider_error'],
      [new Error(`connect ECONNREFUSED while sending ${KEY}`), 'provider_error'],
    ]
    for (const [res, expected] of cases) {
      const { direct, proxy, fetch } = mk(res)
      for (const transport of [direct, proxy]) {
        const r = await discoverChannels(transport, 'user_x', { now: NOW })
        expect(r.status).toBe(expected)
        expect(JSON.stringify(r)).not.toContain(KEY)
        expect(JSON.stringify(r)).not.toContain('sk-')
      }
      expect(fetch).toHaveBeenCalledTimes(2)
    }
    // success path through the proxy wire format, key sent only in the x-api-key header of the request, never in the result
    const ok = vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ accounts: [acct(5, 'youtube')] }) }))
    const r = await discoverChannels(createProxyMuapiTransport({ getApiKey: () => KEY, proxyUrl: 'https://proxy.example/muapi', fetch: ok as never }), 'user_x', { now: NOW })
    expect(r.status).toBe('ok')
    const sent = (ok.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }])[1]
    expect(sent.headers['x-api-key']).toBe(KEY)
    expect(JSON.parse(sent.body)).toMatchObject({ endpoint: 'social/ext/accounts?external_user_id=user_x', generationType: 'list' })
    expect(JSON.stringify(r)).not.toContain(KEY)
  })

  it('keeps disconnected and inactive accounts as unusable, in every spelling the existing client knows', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => ({ accounts: [
      acct(1, 'youtube'), acct(2, 'youtube', { disconnected: true }), acct(3, 'tiktok', { is_active: false }), acct(4, 'x', { active: false }),
      acct(5, 'facebook', { status: 'Revoked' }), acct(6, 'linkedin', { status: 'expired' }), acct(7, 'threads', { status: 'active' }),
    ] })
    const r = await discoverChannels(t, 'u', { now: NOW })
    expect(r.status).toBe('ok')
    expect(r.accounts.map((a) => [a.id, a.usable])).toEqual([['1', true], ['2', false], ['3', false], ['4', false], ['5', false], ['6', false], ['7', true]])
  })

  it('ignores unknown platforms and entries without an id, and counts them; a list with only unknown platforms is `empty`', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => ({ accounts: [acct(1, 'youtube'), acct(2, 'bluesky'), acct(null, 'x'), acct('', 'x'), { platform: 'tiktok' }, acct(3, 'myspace')] })
    const r = await discoverChannels(t, 'u', { now: NOW })
    expect(r.accounts.map((a) => a.id)).toEqual(['1'])
    expect(r.ignored).toBe(5)

    t.jsonImpl = () => ({ accounts: [acct(2, 'bluesky'), acct(3, 'myspace')] })
    const e = await discoverChannels(t, 'u', { now: NOW })
    expect(e.status).toBe('empty')
    expect(e.ignored).toBe(2)
  })

  it('drops duplicate ids, caps the list, cleans names, and has no name field when MuAPI sent none', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => ({ accounts: [acct(1, 'youtube', { account_name: '  My\u0000 \n channel  ' }), acct(1, 'tiktok'), { id: 2, platform_name: 'x' }] })
    const r = await discoverChannels(t, 'u', { now: NOW })
    expect(r.accounts).toEqual([{ id: '1', platform: 'youtube', name: 'My channel', usable: true }, { id: '2', platform: 'x', usable: true }])
    expect(r.ignored).toBe(1)

    t.jsonImpl = () => ({ accounts: Array.from({ length: MAX_CHANNELS + 25 }, (_, i) => acct(i + 1, 'youtube')) })
    const big = await discoverChannels(t, 'u', { now: NOW })
    expect(big.accounts).toHaveLength(MAX_CHANNELS)
    expect(big.ignored).toBe(25)
  })

  it('refuses an empty external user id without calling anything', async () => {
    const t = new FakeTransport()
    expect((await discoverChannels(t, '', { now: NOW })).status).toBe('provider_error')
    expect(t.totalCalls).toBe(0)
  })

  it('passes the abort signal through', async () => {
    const t = new FakeTransport()
    const seen: unknown[] = []
    t.getJson = (async (_p: string, o?: { signal?: AbortSignal }) => { seen.push(o?.signal); return { accounts: [] } }) as never
    const ctl = new AbortController()
    await discoverChannels(t, 'u', { signal: ctl.signal, now: NOW })
    expect(seen[0]).toBe(ctl.signal)
  })
})

describe('toChannelRows', () => {
  const accounts = [
    { id: '11', platform: 'youtube' as const, name: 'Main channel', usable: true },
    { id: '12', platform: 'x' as const, usable: false },
  ]

  it('maps accounts to Integration rows: internalId, muapi-<platform>, name, type social, disabled, no picture, profile', () => {
    const rows = toChannelRows(accounts, { orgId: 'org-1', hostApp: 'smartvid' })
    expect(rows).toEqual([
      { id: rows[0].id, internalId: '11', providerIdentifier: 'muapi-youtube', name: 'Main channel', type: 'social', disabled: false, picture: null, profile: 'Main channel' },
      { id: rows[1].id, internalId: '12', providerIdentifier: 'muapi-x', name: 'X', type: 'social', disabled: true, picture: null, profile: 'X' },
    ])
  })

  it('ids are deterministic, cuid-shaped (upstream routes validate /^[a-z0-9]{20,40}$/i) and differ per org, host app and account', () => {
    const a = toChannelRows(accounts, { orgId: 'org-1', hostApp: 'smartvid' })
    const again = toChannelRows([...accounts].reverse(), { orgId: 'org-1', hostApp: 'smartvid' })
    expect(again.find((r) => r.internalId === '11')!.id).toBe(a[0].id)
    expect(a[0].id).toMatch(/^[a-z0-9]{20,40}$/i)
    expect(a[0].id.startsWith('ss')).toBe(true)
    const ids = new Set([
      ...a.map((r) => r.id),
      ...toChannelRows(accounts, { orgId: 'org-2', hostApp: 'smartvid' }).map((r) => r.id),
      ...toChannelRows(accounts, { orgId: 'org-1', hostApp: 'go' }).map((r) => r.id),
      ...toChannelRows(accounts, { hostApp: 'smartvid' }).map((r) => r.id),
    ])
    expect(ids.size).toBe(8)
    expect(channelRowId('11', { orgId: 'org-1', hostApp: 'smartvid' })).toBe(a[0].id)
  })

  it('a status change does not change the id (a disconnected account keeps its row)', () => {
    const live = toChannelRows([{ id: '11', platform: 'youtube', usable: true }], { orgId: 'o', hostApp: 'smartvid' })[0]
    const dead = toChannelRows([{ id: '11', platform: 'youtube', usable: false }], { orgId: 'o', hostApp: 'smartvid' })[0]
    expect(dead.id).toBe(live.id)
    expect(dead.disabled).toBe(true)
  })

  it('skips unknown platforms, bad ids, duplicates; caps the list; needs a host app', () => {
    const rows = toChannelRows([
      { id: '1', platform: 'youtube', usable: true },
      { id: '1', platform: 'x', usable: true },
      { id: '2', platform: 'bluesky' as never, usable: true },
      { id: '', platform: 'x', usable: true },
      { id: 'x'.repeat(129), platform: 'x', usable: true },
      null as never,
    ], { orgId: 'o', hostApp: 'smartvid' })
    expect(rows.map((r) => r.internalId)).toEqual(['1'])
    expect(toChannelRows(Array.from({ length: 500 }, (_, i) => ({ id: String(i), platform: 'x' as const, usable: true })), { orgId: 'o', hostApp: 'go' })).toHaveLength(MAX_CHANNELS)
    expect(() => toChannelRows(accounts, { orgId: 'o', hostApp: '' })).toThrow(/hostApp/)
  })

  it('the platform allow-list is exactly the publish capability list (no drift)', () => {
    expect(Object.keys(CHANNEL_PLATFORMS).sort()).toEqual([...PLATFORM_IDS].sort())
    for (const id of PLATFORM_IDS) expect(CHANNEL_PLATFORMS[id]).toBe(PLATFORM_CAPABILITIES[id].label)
  })
})

describe('toChannelSnapshot (the only thing that leaves the browser)', () => {
  it('keeps ids, platforms, names and usable; drops the display message; carries the status', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => ({ accounts: [acct(11, 'youtube', { account_name: 'Main' }), acct(12, 'x', { status: 'disconnected', account_name: undefined, username: undefined })] })
    const snap = toChannelSnapshot(await discoverChannels(t, 'user_1', { now: NOW }))
    expect(snap).toEqual({
      status: 'ok',
      accounts: [{ id: '11', platform: 'youtube', name: 'Main', usable: true }, { id: '12', platform: 'x', usable: false }],
      ignored: 0,
      fetchedAt: '2026-12-17T10:00:00.000Z',
    })
    expect(Object.keys(snap).sort()).toEqual(['accounts', 'fetchedAt', 'ignored', 'status'])
  })

  it('a failure becomes a snapshot with no accounts', async () => {
    const t = new FakeTransport()
    t.jsonImpl = () => { throw new MuapiHttpError(429, 'slow down sk-secret') }
    const snap = toChannelSnapshot(await discoverChannels(t, 'user_1'))
    expect(snap).toMatchObject({ status: 'rate_limited', accounts: [], ignored: 0 })
    expect(JSON.stringify(snap)).not.toMatch(/sk-secret/)
  })
})
