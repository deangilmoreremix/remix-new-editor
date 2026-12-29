// PORT-FIX-01: Publish Now for a `muapi-*` channel is performed by the host's MuAPI adapter only after the person's approval, for the
// customer's own usable account. Fakes only: no network, no MuAPI, no key.
import { describe, expect, it, vi } from 'vitest'
import { publishMuapiNative, type MuapiNativeDeps } from '../lib/postmill/muapiNativePublish'
import { channelRowId } from '../../services/postmill/muapi/src/publish/channelRows'

const ORG = 'org_1'
const APP = 'smartvid'
const rowOf = (accountId: string) => channelRowId(accountId, { orgId: ORG, hostApp: APP })
const req = (over: Record<string, unknown> = {}) => ({
  content: { tenantId: 'user_alice', organizationId: ORG, provider: 'muapi-youtube', integrationId: rowOf('acct1'), postId: 'post_1', content: '<p>Hello &amp; welcome</p>', media: [{ path: 'https://cdn.example.com/a.mp4', alt: '' }], settings: '{"__type":"muapi-youtube","title":"My title"}', ...over },
})
function deps(over: Partial<MuapiNativeDeps> = {}, status = 'published') {
  const publishApproved = vi.fn(async (c: any) => ({ postId: c.postId, results: [{ platform: 'youtube', accountId: 'acct1', status, attempted: true, idempotencyKey: 'k', attempts: 1, error: status === 'failed' ? 'MuAPI said no' : undefined }], summary: {} as never, partialFailure: false, estimatedCostUsd: 'unknown' as const }))
  const approvePublish = vi.fn(async () => ({ approval: { postId: 'post_1' } as never }))
  const d: MuapiNativeDeps = {
    hostApp: APP, userId: 'user_alice',
    discoverChannels: vi.fn(async () => ({ status: 'ok', accounts: [{ id: 'acct1', platform: 'youtube', name: 'Mine', usable: true }, { id: 'acct2', platform: 'x', name: 'X', usable: true }, { id: 'acct3', platform: 'youtube', usable: false }] })),
    approvePublish, publishApproved: publishApproved as never, ...over,
  }
  return { d, publishApproved, approvePublish }
}

describe('publishMuapiNative', () => {
  it('publishes through the MuAPI adapter for the matching usable account, with the mapped content, after a host-signed MuAPI approval', async () => {
    const { d, publishApproved, approvePublish } = deps()
    expect(await publishMuapiNative(req(), d)).toMatchObject({ ok: true })
    expect(approvePublish).toHaveBeenCalledTimes(1)
    const [content] = publishApproved.mock.calls[0] as any[]
    expect(content).toMatchObject({ tenantId: 'user_alice', postId: 'post_1', asset: { type: 'video', url: 'https://cdn.example.com/a.mp4' }, destinations: [{ platform: 'youtube', accountId: 'acct1', enabled: true }] })
    expect(content.copy.master).toBe('Hello & welcome')
    expect(content.copy.platforms.youtube.title).toBe('My title')
    expect(JSON.stringify(content)).not.toMatch(/schedul|publishAt/i)
  })
  it('refuses an integration that is not one of this customer\'s accounts of that platform (tenant isolation); nothing is approved or published', async () => {
    for (const over of [{ integrationId: 'ssdeadbeef' }, { integrationId: rowOf('acct2') }, { organizationId: 'org_other' }]) {
      const { d, publishApproved, approvePublish } = deps()
      expect(await publishMuapiNative(req(over), d)).toMatchObject({ ok: false, code: 'account_not_found' })
      expect(approvePublish).not.toHaveBeenCalled(); expect(publishApproved).not.toHaveBeenCalled()
    }
  })
  it('refuses an account that needs reconnecting, unreadable accounts, wrong provider, wrong media and signed-out users', async () => {
    let t = deps()
    expect(await publishMuapiNative(req({ integrationId: rowOf('acct3') }), t.d)).toMatchObject({ ok: false, code: 'account_needs_reconnect' })
    t = deps({ discoverChannels: async () => ({ status: 'no_key', accounts: [] }) })
    expect(await publishMuapiNative(req(), t.d)).toMatchObject({ ok: false, code: 'accounts_unavailable' })
    expect(await publishMuapiNative(req({ provider: 'bluesky' }), deps().d)).toMatchObject({ ok: false, code: 'muapi_wrong_provider' })
    expect(await publishMuapiNative(req({ media: [{ path: 'https://cdn.example.com/a.png' }] }), deps().d)).toMatchObject({ ok: false, code: 'media_not_allowed' })
    expect(await publishMuapiNative(req({ media: [] }), deps().d)).toMatchObject({ ok: false, code: 'media_not_allowed' })
    expect(await publishMuapiNative(req(), deps({ userId: null }).d)).toMatchObject({ ok: false, code: 'not_signed_in' })
    for (const x of [t]) { expect(x.publishApproved).not.toHaveBeenCalled() }
  })
  it('0143 D6: with no MuAPI key saved the message says a key is needed and where to add it, and still publishes nothing', async () => {
    const t = deps({ discoverChannels: async () => ({ status: 'no_key', accounts: [] }) })
    const r = await publishMuapiNative(req(), t.d)
    expect(r).toMatchObject({ ok: false, code: 'accounts_unavailable' })
    const message = (r as { message: string }).message
    expect(message).toMatch(/MuAPI key is needed/)
    expect(message).toMatch(/SmartVideo app/)
    expect(message).not.toMatch(/could not be read|OpenHiggsBolt|Postmill/i)
    expect(t.approvePublish).not.toHaveBeenCalled(); expect(t.publishApproved).not.toHaveBeenCalled()
    // any other unreadable state keeps its own wording
    const other = await publishMuapiNative(req(), deps({ discoverChannels: async () => ({ status: 'provider_error', accounts: [] }) }).d)
    expect((other as { message: string }).message).toMatch(/could not be read/)
  })
  it('reports MuAPI failures, uncertain results and thrown errors as not published', async () => {
    expect(await publishMuapiNative(req(), deps({}, 'failed').d)).toEqual({ ok: false, code: 'publish_failed', message: 'MuAPI said no' })
    expect(await publishMuapiNative(req(), deps({}, 'uncertain').d)).toMatchObject({ ok: false, code: 'publish_uncertain' })
    expect(await publishMuapiNative(req(), deps({}, 'duplicate').d)).toMatchObject({ ok: false, code: 'already_published' })
    expect(await publishMuapiNative(req(), deps({ approvePublish: async () => { throw new Error('approval refused') } }).d)).toMatchObject({ ok: false, message: 'approval refused' })
  })
})
