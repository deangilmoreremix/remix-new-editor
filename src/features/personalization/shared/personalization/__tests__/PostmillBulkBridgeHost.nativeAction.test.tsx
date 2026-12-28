// @vitest-environment jsdom
// PORT-FIX-02 phase 2c host wiring: the bridge's `requestNativeAction` hook opens the existing approval dialog (kind native-action) and returns what
// the person decided. The approvals client is a FAKE that answers like host-core (no network, no Clerk, nothing is deleted here).
import React, { act } from 'react'
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { PostmillBulkBridgeHost } from '../PostmillBulkBridgeHost'
import { buildNativeActionContent } from '../../../../../../services/postmill/muapi/src/publish/nativeActionContent'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })

const USER = 'user_alice'
const DISPLAY = { accountName: 'Alice', accountHandle: '@alice@social.example' }
const built = buildNativeActionContent('delete', { provider: 'mastodon', organizationId: 'org_1', integrationId: 'int_1', postId: 'post_1', targetId: '110123456789012345', settings: { releaseURL: 'https://social.example/@alice/110123456789012345' } }, USER, DISPLAY)
if (!built.ok) throw new Error('fixture')
const REQ = { action: 'delete' as const, content: built.content as unknown as Record<string, unknown>, contentHash: built.contentHash, display: DISPLAY }

const mounted: Array<{ root: ReturnType<typeof createRoot>; el: HTMLElement }> = []
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
afterEach(() => { for (const { root, el } of mounted.splice(0)) { act(() => root.unmount()); el.remove() } })

async function setup(deps: { userId: string | null } = { userId: USER }) {
  const client = {
    approveNativePublish: vi.fn(async () => { throw new Error('a delete must never be signed as a publish') }),
    approveNativeDelete: vi.fn(async (content: Record<string, unknown>, extra?: { display?: Record<string, string> }) => {
      const b = buildNativeActionContent('delete', content, USER, extra?.display ?? {})
      if (!b.ok) throw new Error('bad')
      return { approval: { action: 'delete_native', postId: b.content.postId, targetId: b.content.targetId, contentHash: b.contentHash, approvedBy: USER, signature: 'sig' }, summary: b.summary }
    }),
  }
  const start = vi.fn((_o: unknown) => () => {})
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el); mounted.push({ root, el })
  await act(async () => {
    root.render(<PostmillBulkBridgeHost config={{} as never} loadCatalog={async () => ({ masters: [], resolve: async () => null })} startBridge={start as never} nativePublishDeps={async () => ({ client: client as never, userId: deps.userId })} />)
  })
  await flush()
  const opts = start.mock.calls[0][0] as { requestNativeAction: (req: typeof REQ, ctx: { appId: string; origin: string; signal: AbortSignal }) => Promise<unknown> }
  return { el, client, opts }
}
const ctx = (signal = new AbortController().signal) => ({ appId: 'smartvid', origin: 'https://social.example', signal })
const button = (el: HTMLElement, text: RegExp) => Array.from(el.querySelectorAll('button')).find((b) => text.test(b.textContent || '')) as HTMLButtonElement | undefined

describe('PostmillBulkBridgeHost native action (approved remote delete)', () => {
  it('passes requestNativeAction to the bridge and shows nothing until asked', async () => {
    const { el, opts } = await setup()
    expect(typeof opts.requestNativeAction).toBe('function')
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('approve: the dialog names the account and the remote post, and the button returns the host-signed delete approval', async () => {
    const { el, client, opts } = await setup()
    let answer: unknown
    await act(async () => { void opts.requestNativeAction(REQ, ctx()).then((a) => { answer = a }) })
    await flush()
    const text = el.querySelector('[role="dialog"]')?.textContent || ''
    expect(text).toMatch(/Delete from Mastodon/)
    expect(text).toMatch(/110123456789012345/)
    expect(text).toMatch(/@alice@social\.example/)
    expect(answer).toBeUndefined()
    expect(client.approveNativeDelete).not.toHaveBeenCalled()
    await act(async () => { button(el, /^Delete from Mastodon$/)!.click() })
    await flush()
    expect(client.approveNativeDelete).toHaveBeenCalledTimes(1)
    expect(client.approveNativePublish).not.toHaveBeenCalled()
    expect(answer).toMatchObject({ outcome: 'approved', approval: { action: 'delete_native', postId: 'post_1', targetId: '110123456789012345', contentHash: REQ.contentHash, approvedBy: USER } })
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('cancel answers declined and nothing is signed', async () => {
    const { el, client, opts } = await setup()
    let answer: unknown
    await act(async () => { void opts.requestNativeAction(REQ, ctx()).then((a) => { answer = a }) })
    await flush()
    await act(async () => { button(el, /^Cancel$/)!.click() })
    await flush()
    expect(answer).toEqual({ outcome: 'declined' })
    expect(client.approveNativeDelete).not.toHaveBeenCalled()
  })

  it('the runner timeout (abort) closes the dialog and answers failed/timeout', async () => {
    const { el, opts } = await setup()
    const ac = new AbortController()
    let answer: unknown
    await act(async () => { void opts.requestNativeAction(REQ, ctx(ac.signal)).then((a) => { answer = a }) })
    await flush()
    await act(async () => { ac.abort() })
    await flush()
    expect(answer).toMatchObject({ outcome: 'failed', code: 'timeout' })
    expect(el.querySelector('[role="dialog"]')).toBeNull()
  })

  it('a signed-out person gets no delete button, and content that does not match its hash gets none either', async () => {
    const out = await setup({ userId: null })
    await act(async () => { void out.opts.requestNativeAction(REQ, ctx()) })
    await flush()
    expect(button(out.el, /^Delete from/)).toBeUndefined()
    expect(out.client.approveNativeDelete).not.toHaveBeenCalled()
    const bad = await setup()
    await act(async () => { void bad.opts.requestNativeAction({ ...REQ, contentHash: 'f'.repeat(64) }, ctx()) })
    await flush()
    expect(button(bad.el, /^Delete from/)).toBeUndefined()
    expect(bad.client.approveNativeDelete).not.toHaveBeenCalled()
  })
})
