import type { StoredAnalysis } from './analysisRecord'

/** Where analyses are kept. One record per source hash, so one analysis serves every recipient and language. */
export interface AnalysisStore {
  get(key: string): Promise<StoredAnalysis | undefined>
  put(rec: StoredAnalysis): Promise<void>
  delete(key: string): Promise<void>
  list(): Promise<Array<Pick<StoredAnalysis, 'sourceKey' | 'savedAt' | 'name' | 'durationSec'>>>
  /** Why the last call failed, if it did (stores that swallow errors report them here). */
  lastError?: () => string | null
}

const DB = 'smartvideo-video-index'
const STORE = 'analyses'
const done = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })

export function createIdbStore(factory: IDBFactory | undefined = globalThis.indexedDB): AnalysisStore {
  let db: Promise<IDBDatabase> | null = null
  const open = () => db ??= new Promise<IDBDatabase>((res, rej) => {
    if (!factory) { rej(new Error('IndexedDB is not available in this browser.')); return }
    const q = factory.open(DB, 1)
    q.onupgradeneeded = () => { q.result.createObjectStore(STORE, { keyPath: 'sourceKey' }) }
    q.onsuccess = () => res(q.result)
    q.onerror = () => { db = null; rej(q.error) }
  })
  const tx = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE)
  return {
    async get(key) { const r = await done((await tx('readonly')).get(key)); return r?.version === 1 ? (r as StoredAnalysis) : undefined },
    async put(rec) { await done((await tx('readwrite')).put(rec)) },
    async delete(key) { await done((await tx('readwrite')).delete(key)) },
    async list() { return ((await done((await tx('readonly')).getAll())) as StoredAnalysis[]).map(({ sourceKey, savedAt, name, durationSec }) => ({ sourceKey, savedAt, name, durationSec })) },
  }
}

/** A store that never fails: if IndexedDB is unavailable the analysis still works, it just is not remembered. */
export function safeStore(inner: AnalysisStore): AnalysisStore & { lastError: () => string | null } {
  let err: string | null = null
  const guard = async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => { try { const v = await fn(); err = null; return v } catch (e) { err = e instanceof Error ? e.message : String(e); return fallback } }
  return {
    get: (k) => guard(() => inner.get(k), undefined),
    put: (r) => guard(() => inner.put(r), undefined),
    delete: (k) => guard(() => inner.delete(k), undefined),
    list: () => guard(() => inner.list(), []),
    lastError: () => err,
  }
}

let shared: ReturnType<typeof safeStore> | null = null
export const analysisStore = () => (shared ??= safeStore(createIdbStore()))
