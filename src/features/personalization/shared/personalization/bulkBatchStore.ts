/**
 * Durable state for a bulk video batch (PM-18 / PM-26), built ON the existing queue and factory.
 *
 * `bulkRenderQueue` keeps everything in memory (its `save()` snapshot says "Blobs are not stored, so rendered items go
 * back to queued"). This module adds the missing persistence layer without a new render engine:
 *   - a `BatchStore` interface with an IndexedDB implementation (browser) and an in-memory one (tests, SSR);
 *   - a `BatchRecord`: the CSV rows, the field map, one record per project (fingerprint, status, attempts, output ref);
 *   - finished MP4 blobs saved in the store, so a refresh keeps completed outputs and only the rest is re-queued;
 *   - `recoverBatch`: items stuck `rendering` after a refresh/crash go back to `queued`, a `done` item whose file is gone is
 *     re-queued instead of being reported as a video, and a lease/heartbeat stops one tab stealing another tab's live job;
 *   - duplicate prevention by project fingerprint (the factory's `idempotencyKey`).
 *
 * It renders nothing and never calls a paid service. It imports only types from the queue/factory plus `readCell`.
 */
import type { BulkItemState, BulkItemStatus, BulkQueueSnapshot } from './bulkRenderQueue'
import { readCell, type FactoryMode, type FactoryProject, type FieldMap } from './bulkVideoFactory'
import type { GenerationUsage } from './bulkGeneration'

export type BatchItemStatus = BulkItemStatus

export interface BatchOutputRef {
  /** Key of the blob inside the store. */
  key: string
  mimeType: string
  extension: string
  bytes: number
  sha256: string
  /** Measured from the saved file when the caller could (a media element), else null. Never guessed. */
  durationSec: number | null
  width: number | null
  height: number | null
}

export interface BatchItemRecord {
  /** The project id: the same id the render queue uses. */
  id: string
  rowIndex: number
  label: string
  /** The project's fingerprint (factory `idempotencyKey`): the duplicate-prevention key. */
  fingerprint: string
  status: BatchItemStatus
  attempts: number
  error: string | null
  output: BatchOutputRef | null
  startedAt: number | null
  finishedAt: number | null
  /** Time of the latest successful render of this item. */
  renderMs: number | null
  /** Which tab/session holds this item while it renders, and when it last proved it was alive. */
  leaseOwner: string | null
  heartbeatAt: number | null
  /** How many times a refresh/crash found this item mid-render and put it back in the queue. */
  interruptions: number
  /** Provenance / credit lines that must travel with the output (licensed images, music...). */
  credits: string[]
  /**
   * Postmill Bulk Create: the person approved this row for rendering (a batch can hold projects that wait for approval). Absent on
   * batches made before approval existed: those render everything, as they always did.
   */
  approved?: boolean
  /** The durable https link the finished video was uploaded to, kept so a reloaded page can still offer "Open video". */
  delivery?: { url: string; downloadUrl?: string }
}

export interface BatchProjectRecord {
  id: string
  idempotencyKey: string
  rowIndex: number
  label: string
  ready: boolean
  duplicateOf: string | null
  issues: string[]
  /** Bulk Create: the saved SmartVideo project (a `personalization_saved_projects` row id) made for this row, once it exists. */
  savedId?: string
  /** The link that opens that project in the editor. */
  projectUrl?: string | null
}

/**
 * Set by the Postmill Bulk Create host engine (postmillHostEngine.ts): where the batch came from, so a reloaded host page can
 * resume it and keep reporting to the same dialog. Absent for batches made by other callers.
 */
export interface BatchBridgeMeta {
  appId: 'smartvid' | 'go'
  /** The Postmill origin that started the batch (results are posted back only to this origin). */
  origin: string
  /** Aspect ratios requested by the dialog; the queue item ids are `<project id>@<aspect>`. */
  aspects: string[]
}

export interface BatchRecord {
  version: 1
  batchId: string
  masterId: string
  createdAt: number
  updatedAt: number
  mode: FactoryMode
  aspect: string
  /** Nominal duration of every output (settings.durationInFrames / fps), or null if unknown. */
  durationSec: number | null
  fieldMap: FieldMap
  rows: Array<Record<string, string>>
  projects: BatchProjectRecord[]
  /** One per ready, non-duplicate project, in row order. */
  items: BatchItemRecord[]
  /** Hybrid / Full only: what the approved generation did before rendering (calls, reuse, estimated spend, limits). Absent in Free mode. */
  generation?: GenerationUsage
  /** Only for batches started through the Postmill bridge. */
  bridge?: BatchBridgeMeta
  /** Bridge batches: every row was approved for rendering when the batch started (no `renderFirst`), so a resume renders them all. */
  renderAll?: boolean
}

