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
  type ReplyTarget, type SavedProjectResult, createRenderBridgeHost,
} from '../../../../../services/postmill/bridge/src/runner'
import { type HostVerifier, type HostVerifierConfig, type VerifyResult, createHostVerifier } from '../../../../../services/postmill/bridge/src/verifier'
import { createBulkRenderQueue } from './bulkRenderQueue'
import { buildFactoryProjects, type FactoryMode, type FactoryProject, type FieldMap } from './bulkVideoFactory'
import type { GenerationUsage } from './bulkGeneration'
import { exportPersonalizedVideo } from './webExport'
import { settingsForAspect } from './exportAllAspects'
import { withTextColumns } from './preview/textColumn'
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
  /**
   * One editable SmartVideo project per row (bulkProjects.ts `createSaveBulkProjects`). The engine remembers each saved project in the batch
   * record, so a resumed batch does not save (or look up) them again. Omit and the batch has videos only.
   */
  saveProjects?: HostRuntime<PreviewInputProps>['saveProjects']
  onStoreError?: (message: string) => void
  now?: () => number
}

/** Said in the batch panel when a stored batch cannot continue because the saved video it was made from no longer exists. */
export const MASTER_GONE_TEXT = 'The saved video this batch was made from has been deleted, so its remaining videos cannot be rendered. The projects and videos already made are kept.'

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
  /**
   * While a stored batch is being re-opened its master must be accepted even when the catalog no longer lists it: the catalog is the
   * customer's newest MAX_MASTERS saved projects, and a 50+ row Bulk Create adds that many newer projects (the batch's own rows), which
   * pushes the master out of the list. Without this the runner answers `unknown-master`, the answer goes to nobody (no dialog after a
   * reload) and the batch never resumes. Only the one batch's master is added, only for the duration of the re-open.
   */
  let resumingMaster: { id: string; label: string } | null = null
  /**
   * Why a stored batch could not be re-opened, by batch id, for the batch panel to say in plain words (the runner's own error goes to the
   * dialog window, and after a reload there is none). Today the only reason is that the master video was deleted.
   */
  const problems = new Map<string, string>()
  let masterMissing = false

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

  /** Keeps the https link of each uploaded video in the batch record (a reloaded page can still offer "Open video"). */
  const upload: NonNullable<HostRuntime<PreviewInputProps>['upload']> = async (blob, meta) => {
    const out = await o.upload(blob, meta)
    const persistence = persistences.get(meta.batchId)
    const suffix = `@${meta.aspect}`
    persistence?.update((b) => ({
      ...b,
      items: b.items.map((i) => (i.rowIndex === meta.rowIndex && i.id.endsWith(suffix) ? { ...i, delivery: { url: out.url, ...(out.downloadUrl ? { downloadUrl: out.downloadUrl } : {}) } } : i)),
    }))
    return out
  }

  const saveProjects: HostRuntime<PreviewInputProps>['saveProjects'] = o.saveProjects ? async (ctx) => {
    const persistence = persistences.get(ctx.batchId)
    const known = new Map((persistence?.current().projects ?? []).filter((p) => p.savedId).map((p) => [p.rowIndex, p]))
    const results: SavedProjectResult[] = []
    const remember = (r: SavedProjectResult) => {
      if (!r.projectId) return
      persistence?.update((b) => ({ ...b, projects: b.projects.map((p) => (p.rowIndex === r.rowIndex ? { ...p, savedId: r.projectId!, projectUrl: r.projectUrl } : p)) }))
    }
    // A resumed batch already has these: report them again without asking the store.
    const todo = ctx.projects.filter((p) => {
      const have = known.get(p.rowIndex)
      if (!have) return true
      const r = { rowIndex: p.rowIndex, projectId: have.savedId!, projectUrl: have.projectUrl ?? null }
      results.push(r); ctx.onSaved(r)
      return false
    })
    if (todo.length > 0) {
      const saved = await o.saveProjects!({ ...ctx, projects: todo, onSaved: (r) => { remember(r); ctx.onSaved(r) } })
      for (const r of saved) { remember(r); if (!results.some((x) => x.rowIndex === r.rowIndex)) results.push(r) }
    }
    return results
  } : undefined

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
        // Without `renderFirst` every row is approved from the start (the original behaviour); otherwise only rows the person approves render.
        batch.renderAll = ctx.payload.renderFirst === undefined && ctx.payload.renderRows === undefined
        startPersistence(batch)
        void o.store.saveBatch(batch).catch((e) => storeError(String(e)))
      },
      start: (opts) => {
        // Rendering an item is the person's approval of it: remember which rows were approved, so a reload resumes only those.
        const ids = opts?.ids ? new Set(opts.ids) : null
        persistence?.update((b) => ({ ...b, items: b.items.map((i) => (i.status === 'queued' && (!ids || ids.has(i.id)) ? { ...i, approved: true } : i)) }))
        return queue.start(opts)
      },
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
    get masters() { return resumingMaster && !o.masters.some((m) => m.id === resumingMaster!.id) ? [...o.masters, resumingMaster] : o.masters },
    resolveMaster: async (id, appId) => {
      const found = await o.resolveMaster(id, appId)
      if (found === null && resumingMaster?.id === id) masterMissing = true
      return found
    },
    buildProjects: (masterId, master, rows, map, meta) => {
      const result = buildFactoryProjects(masterId, master, rows, map, o.extraAllowedOrigins ? { extraAllowedOrigins: o.extraAllowedOrigins } : {})
      // createQueue is called right after this, synchronously, for the same batch.
      pending = { ctx: starts.get(rows) ?? null, masterId, rows, map, projects: result.projects, mode: meta?.mode ?? 'free', ...(meta?.generation ? { generation: meta.generation as GenerationUsage } : {}) }
      return result
    },
    reshapeAspect: (inputProps, aspect: VideoAspect) => ({ ...inputProps, settings: withTextColumns(settingsForAspect(inputProps.settings, aspect)) }),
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
    upload,
    saveProjects,
    // A resumed batch has no dialog window to report to (source null): it still renders and saves, it just has nobody to tell.
    postTo: o.postTo ?? ((source, message, origin) => { if (source) (source as Window).postMessage(message, origin) }),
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

  /** Rows the person approved for rendering, or undefined when every row was (every older batch). */
  const approvedRowsOf = (b: BatchRecord): number[] | undefined => (b.renderAll === false ? [...new Set(b.items.filter((i) => i.approved).map((i) => i.rowIndex))] : undefined)
  const needsRender = (b: BatchRecord): boolean => b.items.some((i) => (i.status === 'queued' || i.status === 'rendering') && (b.renderAll !== false || i.approved === true))
  const needsProjects = (b: BatchRecord): boolean => !!o.saveProjects && b.projects.some((p) => p.ready && !p.duplicateOf && !p.savedId)

  /** Recovers a stored batch and feeds the host the same `start-batch` the dialog once sent (verified internally, matched by identity). */
  async function reopen(batchId: string, target: ReplyTarget, renderRows: number[] | undefined): Promise<ResumeReport['resumed']> {
    const recovered = await loadAndRecoverBatch(o.store, batchId, { ownerId, staleAfterMs: 0 })
    if (!recovered?.batch.bridge) return null
    const batch = recovered.batch
    const meta = { batchId: batch.batchId, appId: batch.bridge!.appId, origin: batch.bridge!.origin }
    const payload: StartBatchPayload = {
      masterId: batch.masterId, mode: 'free', aspectRatios: batch.bridge!.aspects as VideoAspect[],
      fieldMap: batch.fieldMap as StartBatchPayload['fieldMap'], rows: batch.rows,
      ...(renderRows !== undefined ? { renderRows } : {}),
    }
    const message = buildEnvelope('start-batch', meta.appId, meta.batchId, payload, { now: now() })
    starts.set(message.payload.rows, { ...meta, payload: message.payload, resume: batch })
    const data = {}
    internal.set(data, { ok: true, message: message as never, claims: null, origin: meta.origin })
    resumingMaster = { id: batch.masterId, label: 'Saved master' }
    masterMissing = false
    try { await host.handleEvent({ origin: meta.origin, data, source: target.source }) } finally { resumingMaster = null }
    if (!host.control.has(meta.batchId)) {
      if (masterMissing) problems.set(meta.batchId, MASTER_GONE_TEXT)
      return null
    }
    problems.delete(meta.batchId)
    return { batchId: meta.batchId, pendingItems: batch.items.filter((i) => i.status === 'queued').length, doneItems: batch.items.filter((i) => i.status === 'done').length, recovery: recovered.report }
  }


  /**
   * One batch renders at a time (the renderer is single-flight). `resume` starts a stored batch that is not running: now when nothing else
   * is rendering, otherwise it waits in a short queue and starts by itself when the batch in front finishes. Only the newest unfinished batch is
   * resumed automatically after a reload (`resumeUnfinished`); every other one is resumed by this, from the batch panel's Resume button.
   */
  const resumeQueue: string[] = []
  let draining = false
  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
  /** Rows of a stored batch that should render when it is resumed: queued items the person approved (every queued item of an older batch). */
  const rowsToResume = (b: BatchRecord): number[] => [...new Set(b.items.filter((i) => i.status === 'queued' && (b.renderAll !== false || i.approved === true)).map((i) => i.rowIndex))].sort((a, c) => a - c)

  async function startResume(batchId: string): Promise<{ ok: true } | { ok: false; busy?: boolean; error?: string }> {
    const loaded = await o.store.loadBatch(batchId)
    if (!loaded?.bridge) return { ok: false, error: 'That batch could not be reopened.' }
    if (!needsRender(loaded) && !needsProjects(loaded)) return { ok: false, error: 'Nothing is left to render in that batch.' }
    if (host.control.busy()) return { ok: false, busy: true }
    if (!host.control.has(batchId)) {
      const done = await reopen(batchId, { source: null, origin: loaded.bridge.origin }, approvedRowsOf(loaded))
      if (done) return { ok: true }
      return host.control.busy() ? { ok: false, busy: true } : { ok: false, error: problems.get(batchId) ?? 'That batch could not be reopened.' }
    }
    // Already held by the host (adopted or finished earlier): start its queued, approved rows. Nothing that is done or failed runs again.
    const live = persistences.get(batchId)?.current() ?? loaded
    const rows = rowsToResume(live)
    if (rows.length === 0) return { ok: false, error: 'Nothing is left to render in that batch.' }
    const r = host.control.renderRows(batchId, { rowIndexes: rows })
    if (r.ok) return { ok: true }
    return host.control.busy() ? { ok: false, busy: true } : { ok: false, error: r.error ?? 'That did not start.' }
  }

  async function drainResumeQueue(): Promise<void> {
    if (draining) return
    draining = true
    try {
      while (resumeQueue.length > 0) {
        await host.whenIdle()
        const id = resumeQueue[0]
        const r = await startResume(id).catch(() => ({ ok: false as const, error: 'That batch could not be reopened.' }))
        if (!r.ok && r.busy) { await sleep(400); continue }
        resumeQueue.shift()
      }
    } finally { draining = false }
  }

  /** A batch written before "Render next N" existed has no `renderAll`; the first time the person renders only some of its rows, the rest become "not rendered yet" like a new batch's. */
  const markExplicitRendering = (batchId: string) => {
    persistences.get(batchId)?.update((b) => (b.renderAll === undefined ? { ...b, renderAll: false, items: b.items.map((i) => (i.status === 'rendering' || i.approved ? { ...i, approved: true } : i)) } : b))
  }
  const control: RenderBridgeHost['control'] = {
    ...host.control,
    renderRows: (batchId, p) => { const r = host.control.renderRows(batchId, p); if (r.ok) markExplicitRendering(batchId); return r },
  }

  return {
    host,
    attach: (win: Parameters<RenderBridgeHost['attach']>[0]) => host.attach(win),
    /** Resolves when every write the batches have made so far is stored. */
    async flush(): Promise<void> { await Promise.all([...persistences.values()].map((p) => p.flush())) },
    /** Plain-language reason a stored batch could not be re-opened (null when it was, or was never tried). */
    problem: (batchId: string): string | null => problems.get(batchId) ?? null,
    persistence: (batchId: string) => persistences.get(batchId) ?? null,
    persistenceErrors: () => [...persistences.values()].flatMap((p) => p.errors()),
    /**
     * After a page reload: find the newest unfinished batch of this bridge in the store, recover it and carry on rendering what is
     * left, reporting to `reattach(...)`'s window (the Postmill dialog that is still open, or none: the batch panel shows it). Only rows
     * the person had approved for rendering resume; rows that only have a project keep waiting. A finished row is never rendered or
     * uploaded again. A Hybrid / Full batch resumes too: its rows already hold the generated asset URLs, so it is resumed as a
     * render-only batch and never generates (or pays) again. A batch with nothing left to render or save is left alone.
     */
    async resumeUnfinished(opts: { reattach: (meta: { batchId: string; appId: BridgeAppId; origin: string }) => ReplyTarget | null }): Promise<ResumeReport> {
      const report: ResumeReport = { resumed: null, skipped: [] }
      const summaries = (await o.store.listBatches()).sort((a, b) => b.updatedAt - a.updatedAt)
      for (const s of summaries) {
        const loaded = await o.store.loadBatch(s.batchId)
        if (!loaded?.bridge) continue
        if (host.control.has(loaded.batchId)) continue
        if (!needsRender(loaded) && !needsProjects(loaded)) continue
        const meta = { batchId: loaded.batchId, appId: loaded.bridge.appId, origin: loaded.bridge.origin }
        const target = opts.reattach(meta)
        if (!target) { report.skipped.push({ batchId: s.batchId, reason: 'no window to report to' }); continue }
        const done = await reopen(s.batchId, target, approvedRowsOf(loaded))
        if (!done) { report.skipped.push({ batchId: s.batchId, reason: problems.get(s.batchId) ?? 'could not be re-opened' }); continue }
        report.resumed = done
        break
      }
      return report
    },
    /**
     * Loads a stored batch into the host WITHOUT rendering anything (the batch panel's Retry / Render buttons need the batch to be known to
     * the runner). Finished rows stay finished, failed and cancelled rows keep their state, projects that already exist are not saved again.
     */
    async adopt(batchId: string, target: ReplyTarget = { source: null, origin: '' }): Promise<boolean> {
      if (host.control.has(batchId)) return true
      const loaded = await o.store.loadBatch(batchId)
      if (!loaded?.bridge) return false
      return !!(await reopen(batchId, { source: target.source, origin: loaded.bridge.origin }, []))
    },
    /** The host's own controls for a batch it holds (cancel / retry / render more rows): the batch panel's buttons. */
    control,
    /** True while any batch is rendering (one at a time). */
    busy: (): boolean => host.control.busy(),
    /** True while this batch is rendering or saving its projects. */
    running: (batchId: string): boolean => host.control.running(batchId),
    /** Resume a stored batch that is not running: starts now, or (`queued`) when the batch that is rendering has finished. Never runs two at once. */
    async resume(batchId: string): Promise<{ ok: boolean; queued?: boolean; error?: string }> {
      if (resumeQueue.includes(batchId)) return { ok: true, queued: true }
      const r = await startResume(batchId)
      if (r.ok) return { ok: true }
      if (r.busy) { resumeQueue.push(batchId); void drainResumeQueue(); return { ok: true, queued: true } }
      return { ok: false, error: r.error }
    },
    /** True while this batch waits for the batch in front of it to finish. */
    queued: (batchId: string): boolean => resumeQueue.includes(batchId),
    /** Take a batch out of the waiting line. */
    unqueue: (batchId: string): void => { const i = resumeQueue.indexOf(batchId); if (i >= 0) resumeQueue.splice(i, 1) },
    whenIdle: () => host.whenIdle(),
    dispose: () => host.dispose(),
  }
}

export type PostmillHostEngine = ReturnType<typeof createPostmillHostEngine>
