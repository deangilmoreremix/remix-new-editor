import { describe, expect, it } from 'vitest'
import { InMemoryKeyValueStore, MuapiPublishService, PublishRefusedError, idempotencyKeyFor, type PublishApproval, type PublishContent, type PublishServiceOptions, type PublishTrigger } from '../src'
import { FakeClock, FakeTransport } from './helpers'
import { content, fakeEngine, humanApproval } from './publishHelpers'

const ui: PublishTrigger = { source: 'publish_now_ui' }
function setup(over: Partial<PublishServiceOptions> = {}) {
  const clock = new FakeClock()
  const store = new InMemoryKeyValueStore()
  const f = fakeEngine()
  const service = new MuapiPublishService({ store, engine: f.engine, requireDiscoveredAccounts: false, clock, ...over })
  return { clock, store, f, service }
}
const multi = (): PublishContent =>
  content({
    destinations: [
      { id: 'a', platform: 'youtube', accountId: '101', enabled: true },
      { id: 'b', platform: 'tiktok', accountId: '202', enabled: true },
      { id: 'c', platform: 'instagram', accountId: '303', enabled: true },
    ],
  })
const refused = async (p: Promise<unknown>) => (await p.then(() => null, (e) => e)) as PublishRefusedError | null

describe('explicit Publish Now', () => {
  it('publishes each destination with per-platform results', async () => {
    const { service, f, clock } = setup()
    const c = multi()
    const res = await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    expect(res.summary).toEqual({ published: 3, failed: 0, uncertain: 0, invalid: 0, duplicate: 0, blocked: 0 })
    expect(res.partialFailure).toBe(false)
    expect(res.results.map((r) => [r.platform, r.accountId, r.status, r.attempted])).toEqual([
      ['youtube', '101', 'published', true],
      ['tiktok', '202', 'published', true],
      ['instagram', '303', 'published', true],
    ])
    expect(res.results[0]).toMatchObject({ url: 'https://youtube.example/p/1', externalId: 'ext_youtube:101', requestId: 'req_youtube:101_1' })
    expect(res.estimatedCostUsd).toBe(0.05)
    expect(f.publishCalls).toHaveLength(3)
  })
})

