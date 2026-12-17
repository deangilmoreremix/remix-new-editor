// @vitest-environment jsdom
// PUB-02 host wiring: the bridge's `requestNativePublish` hook opens the existing approval dialog and returns what the person decided.
// The approvals client is a FAKE that answers like host-core (no network, no Clerk, no Bluesky, nothing is published here).
import React, { act } from 'react'
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { PostmillBulkBridgeHost } from '../PostmillBulkBridgeHost'
import { buildNativePublishContent } from '../../../../../../services/postmill/muapi/src/publish/nativeContent'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })

const USER = 'user_alice'
const DISPLAY = { accountName: 'Alice', accountHandle: 'alice.bsky.social' }
const built = buildNativePublishContent({ provider: 'bluesky', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', content: '<p>Hi from the calendar</p>', media: [], settings: '{"__type":"bluesky"}' }, USER, DISPLAY)
if (!built.ok) throw new Error('fixture')
const REQ = { content: built.content as unknown as Record<string, unknown>, contentHash: built.contentHash, display: DISPLAY }

const mounted: Array<{ root: ReturnType<typeof createRoot>; el: HTMLElement }> = []
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
afterEach(() => { for (const { root, el } of mounted.splice(0)) { act(() => root.unmount()); el.remove() } })

async function setup(deps: { userId: string | null } = { userId: USER }) {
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
    root.render(<PostmillBulkBridgeHost config={{} as never} loadCatalog={async () => ({ masters: [], resolve: async () => null })} startBridge={start as never} nativePublishDeps={async () => ({ client, userId: deps.userId })} />)
  })
  await flush()
  const opts = start.mock.calls[0][0] as { requestNativePublish: (req: typeof REQ, ctx: { appId: string; origin: string; signal: AbortSignal }) => Promise<unknown> }
  return { el, client, opts }
}
const button = (el: HTMLElement, text: RegExp) => Array.from(el.querySelectorAll('button')).find((b) => text.test(b.textContent || '')) as HTMLButtonElement | undefined

describe('PostmillBulkBridgeHost native publish (PUB-02)', () => {
  it('passes requestNativePublish to the bridge and shows the approval dialog only when asked', async () => {
    const { el, opts } = await setup()
    expect(typeof opts.requestNativePublish).toBe('function')
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('approve: the dialog shows the server content, and pressing the button returns the host-signed approval', async () => {
    const { el, client, opts } = await setup()
    let answer: unknown
    await act(async () => { void opts.requestNativePublish(REQ, { appId: 'smartvid', origin: 'https://social.example', signal: new AbortController().signal }).then((a) => { answer = a }) })
    await flush()
    expect(el.querySelector('[role="dialog"]')?.textContent).toMatch(/Hi from the calendar/)
    expect(answer).toBeUndefined()
    expect(client.approveNativePublish).not.toHaveBeenCalled()
    await act(async () => { button(el, /^Publish now to Bluesky$/)!.click() })
    await flush()
    expect(answer).toMatchObject({ outcome: 'approved', approval: { postId: 'post_1', contentHash: REQ.contentHash, approvedBy: USER, action: 'publish_now_native' } })
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('cancel answers declined and nothing is signed', async () => {
    const { el, client, opts } = await setup()
    let answer: unknown
    await act(async () => { void opts.requestNativePublish(REQ, { appId: 'smartvid', origin: 'https://social.example', signal: new AbortController().signal }).then((a) => { answer = a }) })
    await flush()
    await act(async () => { button(el, /^Cancel$/)!.click() })
    await flush()
    expect(answer).toEqual({ outcome: 'declined' })
    expect(client.approveNativePublish).not.toHaveBeenCalled()
  })

  it('the runner timeout (abort) closes the dialog and answers failed/timeout', async () => {
    const { el, opts } = await setup()
    const ac = new AbortController()
    let answer: unknown
    await act(async () => { void opts.requestNativePublish(REQ, { appId: 'smartvid', origin: 'https://social.example', signal: ac.signal }).then((a) => { answer = a }) })
    await flush()
    await act(async () => { ac.abort() })
    await flush()
    expect(answer).toMatchObject({ outcome: 'failed', code: 'timeout' })
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('a signed-out person gets no approve button', async () => {
    const { el, client, opts } = await setup({ userId: null })
    await act(async () => { void opts.requestNativePublish(REQ, { appId: 'smartvid', origin: 'https://social.example', signal: new AbortController().signal }) })
    await flush()
    expect(button(el, /Publish now/)).toBeUndefined()
    expect(client.approveNativePublish).not.toHaveBeenCalled()
  })
})
