import { describe, expect, it } from 'vitest'
import {
  InMemoryKeyValueStore,
  MuapiPublishService,
  PublishFailedError,
  PublishRefusedError,
  PublishUncertainError,
  UnsupportedOperationError,
  computeContentHash,
  createMuapiSocialProvider,
  createMuapiSocialProviders,
  createPublishNowApproval,
  normalizeAccounts,
  postmillPostToContent,
  type PostmillPostDetails,
} from '../src'
import { FakeClock } from './helpers'
import { VIDEO, fakeEngine } from './publishHelpers'

function setup(verifyApproval?: (a: any) => boolean) {
  const clock = new FakeClock()
  const f = fakeEngine()
  const service = new MuapiPublishService({ store: new InMemoryKeyValueStore(), engine: f.engine, requireDiscoveredAccounts: false, clock, verifyApproval })
  const provider = createMuapiSocialProvider('youtube', { service })
  const integration = { id: 'int_1', internalId: '101', organizationId: 'tenant-a' }
  const detail = (settings: Record<string, unknown> = {}): PostmillPostDetails => ({ id: 'post-1', message: 'Hello', settings, media: [{ type: 'video', path: VIDEO }] })
  const approvalFor = (d: PostmillPostDetails, over: Record<string, unknown> = {}) => ({
    ...createPublishNowApproval(postmillPostToContent('youtube', 'tenant-a', '101', d), { approvedBy: 'user_alice', nowMs: clock.now() }),
    ...over,
  })
  return { clock, f, service, provider, integration, detail, approvalFor }
}

