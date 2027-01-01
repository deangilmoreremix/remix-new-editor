// @vitest-environment jsdom
// PORT-FIX-01: the same dialog for a muapi-* channel; the host publishes through MuAPI before it answers.
// PUB-02 host wiring: the bridge's `requestNativePublish` hook opens the existing approval dialog and returns what the person decided.
// The approvals client is a FAKE that answers like host-core (no network, no Clerk, no Bluesky, nothing is published here).
import React, { act } from 'react'
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { PostmillBulkBridgeHost } from '../PostmillBulkBridgeHost'
import { channelRowId } from '../../../../../../services/postmill/muapi/src/publish/channelRows'
import { buildNativePublishContent } from '../../../../../../services/postmill/muapi/src/publish/nativeContent'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })

const USER = 'user_alice'
const DISPLAY = { accountName: 'Alice', accountHandle: 'alice.bsky.social' }
const built = buildNativePublishContent({ provider: 'muapi-youtube', organizationId: 'org_1', integrationId: channelRowId('acct1', { orgId: 'org_1', hostApp: 'smartvid' }), postId: 'post_1', content: '<p>Hi from the calendar</p>', media: [{ path: 'https://cdn.example.com/a.mp4', alt: '' }], settings: '{"__type":"muapi-youtube"}' }, USER, DISPLAY)
if (!built.ok) throw new Error('fixture')
const REQ = { content: built.content as unknown as Record<string, unknown>, contentHash: built.contentHash, display: DISPLAY }

const mounted: Array<{ root: ReturnType<typeof createRoot>; el: HTMLElement }> = []
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
afterEach(() => { for (const { root, el } of mounted.splice(0)) { act(() => root.unmount()); el.remove() } })

async function setup(deps: { userId: string | null } = { userId: USER }, muapi: unknown = null) {
  const client = {
    approveNativePublish: vi.fn(async (content: Record<string, unknown>, extra?: { display?: Record<string, string> }) => {
      const b = buildNativePublishContent(content, USER, extra?.display ?? {})
      if (!b.ok) throw new Error('bad')
      return { approval: { postId: b.content.postId, contentHash: b.contentHash, approvedBy: USER, action: 'publish_now_native', signature: 'sig' }, summary: b.summary }
    }),
  }
  const start = vi.fn((_o: unknown) => () => {})
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el); mounted.push({ root, el })
  await act(async () => {
    root.render(<PostmillBulkBridgeHost config={{} as never} loadCatalog={async () => ({ masters: [], resolve: async () => null })} startBridge={start as never} nativePublishDeps={async () => ({ client, userId: deps.userId })} muapiPublishDeps={(async () => muapi) as never} />)
  })
  await flush()
  const opts = start.mock.calls[0][0] as { requestNativePublish: (req: typeof REQ, ctx: { appId: string; origin: string; signal: AbortSignal }) => Promise<unknown> }
  return { el, client, opts }
}
const button = (el: HTMLElement, text: RegExp) => Array.from(el.querySelectorAll('button')).find((b) => text.test(b.textContent || '')) as HTMLButtonElement | undefined


const ctx = { appId: 'smartvid', origin: 'https://social.example', signal: new AbortController().signal }
const mine = () => REQ
const withRow = (integrationId: string) => {
  const b = buildNativePublishContent({ ...REQ.content, integrationId }, USER, DISPLAY)
  if (!b.ok) throw new Error('fixture')
  return { content: b.content as unknown as Record<string, unknown>, contentHash: b.contentHash, display: DISPLAY }
}
const muapiDeps = (publish: 'published' | 'failed') => ({
  hostApp: 'smartvid', userId: USER,
  discoverChannels: vi.fn(async () => ({ status: 'ok', accounts: [{ id: 'acct1', platform: 'youtube', name: 'Mine', usable: true }] })),
  approvePublish: vi.fn(async () => ({ approval: { postId: 'post_1' } })),
  publishApproved: vi.fn(async (c: { postId: string }) => ({ postId: c.postId, results: [{ platform: 'youtube', accountId: 'acct1', status: publish, attempted: true, idempotencyKey: 'k', attempts: 1, error: 'MuAPI said no' }] })),
})

describe('PostmillBulkBridgeHost muapi-* publish (PORT-FIX-01)', () => {
  it('shows the approval dialog for the YouTube channel; nothing is published before the click', async () => {
    const m = muapiDeps('published')
    const { el, opts } = await setup({ userId: USER }, m)
    await act(async () => { void opts.requestNativePublish(mine(), ctx) })
    await flush()
    expect(el.querySelector('[role="dialog"]')?.textContent).toMatch(/YouTube/)
    expect(m.publishApproved).not.toHaveBeenCalled()
  })
  it('approve: publishes through the MuAPI adapter, then answers approved with the host-signed approval', async () => {
    const m = muapiDeps('published')
    const { el, opts } = await setup({ userId: USER }, m)
    let answer: unknown
    await act(async () => { void opts.requestNativePublish(mine(), ctx).then((a) => { answer = a }) })
    await flush()
    await act(async () => { button(el, /^Publish now to YouTube$/)!.click() })
    await flush(); await flush()
    expect(m.publishApproved).toHaveBeenCalledTimes(1)
    expect(answer).toMatchObject({ outcome: 'approved', approval: { postId: 'post_1', action: 'publish_now_native' } })
  })
  it('a MuAPI failure answers failed (never approved), so Postmill records nothing', async () => {
    const m = muapiDeps('failed')
    const { el, opts } = await setup({ userId: USER }, m)
    let answer: unknown
    await act(async () => { void opts.requestNativePublish(mine(), ctx).then((a) => { answer = a }) })
    await flush()
    await act(async () => { button(el, /^Publish now to YouTube$/)!.click() })
    await flush(); await flush()
    expect(answer).toMatchObject({ outcome: 'failed', code: 'publish_failed', message: 'MuAPI said no' })
  })
  it('an integration that is not the customer\'s account answers failed without publishing', async () => {
    const m = muapiDeps('published')
    const { el, opts } = await setup({ userId: USER }, m)
    let answer: unknown
    await act(async () => { void opts.requestNativePublish(withRow('ssnotmine'), ctx).then((a) => { answer = a }) })
    await flush()
    await act(async () => { button(el, /^Publish now to YouTube$/)!.click() })
    await flush(); await flush()
    expect(answer).toMatchObject({ outcome: 'failed', code: 'account_not_found' })
    expect(m.publishApproved).not.toHaveBeenCalled()
  })
  it('cancel answers declined and nothing reaches MuAPI', async () => {
    const m = muapiDeps('published')
    const { el, opts } = await setup({ userId: USER }, m)
    let answer: unknown
    await act(async () => { void opts.requestNativePublish(withRow('x'), ctx).then((a) => { answer = a }) })
    await flush()
    await act(async () => { button(el, /^Cancel$/)!.click() })
    await flush()
    expect(answer).toEqual({ outcome: 'declined' })
    expect(m.discoverChannels).not.toHaveBeenCalled()
  })
})