describe('refusals: nothing reaches the engine or MuAPI', () => {
  it('no approval: SDK-style, agent-tool and MCP-style calls are all rejected', async () => {
    const { service, f } = setup()
    for (const source of ['sdk', 'agent_tool', 'mcp', 'publish_now_ui']) {
      const e = await refused(service.publishNow({ content: content(), approval: undefined, trigger: { source } }))
      expect(e, source).toBeInstanceOf(PublishRefusedError)
      expect(e!.reason, source).toBe('approval_missing')
    }
    expect(f.publishCalls).toHaveLength(0)
    expect(f.validateCalls).toBe(0)
  })
  it('a calendar date makes the call refused even with a valid approval', async () => {
    const { service, f, clock } = setup()
    for (const field of ['scheduledAt', 'publishDate', 'calendarDate', 'scheduleDate']) {
      const c = content({ [field]: '2027-01-01T09:00:00Z' } as any)
      const e = await refused(service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui }))
      expect(e?.reason, field).toBe('scheduled_publish_refused')
    }
    const nested = content()
    nested.destinations[0].settings = { calendar: { date: '2027-01-01' } }
    expect((await refused(service.publishNow({ content: nested, approval: humanApproval(nested, clock), trigger: ui })))?.reason).toBe('scheduled_publish_refused')
    expect(f.publishCalls).toHaveLength(0)
  })
  it('calendar / schedule / autopost / cron triggers are refused even with a valid approval', async () => {
    const { service, f, clock } = setup()
    const c = content()
    const approval = humanApproval(c, clock)
    for (const source of ['calendar', 'schedule', 'autopost', 'cron', 'webhook']) {
      expect((await refused(service.publishNow({ content: c, approval, trigger: { source } })))?.reason, source).toBe('scheduled_publish_refused')
    }
    expect(f.publishCalls).toHaveLength(0)
  })
  it('an agent or MCP caller cannot mint its own approval', async () => {
    const { service, f, clock } = setup()
    const c = content()
    const forged = humanApproval(c, clock, { approvedBy: 'agent:claude' })
    expect((await refused(service.publishNow({ content: c, approval: forged, trigger: { source: 'agent_tool' } })))?.reason).toBe('approval_not_human')
    const looksHuman = humanApproval(c, clock) // a plausible, structurally valid approval made by the agent itself
    for (const source of ['agent_tool', 'mcp', 'sdk']) {
      expect((await refused(service.publishNow({ content: c, approval: looksHuman, trigger: { source } })))?.reason, source).toBe('approval_signature_invalid')
    }
    expect(f.publishCalls).toHaveLength(0)
  })
  it('a host-signed approval lets an SDK / agent / MCP caller through, once verified', async () => {
    const { service, f, clock } = setup({ verifyApproval: (a: PublishApproval) => a.signature === 'host-signed' })
    const c = content()
    const approval = humanApproval(c, clock, { signature: 'host-signed' })
    expect((await service.publishNow({ content: c, approval, trigger: { source: 'mcp' } })).summary.published).toBe(1)
    expect(f.publishCalls).toHaveLength(1)
  })
  it('expired, edited-after-approval and wrong-platform approvals are refused', async () => {
    const { service, f, clock } = setup()
    const c = content()
    const a = humanApproval(c, clock)
    clock.advance(6 * 60_000) // default approval window is 5 minutes
    expect((await refused(service.publishNow({ content: c, approval: a, trigger: ui })))?.reason).toBe('approval_expired')
    const fresh = humanApproval(c, clock)
    const edited = content({ copy: { master: 'sneaky edit', platforms: {} } })
    expect((await refused(service.publishNow({ content: edited, approval: fresh, trigger: ui })))?.reason).toBe('approval_mismatch')
    expect(f.publishCalls).toHaveLength(0)
  })
  it('refuses empty or duplicated destinations', async () => {
    const { service, clock } = setup()
    const none = content({ destinations: [{ id: 'a', platform: 'youtube', accountId: '1', enabled: false }] })
    expect((await refused(service.publishNow({ content: none, approval: humanApproval(none, clock), trigger: ui })))?.reason).toBe('content_invalid')
    const dup = content({ destinations: [{ id: 'a', platform: 'youtube', accountId: '1', enabled: true }, { id: 'b', platform: 'youtube', accountId: '1', enabled: true }] })
    expect((await refused(service.publishNow({ content: dup, approval: humanApproval(dup, clock), trigger: ui })))?.reason).toBe('content_invalid')
  })
})

describe('capability and account validation', () => {
  it('rejects unsupported media, missing accounts and builder errors per destination, without sending those', async () => {
    const { service, f, clock } = setup()
    f.validationErrors.set('tiktok:202', ['The TikTok title is 200 characters; the limit is 150.'])
    const c = content({
      asset: { type: 'image', url: 'https://cdn.example.com/i.png' },
      destinations: [
        { id: 'a', platform: 'youtube', accountId: '101', enabled: true }, // video only
        { id: 'b', platform: 'tiktok', accountId: '202', enabled: true }, // builder error (and video only)
        { id: 'c', platform: 'instagram', accountId: '', enabled: true }, // no account
        { id: 'd', platform: 'x', accountId: '404', enabled: true }, // fine
      ],
    })
    const res = await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    expect(res.results.map((r) => r.status)).toEqual(['invalid', 'invalid', 'invalid', 'published'])
    expect(res.results[0].errors?.join(' ')).toMatch(/YouTube does not accept images/)
    expect(res.results[2].errors?.join(' ')).toMatch(/Choose a connected Instagram account/)
    expect(res.partialFailure).toBe(true)
    expect(f.publishCalls.map((p) => p.destination.platform)).toEqual(['x'])
    expect(res.estimatedCostUsd).toBe(0.02)
    expect(await service.listRecords('tenant-a')).toHaveLength(1) // invalid ones left no record: they can be fixed and retried
  })
  it('verifies the account against the connected accounts (unknown or disconnected is not sent)', async () => {
    const transport = new FakeTransport()
    transport.jsonImpl = () => ({
      accounts: [
        { id: 101, platform_name: 'youtube', account_name: 'Main', status: 'connected' },
        { id: 202, platform_name: 'tiktok', account_name: 'Old', status: 'disconnected' },
      ],
    })
    const { service, f, clock } = setup({ transport, externalUserId: 'user 1', requireDiscoveredAccounts: true })
    const c = content({
      destinations: [
        { id: 'a', platform: 'youtube', accountId: '101', enabled: true },
        { id: 'b', platform: 'tiktok', accountId: '202', enabled: true },
        { id: 'c', platform: 'facebook', accountId: '999', enabled: true },
      ],
    })
    const res = await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    expect(res.results.map((r) => r.status)).toEqual(['published', 'invalid', 'invalid'])
    expect(res.results[1].error).toMatch(/disconnected/)
    expect(res.results[2].error).toMatch(/not one of your connected accounts/)
    expect(transport.jsonCalls).toEqual(['social/ext/accounts?external_user_id=user%201'])
    expect(f.publishCalls).toHaveLength(1)
  })
  it('sends nothing when the accounts cannot be checked', async () => {
    const transport = new FakeTransport()
    transport.jsonImpl = () => {
      throw new Error('network down')
    }
    const { service, f, clock } = setup({ transport, externalUserId: 'u', requireDiscoveredAccounts: true })
    const c = content()
    const res = await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    expect(res.results[0]).toMatchObject({ status: 'invalid', attempted: false })
    expect(res.results[0].error).toMatch(/could not be checked/)
    expect(f.publishCalls).toHaveLength(0)
  })
  it('requires a transport and external user id when account checking is on', () => {
    expect(() => new MuapiPublishService({ store: new InMemoryKeyValueStore(), engine: fakeEngine().engine })).toThrow(/transport and externalUserId/)
  })
})