export interface BatchSummary {
  batchId: string
  masterId: string
  createdAt: number
  updatedAt: number
  projects: number
  items: number
  done: number
}

export interface BatchStore {
  saveBatch(batch: BatchRecord): Promise<void>
  loadBatch(batchId: string): Promise<BatchRecord | null>
  listBatches(): Promise<BatchSummary[]>
  /** Removes the batch and every output saved for it. */
  deleteBatch(batchId: string): Promise<void>
  putOutput(key: string, blob: Blob): Promise<void>
  getOutput(key: string): Promise<Blob | null>
  hasOutput(key: string): Promise<boolean>
  deleteOutput(key: string): Promise<void>
}

export const outputKey = (batchId: string, itemId: string): string => `${batchId}|${itemId}`

const summarize = (b: BatchRecord): BatchSummary => ({
  batchId: b.batchId, masterId: b.masterId, createdAt: b.createdAt, updatedAt: b.updatedAt,
  projects: b.projects.length, items: b.items.length, done: b.items.filter((i) => i.status === 'done' && i.output).length,
})

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

// ---- Stores ---------------------------------------------------------------------------------------------------------

/** In-memory store. Batches are JSON-cloned on save/load, so it behaves like real storage (no shared references). */
export function createMemoryBatchStore(): BatchStore & { sizeBytes(): number } {
  const batches = new Map<string, string>()
  const outputs = new Map<string, Blob>()
  return {
    async saveBatch(b) { batches.set(b.batchId, JSON.stringify(b)) },
    async loadBatch(id) { const raw = batches.get(id); return raw ? (JSON.parse(raw) as BatchRecord) : null },
    async listBatches() { return [...batches.values()].map((raw) => summarize(JSON.parse(raw) as BatchRecord)) },
    async deleteBatch(id) { batches.delete(id); for (const k of [...outputs.keys()]) if (k.startsWith(`${id}|`)) outputs.delete(k) },
    async putOutput(key, blob) { outputs.set(key, blob) },
    async getOutput(key) { return outputs.get(key) ?? null },
    async hasOutput(key) { return outputs.has(key) },
    async deleteOutput(key) { outputs.delete(key) },
    sizeBytes: () => [...outputs.values()].reduce((n, b) => n + b.size, 0),
  }
}

export const BATCH_DB_NAME = 'smartvideo-bulk-batches'
const DB_VERSION = 1
const BATCHES = 'batches'
const OUTPUTS = 'outputs'

const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed')) })
const txDone = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed')); tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
})

/**
 * IndexedDB store (browser). `factory` and `dbName` are injectable so tests can isolate a database. Blobs are stored as
 * structured-clone Blobs, so a 100-video batch is bounded by browser storage quota, not by memory.
 */
