/**
 * The durable host engine for the Postmill Bulk Create video output: the REAL bridge runner, verifier, token check,
 * `buildFactoryProjects`, `createBulkRenderQueue` and `bulkBatchStore` (in memory), with only the browser renderer and the uploader
 * faked. The real renderer and IndexedDB are exercised by tools/postmill-render-harness/pm17-run.mjs, not here.
 */
import { describe, expect, it } from 'vitest'
import { createPostmillHostEngine, type PostmillHostEngineOptions } from '../postmillHostEngine'
import { countBatch, createMemoryBatchStore, type BatchStore } from '../bulkBatchStore'
import type { PreviewInputProps } from '../preview/types'
import type { BridgeMessage } from '../../../../../../services/postmill/bridge/src/protocol'
import { signBridgeToken } from '../../../../../../services/postmill/bridge/src/token'
import { POSTMILL, claims, edKeys, envelope, startPayload } from '../../../../../../services/postmill/bridge/test/helpers'

const master = {
  videoUrl: 'https://cdn.example.com/master.mp4', isImageSource: false, audioUrl: null,
  brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
  settings: { layout: 'standard', layers: [], brandColors: { primary: '#111111', accent: '#222222', text: '#ffffff' }, aspectRatio: '16:9', width: 1920, height: 1080, fps: 30, durationInFrames: 150, showEndCard: false },
} as unknown as PreviewInputProps

const rowsOf = (names: string[], extra: Record<string, string> = {}) => names.map((n) => ({ businessName: n, headline: `${n} headline`, ...extra }))
const FIELDS = { businessName: 'businessName', headline: 'headline', logoUrl: 'logoUrl' } as const
const WINDOW = { name: 'postmill-window' }
const last = <T,>(a: T[]): T | undefined => a[a.length - 1]
const mp4 = (label: string) => new Blob([`video:${label}`], { type: 'video/mp4' })

async function rig(store: BatchStore, o: { exported?: string[]; fail?: (label: string) => string | null; hold?: (label: string, signal: AbortSignal) => Promise<void> | null; extra?: readonly string[] } = {}) {
  const keys = await edKeys()
  const posted: Array<{ to: unknown; origin: string; message: BridgeMessage }> = []
  const exported = o.exported ?? []
  const uploads: string[] = []
  const options: PostmillHostEngineOptions = {
    verifier: { apps: { smartvid: { origins: [POSTMILL], key: keys.verify } } },
    issueToken: async () => ({ token: 'unused', expiresAt: Date.now() + 60_000 }),
    masters: [{ id: 'm1', label: 'Master' }],
    resolveMaster: async (id) => (id === 'm1' ? master : null),
    store, ownerId: `owner-${Math.random().toString(36).slice(2, 6)}`,
    extraAllowedOrigins: o.extra,
    exportVideo: async ({ inputProps, signal }) => {
      const label = inputProps.brand.businessName
      exported.push(`${label}|${inputProps.settings.aspectRatio}`)
      const held = o.hold?.(label, signal)
      if (held) await held
      await new Promise((r) => setTimeout(r, 1))
      if (signal.aborted) return { ok: false, reason: 'cancelled', error: 'Cancelled' }
      const failure = o.fail?.(label)
      if (failure) return { ok: false, reason: 'render-failed', error: failure }
      return { ok: true, blob: mp4(`${label}|${inputProps.settings.aspectRatio}`), mimeType: 'video/mp4', extension: 'mp4', warning: null }
    },
    upload: async (_blob, meta) => { uploads.push(`${meta.rowIndex}:${meta.aspect}`); return { url: `https://sink.example.test/${meta.batchId}-${meta.rowIndex}-${meta.aspect}.mp4` } },
    postTo: (to, message, origin) => { posted.push({ to, origin, message }) },
    heartbeatMs: 0,
  }
  const engine = createPostmillHostEngine(options)
  const token = () => signBridgeToken(keys.sign, claims({ batchId: 'batch_0123456789' }))
  return {
    engine, posted, exported, uploads,
    start: async (payload = startPayload({ masterId: 'm1', rows: rowsOf(['Alpha', 'Bravo', 'Charlie']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }), batchId = 'batch_0123456789') =>
      engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: envelope('start-batch', payload, { token: await signBridgeToken(keys.sign, claims({ batchId })), batchId }) }),
    cancel: async (batchId = 'batch_0123456789') => engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: envelope('cancel', {}, { token: await signBridgeToken(keys.sign, claims({ batchId })), batchId }) }),
    retry: async (rowIndex: number, batchId = 'batch_0123456789') => engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: envelope('retry-row', { rowIndex }, { token: await signBridgeToken(keys.sign, claims({ batchId })), batchId }) }),
    of: <T extends BridgeMessage['type']>(type: T) => posted.filter((p) => p.message.type === type).map((p) => p.message) as Array<Extract<BridgeMessage, { type: T }>>,
    token,
  }
}