describe('Postmill SocialProvider face', () => {
  it('has the provider shape Postmill expects, one provider per platform', () => {
    const { service } = setup()
    const all = createMuapiSocialProviders({ service })
    expect(Object.keys(all).sort()).toEqual(['facebook', 'instagram', 'linkedin', 'pinterest', 'threads', 'tiktok', 'x', 'youtube'])
    const p = all.youtube
    expect(p).toMatchObject({ identifier: 'muapi-youtube', isBetweenSteps: false, scopes: [], editor: 'normal', maxConcurrentJob: 1 })
    expect(all.x.maxLength()).toBe(280)
    expect(all.tiktok.maxLength()).toBe(150)
    expect(all.youtube.maxLength()).toBe(100)
    expect(all.facebook.maxLength()).toBeGreaterThan(10_000) // no documented limit: not invented
  })
  it('never lets Postmill connect accounts itself', async () => {
    const { provider } = setup()
    await expect(provider.authenticate()).rejects.toBeInstanceOf(UnsupportedOperationError)
    await expect(provider.refreshToken()).rejects.toBeInstanceOf(UnsupportedOperationError)
    await expect(provider.generateAuthUrl()).rejects.toBeInstanceOf(UnsupportedOperationError)
  })
  it('checkValidity enforces https, media kind and one file per post', async () => {
    const { provider } = setup()
    expect(await provider.checkValidity([[{ path: VIDEO }]], {}, [])).toBe(true)
    expect(await provider.checkValidity([[{ path: 'http://x.com/v.mp4' }]], {}, [])).toMatch(/public https/)
    expect(await provider.checkValidity([[{ path: 'https://x.com/a.png' }]], {}, [])).toMatch(/video only/)
    expect(await provider.checkValidity([[{ path: VIDEO }, { path: VIDEO }]], {}, [])).toMatch(/one media file/)
    expect(await provider.checkValidity([[{ path: VIDEO }], [{ path: VIDEO }]], {}, [])).toMatch(/threads/)
  })

  it('post() WITHOUT an approval is refused (what a calendar/autopost/SDK/agent/MCP caller looks like)', async () => {
    const { provider, integration, detail, f } = setup()
    for (const trigger of [undefined, { source: 'sdk' }, { source: 'agent_tool' }, { source: 'mcp' }, { source: 'publish_now_ui' }]) {
      const e = await provider.post('101', 'token', [detail(trigger ? { trigger } : {})], integration).then(() => null, (x) => x)
      expect(e, JSON.stringify(trigger)).toBeInstanceOf(PublishRefusedError)
      expect(e.reason).toBe('approval_missing')
    }
    expect(f.publishCalls).toHaveLength(0)
  })
  it('post() with a calendar trigger or a schedule date is refused even with an approval', async () => {
    const { provider, integration, detail, approvalFor, f } = setup()
    const d1 = detail({ trigger: { source: 'calendar' } })
    expect((await provider.post('101', 't', [{ ...d1, settings: { ...d1.settings, publishApproval: approvalFor(d1) } }], integration).catch((e) => e)).reason).toBe('scheduled_publish_refused')
    const d2 = detail({ publishDate: '2027-01-01T09:00:00Z' })
    expect((await provider.post('101', 't', [{ ...d2, settings: { ...d2.settings, publishApproval: approvalFor(d2) } }], integration).catch((e) => e)).reason).toBe('scheduled_publish_refused')
    expect(f.publishCalls).toHaveLength(0)
  })
  it('post() with an unsigned approval from agent / MCP / SDK is refused', async () => {
    const { provider, integration, detail, approvalFor, f } = setup()
    for (const source of ['agent_tool', 'mcp', 'sdk']) {
      const d = detail()
      const withApproval = { ...d, settings: { trigger: { source }, publishApproval: approvalFor(d) } }
      expect((await provider.post('101', 't', [withApproval], integration).catch((e) => e)).reason, source).toBe('approval_signature_invalid')
    }
    expect(f.publishCalls).toHaveLength(0)
  })
  it('post() with the explicit Publish Now approval publishes and returns Postmill\'s PostResponse', async () => {
    const { provider, integration, detail, approvalFor, f } = setup()
    const d = detail({ privacy: 'unlisted', title: 'My title' })
    const res = await provider.post('101', 'ignored-token', [{ ...d, settings: { ...d.settings, trigger: { source: 'publish_now_ui' }, publishApproval: approvalFor(d) } }], integration)
    expect(res).toEqual([{ id: 'post-1', postId: 'ext_youtube:101', releaseURL: 'https://youtube.example/p/1', status: 'published' }])
    expect(f.publishCalls).toHaveLength(1)
    expect(f.publishCalls[0].destination.settings).toEqual({ privacy: 'unlisted' }) // approval and trigger never leak into platform settings
    expect(f.publishCalls[0].copy).toMatchObject({ master: 'Hello', title: 'My title' })
    expect(JSON.stringify(f.publishCalls)).not.toContain('ignored-token')
  })
  it('the approval hash is over the mapped content, so editing the post after approval is refused', async () => {
    const { provider, integration, detail, approvalFor, f } = setup()
    const d = detail()
    const approval = approvalFor(d)
    const edited = { ...d, message: 'Edited after approval', settings: { trigger: { source: 'publish_now_ui' }, publishApproval: approval } }
    expect((await provider.post('101', 't', [edited], integration).catch((e) => e)).reason).toBe('approval_mismatch')
    expect(computeContentHash(postmillPostToContent('youtube', 'tenant-a', '101', d))).toBe(approval.contentHash)
    expect(f.publishCalls).toHaveLength(0)
  })
  it('maps uncertain / failed outcomes to errors Postmill must not retry blindly', async () => {
    const { provider, integration, detail, approvalFor, f } = setup()
    f.script.set('youtube:101', () => ({ kind: 'indeterminate', error: 'timeout' }))
    const d = detail()
    const settings = { trigger: { source: 'publish_now_ui' }, publishApproval: approvalFor(d) }
    expect(await provider.post('101', 't', [{ ...d, settings }], integration).catch((e) => e)).toBeInstanceOf(PublishUncertainError)
    expect(await provider.post('101', 't', [{ ...d, settings }], integration).catch((e) => e)).toBeInstanceOf(PublishUncertainError) // blocked: still not re-sent
    expect(f.publishCalls).toHaveLength(1)

    const d2 = { ...detail(), id: 'post-2' }
    f.script.set('youtube:101', () => ({ kind: 'rejected', error: 'bad title' }))
    const e = await provider.post('101', 't', [{ ...d2, settings: { trigger: { source: 'publish_now_ui' }, publishApproval: approvalFor(d2) } }], integration).catch((x) => x)
    expect(e).toBeInstanceOf(PublishFailedError)
    expect(e.message).toBe('bad title')
  })
  it('requires exactly one part with media', async () => {
    const { provider, integration, detail } = setup()
    expect((await provider.post('101', 't', [detail(), detail()], integration).catch((e) => e)).reason).toBe('content_invalid')
    expect((await provider.post('101', 't', [{ id: 'p', message: 'm', settings: {} }], integration).catch((e) => e)).reason).toBe('content_invalid')
  })
})

describe('account normalisation', () => {
  it('reads the shapes the host UIs read (array or { accounts }), filters to known platforms, flags unusable ones', () => {
    const { accounts, ignored } = normalizeAccounts({
      accounts: [
        { id: 1, platform_name: 'YouTube', account_name: 'Main' },
        { id: 2, platform: 'tiktok', status: 'disconnected' },
        { id: 3, platform: 'instagram', is_active: false },
        { id: '4', platform_name: 'x', name: 'Handle' },
        { id: 5, platform_name: 'myspace' },
        { platform_name: 'facebook' },
      ],
    })
    expect(accounts.map((a) => [a.id, a.platform, a.usable, a.name])).toEqual([
      ['1', 'youtube', true, 'Main'],
      ['2', 'tiktok', false, undefined],
      ['3', 'instagram', false, undefined],
      ['4', 'x', true, 'Handle'],
    ])
    expect(ignored).toBe(2)
    expect(normalizeAccounts([{ id: 9, platform_name: 'linkedin' }]).accounts).toHaveLength(1)
    expect(normalizeAccounts(null).accounts).toEqual([])
  })
})
