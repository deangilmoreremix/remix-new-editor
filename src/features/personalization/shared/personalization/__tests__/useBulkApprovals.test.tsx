// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useBulkApprovals } from '../useBulkApprovals'
import type { ApprovalsApi } from '../bulkApprovalsSync'

afterEach(() => { cleanup(); Reflect.deleteProperty(navigator, 'locks') })

const setup = () => {
  const list = vi.fn(async () => ({ status: 'ok' as const, approvals: [] }))
  const api: ApprovalsApi = { list, put: vi.fn(async () => ({ status: 'ok' as const, results: [] })) }
  const view = renderHook(() => useBulkApprovals({ campaignId: 'c1', sourceVideo: null as never, plansRef: { current: {} }, api }))
  return { list, view }
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const showTab = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

describe('useBulkApprovals refresh', () => {
  it('reads the server when the tab is shown again, so another device’s approval is there on arrival', async () => {
    const { list } = setup()
    await settle()
    const first = list.mock.calls.length
    expect(first).toBeGreaterThanOrEqual(1)
    showTab('visible'); await settle()
    expect(list.mock.calls.length).toBeGreaterThan(first)
  })
  it('does not read the server when the tab is hidden', async () => {
    const { list } = setup()
    await settle()
    const first = list.mock.calls.length
    showTab('hidden'); await settle()
    expect(list.mock.calls.length).toBe(first)
  })
  it('takes the browser lock around each sync, so two tabs do not push together', async () => {
    const request = vi.fn(async (_n: string, cb: () => Promise<unknown>) => cb())
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true })
    setup()
    await settle()
    expect(request).toHaveBeenCalledWith('pz-bulk-approvals-sync', expect.any(Function))
  })
})