export function createIndexedDbBatchStore(options: { factory?: IDBFactory, dbName?: string } = {}): BatchStore {
  const factory = options.factory ?? (typeof indexedDB !== 'undefined' ? indexedDB : undefined)
  if (!factory) throw new Error('IndexedDB is not available in this environment; use createMemoryBatchStore().')
  const dbName = options.dbName ?? BATCH_DB_NAME
  let dbPromise: Promise<IDBDatabase> | null = null
  const open = (): Promise<IDBDatabase> => {
    dbPromise ??= new Promise((resolve, reject) => {
      const r = factory.open(dbName, DB_VERSION)
      r.onupgradeneeded = () => {
        const db = r.result
        if (!db.objectStoreNames.contains(BATCHES)) db.createObjectStore(BATCHES, { keyPath: 'batchId' })
        if (!db.objectStoreNames.contains(OUTPUTS)) db.createObjectStore(OUTPUTS)
      }
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => { dbPromise = null; reject(r.error ?? new Error('Could not open IndexedDB')) }
    })
    return dbPromise
  }
  return {
    async saveBatch(b) { const db = await open(); const tx = db.transaction(BATCHES, 'readwrite'); tx.objectStore(BATCHES).put(clone(b)); await txDone(tx) },
    async loadBatch(id) { const db = await open(); const v = await req(db.transaction(BATCHES).objectStore(BATCHES).get(id)); return v ? (v as BatchRecord) : null },
    async listBatches() { const db = await open(); const all = await req(db.transaction(BATCHES).objectStore(BATCHES).getAll()); return (all as BatchRecord[]).map(summarize) },
    async deleteBatch(id) {
      const db = await open()
      const tx = db.transaction([BATCHES, OUTPUTS], 'readwrite')
      tx.objectStore(BATCHES).delete(id)
      // Keys are `${batchId}|${itemId}`: delete the range ["id|", "id|￿"].
      tx.objectStore(OUTPUTS).delete(IDBKeyRange.bound(`${id}|`, `${id}|￿`))
      await txDone(tx)
    },
    async putOutput(key, blob) { const db = await open(); const tx = db.transaction(OUTPUTS, 'readwrite'); tx.objectStore(OUTPUTS).put(blob, key); await txDone(tx) },
    async getOutput(key) { const db = await open(); const v = await req(db.transaction(OUTPUTS).objectStore(OUTPUTS).get(key)); return v instanceof Blob ? v : null },
    async hasOutput(key) { const db = await open(); return (await req(db.transaction(OUTPUTS).objectStore(OUTPUTS).count(key))) > 0 },
    async deleteOutput(key) { const db = await open(); const tx = db.transaction(OUTPUTS, 'readwrite'); tx.objectStore(OUTPUTS).delete(key); await txDone(tx) },
  }
}

/** IndexedDB in a browser, memory otherwise (tests, SSR, private modes that refuse IndexedDB). */
export function createDefaultBatchStore(): BatchStore {
  try { return createIndexedDbBatchStore() } catch { return createMemoryBatchStore() }
}

// ---- Hashing --------------------------------------------------------------------------------------------------------

const toHex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Bytes of a blob. `Blob.arrayBuffer` is missing in some test DOMs (jsdom), so fall back to FileReader. */
export async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer())
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer))
    r.onerror = () => reject(r.error ?? new Error('Could not read the blob'))
    r.readAsArrayBuffer(blob)
  })
}

/** SHA-256 of a blob/bytes (Web Crypto: available in browsers on https/localhost and in Node 20+). */
export async function sha256Hex(data: Blob | Uint8Array): Promise<string> {
  const raw = data instanceof Blob ? await readBlobBytes(data) : data
  const bytes = new Uint8Array(raw.length) // own-realm copy: Web Crypto rejects views from another JS realm (jsdom)
  bytes.set(raw)
  return toHex(await crypto.subtle.digest('SHA-256', bytes))
}

// ---- Building and merging a batch -----------------------------------------------------------------------------------

const newItem = (p: FactoryProject): BatchItemRecord => ({
  id: p.id, rowIndex: p.rowIndex, label: p.label, fingerprint: p.idempotencyKey, status: 'queued', attempts: 0, error: null, output: null,
  startedAt: null, finishedAt: null, renderMs: null, leaseOwner: null, heartbeatAt: null, interruptions: 0, credits: [],
})

const projectRecord = (p: FactoryProject): BatchProjectRecord => ({
  id: p.id, idempotencyKey: p.idempotencyKey, rowIndex: p.rowIndex, label: p.label, ready: p.ready, duplicateOf: p.duplicateOf, issues: p.issues.map((i) => i.message),
})

export interface MergeResult { batch: BatchRecord; added: number; skippedDuplicates: number; skippedNotReady: number }

/**
 * Add factory projects to a batch. A project whose fingerprint is already an item in the batch is NOT added again, so a
 * double click, a re-import of the same CSV or a refresh never creates a second project or a second render. Projects that
 * are not ready (invalid row, in-file duplicate) are recorded as projects but get no render item.
 */
export function mergeProjects(batch: BatchRecord, projects: FactoryProject[], now: number): MergeResult {
  const known = new Set(batch.items.map((i) => i.fingerprint))
  const knownProjects = new Set(batch.projects.map((p) => p.id))
  const items = [...batch.items]
  const recorded = [...batch.projects]
  let added = 0, skippedDuplicates = 0, skippedNotReady = 0
  for (const p of projects) {
    if (!p.ready) { skippedNotReady++; if (!knownProjects.has(p.id)) { recorded.push(projectRecord(p)); knownProjects.add(p.id) } continue }
    if (known.has(p.idempotencyKey)) { skippedDuplicates++; continue }
    known.add(p.idempotencyKey)
    knownProjects.add(p.id)
    recorded.push(projectRecord(p))
    items.push(newItem(p))
    added++
  }
  return { batch: { ...batch, projects: recorded, items, updatedAt: now }, added, skippedDuplicates, skippedNotReady }
}

