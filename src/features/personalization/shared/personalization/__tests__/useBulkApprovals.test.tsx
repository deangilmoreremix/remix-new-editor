// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useBulkApprovals } from '../useBulkApprovals'
import { APPROVAL_CONFLICTS_KEY, loadSync, markChanged, emptySync, saveSync, type ApprovalConflict, type ApprovalsApi } from '../bulkApprovalsSync'

afterEach(() => { cleanup(); Reflect.deleteProperty(navigator, 'locks'); localStorage.clear() })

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

describe('useBulkApprovals conflicts', () => {
  const conflict: ApprovalConflict = { host: 'bella.com', mine: { approvedSig: 'mine' }, theirs: { approvedSig: 'theirs' }, theirsRevision: 3, theirsUpdatedAt: '', theirsApproved: true, theirsDeleted: false }

  it('an open conflict is still there after a reload, and is kept in the browser copy', async () => {
    saveSync({ ...markChanged(emptySync(), 'bella.com', { approvedSig: 'mine' }), conflicts: { 'bella.com': conflict } })
    const { view } = setup()
    expect(view.result.current.conflicts.map((c) => c.host)).toEqual(['bella.com'])
    await settle()
    expect(loadSync().conflicts['bella.com']).toBeTruthy() // mounting did not wipe the stored copy
  })
  it('a refused approval is not pushed after a reload, even when the saved revision already matches the server', async () => {
    // The saved copy sits at the server's revision (3), so reading the server does not rebuild the conflict by itself.
    // Only the conflict kept in the browser stops this copy from being uploaded over the other device's approval.
    const base = markChanged(emptySync(), 'bella.com', { approvedSig: 'mine' })
    saveSync({ ...base, meta: { 'bella.com': { revision: 3, dirty: true } }, conflicts: { 'bella.com': conflict } })
    const put = vi.fn(async () => ({ status: 'ok' as const, results: [] }))
    const list = vi.fn(async () => ({ status: 'ok' as const, approvals: [{ host: 'bella.com', campaignId: 'c1', sourceVideo: null, review: { approvedSig: 'theirs' }, plan: null, approved: true, approvedAt: null, revision: 3, updatedAt: '' }] }))
    const api: ApprovalsApi = { list, put }
    const view = renderHook(() => useBulkApprovals({ campaignId: 'c1', sourceVideo: null as never, plansRef: { current: {} }, api }))
    await settle()
    expect(list).toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled() // never uploaded over the other device's approval
    expect(view.result.current.conflicts.map((c) => c.host)).toEqual(['bella.com']) // still waiting for "Keep this device's" or "Use the other device's"
    expect(loadSync().conflicts['bella.com']).toBeTruthy()
  })
  it('a conflict another tab opened shows here, and one it resolved goes away', async () => {
    const { view } = setup()
    await settle()
    expect(view.result.current.conflicts).toEqual([])
    saveSync({ ...markChanged(emptySync(), 'bella.com', { approvedSig: 'mine' }), conflicts: { 'bella.com': conflict } })
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: APPROVAL_CONFLICTS_KEY })) })
    expect(view.result.current.conflicts.map((c) => c.host)).toEqual(['bella.com'])
    saveSync({ ...emptySync() })
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: APPROVAL_CONFLICTS_KEY })) })
    expect(view.result.current.conflicts).toEqual([])
  })
})