describe('duplicate prevention by idempotency key', () => {
  it('a second Publish Now for the same post/platform/account is not sent', async () => {
    const { service, f, clock } = setup()
    const c = content()
    const approval = humanApproval(c, clock)
    const first = await service.publishNow({ content: c, approval, trigger: ui })
    const second = await service.publishNow({ content: c, approval, trigger: ui })
    expect(first.results[0].status).toBe('published')
    expect(second.results[0]).toMatchObject({ status: 'duplicate', attempted: false, url: first.results[0].url, externalId: first.results[0].externalId })
    expect(second.estimatedCostUsd).toBe(0)
    expect(f.publishCalls).toHaveLength(1)
    expect(first.results[0].idempotencyKey).toBe(idempotencyKeyFor('tenant-a', 'post-1', 'youtube', '101'))
  })
  it('concurrent Publish Now calls send once', async () => {
    const { service, f, clock } = setup()
    const c = content()
    const approval = humanApproval(c, clock)
    const out = await Promise.all(Array.from({ length: 6 }, () => service.publishNow({ content: c, approval, trigger: ui })))
    expect(f.publishCalls).toHaveLength(1)
    expect(out.flatMap((r) => r.results).filter((r) => r.status === 'published')).toHaveLength(1)
  })
  it('is scoped per tenant and per post', async () => {
    const { service, f, clock } = setup()
    for (const c of [content(), content({ tenantId: 'tenant-b' }), content({ postId: 'post-2' })]) {
      expect((await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })).summary.published).toBe(1)
    }
    expect(f.publishCalls).toHaveLength(3)
  })
  it('the record exists BEFORE the request is sent', async () => {
    const { service, f, clock } = setup()
    let seen: string | undefined
    f.script.set('youtube:101', async (input) => {
      const recs = await service.listRecords('tenant-a')
      seen = recs[0]?.state
      input.onSubmitted?.('req_1')
      return { kind: 'published', requestId: 'req_1' }
    })
    const c = content()
    await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    expect(seen).toBe('submitting')
  })
})