export interface CreateBatchInput {
  batchId: string
  masterId: string
  mode?: FactoryMode
  aspect: string
  durationSec?: number | null
  fieldMap: FieldMap
  rows: Array<Record<string, unknown>>
  projects: FactoryProject[]
  bridge?: BatchBridgeMeta
  generation?: GenerationUsage
  now?: number
}

export function createBatchRecord(input: CreateBatchInput): MergeResult {
  const now = input.now ?? Date.now()
  const empty: BatchRecord = {
    version: 1, batchId: input.batchId, masterId: input.masterId, createdAt: now, updatedAt: now, mode: input.mode ?? 'free', aspect: input.aspect,
    durationSec: input.durationSec ?? null, fieldMap: input.fieldMap, rows: input.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, readCell(v)]))),
    projects: [], items: [], ...(input.bridge ? { bridge: input.bridge } : {}), ...(input.generation ? { generation: input.generation } : {}),
  }
  return mergeProjects(empty, input.projects, now)
}

// ---- Recovery -------------------------------------------------------------------------------------------------------

export interface RecoverOptions {
  /** This session's owner id. Items it leases itself are never treated as stale. */
  ownerId?: string
  now?: number
  /**
   * A `rendering` item held by ANOTHER owner is stale once its heartbeat is this old. 0 = a refresh/crash recovery where no
   * other tab is rendering this batch (every foreign lease is dead). Default 120 s so a second tab does not steal a live job.
   */
  staleAfterMs?: number
}

export interface RecoverReport {
  /** Items found `rendering` with a dead/stale lease and put back in the queue. */
  requeuedFromRendering: string[]
  /** Items marked done whose saved file is missing; re-queued rather than reported as a video. */
  requeuedMissingOutput: string[]
  /** Items still `rendering` under a live lease of another tab: left alone. */
  liveElsewhere: string[]
  /** Completed items whose saved output is intact. */
  preserved: number
}

/** Pure part of recovery: `hasOutput` says which saved files still exist. */
export function recoverBatch(batch: BatchRecord, hasOutput: (item: BatchItemRecord) => boolean, opts: RecoverOptions = {}): { batch: BatchRecord, report: RecoverReport } {
  const now = opts.now ?? Date.now()
  const staleAfter = opts.staleAfterMs ?? 120_000
  const report: RecoverReport = { requeuedFromRendering: [], requeuedMissingOutput: [], liveElsewhere: [], preserved: 0 }
  const items = batch.items.map((it): BatchItemRecord => {
    if (it.status === 'rendering') {
      const mine = !!opts.ownerId && it.leaseOwner === opts.ownerId
      const age = it.heartbeatAt === null ? Infinity : now - it.heartbeatAt
      if (!mine && age < staleAfter && staleAfter > 0) { report.liveElsewhere.push(it.id); return it }
      report.requeuedFromRendering.push(it.id)
      return { ...it, status: 'queued', leaseOwner: null, heartbeatAt: null, interruptions: it.interruptions + 1, error: null }
    }
    if (it.status === 'done') {
      if (it.output && hasOutput(it)) { report.preserved++; return it }
      report.requeuedMissingOutput.push(it.id)
      return { ...it, status: 'queued', output: null, finishedAt: null, renderMs: null, error: null }
    }
    return it
  })
  return { batch: { ...batch, items, updatedAt: now }, report }
}

export type OutputCheck = 'exists' | 'readable' | 'hash'

/**
 * Is a saved output really usable? `exists`: the store has the key. `readable` (default): the blob can be fetched, has the size
 * recorded when it was saved, and its first and last bytes can be read (catches a browser that lost the blob's backing data,
 * which `exists` cannot see). `hash`: the whole file is re-hashed against the saved sha256.
 */
