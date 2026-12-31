/**
 * The durable host engine for the Postmill Bulk Create video output: the REAL bridge runner, verifier, token check,
 * `buildFactoryProjects`, `createBulkRenderQueue` and `bulkBatchStore` (in memory), with only the browser renderer and the uploader
 * faked. The real renderer and IndexedDB are exercised by tools/postmill-render-harness/pm17-run.mjs, not here.
 */
import { describe, expect, it, vi } from 'vitest'
import { createPostmillHostEngine, MASTER_GONE_TEXT, type PostmillHostEngineOptions } from '../postmillHostEngine'
import { countBatch, createMemoryBatchStore, type BatchStore } from '../bulkBatchStore'
import { buildUsageReport } from '../bulkZipExport'
import { createBulkGenerate, type ApprovedGeneration, type ModelCatalogLike } from '../bulkGeneration'
import type { PreviewInputProps } from '../preview/types'
import { buildEnvelope, type BridgeMessage } from '../../../../../../services/postmill/bridge/src/protocol'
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

async function rig(store: BatchStore, o: { exported?: string[]; fail?: (label: string) => string | null; hold?: (label: string, signal: AbortSignal) => Promise<void> | null; extra?: readonly string[]; masters?: Array<{ id: string; label: string }>; gone?: boolean; saveProjects?: PostmillHostEngineOptions['saveProjects']; generate?: PostmillHostEngineOptions['generate']; spend?: { approved: true; maxJobs: number; maxSpendUsd: number }; track?: { cur: number; max: number } } = {}) {
  const keys = await edKeys()
  const posted: Array<{ to: unknown; origin: string; message: BridgeMessage }> = []
  const exported = o.exported ?? []
  const uploads: string[] = []
  const options: PostmillHostEngineOptions = {
    verifier: { apps: { smartvid: { origins: [POSTMILL], key: keys.verify } } },
    issueToken: async () => ({ token: 'unused', expiresAt: Date.now() + 60_000 }),
    masters: o.masters ?? [{ id: 'm1', label: 'Master' }],
    resolveMaster: async (id) => (id === 'm1' && !o.gone ? master : null),
    store, ownerId: `owner-${Math.random().toString(36).slice(2, 6)}`,
    extraAllowedOrigins: o.extra,
    exportVideo: async ({ inputProps, signal }) => {
      const label = inputProps.brand.businessName
      exported.push(`${label}|${inputProps.settings.aspectRatio}`)
      if (o.track) { o.track.cur++; o.track.max = Math.max(o.track.max, o.track.cur) }
      try {
        const held = o.hold?.(label, signal)
        if (held) await held
        await new Promise((r) => setTimeout(r, 1))
        if (signal.aborted) return { ok: false, reason: 'cancelled', error: 'Cancelled' }
        const failure = o.fail?.(label)
        if (failure) return { ok: false, reason: 'render-failed', error: failure }
        return { ok: true, blob: mp4(`${label}|${inputProps.settings.aspectRatio}`), mimeType: 'video/mp4', extension: 'mp4', warning: null }
      } finally { if (o.track) o.track.cur-- }
    },
    upload: async (_blob, meta) => { uploads.push(`${meta.rowIndex}:${meta.aspect}`); return { url: `https://sink.example.test/${meta.batchId}-${meta.rowIndex}-${meta.aspect}.mp4` } },
    postTo: (to, message, origin) => { posted.push({ to, origin, message }) },
    heartbeatMs: 0,
    generate: o.generate,
    saveProjects: o.saveProjects,
  }
  const engine = createPostmillHostEngine(options)
  const token = () => signBridgeToken(keys.sign, claims({ batchId: 'batch_0123456789' }))
  return {
    engine, posted, exported, uploads, keys,
    start: async (payload = startPayload({ masterId: 'm1', rows: rowsOf(['Alpha', 'Bravo', 'Charlie']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }), batchId = 'batch_0123456789') =>
      engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: envelope('start-batch', payload, { token: await signBridgeToken(keys.sign, claims({ batchId, ...(o.spend ? { scope: ['render', 'generate'], spend: o.spend } : {}) })), batchId }) }),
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

describe('postmillHostEngine: cancelled rows can be retried (dialog gaps)', () => {
  const BATCH = 'batch_0123456789'
  const abortable = (signal: AbortSignal) => new Promise<void>((res) => signal.addEventListener('abort', () => res()))
  /** A rig whose host also knows the signing key, so a test can send any command (retry-all, status, ...). */
  async function commandRig(store: BatchStore, o: Parameters<typeof rig>[1] = {}) {
    const r = await rig(store, o)
    return r
  }

  it('retries a cancelled row: queue and batch store go cancelled -> queued -> rendering -> done, attempts counted, finished rows untouched', async () => {
    const store = createMemoryBatchStore()
    let held = true
    const r = await commandRig(store, { hold: (label, signal) => (label === 'Bravo' && held ? abortable(signal) : null) })
    await r.start(startPayload({ masterId: 'm1', rows: rowsOf(['Alpha', 'Bravo', 'Charlie']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }))
    for (let i = 0; i < 200 && r.exported.length < 2; i++) await new Promise((res) => setTimeout(res, 5))
    await r.cancel()
    await r.engine.whenIdle(); await r.engine.flush()
    const cancelled = (await store.loadBatch(BATCH))!
    expect(cancelled.items.map((i) => i.status)).toEqual(['done', 'cancelled', 'cancelled'])
    expect(cancelled.items.map((i) => i.attempts)).toEqual([1, 1, 0])
    const alphaOutput = cancelled.items[0].output
    expect(r.of('row-done').map((m) => `${m.payload.rowIndex}:${m.payload.status}`)).toEqual(['0:done', '1:cancelled', '2:cancelled'])

    held = false
    r.exported.length = 0
    await r.retry(2) // Charlie, which never started
    await r.engine.whenIdle(); await r.engine.flush()
    expect(r.exported).toEqual(['Charlie|16:9'])
    const afterCharlie = (await store.loadBatch(BATCH))!
    expect(afterCharlie.items.map((i) => i.status)).toEqual(['done', 'cancelled', 'done'])
    expect(afterCharlie.items[2]).toMatchObject({ attempts: 1, error: null })
    expect(afterCharlie.items[2].output?.bytes).toBeGreaterThan(0)
    expect(afterCharlie.items[1]).toMatchObject({ status: 'cancelled', output: null })

    await r.retry(1) // Bravo, which was aborted in flight
    await r.engine.whenIdle(); await r.engine.flush()
    expect(r.exported).toEqual(['Charlie|16:9', 'Bravo|16:9'])
    const done = (await store.loadBatch(BATCH))!
    expect(done.items.map((i) => i.status)).toEqual(['done', 'done', 'done'])
    expect(done.items[1].attempts).toBe(2)
    expect(done.items[0].output).toEqual(alphaOutput) // never re-rendered or re-saved
    expect(r.of('row-done').map((m) => `${m.payload.rowIndex}:${m.payload.status}`)).toEqual(['0:done', '1:cancelled', '2:cancelled', '2:done', '1:done'])
    expect(last(r.of('progress'))?.payload).toMatchObject({ state: 'finished', counts: { rendered: 3, cancelled: 0, failed: 0 } })
    expect(r.engine.persistenceErrors()).toEqual([])
  })

  it('a retried cancelled row survives a reload: the store has it queued, and the reloaded engine resumes only that row', async () => {
    const store = createMemoryBatchStore()
    let phase: 'first' | 'retry' = 'first'
    const r = await commandRig(store, { hold: (label, signal) => (label === 'Bravo' ? (phase === 'first' ? abortable(signal) : new Promise(() => {})) : null) })
    await r.start(startPayload({ masterId: 'm1', rows: rowsOf(['Alpha', 'Bravo']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }))
    for (let i = 0; i < 200 && r.exported.length < 2; i++) await new Promise((res) => setTimeout(res, 5))
    await r.cancel()
    await r.engine.whenIdle(); await r.engine.flush()
    phase = 'retry'
    await r.retry(1) // the retry starts and the page "dies" mid-render
    for (let i = 0; i < 200 && r.exported.length < 3; i++) await new Promise((res) => setTimeout(res, 5))
    await r.engine.flush()
    expect((await store.loadBatch(BATCH))!.items.map((i) => i.status)).toEqual(['done', 'rendering'])

    const second = await rig(store)
    const report = await second.engine.resumeUnfinished({ reattach: () => ({ source: WINDOW, origin: POSTMILL }) })
    expect(report.resumed).toMatchObject({ doneItems: 1, pendingItems: 1 })
    await second.engine.whenIdle(); await second.engine.flush()
    expect(second.exported).toEqual(['Bravo|16:9'])
    const after = (await store.loadBatch(BATCH))!
    expect(after.items.map((i) => i.status)).toEqual(['done', 'done'])
    expect(after.items[1]).toMatchObject({ attempts: 3, interruptions: 1 }) // first run, retry, resumed run
  })

  it('retry-all re-renders every failed and cancelled row of a stored batch and nothing else', async () => {
    const store = createMemoryBatchStore()
    let failCharlie = true
    let n = 0
    const r = await commandRig(store, {
      hold: (label, signal) => (label === 'Bravo' && ++n === 1 ? abortable(signal) : null),
      fail: (label) => (label === 'Charlie' && failCharlie ? 'encoder crashed' : null),
    })
    await r.start(startPayload({ masterId: 'm1', rows: rowsOf(['Alpha', 'Bravo', 'Charlie', 'Delta']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }))
    for (let i = 0; i < 200 && r.exported.length < 2; i++) await new Promise((res) => setTimeout(res, 5))
    await r.cancel()
    await r.engine.whenIdle(); await r.engine.flush()
    expect((await store.loadBatch(BATCH))!.items.map((i) => i.status)).toEqual(['done', 'cancelled', 'cancelled', 'cancelled'])
    // Charlie fails on its way back; Delta and Bravo succeed
    r.exported.length = 0
    const keys = r.keys
    await r.engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: envelope('retry-row', { all: true }, { token: await signBridgeToken(keys.sign, claims({ batchId: BATCH })), batchId: BATCH }) })
    await r.engine.whenIdle(); await r.engine.flush()
    expect(r.exported).toEqual(['Bravo|16:9', 'Charlie|16:9', 'Delta|16:9'])
    expect((await store.loadBatch(BATCH))!.items.map((i) => i.status)).toEqual(['done', 'done', 'failed', 'done'])
    failCharlie = false
    r.exported.length = 0
    await r.engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: envelope('retry-row', { all: true }, { token: await signBridgeToken(keys.sign, claims({ batchId: BATCH })), batchId: BATCH }) })
    await r.engine.whenIdle(); await r.engine.flush()
    expect(r.exported).toEqual(['Charlie|16:9'])
    const final = (await store.loadBatch(BATCH))!
    expect(final.items.map((i) => i.status)).toEqual(['done', 'done', 'done', 'done'])
    expect(final.items.map((i) => i.attempts)).toEqual([1, 2, 2, 1])
  })

  it('answers status for a running batch and for a resumed one, and unknown-batch for a host that was reloaded without it', async () => {
    const store = createMemoryBatchStore()
    const first = await rig(store, { hold: (label) => (label === 'Bravo' ? new Promise(() => {}) : null) })
    await first.start()
    for (let i = 0; i < 200 && first.exported.length < 2; i++) await new Promise((res) => setTimeout(res, 5))
    const status = async (r: Awaited<ReturnType<typeof rig>>) => r.engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: envelope('status', {}, { token: await signBridgeToken(r.keys.sign, claims({ batchId: BATCH })), batchId: BATCH }) })
    await status(first)
    expect(last(first.of('progress'))?.payload).toMatchObject({ state: 'running', current: { rowIndex: 1 } })
    await first.engine.flush()

    // a reloaded page: before anything resumes, it does not know the batch
    const second = await rig(store)
    await status(second)
    expect(second.of('error').map((m) => m.payload.code)).toEqual(['unknown-batch'])
    const report = await second.engine.resumeUnfinished({ reattach: () => ({ source: WINDOW, origin: POSTMILL }) })
    expect(report.resumed).toMatchObject({ batchId: BATCH })
    await second.engine.whenIdle(); await second.engine.flush()
    await status(second)
    expect(last(second.of('progress'))?.payload).toMatchObject({ state: 'finished', counts: { rendered: 3 } })
  })
})