describe('partial failure and retry', () => {
  it('retries only the failed destinations and never re-sends the published ones', async () => {
    const { service, f, clock } = setup()
    f.script.set('tiktok:202', (_i, n) => (n === 1 ? { kind: 'rejected', error: 'TikTok rejected the title' } : { kind: 'published', requestId: 'tt2', url: 'https://tiktok.example/ok' }))
    const c = multi()
    const approval = humanApproval(c, clock)
    const first = await service.publishNow({ content: c, approval, trigger: ui })
    expect(first.results.map((r) => r.status)).toEqual(['published', 'failed', 'published'])
    expect(first.partialFailure).toBe(true)
    expect(first.results[1].error).toBe('TikTok rejected the title')

    const retry = await service.retryFailed({ content: c, approval, trigger: ui })
    expect(retry.results.map((r) => [r.platform, r.status, r.attempts])).toEqual([['tiktok', 'published', 2]])
    expect(f.publishCalls.map((p) => p.destination.platform)).toEqual(['youtube', 'tiktok', 'instagram', 'tiktok'])
    expect(retry.partialFailure).toBe(false)
    expect((await service.getRecord('tenant-a', 'post-1', 'tiktok', '202'))?.state).toBe('published')
  })
  it('retryFailed still needs a valid approval and sends nothing when nothing failed', async () => {
    const { service, f, clock } = setup()
    const c = content()
    expect((await refused(service.retryFailed({ content: c, approval: undefined, trigger: ui })))?.reason).toBe('approval_missing')
    expect((await service.retryFailed({ content: c, approval: humanApproval(c, clock), trigger: ui })).results).toEqual([])
    expect(f.publishCalls).toHaveLength(0)
  })
  it('publishNow again also retries a failed destination (and skips published ones)', async () => {
    const { service, f, clock } = setup()
    f.script.set('youtube:101', (_i, n) => (n === 1 ? { kind: 'rejected', error: 'nope' } : { kind: 'published', requestId: 'ok' }))
    const c = content()
    const approval = humanApproval(c, clock)
    expect((await service.publishNow({ content: c, approval, trigger: ui })).results[0].status).toBe('failed')
    expect((await service.publishNow({ content: c, approval, trigger: ui })).results[0].status).toBe('published')
    expect((await service.publishNow({ content: c, approval, trigger: ui })).results[0].status).toBe('duplicate')
    expect(f.publishCalls).toHaveLength(2)
  })
})