export async function outputIsUsable(store: BatchStore, item: BatchItemRecord, check: OutputCheck = 'readable'): Promise<boolean> {
  const ref = item.output
  if (!ref) return false
  try {
    if (check === 'exists') return await store.hasOutput(ref.key)
    const blob = await store.getOutput(ref.key)
    if (!blob || blob.size !== ref.bytes) return false
    if (check === 'hash') return (await sha256Hex(blob)) === ref.sha256
    await readBlobBytes(blob.slice(0, 16)); await readBlobBytes(blob.slice(Math.max(0, blob.size - 16)))
    return true
  } catch { return false }
}

/** Load a batch, check its saved files, and apply `recoverBatch`. The result is saved so the recovery is itself durable. */
export async function loadAndRecoverBatch(store: BatchStore, batchId: string, opts: RecoverOptions & { check?: OutputCheck } = {}): Promise<{ batch: BatchRecord, report: RecoverReport } | null> {
  const loaded = await store.loadBatch(batchId)
  if (!loaded) return null
  const present = new Set<string>()
  for (const it of loaded.items) if (it.status === 'done' && it.output && await outputIsUsable(store, it, opts.check ?? 'readable')) present.add(it.id)
  const result = recoverBatch(loaded, (it) => present.has(it.id), opts)
  await store.saveBatch(result.batch)
  return result
}

/** Items that still need the render queue after recovery (queued, failed, cancelled). Done items are not re-added. */
export const itemsToRender = (batch: BatchRecord): BatchItemRecord[] => batch.items.filter((i) => i.status !== 'done')

/** A `BulkQueueSnapshot` for `queue.restoreStatuses`, so failed/cancelled items keep their state and attempts after a reload. */
export function queueSnapshotOf(batch: BatchRecord): BulkQueueSnapshot {
  return { items: itemsToRender(batch).map((i) => ({ id: i.id, label: i.label, status: i.status, attempts: i.attempts, error: i.error })) }
}

// ---- Persisting a running queue -------------------------------------------------------------------------------------

/**
 * Pure merge of the queue's item states into the batch record. A queue `done` is NOT recorded as done here: it stays
 * `rendering` until the blob is safely in the store (see `createBatchPersistence`), so a crash between the two re-queues
 * the item instead of claiming a video that was never saved.
 */
export function applyQueueItems(batch: BatchRecord, queueItems: BulkItemState[], ctx: { ownerId: string, now: number }): BatchRecord {
  const byId = new Map(queueItems.map((q) => [q.id, q]))
  const items = batch.items.map((it): BatchItemRecord => {
    const q = byId.get(it.id)
    if (!q) return it
    if (it.status === 'done' && it.output && q.status !== 'queued' && q.status !== 'rendering') return it
    const status: BatchItemStatus = q.status === 'done' ? 'rendering' : q.status
    const startedNow = q.status === 'rendering' && (it.status !== 'rendering' || q.attempts !== it.attempts)
    return {
      ...it,
      status: (q.status === 'done' && it.status === 'done') ? 'done' : status,
      attempts: Math.max(it.attempts, q.attempts),
      error: q.status === 'failed' ? q.error : q.status === 'done' ? null : q.error,
      startedAt: startedNow ? ctx.now : it.startedAt,
      leaseOwner: q.status === 'rendering' || q.status === 'done' ? ctx.ownerId : null,
      heartbeatAt: q.status === 'rendering' || q.status === 'done' ? ctx.now : null,
      // A re-queued/failed item no longer owns a saved file (a retry replaces it).
      output: q.status === 'queued' || q.status === 'failed' || q.status === 'cancelled' ? null : it.output,
    }
  })
  return { ...batch, items, updatedAt: ctx.now }
}

export interface BatchPersistenceOptions {
  store: BatchStore
  batch: BatchRecord
  ownerId: string
  /** Reads a finished file from the render queue (`queue.getBlob`). */
  getBlob: (id: string) => Blob | null
  /** Mime/extension the queue reported for the item. */
  getMeta?: (id: string) => { mimeType: string | null, extension: string | null }
  /** Optional: measure the saved file (duration/size via a media element). Failure leaves the fields null. */
  describeOutput?: (blob: Blob) => Promise<Partial<Pick<BatchOutputRef, 'durationSec' | 'width' | 'height'>>>
  now?: () => number
  /** Persist at most this often while only progress changes (also the lease heartbeat). */
  heartbeatMs?: number
  onError?: (message: string) => void
}