describe('AG-01: channels.request through the durable host engine (stub MuAPI read)', () => {
  it('answers Postmill with the host-supplied snapshot and ignores an origin that is not allowed', async () => {
    const keys = await edKeys()
    const posted: BridgeMessage[] = []
    const discover = vi.fn(async () => ({ status: 'ok' as const, ignored: 0, fetchedAt: '2026-12-17T10:00:00.000Z', accounts: [{ id: '11', platform: 'youtube' as const, name: 'Main', usable: true }] }))
    const engine = createPostmillHostEngine({
      verifier: { apps: { smartvid: { origins: [POSTMILL], key: keys.verify } } },
      issueToken: async () => { throw new Error('channels.request is tokenless') },
      masters: [], resolveMaster: async () => null, store: createMemoryBatchStore(), ownerId: 'owner-ag01', heartbeatMs: 0,
      postTo: (_to, message) => { posted.push(message) }, discoverChannels: discover,
    })
    const req = (id: string) => buildEnvelope('channels.request', 'smartvid', id, { reason: 'load' })
    await engine.host.handleEvent({ origin: POSTMILL, source: WINDOW, data: req('c0123456789abcdef') })
    expect(discover).toHaveBeenCalledTimes(1)
    expect(posted.map((m) => m.type)).toEqual(['channels.snapshot'])
    await engine.host.handleEvent({ origin: 'https://evil.example', source: WINDOW, data: req('c0123456789abcdee') })
    expect(discover).toHaveBeenCalledTimes(1)
    expect(posted).toHaveLength(1)
  })
})

