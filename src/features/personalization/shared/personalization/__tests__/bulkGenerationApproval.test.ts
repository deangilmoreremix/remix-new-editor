import { describe, expect, it, vi } from 'vitest'
import { checkApprovalDraft, createApprovalStore, MAX_APPROVABLE_JOBS, recordServerAnswer } from '../bulkGenerationApproval'
import type { ApprovedGeneration, ModelCatalogLike } from '../bulkGeneration'

const catalog: ModelCatalogLike = { find: (id, kind) => (kind === 'image' && id === 'img' ? { id, inputs: { prompt: {} } } : null) }
const req = (over: Partial<ApprovedGeneration> = {}): ApprovedGeneration => ({ kind: 'image', model: 'img', prompt: 'A storefront', target: 'productUrl', unitCostUsd: 0.1, ...over })

describe('approval store', () => {
  it('holds one approval, notifies subscribers, and a withdrawn approval is gone', () => {
    const store = createApprovalStore()
    const seen = vi.fn()
    const off = store.subscribe(seen)
    expect(store.get()).toBeNull()
    store.set({ request: req(), spend: { maxJobs: 2, maxSpendUsd: 1 }, approvedAt: 1 })
    expect(store.get()?.spend).toEqual({ maxJobs: 2, maxSpendUsd: 1 })
    store.set(null)
    expect(store.get()).toBeNull()
    expect(seen).toHaveBeenCalledTimes(2)
    off(); store.set(null)
    expect(seen).toHaveBeenCalledTimes(2)
  })
})

describe('recordServerAnswer (0148): what the server answered, kept next to what was asked', () => {
  const asked = { maxJobs: 40, maxSpendUsd: 50 }
  it('keeps the request, records the clamped grant, and notifies once per change', () => {
    const store = createApprovalStore()
    const fn = vi.fn(); store.subscribe(fn)
    recordServerAnswer(store, { spend: { maxJobs: 6, maxSpendUsd: 2 } })
    expect(store.get()).toBeNull()
    expect(fn).not.toHaveBeenCalled()
    store.set({ request: req(), spend: asked, approvedAt: 1 }); fn.mockClear()
    recordServerAnswer(store, { spend: { maxJobs: 6, maxSpendUsd: 2 } })
    expect(store.get()).toMatchObject({ spend: asked, granted: { maxJobs: 6, maxSpendUsd: 2 } })
    expect(store.get()!.refused).toBeUndefined()
    recordServerAnswer(store, { spend: { maxJobs: 6, maxSpendUsd: 2 } })
    expect(fn).toHaveBeenCalledTimes(1)
  })
  it('records a refusal and clears the grant, and the next answer replaces it', () => {
    const store = createApprovalStore()
    store.set({ request: req(), spend: asked, approvedAt: 1 })
    recordServerAnswer(store, { spend: { maxJobs: 6, maxSpendUsd: 2 } })
    recordServerAnswer(store, { spendRefused: 'daily_cap' })
    expect(store.get()!.granted).toBeUndefined()
    expect(store.get()!.refused).toBe('daily_cap')
    recordServerAnswer(store, { spend: { maxJobs: 6, maxSpendUsd: 2 } })
    expect(store.get()!.refused).toBeUndefined()
    expect(store.get()!.granted).toEqual({ maxJobs: 6, maxSpendUsd: 2 })
  })
  it('a fresh approval starts without any server answer', () => {
    const store = createApprovalStore()
    store.set({ request: req(), spend: asked, approvedAt: 1 })
    recordServerAnswer(store, { spend: { maxJobs: 6, maxSpendUsd: 2 } })
    store.set({ request: req(), spend: { maxJobs: 3, maxSpendUsd: 1 }, approvedAt: 2 })
    expect(store.get()!.granted).toBeUndefined()
  })
})

describe('checkApprovalDraft', () => {
  const ok = { maxJobs: 10, maxSpendUsd: 5 }
  it('a prompt without a row field is a valid Hybrid request: 1 job, estimated from the stated price', () => {
    const c = checkApprovalDraft({ request: req(), ...ok }, catalog)
    expect(c.errors).toEqual([])
    expect(c.hybrid).toMatchObject({ jobs: 1, estimatedCostUsd: 0.1, blockers: [] })
  })
  it('a prompt with {businessName} is a valid Full request: one job per row', () => {
    const c = checkApprovalDraft({ request: req({ prompt: 'Photo for {businessName}' }), ...ok }, catalog, 10)
    expect(c.errors).toEqual([])
    expect(c.full).toMatchObject({ jobs: 10, blockers: [] })
    expect(c.full.estimatedCostUsd).toBeCloseTo(1, 9)
  })
  it('refuses an unknown model, an unknown price, bad limits and an oversized prompt', () => {
    expect(checkApprovalDraft({ request: req({ model: 'nope' }), ...ok }, catalog).errors.join(' ')).toMatch(/nope/)
    expect(checkApprovalDraft({ request: req({ unitCostUsd: null }), ...ok }, catalog).errors.join(' ')).toMatch(/price/i)
    expect(checkApprovalDraft({ request: req(), maxJobs: 0, maxSpendUsd: 5 }, catalog).errors.join(' ')).toMatch(/Max jobs/)
    expect(checkApprovalDraft({ request: req(), maxJobs: MAX_APPROVABLE_JOBS + 1, maxSpendUsd: 5 }, catalog).errors.join(' ')).toMatch(/Max jobs/)
    expect(checkApprovalDraft({ request: req(), maxJobs: 1, maxSpendUsd: 0 }, catalog).errors.join(' ')).toMatch(/Max spend/)
    expect(checkApprovalDraft({ request: req({ prompt: 'x'.repeat(2001) }), ...ok }, catalog).errors.join(' ')).toMatch(/longer than/)
  })
  it('the estimate shows when the limits would not cover the sample', () => {
    const c = checkApprovalDraft({ request: req({ prompt: 'Photo for {businessName}' }), maxJobs: 3, maxSpendUsd: 5 }, catalog, 10)
    expect(c.full.blockers.join(' ')).toMatch(/exceed the approved maximum of 3/)
  })
})