describe('postmillHostEngine: durable batches', () => {
  it('stores the batch, one item per row and aspect, and every finished file, while the dialog gets https URLs', async () => {
    const store = createMemoryBatchStore()
    const r = await rig(store)
    await r.start(startPayload({ masterId: 'm1', rows: rowsOf(['Alpha', 'Bravo']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9', '9:16'] }))
    await r.engine.whenIdle(); await r.engine.flush()

    const batch = (await store.loadBatch('batch_0123456789'))!
    expect(batch.bridge).toEqual({ appId: 'smartvid', origin: POSTMILL, aspects: ['16:9', '9:16'] })
    expect(batch.rows).toHaveLength(2)
    expect(batch.items).toHaveLength(4)
    expect(batch.items.every((i) => i.status === 'done' && i.output && i.output.bytes > 0 && i.output.sha256.length === 64)).toBe(true)
    expect(new Set(batch.items.map((i) => i.id)).size).toBe(4)
    expect(batch.items.map((i) => i.id.split('@')[1])).toEqual(['16:9', '9:16', '16:9', '9:16'])
    for (const i of batch.items) expect(await store.getOutput(i.output!.key)).not.toBeNull()
    expect(r.engine.persistenceErrors()).toEqual([])

    const done = r.of('row-done').map((m) => m.payload)
    expect(done).toHaveLength(4)
    expect(done.every((d) => d.status === 'done' && d.delivery?.kind === 'uploaded' && d.delivery.url.startsWith('https://'))).toBe(true)
    expect(last(r.of('progress'))?.payload).toMatchObject({ state: 'finished', counts: { rendered: 4, failed: 0 } })
  })

  it('keeps a failed row failed in the store and re-renders ONLY that row on retry', async () => {
    const store = createMemoryBatchStore()
    let failBravo = true
    const r = await rig(store, { fail: (label) => { if (label === 'Bravo' && failBravo) { failBravo = false; return 'encoder crashed' } return null } })
    await r.start()
    await r.engine.whenIdle(); await r.engine.flush()
    const first = (await store.loadBatch('batch_0123456789'))!
    expect(first.items.map((i) => i.status)).toEqual(['done', 'failed', 'done'])
    expect(first.items[1]).toMatchObject({ attempts: 1, error: 'encoder crashed', output: null })
    expect(r.of('row-done').find((m) => m.payload.status === 'failed')?.payload).toMatchObject({ rowIndex: 1, error: 'encoder crashed' })

    r.exported.length = 0
    await r.retry(1)
    await r.engine.whenIdle(); await r.engine.flush()
    expect(r.exported).toEqual(['Bravo|16:9'])
    const second = (await store.loadBatch('batch_0123456789'))!
    expect(second.items.map((i) => i.status)).toEqual(['done', 'done', 'done'])
    expect(second.items[1]).toMatchObject({ attempts: 2, error: null })
    expect(second.items[1].output?.bytes).toBeGreaterThan(0)
    expect(last(r.of('progress'))?.payload).toMatchObject({ state: 'finished', counts: { rendered: 3, failed: 0 } })
  })

  it('after a reload, recovers the batch, does NOT re-render finished rows, re-queues the one that was in flight, and reports to the same dialog', async () => {
    const store = createMemoryBatchStore()
    const first = await rig(store, { hold: (label) => (label === 'Charlie' ? new Promise(() => {}) : null) }) // Charlie never finishes: the page "dies" here
    await first.start(startPayload({ masterId: 'm1', rows: rowsOf(['Alpha', 'Bravo', 'Charlie', 'Delta']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }))
    for (let i = 0; i < 200 && first.exported.length < 3; i++) await new Promise((r) => setTimeout(r, 5))
    await new Promise((r) => setTimeout(r, 30))
    await first.engine.flush()
    const before = countBatch((await store.loadBatch('batch_0123456789'))!)
    expect(before).toMatchObject({ items: 4, done: 2, rendering: 1, queued: 1 })

    // a NEW page: new engine, same store; nothing in memory
    const second = await rig(store)
    const report = await second.engine.resumeUnfinished({ reattach: (meta) => (meta.batchId === 'batch_0123456789' && meta.origin === POSTMILL ? { source: WINDOW, origin: POSTMILL } : null) })
    expect(report.resumed).toMatchObject({ batchId: 'batch_0123456789', doneItems: 2, pendingItems: 2 })
    expect(report.resumed?.recovery.requeuedFromRendering).toHaveLength(1)
    await second.engine.whenIdle(); await second.engine.flush()

    expect(second.exported.map((e) => e.split('|')[0])).toEqual(['Charlie', 'Delta']) // Alpha and Bravo were not rendered again
    const after = (await store.loadBatch('batch_0123456789'))!
    expect(countBatch(after)).toMatchObject({ items: 4, done: 4, withSavedOutput: 4 })
    expect(after.items.find((i) => i.label === 'Charlie')?.interruptions).toBe(1)
    // only the rows rendered after the reload are announced again; the dialog already holds the first two
    expect(second.of('row-done').map((m) => m.payload.label)).toEqual(['Charlie', 'Delta'])
    expect(second.posted.every((p) => p.to === WINDOW && p.origin === POSTMILL)).toBe(true)
    // the counts the dialog sees include the files finished before the reload
    expect(last(second.of('progress'))?.payload).toMatchObject({ state: 'finished', counts: { rendered: 4, failed: 0, cancelled: 0 } })
  })

  it('does not resurrect a batch the customer cancelled, nor one that finished', async () => {
    const store = createMemoryBatchStore()
    const first = await rig(store, { hold: (label, signal) => (label === 'Bravo' ? new Promise<void>((res) => signal.addEventListener('abort', () => res())) : null) })
    await first.start()
    for (let i = 0; i < 200 && first.exported.length < 2; i++) await new Promise((r) => setTimeout(r, 5))
    await first.cancel()
    await first.engine.whenIdle(); await first.engine.flush()
    const batch = (await store.loadBatch('batch_0123456789'))!
    expect(batch.items.map((i) => i.status)).toEqual(['done', 'cancelled', 'cancelled'])

    const second = await rig(store)
    const report = await second.engine.resumeUnfinished({ reattach: () => ({ source: WINDOW, origin: POSTMILL }) })
    expect(report.resumed).toBeNull()
    expect(second.exported).toEqual([])
    expect(second.posted).toEqual([])
  })

  it('leaves a batch alone when there is no dialog window to report to', async () => {
    const store = createMemoryBatchStore()
    const first = await rig(store, { hold: (label) => (label === 'Bravo' ? new Promise(() => {}) : null) })
    await first.start()
    for (let i = 0; i < 200 && first.exported.length < 2; i++) await new Promise((r) => setTimeout(r, 5))
    await first.engine.flush()
    const second = await rig(store)
    const report = await second.engine.resumeUnfinished({ reattach: () => null })
    expect(report.resumed).toBeNull()
    expect(report.skipped).toEqual([{ batchId: 'batch_0123456789', reason: 'no window to report to' }])
    expect(second.exported).toEqual([])
  })

  it('refuses a message from a real window that merely looks like an internal resume', async () => {
    const store = createMemoryBatchStore()
    const r = await rig(store)
    await r.engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: { v: 1, type: 'start-batch', appId: 'smartvid', batchId: 'batch_0123456789', payload: startPayload({ masterId: 'm1' }) } })
    await r.engine.whenIdle()
    expect(r.exported).toEqual([])
    expect(await store.listBatches()).toEqual([])
  })
})

describe('postmillHostEngine: media URL policy', () => {
  const logoRows = rowsOf(['Alpha', 'Bravo'], { logoUrl: 'https://localhost:5700/pm17-assets/logo.png' })
  it('production default: a localhost media URL makes the row invalid (nothing renders)', async () => {
    const r = await rig(createMemoryBatchStore())
    await r.start(startPayload({ masterId: 'm1', rows: logoRows, fieldMap: { ...FIELDS } }))
    await r.engine.whenIdle()
    expect(r.exported).toEqual([])
    expect(r.of('row-done').map((m) => m.payload.status)).toEqual(['invalid', 'invalid'])
  })
  it('only the exact origin named in the QA option is let through', async () => {
    const r = await rig(createMemoryBatchStore(), { extra: ['https://localhost:5700'] })
    await r.start(startPayload({ masterId: 'm1', rows: [...logoRows, { businessName: 'Other', headline: 'x', logoUrl: 'https://localhost:5701/logo.png' }], fieldMap: { ...FIELDS } }))
    await r.engine.whenIdle()
    expect(r.exported.map((e) => e.split('|')[0]).sort()).toEqual(['Alpha', 'Bravo'])
    expect(r.of('row-done').filter((m) => m.payload.status === 'invalid')).toHaveLength(1)
  })
})
