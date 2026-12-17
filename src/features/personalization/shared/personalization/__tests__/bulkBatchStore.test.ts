import { describe, it, expect } from 'vitest'
import { createBulkRenderQueue, type BulkRenderFn } from '../bulkRenderQueue'
import { buildFactoryProjects, inferFieldMap } from '../bulkVideoFactory'
import {
  createBatchPersistence, createBatchRecord, createDefaultBatchStore, createIndexedDbBatchStore, createMemoryBatchStore, countBatch,
  itemsToRender, loadAndRecoverBatch, outputIsUsable, mergeProjects, outputKey, queueSnapshotOf, recoverBatch, sha256Hex, type BatchRecord,
} from '../bulkBatchStore'
import type { PreviewInputProps } from '../preview/types'

const master = { brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }, settings: { layers: [], brandColors: {} }, videoUrl: 'https://cdn.example.com/m.mp4', isImageSource: false, audioUrl: null, posterUrl: null } as unknown as PreviewInputProps
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ business_name: `Biz ${i}`, headline: `Headline ${i}`, primary_color: '#112233' }))
const map = inferFieldMap(['business_name', 'headline', 'primary_color'])
const make = (n: number, batchId = 'b1') => {
  const r = rows(n)
  const built = buildFactoryProjects('m1', master, r, map)
  return { built, ...createBatchRecord({ batchId, masterId: 'm1', aspect: '16:9', durationSec: 5, fieldMap: map, rows: r, projects: built.projects, now: 1000 }) }
}
const okBlob = (id: string) => ({ ok: true as const, blob: new Blob([`mp4:${id}`], { type: 'video/mp4' }), mimeType: 'video/mp4', extension: 'mp4', warning: null })

/** A render function that renders by label so tests can fail or hang a chosen row. */
function fakeRender(opts: { failLabels?: Set<string>, hangLabel?: string } = {}): { render: BulkRenderFn, calls: string[] } {
  const calls: string[] = []
  const render: BulkRenderFn = async ({ inputProps, signal }) => {
    const label = inputProps.brand.businessName
    calls.push(label)
    // Like the real renderer, a cancelled render RESOLVES with reason 'cancelled' (it never rejects).
    if (opts.hangLabel === label) return new Promise((resolve) => signal.addEventListener('abort', () => resolve({ ok: false, reason: 'cancelled', error: 'cancelled' } as never)))
    if (opts.failLabels?.has(label)) return { ok: false, reason: 'error', error: `Injected failure for ${label}` } as never
    return okBlob(label)
  }
  return { render, calls }
}

function wire(store: ReturnType<typeof createMemoryBatchStore>, batch: BatchRecord, built: ReturnType<typeof make>['built'], render: BulkRenderFn, ownerId = 'tab-1') {
  const holder: { queue?: ReturnType<typeof createBulkRenderQueue> } = {}
  const persistence = createBatchPersistence({ store, batch, ownerId, getBlob: (id) => holder.queue!.getBlob(id), heartbeatMs: 0 })
  const queue = createBulkRenderQueue({ render, sleep: async () => {}, onChange: (items) => persistence.onChange(items) })
  holder.queue = queue
  const byId = new Map(built.projects.map((p) => [p.id, p]))
  queue.add(itemsToRender(batch).map((i) => ({ id: i.id, label: i.label, inputProps: byId.get(i.id)!.inputProps })))
  queue.restoreStatuses(queueSnapshotOf(batch))
  return { queue, persistence }
}

describe('batch record and duplicate prevention', () => {
  it('creates one item per ready project and reports editable projects separately from videos', () => {
    const { batch, added } = make(5)
    expect(added).toBe(5)
    expect(batch.projects).toHaveLength(5)
    expect(batch.items.every((i) => i.status === 'queued' && i.output === null && i.attempts === 0)).toBe(true)
    expect(countBatch(batch)).toMatchObject({ items: 5, done: 0, withSavedOutput: 0 })
  })
  it('never adds the same project fingerprint twice (re-import, double click, refresh)', () => {
    const { batch, built } = make(4)
    const again = mergeProjects(batch, built.projects, 2000)
    expect(again.added).toBe(0)
    expect(again.skippedDuplicates).toBe(4)
    expect(again.batch.items).toHaveLength(4)
    const more = buildFactoryProjects('m1', master, [...rows(4), { business_name: 'Brand new', headline: 'x', primary_color: '#112233' }], map)
    const merged = mergeProjects(batch, more.projects, 3000)
    expect(merged.added).toBe(1)
    expect(merged.batch.items).toHaveLength(5)
  })
  it('records invalid and in-file duplicate rows as projects without render items', () => {
    const r = [...rows(2), rows(2)[0], { business_name: '', headline: 'x', primary_color: '#112233' }]
    const built = buildFactoryProjects('m1', master, r, map)
    const { batch, skippedNotReady } = createBatchRecord({ batchId: 'b', masterId: 'm1', aspect: '16:9', fieldMap: map, rows: r, projects: built.projects })
    expect(batch.items).toHaveLength(2)
    expect(batch.projects).toHaveLength(4)
    expect(skippedNotReady).toBe(2)
  })
})

