import { describe, it, expect, vi } from 'vitest'
import { createBulkRenderQueue, type BulkRenderFn, type BulkRenderItem } from '../bulkRenderQueue'
import type { PreviewInputProps } from '../preview/types'

const props = {} as PreviewInputProps
const items = (n: number): BulkRenderItem[] => Array.from({ length: n }, (_, i) => ({ id: `b${i}`, label: `Business ${i}`, inputProps: props }))
const okBlob = () => ({ ok: true as const, blob: new Blob(['x'], { type: 'video/mp4' }), mimeType: 'video/mp4', extension: 'mp4', warning: null })
const noSleep = async () => {}

describe('bulk render queue', () => {
  it('never runs two renders at once and renders everything in order', async () => {
    let live = 0, peak = 0
    const order: string[] = []
    const render: BulkRenderFn = async ({ onProgress }) => {
      live++; peak = Math.max(peak, live)
      await new Promise((r) => setTimeout(r, 1))
      onProgress(0.5)
      live--
      return okBlob()
    }
    const q = createBulkRenderQueue({ render: async (o) => { order.push('r'); return render(o) }, sleep: noSleep })
    q.add(items(25))
    const counts = await q.start()
    expect(peak).toBe(1)
    expect(order).toHaveLength(25)
    expect(counts).toMatchObject({ projects: 25, videosRendered: 25, queued: 0, failed: 0 })
  })

  it('waits out "busy" and succeeds, but fails the item after the retry budget', async () => {
    let calls = 0
    const render: BulkRenderFn = async () => (++calls <= 3 ? { ok: false, reason: 'busy', error: 'busy' } : okBlob())
    const sleep = vi.fn(noSleep)
    const q = createBulkRenderQueue({ render, sleep, maxBusyRetries: 5 })
    q.add(items(1))
    await q.start()
    expect(sleep).toHaveBeenCalledTimes(3)
    expect(q.items()[0].status).toBe('done')

    const stuck = createBulkRenderQueue({ render: async () => ({ ok: false, reason: 'busy', error: 'busy' }), sleep: noSleep, maxBusyRetries: 2 })
    stuck.add(items(1))
    await stuck.start()
    expect(stuck.items()[0]).toMatchObject({ status: 'failed', error: 'busy' })
  })

  it('separates projects from rendered videos and reports failures', async () => {
    const render: BulkRenderFn = async ({ inputProps }) => (inputProps === bad ? { ok: false, reason: 'render-failed', error: 'font missing' } : okBlob())
    const bad = { bad: true } as unknown as PreviewInputProps
    const q = createBulkRenderQueue({ render, sleep: noSleep })
    q.add([...items(3), { id: 'x', label: 'Bad', inputProps: bad }])
    const c = await q.start()
    expect(c).toMatchObject({ projects: 4, videosRendered: 3, failed: 1 })
    expect(q.getBlob('b0')).toBeInstanceOf(Blob)
    expect(q.getBlob('x')).toBeNull()
  })

  it('selective retry re-renders only failures and keeps finished videos', async () => {
    let failId = 'b1'
    const seen: string[] = []
    const q = createBulkRenderQueue({
      sleep: noSleep,
      render: async ({ inputProps }) => { const id = (inputProps as unknown as { id: string }).id; seen.push(id); return id === failId ? { ok: false, reason: 'render-failed', error: 'boom' } : okBlob() },
    })
    q.add(items(3).map((i) => ({ ...i, inputProps: { id: i.id } as unknown as PreviewInputProps })))
    await q.start()
    expect(q.counts()).toMatchObject({ videosRendered: 2, failed: 1 })
    failId = 'none'
    seen.length = 0
    q.retry()
    await q.start()
    expect(seen).toEqual(['b1'])
    expect(q.counts()).toMatchObject({ videosRendered: 3, failed: 0 })
    expect(q.items()[1].attempts).toBe(2)
  })

  it('cancel aborts the render in flight and cancels the rest; retry brings them back', async () => {
    let started = 0
    const render: BulkRenderFn = ({ signal }) => new Promise((resolve) => {
      started++
      signal.addEventListener('abort', () => resolve({ ok: false, reason: 'cancelled', error: 'Render cancelled.' }))
    })
    const q = createBulkRenderQueue({ render, sleep: noSleep })
    q.add(items(5))
    const run = q.start()
    await new Promise((r) => setTimeout(r, 5))
    q.cancel()
    const c = await run
    expect(started).toBe(1)
    expect(c).toMatchObject({ cancelled: 5, videosRendered: 0, queued: 0, rendering: 0 })
    q.retry()
    expect(q.counts().queued).toBe(5)
  })

  it('renders only the approved ids and respects the per-run capacity limit', async () => {
    const q = createBulkRenderQueue({ render: async () => okBlob(), sleep: noSleep })
    q.add(items(10))
    await q.start({ ids: ['b2', 'b4', 'b6'] })
    expect(q.items().filter((i) => i.status === 'done').map((i) => i.id)).toEqual(['b2', 'b4', 'b6'])
    await q.start({ limit: 2 })
    expect(q.counts()).toMatchObject({ videosRendered: 5, queued: 5 })
  })

  it('recovers after a reload: rendered items go back to queued (files are gone), failures stay failed', async () => {
    const q = createBulkRenderQueue({ render: async ({ inputProps }) => (inputProps === bad ? { ok: false, reason: 'render-failed', error: 'e' } : okBlob()), sleep: noSleep })
    const bad = { bad: 1 } as unknown as PreviewInputProps
    q.add([...items(2), { id: 'f', label: 'F', inputProps: bad }])
    await q.start()
    const saved = JSON.parse(JSON.stringify(q.save()))
    const fresh = createBulkRenderQueue({ render: async () => okBlob(), sleep: noSleep })
    fresh.add([...items(2), { id: 'f', label: 'F', inputProps: bad }])
    fresh.restoreStatuses(saved)
    expect(fresh.counts()).toMatchObject({ projects: 3, videosRendered: 0, queued: 2, failed: 1 })
  })

  it('cancel marks only the rows of this run cancelled: rows that were not asked to render stay queued', async () => {
    const holder: { q?: ReturnType<typeof createBulkRenderQueue> } = {}
    const render: BulkRenderFn = async () => { holder.q?.cancel(); return okBlob() }
    const q = createBulkRenderQueue({ render, sleep: noSleep })
    holder.q = q
    q.add(items(5))
    await q.start({ ids: ['b0', 'b1', 'b2'] })
    expect(q.items().map((i) => i.status)).toEqual(['done', 'cancelled', 'cancelled', 'queued', 'queued'])
  })
})