export interface BatchPersistence {
  /** Pass to `createBulkRenderQueue({ onChange })`. Synchronous; the writes happen in order behind it. */
  onChange(items: BulkItemState[]): void
  /** Change the record outside the queue's own state (approval, the saved project, the delivery link) and store it, in order. */
  update(change: (batch: BatchRecord) => BatchRecord): void
  /** Resolves when everything seen so far is stored. */
  flush(): Promise<void>
  current(): BatchRecord
  errors(): string[]
}

export function createBatchPersistence(options: BatchPersistenceOptions): BatchPersistence {
  const { store, ownerId } = options
  const now = options.now ?? Date.now
  const heartbeatMs = options.heartbeatMs ?? 5_000
  let batch = options.batch
  let tail: Promise<void> = Promise.resolve()
  let lastSaved = 0
  let lastSig = ''
  const storing = new Set<string>()
  const errors: string[] = []
  const fail = (m: string) => { errors.push(m); options.onError?.(m) }
  const enqueue = (task: () => Promise<void>) => { tail = tail.then(task).catch((e) => fail(String(e instanceof Error ? e.message : e))) }
  // Save the batch as it is WHEN the write runs, never an older snapshot that would undo a stored output.
  const save = () => { lastSaved = now(); enqueue(() => store.saveBatch(batch)) }

  const storeOutput = async (id: string) => {
    const blob = options.getBlob(id)
    if (!blob) { storing.delete(id); return }
    const item = batch.items.find((i) => i.id === id)
    if (!item) { storing.delete(id); return }
    const key = outputKey(batch.batchId, id)
    try {
      const noDescription: Partial<Pick<BatchOutputRef, 'durationSec' | 'width' | 'height'>> = {}
      const [sha256, described] = await Promise.all([sha256Hex(blob), options.describeOutput ? options.describeOutput(blob).catch(() => noDescription) : Promise.resolve(noDescription)])
      await store.putOutput(key, blob)
      const meta = options.getMeta?.(id)
      const t = now()
      const output: BatchOutputRef = {
        key, mimeType: meta?.mimeType ?? (blob.type || 'video/mp4'), extension: meta?.extension ?? 'mp4', bytes: blob.size, sha256,
        durationSec: described.durationSec ?? null, width: described.width ?? null, height: described.height ?? null,
      }
      batch = { ...batch, updatedAt: t, items: batch.items.map((i) => i.id === id ? { ...i, status: 'done', output, error: null, finishedAt: t, renderMs: i.startedAt === null ? null : t - i.startedAt, leaseOwner: null, heartbeatAt: null } : i) }
    } catch (e) {
      const msg = `Output for ${item.label} was not saved: ${e instanceof Error ? e.message : String(e)}`
      fail(msg)
      batch = { ...batch, items: batch.items.map((i) => i.id === id ? { ...i, status: 'failed', error: msg, leaseOwner: null, heartbeatAt: null } : i) }
    } finally { storing.delete(id) }
    await store.saveBatch(batch)
    lastSaved = now()
  }

  return {
    onChange(items) {
      batch = applyQueueItems(batch, items, { ownerId, now: now() })
      for (const q of items) {
        if (q.status !== 'done' || storing.has(q.id)) continue
        const it = batch.items.find((i) => i.id === q.id)
        if (!it || (it.status === 'done' && it.output)) continue
        storing.add(q.id)
        enqueue(() => storeOutput(q.id))
      }
      // Persist on every state change; while only progress moves, once per heartbeat.
      const sig = batch.items.map((i) => `${i.id}:${i.status}:${i.attempts}:${i.error ?? ''}`).join('|')
      if (sig !== lastSig || now() - lastSaved >= heartbeatMs) { lastSig = sig; save() }
    },
    update(change) { batch = { ...change(batch), updatedAt: now() }; save() },
    flush: async () => { await tail; await tail },
    current: () => batch,
    errors: () => [...errors],
  }
}

// ---- Reporting helpers ----------------------------------------------------------------------------------------------

export interface BatchStatusCounts { items: number; done: number; queued: number; rendering: number; failed: number; cancelled: number; withSavedOutput: number }

export function countBatch(batch: BatchRecord): BatchStatusCounts {
  const n = (s: BatchItemStatus) => batch.items.filter((i) => i.status === s).length
  return { items: batch.items.length, done: n('done'), queued: n('queued'), rendering: n('rendering'), failed: n('failed'), cancelled: n('cancelled'), withSavedOutput: batch.items.filter((i) => i.status === 'done' && i.output).length }
}