describe('recovery', () => {
  it('requeues a rendering item with a dead lease and counts the interruption', () => {
    const { batch } = make(3)
    const b: BatchRecord = { ...batch, items: batch.items.map((i, k) => k === 1 ? { ...i, status: 'rendering', attempts: 1, leaseOwner: 'old-tab', heartbeatAt: 1500 } : i) }
    const { batch: rec, report } = recoverBatch(b, () => true, { ownerId: 'new-tab', now: 1600, staleAfterMs: 0 })
    expect(rec.items[1]).toMatchObject({ status: 'queued', leaseOwner: null, interruptions: 1, attempts: 1 })
    expect(report.requeuedFromRendering).toEqual([b.items[1].id])
  })
  it('does not steal a live job from another tab, but takes it once the heartbeat is stale', () => {
    const { batch } = make(2)
    const b: BatchRecord = { ...batch, items: batch.items.map((i, k) => k === 0 ? { ...i, status: 'rendering', leaseOwner: 'other', heartbeatAt: 10_000 } : i) }
    expect(recoverBatch(b, () => true, { ownerId: 'me', now: 20_000, staleAfterMs: 60_000 }).report.liveElsewhere).toHaveLength(1)
    const stale = recoverBatch(b, () => true, { ownerId: 'me', now: 200_000, staleAfterMs: 60_000 })
    expect(stale.report.requeuedFromRendering).toHaveLength(1)
    expect(stale.batch.items[0].status).toBe('queued')
  })
  it('keeps completed outputs but requeues a done item whose file is gone', () => {
    const { batch } = make(2)
    const ref = (i: number) => ({ key: `k${i}`, mimeType: 'video/mp4', extension: 'mp4', bytes: 3, sha256: 'x', durationSec: 5, width: 1, height: 1 })
    const b: BatchRecord = { ...batch, items: batch.items.map((i, k) => ({ ...i, status: 'done' as const, output: ref(k) })) }
    const { batch: rec, report } = recoverBatch(b, (i) => i.output!.key === 'k0')
    expect(rec.items[0].status).toBe('done')
    expect(rec.items[1]).toMatchObject({ status: 'queued', output: null })
    expect(report).toMatchObject({ preserved: 1, requeuedMissingOutput: [b.items[1].id] })
  })
})

