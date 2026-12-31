// @vitest-environment jsdom
// PORT-FIX-02 phase 2a (patch 0071) host wiring: a packed reply or like arrives through the unchanged `requestNativePublish` hook; the host shows the
// comment-action dialog (never the post dialog) and answers with the packed host-signed approval. The approvals client is a FAKE like host-core's.
import React, { act } from 'react'
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { PostmillBulkBridgeHost } from '../PostmillBulkBridgeHost'
import { buildNativeActionContent } from '../../../../../../services/postmill/muapi/src/publish/nativeActionContent'
import { packNativeActionRequest, unpackNativeActionApproval } from '../../../../../../services/postmill/muapi/src/publish/nativeActionWire'
import { validatePayload } from '../../../../../../services/postmill/bridge/src/protocol'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })

const USER = 'user_alice'
const DISPLAY = { accountName: 'Alice', accountHandle: '@alice@social.example' }
const base = { provider: 'mastodon', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: '110123456789012345', settings: '{}' }
const mk = (kind: 'reply' | 'like', extra: Record<string, unknown>, provider = 'mastodon') => {
  const b = buildNativeActionContent(kind, { ...base, provider, ...extra }, USER, DISPLAY)
  if (!b.ok) throw new Error('fixture: ' + b.message)
  return { content: packNativeActionRequest(b.content)!, contentHash: b.contentHash, display: DISPLAY, built: b }
}
const REPLY = mk('reply', { text: 'Thanks for the kind words!' })
const LIKE = mk('like', { like: true })

const mounted: Array<{ root: ReturnType<typeof createRoot>; el: HTMLElement }> = []
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
afterEach(() => { for (const { root, el } of mounted.splice(0)) { act(() => root.unmount()); el.remove() } })