describe('uncertain results and reconciliation', () => {
  const uncertainSetup = (kind: 'indeterminate' | 'accepted_unconfirmed') => {
    const s = setup()
    s.f.script.set('youtube:101', (input) => {
      if (kind === 'accepted_unconfirmed') {
        input.onSubmitted?.('req_u1')
        return { kind, requestId: 'req_u1', error: 'poll timed out' }
      }
      return { kind, error: 'socket hang up' }
    })
    return s
  }
  it('a submit with an unknown outcome is uncertain, blocks re-sending, and has no request id', async () => {
    const { service, f, clock } = uncertainSetup('indeterminate')
    const c = content()
    const approval = humanApproval(c, clock)
    const res = await service.publishNow({ content: c, approval, trigger: ui })
    expect(res.results[0]).toMatchObject({ status: 'uncertain', requestId: undefined })
    expect((await service.getRecord('tenant-a', 'post-1', 'youtube', '101'))?.uncertainReason).toBe('submit_outcome_unknown')
    const again = await service.publishNow({ content: c, approval, trigger: ui })
    expect(again.results[0]).toMatchObject({ status: 'blocked', attempted: false })
    expect(again.results[0].error).toMatch(/Reconcile/)
    expect((await service.retryFailed({ content: c, approval, trigger: ui })).results).toEqual([])
    expect(f.publishCalls).toHaveLength(1)
  })
  it('accepted but unconfirmed keeps the request id and is rechecked, not resent', async () => {
    const { service, f, clock } = uncertainSetup('accepted_unconfirmed')
    const c = content()
    const res = await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    expect(res.results[0]).toMatchObject({ status: 'uncertain', requestId: 'req_u1' })
    f.script.set('youtube:101', (input) => {
      expect(input.resumeRequestId).toBe('req_u1')
      expect(input.thumbnail).toBeUndefined()
      return { kind: 'published', requestId: 'req_u1', url: 'https://youtube.example/watch?v=abc', externalId: 'abc' }
    })
    const rec = await service.reconcile({ content: c, platform: 'youtube', accountId: '101' })
    expect(rec).toMatchObject({ status: 'published', url: 'https://youtube.example/watch?v=abc', externalId: 'abc', attempted: false })
    expect(f.publishCalls.map((p) => p.resumeRequestId)).toEqual([undefined, 'req_u1'])
    expect((await service.getRecord('tenant-a', 'post-1', 'youtube', '101'))?.state).toBe('published')
  })
  it('a recheck that finds the platform rejected it makes the destination retryable', async () => {
    const { service, f, clock } = uncertainSetup('accepted_unconfirmed')
    const c = content()
    const approval = humanApproval(c, clock)
    await service.publishNow({ content: c, approval, trigger: ui })
    f.script.set('youtube:101', () => ({ kind: 'rejected', error: 'platform rejected', requestId: 'req_u1' }))
    expect((await service.reconcile({ content: c, platform: 'youtube', accountId: '101' })).status).toBe('failed')
    f.script.delete('youtube:101')
    expect((await service.retryFailed({ content: c, approval, trigger: ui })).results[0].status).toBe('published')
  })
  it('a recheck that is still unconfirmed stays uncertain', async () => {
    const { service, f, clock } = uncertainSetup('accepted_unconfirmed')
    const c = content()
    await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    const r = await service.reconcile({ content: c, platform: 'youtube', accountId: '101' })
    expect(r.status).toBe('uncertain')
    expect(f.publishCalls.at(-1)?.resumeRequestId).toBe('req_u1')
  })
  it('without a request id only a named human can resolve it', async () => {
    const { service, f, clock } = uncertainSetup('indeterminate')
    const c = content()
    const approval = humanApproval(c, clock)
    await service.publishNow({ content: c, approval, trigger: ui })
    expect((await refused(service.reconcile({ content: c, platform: 'youtube', accountId: '101' })))?.reason).toBe('reconcile_required')
    expect((await refused(service.reconcile({ content: c, platform: 'youtube', accountId: '101', resolution: { outcome: 'published', resolvedBy: 'agent:claude' } })))?.reason).toBe('approval_not_human')

    const live = await service.reconcile({ content: c, platform: 'youtube', accountId: '101', resolution: { outcome: 'published', resolvedBy: 'user_alice', url: 'https://youtube.example/watch?v=zzz', externalId: 'zzz' } })
    expect(live).toMatchObject({ status: 'published', url: 'https://youtube.example/watch?v=zzz', externalId: 'zzz' })
    expect((await service.publishNow({ content: c, approval, trigger: ui })).results[0].status).toBe('duplicate')
    expect(f.publishCalls).toHaveLength(1)
  })
  it('resolving as not published makes it retryable', async () => {
    const { service, f, clock } = uncertainSetup('indeterminate')
    const c = content()
    const approval = humanApproval(c, clock)
    await service.publishNow({ content: c, approval, trigger: ui })
    f.script.delete('youtube:101')
    expect((await service.reconcile({ content: c, platform: 'youtube', accountId: '101', resolution: { outcome: 'not_published', resolvedBy: 'user_alice' } })).status).toBe('failed')
    expect((await service.retryFailed({ content: c, approval, trigger: ui })).results[0].status).toBe('published')
  })
  it('an engine that throws is treated as uncertain, never as failed', async () => {
    const { service, f, clock } = setup()
    f.script.set('youtube:101', () => {
      throw new Error('boom')
    })
    const c = content()
    const res = await service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    expect(res.results[0].status).toBe('uncertain')
  })
  it('recover() turns a crashed in-flight publish into uncertain', async () => {
    const { service, f, clock, store } = setup()
    let release!: () => void
    f.script.set('youtube:101', () => new Promise((r) => (release = () => r({ kind: 'published', requestId: 'late' }))))
    const c = content()
    const pending = service.publishNow({ content: c, approval: humanApproval(c, clock), trigger: ui })
    await new Promise((r) => setTimeout(r, 5))
    clock.advance(10 * 60_000)
    expect((await service.recover('tenant-a')).map((r) => [r.state, r.uncertainReason])).toEqual([['uncertain', 'interrupted']])
    release()
    await pending
    void store
  })
  it('reconcile on a destination that was never attempted is refused', async () => {
    const { service } = setup()
    expect((await refused(service.reconcile({ content: content(), platform: 'youtube', accountId: '101' })))?.reason).toBe('content_invalid')
  })
})
