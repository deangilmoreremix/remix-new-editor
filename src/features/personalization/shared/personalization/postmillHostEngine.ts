/**
 * Durable host engine for the Postmill Bulk Create "Personalized video" output (PM-17).
 *
 * `services/postmill/bridge/src/hostAdapters.ts` binds the bridge runner to the real render engine but keeps every batch in
 * memory only. This module composes the SAME runner (`createRenderBridgeHost`) with the SAME real collaborators
 * (`buildFactoryProjects`, `createBulkRenderQueue`, `exportPersonalizedVideo`, `settingsForAspect`) and adds the one thing that
 * file cannot: the durable batch store (`bulkBatchStore.ts`).
 *
 *   - every batch the dialog starts is written to a `BatchStore` (IndexedDB in the browser) and every finished MP4 is saved in it,
 *     through the existing `createBatchPersistence`;
 *   - after a page reload `resumeUnfinished()` recovers the batch (a render that was in flight goes back to the queue, finished
 *     files that are still readable are kept and NOT rendered again) and carries on reporting to the same dialog.
 *
 * It does not render, queue or personalise anything itself and never calls a paid service on its own: Hybrid / Full are offered
 * only when the caller gives a `generate` hook (bulkGeneration.ts `createBulkGenerate`), which the runner calls only for a batch
 * whose verified token carries a spend authorization. The batch record keeps the generated rows and the ledger's usage, so a
 * reloaded page resumes rendering without generating (or paying) again. How a finished file is handed back (`upload`) is injected:
 * production passes the storage uploader, QA passes a local sink.
 */
import {
  type BridgeAppId, type StartBatchPayload, type VideoAspect, buildEnvelope,
} from '../../../../../services/postmill/bridge/src/protocol'
import {
  type ExportOptionsLike, type ExportResultLike, type HostRuntime, type QueueFactoryOptions, type QueueLike, type RenderBridgeHost,
  type ReplyTarget, createRenderBridgeHost,
} from '../../../../../services/postmill/bridge/src/runner'
import { type HostVerifier, type HostVerifierConfig, type VerifyResult, createHostVerifier } from '../../../../../services/postmill/bridge/src/verifier'
import { createBulkRenderQueue } from './bulkRenderQueue'
import { buildFactoryProjects, type FactoryMode, type FactoryProject, type FieldMap } from './bulkVideoFactory'
import type { GenerationUsage } from './bulkGeneration'
import { exportPersonalizedVideo } from './webExport'
import { settingsForAspect } from './exportAllAspects'
import type { PreviewInputProps } from './preview/types'
import {
  type BatchPersistence, type BatchRecord, type BatchStore, type RecoverReport,
  createBatchPersistence, createBatchRecord, loadAndRecoverBatch, queueSnapshotOf,
} from './bulkBatchStore'
import { describeMp4 } from './bulkZipExport'

export interface PostmillHostEngineOptions {
  verifier: HostVerifierConfig
  issueToken: HostRuntime<PreviewInputProps>['issueToken']
  masters: Array<{ id: string; label: string }>
  resolveMaster(masterId: string, appId: BridgeAppId): Promise<PreviewInputProps | null>
  /** How a finished MP4 reaches Postmill: must return an https URL the dialog can open. Production: the storage uploader. */
  upload: NonNullable<HostRuntime<PreviewInputProps>['upload']>
  store: BatchStore
  /** This tab's lease owner id (recovery never treats the tab's own items as stale). */
  ownerId?: string
  /** Default: the real in-browser renderer. Tests / fault injection may wrap it. */
  exportVideo?: (o: ExportOptionsLike<PreviewInputProps>) => Promise<ExportResultLike>
  /**
   * QA ONLY. Exact origins whose media URLs are accepted although they are not public https (the existing `extraAllowedOrigins`
   * option of `buildFactoryProjects`). The production caller never passes it.
   */
  extraAllowedOrigins?: readonly string[]
  heartbeatMs?: number
  postTo?: HostRuntime<PreviewInputProps>['postTo']
  onEvent?: HostRuntime<PreviewInputProps>['onEvent']
  /** Hybrid / Full: the ledger-backed generation hook. Omit and the paid modes are not offered. */
  generate?: HostRuntime<PreviewInputProps>['generate']
  /** AG-01: answers Postmill's `channels.request` (see hostAdapters.ts). */
  discoverChannels?: HostRuntime<PreviewInputProps>['discoverChannels']
  /** PUB-02: answers `publish.request` (native Bluesky Publish Now approval). */
  requestNativePublish?: HostRuntime<PreviewInputProps>['requestNativePublish']
  /** PORT-FIX-02 phase 2c: answers `action.request` (approved remote delete of ONE post). */
  requestNativeAction?: HostRuntime<PreviewInputProps>['requestNativeAction']
  onStoreError?: (message: string) => void
  now?: () => number
}

export interface ResumeReport {
  resumed: { batchId: string; pendingItems: number; doneItems: number; recovery: RecoverReport } | null
  skipped: Array<{ batchId: string; reason: string }>
}