describe('Hybrid / Full through the durable engine (ledger-backed hook, fake provider)', () => {
  const SPEND = { approved: true as const, maxJobs: 5, maxSpendUsd: 2 }
  const catalog: ModelCatalogLike = { find: (id, kind) => (kind === 'image' && id === 'img-model' ? { id, inputs: { prompt: {} } } : null) }
  const approved: ApprovedGeneration = { kind: 'image', model: 'img-model', prompt: 'Product photo for {businessName}', target: 'productUrl', unitCostUsd: 0.25 }
  const gen = (calls: string[], usage: unknown[] = []) => createBulkGenerate({
    getApproved: () => approved, catalog, onUsage: (u) => usage.push(u),
    provider: async (r) => { calls.push(r.prompt); return { url: `https://cdn.example.com/gen/${calls.length}.png` } },
  })
  const fullPayload = (names: string[]) => startPayload({ masterId: 'm1', mode: 'full', rows: rowsOf(names), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] })

  it('stores the mode, the generated rows and the ledger usage, so the usage report counts the paid requests', async () => {
    const store = createMemoryBatchStore()
    const calls: string[] = []
    const r = await rig(store, { generate: gen(calls), spend: SPEND })
    await r.start(fullPayload(['Alpha', 'Bravo']))
    await r.engine.whenIdle(); await r.engine.flush()
    expect(calls).toEqual(['Product photo for Alpha', 'Product photo for Bravo'])
    const batch = (await store.loadBatch('batch_0123456789'))!
    expect(batch.mode).toBe('full')
    expect(batch.generation).toMatchObject({ mode: 'full', providerCalls: 2, estimatedSpendUsd: 0.5, maxJobs: 5, maxSpendUsd: 2, rowsGenerated: 2 })
    expect(batch.rows.map((x) => x.__generated_productUrl)).toEqual(['https://cdn.example.com/gen/1.png', 'https://cdn.example.com/gen/2.png'])
    expect(batch.items.every((i) => i.status === 'done')).toBe(true)
    expect(buildUsageReport(batch, { generatedAt: '2026-12-26T00:00:00.000Z' })).toMatchObject({ mode: 'full', paidGenerationRequests: 2, paidGenerationCostUsd: 0.5, freeModeViolation: false })
    expect(r.engine.persistenceErrors()).toEqual([])
  })

  it('a Free batch with the hook present is stored as free with no generation and counts zero paid requests', async () => {
    const store = createMemoryBatchStore()
    const calls: string[] = []
    const r = await rig(store, { generate: gen(calls), spend: SPEND })
    await r.start()
    await r.engine.whenIdle(); await r.engine.flush()
    const batch = (await store.loadBatch('batch_0123456789'))!
    expect(calls).toEqual([])
    expect(batch.mode).toBe('free')
    expect(batch.generation).toBeUndefined()
    expect(buildUsageReport(batch, { generatedAt: 'x' })).toMatchObject({ paidGenerationRequests: 0, freeModeViolation: false })
  })

  it('after a reload a paid batch resumes as render-only: finished rows are kept and nothing is generated or charged again', async () => {
    const store = createMemoryBatchStore()
    const calls: string[] = []
    const first = await rig(store, { generate: gen(calls), spend: SPEND, hold: (label) => (label === 'Charlie' ? new Promise(() => {}) : null) })
    await first.start(fullPayload(['Alpha', 'Bravo', 'Charlie', 'Delta']))
    for (let i = 0; i < 200 && first.exported.length < 3; i++) await new Promise((res) => setTimeout(res, 5))
    await new Promise((res) => setTimeout(res, 30))
    await first.engine.flush()
    expect(calls).toHaveLength(4)

    const secondCalls: string[] = []
    const second = await rig(store, { generate: gen(secondCalls), spend: SPEND })
    const report = await second.engine.resumeUnfinished({ reattach: () => ({ source: WINDOW, origin: POSTMILL }) })
    expect(report.resumed).toMatchObject({ doneItems: 2, pendingItems: 2 })
    expect(report.skipped).toEqual([])
    await second.engine.whenIdle(); await second.engine.flush()
    expect(secondCalls).toEqual([])
    expect(second.exported.map((e) => e.split('|')[0])).toEqual(['Charlie', 'Delta'])
    const after = (await store.loadBatch('batch_0123456789'))!
    expect(after.mode).toBe('full')
    expect(after.generation?.providerCalls).toBe(4)
    expect(after.items.every((i) => i.status === 'done')).toBe(true)
  })

  it('a refused paid start stores nothing and renders nothing', async () => {
    const store = createMemoryBatchStore()
    const calls: string[] = []
    const r = await rig(store, { generate: gen(calls), spend: { approved: true, maxJobs: 1, maxSpendUsd: 2 } })
    await r.start(fullPayload(['Alpha', 'Bravo']))
    await r.engine.whenIdle()
    expect(calls).toEqual([])
    expect(r.exported).toEqual([])
    expect(await store.loadBatch('batch_0123456789')).toBeNull()
    expect(r.of('error').map((m) => m.payload.code)).toEqual(['generation-failed'])
  })
})