describe('persistence on top of the real queue', () => {
  it('stores each finished MP4 with sha256 and size, and marks done only after the blob is saved', async () => {
    const store = createMemoryBatchStore()
    const { batch, built } = make(4)
    const { render } = fakeRender()
    const { queue, persistence } = wire(store, batch, built, render)
    await queue.start()
    await persistence.flush()
    const saved = (await store.loadBatch('b1'))!
    expect(countBatch(saved)).toMatchObject({ done: 4, withSavedOutput: 4 })
    for (const it of saved.items) {
      const blob = await store.getOutput(it.output!.key)
      expect(it.output!.sha256).toBe(await sha256Hex(blob!))
      expect(it.output!.bytes).toBe(blob!.size)
      expect(it.renderMs).not.toBeNull()
    }
  })

  it('page reload mid-batch: completed outputs survive and only the rest renders', async () => {
    const store = createMemoryBatchStore()
    const { batch, built } = make(6)
    const first = fakeRender({ hangLabel: 'Biz 3' })
    const { queue, persistence } = wire(store, batch, built, first.render)
    const run = queue.start()
    for (let i = 0; i < 200 && queue.items().find((x) => x.label === 'Biz 3')?.status !== 'rendering'; i++) await new Promise((r) => setTimeout(r, 2))
    await persistence.flush()
    // "Refresh": the old page is gone. Biz 3 was mid-render.
    const mid = (await store.loadBatch('b1'))!
    expect(mid.items.filter((i) => i.status === 'done').map((i) => i.label)).toEqual(['Biz 0', 'Biz 1', 'Biz 2'])
    expect(mid.items[3].status).toBe('rendering')
    const recovered = (await loadAndRecoverBatch(store, 'b1', { ownerId: 'tab-2', staleAfterMs: 0 }))!
    expect(recovered.report).toMatchObject({ preserved: 3, requeuedFromRendering: [mid.items[3].id] })
    const second = fakeRender()
    const w2 = wire(store, recovered.batch, built, second.render, 'tab-2')
    await w2.queue.start()
    await w2.persistence.flush()
    expect(second.calls).toEqual(['Biz 3', 'Biz 4', 'Biz 5'])
    const final = (await store.loadBatch('b1'))!
    expect(countBatch(final)).toMatchObject({ done: 6, withSavedOutput: 6, queued: 0 })
    expect(final.items[3].interruptions).toBe(1)
    queue.cancel(); await run.catch(() => {})
  })

  it('cancel mid-batch persists cancelled items and a resume renders only those', async () => {
    const store = createMemoryBatchStore()
    const { batch, built } = make(5)
    const first = fakeRender({ hangLabel: 'Biz 2' })
    const { queue, persistence } = wire(store, batch, built, first.render)
    const run = queue.start()
    for (let i = 0; i < 200 && queue.items()[2].status !== 'rendering'; i++) await new Promise((r) => setTimeout(r, 2))
    queue.cancel()
    await run
    await persistence.flush()
    const saved = (await store.loadBatch('b1'))!
    expect(saved.items.map((i) => i.status)).toEqual(['done', 'done', 'cancelled', 'cancelled', 'cancelled'])
    const rec = (await loadAndRecoverBatch(store, 'b1', { ownerId: 'tab-1', staleAfterMs: 0 }))!
    const second = fakeRender()
    const w2 = wire(store, rec.batch, built, second.render)
    w2.queue.retry()
    await w2.queue.start()
    await w2.persistence.flush()
    expect(second.calls).toEqual(['Biz 2', 'Biz 3', 'Biz 4'])
    expect(countBatch((await store.loadBatch('b1'))!).withSavedOutput).toBe(5)
  })

  it('selective retry of an injected failing row re-renders only that row and keeps its attempts', async () => {
    const store = createMemoryBatchStore()
    const { batch, built } = make(4)
    const { render, calls } = fakeRender({ failLabels: new Set(['Biz 1']) })
    const { queue, persistence } = wire(store, batch, built, render)
    await queue.start(); await persistence.flush()
    const saved = (await store.loadBatch('b1'))!
    expect(saved.items.map((i) => i.status)).toEqual(['done', 'failed', 'done', 'done'])
    expect(saved.items[1]).toMatchObject({ error: 'Injected failure for Biz 1', output: null, attempts: 1 })
    // Reload, then retry only the failure with the fault removed.
    const rec = (await loadAndRecoverBatch(store, 'b1', { staleAfterMs: 0 }))!
    const fixed = fakeRender()
    const w2 = wire(store, rec.batch, built, fixed.render)
    expect(w2.queue.items().map((i) => i.status)).toEqual(['failed'])
    w2.queue.retry()
    await w2.queue.start(); await w2.persistence.flush()
    expect(fixed.calls).toEqual(['Biz 1'])
    const final = (await store.loadBatch('b1'))!
    expect(final.items[1]).toMatchObject({ status: 'done', attempts: 2, error: null })
    expect(calls).toHaveLength(4)
  })

  it('a storage failure marks the item failed instead of claiming a video', async () => {
    const store = createMemoryBatchStore()
    store.putOutput = async () => { throw new Error('quota exceeded') }
    const { batch, built } = make(1)
    const { queue, persistence } = wire(store, batch, built, fakeRender().render)
    await queue.start(); await persistence.flush()
    const saved = (await store.loadBatch('b1'))!
    expect(saved.items[0]).toMatchObject({ status: 'failed', output: null })
    expect(saved.items[0].error).toMatch(/quota exceeded/)
    expect(persistence.errors()).toHaveLength(1)
  })

  it('deleteBatch removes its outputs', async () => {
    const store = createMemoryBatchStore()
    await store.putOutput(outputKey('b1', 'x'), new Blob(['1'])); await store.putOutput(outputKey('b2', 'x'), new Blob(['2']))
    await store.saveBatch(make(1).batch)
    await store.deleteBatch('b1')
    expect(await store.hasOutput(outputKey('b1', 'x'))).toBe(false)
    expect(await store.hasOutput(outputKey('b2', 'x'))).toBe(true)
    expect(await store.loadBatch('b1')).toBeNull()
  })
})

describe('output checks on load', () => {
  it('requeues a done item whose saved blob is unreadable or the wrong size, even though the key still exists', async () => {
    const store = createMemoryBatchStore()
    const { batch, built } = make(3)
    const { render } = fakeRender()
    const { queue, persistence } = wire(store, batch, built, render)
    await queue.start(); await persistence.flush()
    const saved = (await store.loadBatch('b1'))!
    // Simulate a browser that lost the blob's backing data for row 0, and a truncated file for row 1.
    store.getOutput = async (k) => { if (k === saved.items[0].output!.key) throw new DOMException('A requested file or directory could not be found', 'NotFoundError'); if (k === saved.items[1].output!.key) return new Blob(['x']); return createMemoryBatchStore().getOutput(k).then(() => null) }
    expect(await store.hasOutput(saved.items[0].output!.key)).toBe(true)
    const lenient = await outputIsUsable(store, saved.items[0], 'exists')
    expect(lenient).toBe(true)
    const rec = (await loadAndRecoverBatch(store, 'b1', { staleAfterMs: 0 }))!
    expect(rec.report.requeuedMissingOutput.sort()).toEqual([saved.items[0].id, saved.items[1].id, saved.items[2].id].sort())
  })
})

describe('store selection', () => {
  it('IndexedDB store refuses to open without IndexedDB (real IndexedDB is exercised in the browser harness)', () => {
    if (typeof indexedDB === 'undefined') expect(() => createIndexedDbBatchStore()).toThrow(/not available/)
    expect(createDefaultBatchStore()).toBeTruthy()
  })
})