interface StartContext { batchId: string; appId: BridgeAppId; origin: string; payload: StartBatchPayload; resume: BatchRecord | null }
interface Built { ctx: StartContext | null; masterId: string; rows: Array<Record<string, unknown>>; map: FieldMap; projects: FactoryProject[]; mode: FactoryMode; generation?: GenerationUsage }

const aspectOfItem = (id: string): string => id.slice(id.lastIndexOf('@') + 1)
const baseOfItem = (id: string): string => id.slice(0, id.lastIndexOf('@'))

export function createPostmillHostEngine(o: PostmillHostEngineOptions) {
  const now = o.now ?? (() => Date.now())
  const ownerId = o.ownerId ?? `tab-${Math.random().toString(36).slice(2, 8)}`
  const inner = createHostVerifier(o.verifier)
  const persistences = new Map<string, BatchPersistence>()
  /** Start messages by identity of their `rows` array: lets buildProjects/createQueue know which batch they serve. */
  const starts = new WeakMap<object, StartContext>()
  /** Messages the engine feeds itself (a resumed batch). Matched by object identity, so a real window message can never be one. */
  const internal = new WeakMap<object, VerifyResult>()
  let pending: Built | null = null

  const verifier: HostVerifier = {
    isOriginAllowed: (origin) => inner.isOriginAllowed(origin),
    async verify(event) {
      if (event.data && typeof event.data === 'object') {
        const own = internal.get(event.data as object)
        if (own) return own
      }
      const result = await inner.verify(event)
      if (result.ok && result.message.type === 'start-batch') {
        const payload = result.message.payload
        starts.set(payload.rows, { batchId: result.message.batchId, appId: result.message.appId, origin: result.origin, payload, resume: null })
      }
      return result
    },
  }

  const exportVideo = o.exportVideo ?? ((x: ExportOptionsLike<PreviewInputProps>) => exportPersonalizedVideo(x) as Promise<ExportResultLike>)
  const storeError = (m: string) => { o.onStoreError?.(m) }

  function createDurableQueue(built: Built, options: QueueFactoryOptions<PreviewInputProps>): QueueLike<PreviewInputProps> {
    const ctx = built.ctx as StartContext
    let persistence: BatchPersistence | null = null
    let previouslyDone = 0
    const queue = createBulkRenderQueue({
      render: options.render as never,
      maxBusyRetries: options.maxBusyRetries, busyDelayMs: options.busyDelayMs, sleep: options.sleep,
      onChange: (items, counts) => { persistence?.onChange(items); options.onChange(items, counts as never) },
    })

    const startPersistence = (batch: BatchRecord) => {
      persistence = createBatchPersistence({
        store: o.store, batch, ownerId, getBlob: (id) => queue.getBlob(id),
        getMeta: (id) => { const s = queue.items().find((i) => i.id === id); return { mimeType: s?.mimeType ?? null, extension: s?.extension ?? null } },
        describeOutput: describeMp4, heartbeatMs: o.heartbeatMs ?? 3000, now, onError: storeError,
      })
      persistences.set(ctx.batchId, persistence)
    }

    return {
      add(items) {
        if (persistence) { queue.add(items); return }
        const byBase = new Map(built.projects.map((p) => [p.id, p]))
        if (ctx.resume) {
          // Resumed after a reload: finished and still-readable items stay finished and are not rendered again.
          const batch = ctx.resume
          const done = new Set(batch.items.filter((i) => i.status === 'done' && i.output).map((i) => i.id))
          previouslyDone = done.size
          queue.add(items.filter((i) => !done.has(i.id)))
          queue.restoreStatuses(queueSnapshotOf(batch))
          startPersistence(batch)
          void o.store.saveBatch(batch).catch((e) => storeError(String(e)))
          return
        }
        queue.add(items)
        const expanded: FactoryProject[] = []
        for (const item of items) {
          const base = byBase.get(baseOfItem(item.id))
          if (!base) continue
          expanded.push({ ...base, id: item.id, idempotencyKey: `${base.idempotencyKey}@${aspectOfItem(item.id)}`, ready: true, duplicateOf: null, issues: [] })
        }
        const settings = items[0]?.inputProps.settings
        const { batch } = createBatchRecord({
          batchId: ctx.batchId, masterId: built.masterId, mode: built.mode, aspect: ctx.payload.aspectRatios.join(','),
          durationSec: settings && settings.fps > 0 ? settings.durationInFrames / settings.fps : null,
          fieldMap: built.map, rows: built.rows, projects: expanded,
          bridge: { appId: ctx.appId, origin: ctx.origin, aspects: [...ctx.payload.aspectRatios] }, ...(built.generation ? { generation: built.generation } : {}), now: now(),
        })
        startPersistence(batch)
        void o.store.saveBatch(batch).catch((e) => storeError(String(e)))
      },
      start: (opts) => queue.start(opts),
      cancel: () => queue.cancel(),
      retry: (ids) => queue.retry(ids),
      isRunning: () => queue.isRunning(),
      items: () => queue.items(),
      counts: () => { const c = queue.counts(); return { ...c, videosRendered: c.videosRendered + previouslyDone } },
    }
  }

  const runtime: HostRuntime<PreviewInputProps> = {
    verifier,
    issueToken: o.issueToken,
    masters: o.masters,
    resolveMaster: o.resolveMaster,
    buildProjects: (masterId, master, rows, map, meta) => {
      const result = buildFactoryProjects(masterId, master, rows, map, o.extraAllowedOrigins ? { extraAllowedOrigins: o.extraAllowedOrigins } : {})
      // createQueue is called right after this, synchronously, for the same batch.
      pending = { ctx: starts.get(rows) ?? null, masterId, rows, map, projects: result.projects, mode: meta?.mode ?? 'free', ...(meta?.generation ? { generation: meta.generation as GenerationUsage } : {}) }
      return result
    },
    reshapeAspect: (inputProps, aspect: VideoAspect) => ({ ...inputProps, settings: settingsForAspect(inputProps.settings, aspect) }),
    createQueue: (options) => {
      const built = pending
      pending = null
      if (!built?.ctx) {
        // A batch we cannot name cannot be stored; it still renders (as hostAdapters does) but is not durable.
        return createBulkRenderQueue({ render: options.render as never, onChange: options.onChange as never, maxBusyRetries: options.maxBusyRetries, busyDelayMs: options.busyDelayMs, sleep: options.sleep }) as never
      }
      return createDurableQueue(built, options)
    },
    exportVideo,
    upload: o.upload,
    postTo: o.postTo ?? ((source, message, origin) => (source as Window).postMessage(message, origin)),
    onEvent: o.onEvent,
    discoverChannels: o.discoverChannels,
    requestNativePublish: o.requestNativePublish,
    requestNativeAction: o.requestNativeAction, // PORT-FIX-02 phase 2c: answers `action.request`
    // Generation returns a new rows array; the engine finds its batch context by the identity of the rows it builds from.
    generate: o.generate ? async (ctx) => {
      const out = await o.generate!(ctx)
      const start = starts.get(ctx.rows)
      if (out.ok && start) starts.set(out.rows, start)
      return out
    } : undefined,
    now: o.now,
  }
  const host: RenderBridgeHost = createRenderBridgeHost(runtime)

  return {
    host,
    attach: (win: Parameters<RenderBridgeHost['attach']>[0]) => host.attach(win),
    /** Resolves when every write the batches have made so far is stored. */
    async flush(): Promise<void> { await Promise.all([...persistences.values()].map((p) => p.flush())) },
    persistence: (batchId: string) => persistences.get(batchId) ?? null,
    persistenceErrors: () => [...persistences.values()].flatMap((p) => p.errors()),
    /**
     * After a page reload: find the newest unfinished batch of this bridge in the store, recover it and carry on rendering what is
     * left, reporting to `reattach(...)`'s window (the Postmill dialog that is still open). A Hybrid / Full batch resumes too: its rows
     * already hold the generated asset URLs, so it is resumed as a render-only batch and never generates (or pays) again. A batch with
     * nothing left to render (finished, cancelled or failed rows only) is left alone.
     */
    async resumeUnfinished(opts: { reattach: (meta: { batchId: string; appId: BridgeAppId; origin: string }) => ReplyTarget | null }): Promise<ResumeReport> {
      const report: ResumeReport = { resumed: null, skipped: [] }
      const summaries = (await o.store.listBatches()).sort((a, b) => b.updatedAt - a.updatedAt)
      for (const s of summaries) {
        const loaded = await o.store.loadBatch(s.batchId)
        if (!loaded?.bridge) continue
        if (!loaded.items.some((i) => i.status === 'queued' || i.status === 'rendering')) continue
        const meta = { batchId: loaded.batchId, appId: loaded.bridge.appId, origin: loaded.bridge.origin }
        const target = opts.reattach(meta)
        if (!target) { report.skipped.push({ batchId: s.batchId, reason: 'no window to report to' }); continue }
        const recovered = await loadAndRecoverBatch(o.store, s.batchId, { ownerId, staleAfterMs: 0 })
        if (!recovered) continue
        const batch = recovered.batch
        const payload: StartBatchPayload = {
          masterId: batch.masterId, mode: 'free', aspectRatios: batch.bridge!.aspects as VideoAspect[],
          fieldMap: batch.fieldMap as StartBatchPayload['fieldMap'], rows: batch.rows,
        }
        const message = buildEnvelope('start-batch', meta.appId, meta.batchId, payload, { now: now() })
        starts.set(message.payload.rows, { ...meta, payload: message.payload, resume: batch })
        const data = {}
        internal.set(data, { ok: true, message: message as never, claims: null, origin: meta.origin })
        await host.handleEvent({ origin: meta.origin, data, source: target.source })
        const pendingItems = batch.items.filter((i) => i.status === 'queued').length
        report.resumed = { batchId: meta.batchId, pendingItems, doneItems: batch.items.filter((i) => i.status === 'done').length, recovery: recovered.report }
        break
      }
      return report
    },
    whenIdle: () => host.whenIdle(),
    dispose: () => host.dispose(),
  }
}

export type PostmillHostEngine = ReturnType<typeof createPostmillHostEngine>