describe('projects per row, approval and reload (Bulk Create gaps P1 and P2)', () => {
  const saver = (saved: number[]) => (async (ctx: { projects: Array<{ rowIndex: number }> }) => ctx.projects.map((p) => { saved.push(p.rowIndex); return { rowIndex: p.rowIndex, projectId: `00000000-0000-4000-8000-00000000000${p.rowIndex}`, projectUrl: `https://smartvid.app/social?openBulkProject=00000000-0000-4000-8000-00000000000${p.rowIndex}` } })) as unknown as PostmillHostEngineOptions['saveProjects']
  const payload = (renderFirst?: number, names = ['Alpha', 'Bravo', 'Charlie', 'Delta']) => startPayload({ masterId: 'm1', rows: rowsOf(names), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'], ...(renderFirst === undefined ? {} : { renderFirst }) })

  it('saves a project per row (kept in the batch record) and renders only the approved rows; the delivery URL is stored for a later reload', async () => {
    const store = createMemoryBatchStore()
    const saved: number[] = []
    const r = await rig(store, { saveProjects: saver(saved) })
    await r.start(payload(2))
    await r.engine.whenIdle(); await r.engine.flush()
    expect(saved).toEqual([0, 1, 2, 3])
    expect(r.exported.map((e) => e.split('|')[0])).toEqual(['Alpha', 'Bravo'])
    const b = (await store.loadBatch('batch_0123456789'))!
    expect(b.renderAll).toBe(false)
    expect(b.projects.filter((p) => p.savedId)).toHaveLength(4)
    expect(b.items.filter((i) => i.status === 'done').every((i) => i.delivery?.url.startsWith('https://sink.example.test/'))).toBe(true)
    expect(b.items.filter((i) => i.status === 'queued')).toHaveLength(2)
    expect(b.items.filter((i) => i.approved)).toHaveLength(2)
  })

  it('a reload mid-batch resumes WITHOUT a dialog: finished rows stay done, approved unfinished rows render once, unapproved rows stay projects, no project is saved twice', async () => {
    const store = createMemoryBatchStore()
    const saved1: number[] = []
    const first = await rig(store, { saveProjects: saver(saved1), hold: (label) => (label === 'Charlie' ? new Promise(() => {}) : null) })
    await first.start(payload(3))
    for (let i = 0; i < 200 && first.exported.length < 3; i++) await new Promise((r) => setTimeout(r, 5))
    await new Promise((r) => setTimeout(r, 30))
    await first.engine.flush()
    const saved2: number[] = []
    const second = await rig(store, { saveProjects: saver(saved2) })
    const report = await second.engine.resumeUnfinished({ reattach: (meta) => ({ source: null, origin: meta.origin }) })
    expect(report.resumed?.batchId).toBe('batch_0123456789')
    await second.engine.whenIdle(); await second.engine.flush()
    expect(second.exported.map((e) => e.split('|')[0])).toEqual(['Charlie']) // Alpha and Bravo are not rendered again; Delta was never approved
    expect(second.uploads).toEqual(['2:16:9'])
    expect(saved2).toEqual([]) // every project already exists in the record
    const after = (await store.loadBatch('batch_0123456789'))!
    expect(after.items.map((i) => i.status)).toEqual(['done', 'done', 'done', 'queued'])
  })

  it('a stored batch resumes when its master is no longer in the catalog (a 50+ row batch pushes the master out of the newest-50 list)', async () => {
    const store = createMemoryBatchStore()
    const first = await rig(store, { saveProjects: saver([]), hold: (label) => (label === 'Charlie' ? new Promise(() => {}) : null) })
    await first.start(payload(3))
    for (let i = 0; i < 200 && first.exported.length < 3; i++) await new Promise((r) => setTimeout(r, 5))
    await new Promise((r) => setTimeout(r, 30))
    await first.engine.flush()
    // The reloaded page's catalog no longer lists m1 (resolveMaster still finds the saved row by id).
    const second = await rig(store, { saveProjects: saver([]), masters: [{ id: 'some-bulk-project', label: 'A bulk row' }] })
    const report = await second.engine.resumeUnfinished({ reattach: (meta) => ({ source: null, origin: meta.origin }) })
    expect(report.resumed?.batchId).toBe('batch_0123456789')
    await second.engine.whenIdle(); await second.engine.flush()
    expect(second.exported.map((e) => e.split('|')[0])).toEqual(['Charlie'])
    expect(second.engine.problem('batch_0123456789')).toBeNull()
    // The exception is only for the batch being re-opened: a NEW batch on a master the catalog does not list is still refused.
    await second.start(startPayload({ masterId: 'm1', rows: rowsOf(['Zed']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }), 'batch_other_000001')
    expect(last(second.of('error'))?.payload).toMatchObject({ code: 'unknown-master' })
  })

  it('a stored batch whose master was deleted does not resume, says so in plain words, and renders and uploads nothing', async () => {
    const store = createMemoryBatchStore()
    const first = await rig(store, { saveProjects: saver([]), hold: (label) => (label === 'Charlie' ? new Promise(() => {}) : null) })
    await first.start(payload(3))
    for (let i = 0; i < 200 && first.exported.length < 3; i++) await new Promise((r) => setTimeout(r, 5))
    await new Promise((r) => setTimeout(r, 30))
    await first.engine.flush()
    const second = await rig(store, { saveProjects: saver([]), masters: [], gone: true })
    const report = await second.engine.resumeUnfinished({ reattach: (meta) => ({ source: null, origin: meta.origin }) })
    expect(report.resumed).toBeNull()
    expect(report.skipped).toEqual([{ batchId: 'batch_0123456789', reason: MASTER_GONE_TEXT }])
    expect(second.engine.problem('batch_0123456789')).toBe(MASTER_GONE_TEXT)
    expect(second.engine.control.has('batch_0123456789')).toBe(false)
    expect(await second.engine.adopt('batch_0123456789')).toBe(false)   // Render next / Retry get the same answer
    expect(second.exported).toEqual([])
    expect(second.uploads).toEqual([])
  })

  it('adopt() loads a stored finished batch for Render next, which renders only the asked rows once', async () => {
    const store = createMemoryBatchStore()
    const first = await rig(store, { saveProjects: saver([]) })
    await first.start(payload(1))
    await first.engine.whenIdle(); await first.engine.flush()
    const second = await rig(store, { saveProjects: saver([]) })
    expect(second.engine.control.has('batch_0123456789')).toBe(false)
    expect(await second.engine.adopt('batch_0123456789')).toBe(true)
    expect(second.exported).toEqual([])
    expect(second.engine.control.renderRows('batch_0123456789', { next: 2 }).ok).toBe(true)
    await second.engine.whenIdle(); await second.engine.flush()
    expect(second.exported.map((e) => e.split('|')[0])).toEqual(['Bravo', 'Charlie'])
    const after = (await store.loadBatch('batch_0123456789'))!
    expect(after.items.map((i) => i.status)).toEqual(['done', 'done', 'done', 'queued'])
  })
})

describe('several unfinished batches (one renders at a time, every other one can be resumed)', () => {
  const wait = async (cond: () => boolean, ms = 4000) => { for (let i = 0; i < ms / 5 && !cond(); i++) await new Promise((r) => setTimeout(r, 5)) }
  /** A page that "died" with the second row of `names` in flight: row 1 is done and uploaded, row 2 is stuck rendering, the rest are queued. */
  async function unfinished(store: BatchStore, batchId: string, names: string[]) {
    const r = await rig(store, { hold: (label) => (label === names[1] ? new Promise(() => {}) : null) })
    await r.start(startPayload({ masterId: 'm1', rows: rowsOf(names), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }), batchId)
    await wait(() => r.exported.length >= 2)
    await new Promise((res) => setTimeout(res, 30))
    await r.engine.flush()
    return r
  }
  const label = (e: string) => e.split('|')[0]

  it('only the newest batch resumes by itself; the other resumes on request, lines up behind it, never runs at the same time and uploads no row twice', async () => {
    const store = createMemoryBatchStore()
    await unfinished(store, 'batch_aaaaaaaa01', ['A1', 'A2', 'A3'])
    await new Promise((r) => setTimeout(r, 20))
    await unfinished(store, 'batch_bbbbbbbb02', ['B1', 'B2', 'B3'])

    const track = { cur: 0, max: 0 }
    const page = await rig(store, { track })
    const report = await page.engine.resumeUnfinished({ reattach: () => ({ source: WINDOW, origin: POSTMILL }) })
    expect(report.resumed?.batchId).toBe('batch_bbbbbbbb02')
    // the older batch is NOT running and has no control yet: asking for it while the newest renders lines it up behind it
    expect(page.engine.queued('batch_aaaaaaaa01')).toBe(false)
    expect(page.engine.busy()).toBe(true)
    expect(page.engine.running('batch_aaaaaaaa01')).toBe(false)
    const asked = await page.engine.resume('batch_aaaaaaaa01')
    expect(asked).toEqual({ ok: true, queued: true })
    expect(page.engine.queued('batch_aaaaaaaa01')).toBe(true)
    expect(await page.engine.resume('batch_aaaaaaaa01')).toEqual({ ok: true, queued: true }) // pressing it twice changes nothing

    await wait(() => page.exported.length >= 4 && !page.engine.busy() && !page.engine.queued('batch_aaaaaaaa01'), 8000)
    await page.engine.whenIdle(); await page.engine.flush()
    expect(track.max).toBe(1)
    // every unfinished row rendered exactly once after the reload (A1 and B1 were done before it and are not touched)
    expect(page.exported.map(label).sort()).toEqual(['A2', 'A3', 'B2', 'B3'])
    expect(page.uploads.sort()).toEqual(['1:16:9', '1:16:9', '2:16:9', '2:16:9'])
    for (const id of ['batch_aaaaaaaa01', 'batch_bbbbbbbb02']) {
      const b = (await store.loadBatch(id))!
      expect(b.items.map((i) => i.status)).toEqual(['done', 'done', 'done'])
    }
    expect(page.engine.queued('batch_aaaaaaaa01')).toBe(false)
  })

  it('resume starts a batch at once when nothing else is rendering, and says so plainly when there is nothing left', async () => {
    const store = createMemoryBatchStore()
    await unfinished(store, 'batch_cccccccc03', ['C1', 'C2', 'C3'])
    const page = await rig(store)
    expect(page.engine.busy()).toBe(false)
    expect(await page.engine.resume('batch_cccccccc03')).toEqual({ ok: true })
    await page.engine.whenIdle(); await page.engine.flush()
    expect(page.exported.map(label)).toEqual(['C2', 'C3'])
    expect(await page.engine.resume('batch_cccccccc03')).toMatchObject({ ok: false, error: expect.stringMatching(/Nothing is left/) })
    expect(await page.engine.resume('batch_missing0000')).toMatchObject({ ok: false })
    expect(page.exported).toHaveLength(2)
  })

  it('a batch that is already held (opened for its buttons) resumes only its approved, queued rows', async () => {
    const store = createMemoryBatchStore()
    await unfinished(store, 'batch_dddddddd04', ['D1', 'D2', 'D3'])
    const page = await rig(store)
    expect(await page.engine.adopt('batch_dddddddd04')).toBe(true)
    expect(page.exported).toEqual([])
    expect(await page.engine.resume('batch_dddddddd04')).toEqual({ ok: true })
    await page.engine.whenIdle(); await page.engine.flush()
    expect(page.exported.map(label)).toEqual(['D2', 'D3'])
    expect(page.uploads).toEqual(['1:16:9', '2:16:9'])
  })

  it('a batch started with only the first rows approved resumes only those, never the project-only rows', async () => {
    const store = createMemoryBatchStore()
    const first = await rig(store, { hold: (l) => (l === 'E2' ? new Promise(() => {}) : null) })
    await first.start(startPayload({ masterId: 'm1', rows: rowsOf(['E1', 'E2', 'E3', 'E4']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'], renderFirst: 2 }), 'batch_eeeeeeee05')
    await wait(() => first.exported.length >= 2); await new Promise((r) => setTimeout(r, 30)); await first.engine.flush()
    const page = await rig(store)
    expect(await page.engine.resume('batch_eeeeeeee05')).toEqual({ ok: true })
    await page.engine.whenIdle(); await page.engine.flush()
    expect(page.exported.map(label)).toEqual(['E2'])
    const b = (await store.loadBatch('batch_eeeeeeee05'))!
    expect(b.items.map((i) => i.status)).toEqual(['done', 'done', 'queued', 'queued'])
  })
})

describe('Render next N for an older batch (no per-row approval)', () => {
  const wait = async (cond: () => boolean, ms = 4000) => { for (let i = 0; i < ms / 5 && !cond(); i++) await new Promise((r) => setTimeout(r, 5)) }
  const label = (e: string) => e.split('|')[0]
  /** What the earlier bridge stored: no `bridge`, no `renderAll`, no per-item `approved`, shapes as `a+b`; row 1 done and uploaded, row 2 was in flight, the rest queued. */
  async function legacy(store: BatchStore, id: string, keepBridge: boolean) {
    const first = await rig(store, { hold: (l) => (l === 'L2' ? new Promise(() => {}) : null) })
    await first.start(startPayload({ masterId: 'm1', rows: rowsOf(['L1', 'L2', 'L3', 'L4']), fieldMap: { ...FIELDS }, aspectRatios: ['16:9'] }), 'batch_llllllll01')
    await wait(() => first.exported.length >= 2); await new Promise((r) => setTimeout(r, 30)); await first.engine.flush()
    const b = (await store.loadBatch('batch_llllllll01'))!
    const kept = new Map<string, Blob>()
    for (const i of b.items) if (i.output) kept.set(i.output.key, (await store.getOutput(i.output.key))!)
    await store.deleteBatch('batch_llllllll01')
    const { renderAll: _r, bridge: _b, ...rest } = b
    const rekey = (k: string) => k.replace('batch_llllllll01|', `${id}|`)
    for (const [k, blob] of kept) await store.putOutput(rekey(k), blob)
    await store.saveBatch({ ...rest, batchId: id, aspect: '16:9', ...(keepBridge ? { bridge: b.bridge } : {}), items: b.items.map(({ approved: _a, ...i }) => ({ ...i, ...(i.output ? { output: { ...i.output, key: rekey(i.output.key) } } : {}) })) } as never)
  }

  for (const [name, id, keepBridge] of [['a batch with no renderAll', 'batch_nnnnnnnn02', true]] as const) {
    it(`${name}: Render next 1 renders exactly the next unrendered row, the rest wait as "not rendered yet" and a reload does not render them`, async () => {
      const store = createMemoryBatchStore()
      await legacy(store, id, keepBridge)
      const page = await rig(store)
      // opened for its buttons: nothing renders
      expect(await page.engine.adopt(id)).toBe(true)
      expect(page.exported).toEqual([])
      const r = page.engine.control.renderRows(id, { next: 1 })
      expect(r.ok).toBe(true)
      await page.engine.whenIdle(); await page.engine.flush()
      expect(page.exported.map(label)).toEqual(['L2'])
      expect(page.uploads).toEqual(['1:16:9']) // row 1 (done before) was not uploaded again
      const after = (await store.loadBatch(id))!
      expect(after.renderAll).toBe(false)
      expect(after.items.map((i) => i.status)).toEqual(['done', 'done', 'queued', 'queued'])
      // a reload resumes nothing: rows 3 and 4 were never approved
      const later = await rig(store)
      const report = await later.engine.resumeUnfinished({ reattach: () => ({ source: WINDOW, origin: POSTMILL }) })
      expect(report.resumed).toBeNull()
      expect(later.exported).toEqual([])
      // and the next click renders the next row only
      expect(await later.engine.adopt(id)).toBe(true)
      expect(later.engine.control.renderRows(id, { next: 1 }).ok).toBe(true)
      await later.engine.whenIdle(); await later.engine.flush()
      expect(later.exported.map(label)).toEqual(['L3'])
      expect(later.uploads).toEqual(['2:16:9'])
    })

    it(`${name}: Resume still renders every unfinished row (the earlier behaviour), once each`, async () => {
      const store = createMemoryBatchStore()
      await legacy(store, id, keepBridge)
      const page = await rig(store)
      expect(await page.engine.resume(id)).toEqual({ ok: true })
      await page.engine.whenIdle(); await page.engine.flush()
      expect(page.exported.map(label)).toEqual(['L2', 'L3', 'L4'])
      expect(page.uploads).toEqual(['1:16:9', '2:16:9', '3:16:9'])
    })
  }
})