async function setup(deps: { userId: string | null } = { userId: USER }) {
  const sign = (kind: 'reply' | 'like') => vi.fn(async (content: Record<string, unknown>, extra?: { display?: Record<string, string> }) => {
    const b = buildNativeActionContent(kind, content, USER, extra?.display ?? {})
    if (!b.ok) throw new Error('bad')
    return { approval: { action: `${kind}_native`, provider: b.content.provider, integrationId: b.content.integrationId, organizationId: b.content.organizationId, postId: b.content.postId, targetId: b.content.targetId, contentHash: b.contentHash, approvedBy: USER, approvedAt: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T00:05:00.000Z', signature: 'sig' }, summary: b.summary }
  })
  const client = {
    approveNativePublish: vi.fn(async () => { throw new Error('a reply or a like must never be signed as a publish') }),
    approveNativeReply: sign('reply'),
    approveNativeLike: sign('like'),
  }
  const start = vi.fn((_o: unknown) => () => {})
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el); mounted.push({ root, el })
  await act(async () => {
    root.render(<PostmillBulkBridgeHost config={{} as never} loadCatalog={async () => ({ masters: [], resolve: async () => null })} startBridge={start as never} nativePublishDeps={async () => ({ client: client as never, userId: deps.userId })} />)
  })
  await flush()
  const opts = start.mock.calls[0][0] as { requestNativePublish: (req: unknown, ctx: { appId: string; origin: string; signal: AbortSignal }) => Promise<any> }
  return { el, client, opts }
}
const ctx = (signal = new AbortController().signal) => ({ appId: 'smartvid', origin: 'https://social.example', signal })
const button = (el: HTMLElement, text: RegExp) => Array.from(el.querySelectorAll('button')).find((b) => text.test(b.textContent || '')) as HTMLButtonElement | undefined
const ask = async (opts: any, req: unknown, signal?: AbortSignal) => {
  const out: { v?: any } = {}
  await act(async () => { void opts.requestNativePublish(req, ctx(signal)).then((a: unknown) => { out.v = a }) })
  await flush()
  return out
}

describe('PostmillBulkBridgeHost comment actions (approved reply and like)', () => {
  it('reply: the dialog shows the exact text and comment, the button returns the packed signed approval, which the bridge accepts', async () => {
    const { el, client, opts } = await setup()
    const out = await ask(opts, REPLY)
    const text = el.querySelector('[role="dialog"]')?.textContent || ''
    expect(text).toMatch(/Send reply on Mastodon\?/)
    expect(text).toMatch(/Thanks for the kind words!/)
    expect(text).toMatch(/110123456789012345/)
    expect(text).toMatch(/@alice@social\.example/)
    expect(out.v).toBeUndefined()
    expect(client.approveNativeReply).not.toHaveBeenCalled()
    await act(async () => { button(el, /^Send reply on Mastodon$/)!.click() })
    await flush()
    expect(client.approveNativeReply).toHaveBeenCalledTimes(1)
    expect(client.approveNativeLike).not.toHaveBeenCalled()
    expect(client.approveNativePublish).not.toHaveBeenCalled()
    expect(out.v.outcome).toBe('approved')
    expect(validatePayload('publish.approval', out.v)).toBeNull()
    expect(unpackNativeActionApproval(out.v.approval)).toMatchObject({ action: 'reply_native', targetId: '110123456789012345', contentHash: REPLY.contentHash, approvedBy: USER })
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('like: the dialog says Like and signs a like, never a reply or a publish', async () => {
    const { el, client, opts } = await setup()
    const out = await ask(opts, LIKE)
    expect(el.querySelector('[role="dialog"]')?.textContent || '').toMatch(/Like on Mastodon\?/)
    await act(async () => { button(el, /^Like on Mastodon$/)!.click() })
    await flush()
    expect(client.approveNativeLike).toHaveBeenCalledTimes(1)
    expect(client.approveNativeReply).not.toHaveBeenCalled()
    expect(unpackNativeActionApproval(out.v.approval)).toMatchObject({ action: 'like_native', targetId: '110123456789012345' })
  })

  it('removing a like is labelled as such', async () => {
    const { el, opts } = await setup()
    await ask(opts, mk('like', { like: false }))
    expect(el.querySelector('[role="dialog"]')?.textContent || '').toMatch(/Remove like on Mastodon\?/)
  })

  it('cancel answers declined and nothing is signed', async () => {
    const { el, client, opts } = await setup()
    const out = await ask(opts, REPLY)
    await act(async () => { button(el, /^Cancel$/)!.click() })
    await flush()
    expect(out.v).toEqual({ outcome: 'declined' })
    expect(client.approveNativeReply).not.toHaveBeenCalled()
  })

  it('a hash that differs from what the host rebuilds offers no approval button', async () => {
    const { el, client, opts } = await setup()
    await ask(opts, { ...REPLY, contentHash: 'b'.repeat(64) })
    expect(el.querySelector('[role="dialog"]')?.textContent || '').toMatch(/changed/)
    expect(button(el, /^Send reply on Mastodon$/)).toBeUndefined()
    expect(client.approveNativeReply).not.toHaveBeenCalled()
  })

  it('signed out: nothing can be approved', async () => {
    const { el, client, opts } = await setup({ userId: null })
    await ask(opts, REPLY)
    expect(el.querySelector('[role="dialog"]')?.textContent || '').toMatch(/signed in/)
    expect(button(el, /^Send reply on Mastodon$/)).toBeUndefined()
    expect(client.approveNativeReply).not.toHaveBeenCalled()
  })

  it('a provider that has no such action (Telegram like) cannot be approved: the host builder refuses it', async () => {
    const { el, client, opts } = await setup()
    const b = buildNativeActionContent('like', { ...base, provider: 'telegram', like: true }, USER, DISPLAY)
    expect(b.ok).toBe(false)
    const forged = { content: packNativeActionRequest({ ...(REPLY.built.content as object), kind: 'like', provider: 'telegram', like: true, text: undefined })!, contentHash: LIKE.contentHash }
    await ask(opts, forged)
    expect(button(el, /^Like on Telegram$/)).toBeUndefined()
    expect(client.approveNativeLike).not.toHaveBeenCalled()
  })

  it('the runner timeout (abort) closes the dialog and answers failed/timeout', async () => {
    const { el, opts } = await setup()
    const ac = new AbortController()
    const out = await ask(opts, REPLY, ac.signal)
    await act(async () => { ac.abort() })
    await flush()
    expect(out.v).toMatchObject({ outcome: 'failed', code: 'timeout' })
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('an ordinary post request still opens the post dialog (no regression)', async () => {
    const { el, opts } = await setup()
    await ask(opts, { content: { v: 1, tenantId: USER, organizationId: 'org_1', provider: 'bluesky', integrationId: 'int_1', postId: 'post_9', content: 'Hello', media: [], settings: '{"__type":"bluesky"}' }, contentHash: 'c'.repeat(64) })
    expect(el.querySelector('[role="dialog"]')?.textContent || '').not.toMatch(/reply on|Like on/)
  })
})
