/**
 * A local list of what was exported, so a person can see their recent thumbnails. Metadata only (no pictures, no
 * contact details beyond a label the person typed), kept in this browser's IndexedDB and capped; falls back to memory
 * where storage is blocked. It is per-browser, not a server record.
 */
export interface ExportRecord {
  id: string
  at: number
  kind: 'png' | 'jpeg' | 'webp' | 'gif' | 'still'
  width: number
  height: number
  bytes: number
  label: string
}

export interface HistoryKV {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
  /** Reads and writes in one step, so two tabs saving at once cannot overwrite each other. Optional: without it the caller reads then writes. */
  update?(key: string, change: (old: unknown) => unknown): Promise<void>
  /** False for the in-memory stand-in used when browser storage is blocked: what it holds is gone on reload. */
  durable?: boolean
}

const KEY = 'thumbnail-export-history'
export const HISTORY_LIMIT = 50

export function memoryHistoryKV(): HistoryKV {
  const m = new Map<string, unknown>()
  return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, structuredClone(v)) }, update: async (k, f) => { m.set(k, structuredClone(f(m.get(k)))) }, durable: false }
}

let shared: Promise<HistoryKV> | null = null
async function defaultHistoryKV(): Promise<HistoryKV> {
  if (!shared) {
    shared = (async () => {
      try {
        if (typeof indexedDB === 'undefined') throw new Error('no indexedDB')
        const idb = await import('idb-keyval')
        const store = idb.createStore('smartvideo-thumbnails', 'history')
        await Promise.race([idb.keys(store), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500))])
        return { get: (k: string) => idb.get(k, store), set: (k: string, v: unknown) => idb.set(k, v, store), update: (k: string, f: (o: unknown) => unknown) => idb.update(k, f, store), durable: true }
      } catch { return memoryHistoryKV() }
    })()
  }
  return shared
}

const clean = (r: unknown): r is ExportRecord => {
  const o = r as ExportRecord
  return !!o && typeof o.id === 'string' && typeof o.at === 'number' && Number.isFinite(o.width) && Number.isFinite(o.height)
}

export async function listExports(kv?: HistoryKV): Promise<ExportRecord[]> {
  const store = kv ?? (await defaultHistoryKV())
  try {
    const raw = await store.get(KEY)
    return Array.isArray(raw) ? raw.filter(clean).sort((a, b) => b.at - a.at) : []
  } catch { return [] }
}

/** Writes read-modify-write one list, so they run one after another or two quick exports would drop one. */
let queue: Promise<unknown> = Promise.resolve()
const serial = <T,>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job)
  queue = run.catch(() => undefined)
  return run
}

/** Never throws: a full or blocked store just means the list is not kept. */
export function recordExport(r: Omit<ExportRecord, 'id' | 'at'> & { at?: number }, kv?: HistoryKV): Promise<void> {
  return serial(async () => {
    try {
      const store = kv ?? (await defaultHistoryKV())
      const at = r.at ?? Date.now()
      const rec: ExportRecord = { ...r, at, id: `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, label: String(r.label || '').slice(0, 80) }
      // One read-and-write: a failed read cannot be written back as an empty list, and two tabs cannot overwrite each other.
      const change = (raw: unknown) => [rec, ...(Array.isArray(raw) ? raw.filter(clean).sort((a, b) => b.at - a.at) : [])].slice(0, HISTORY_LIMIT)
      if (store.update) await store.update(KEY, change)
      else await store.set(KEY, change(await store.get(KEY)))
    } catch { /* history is a convenience */ }
  })
}

export function clearExports(kv?: HistoryKV): Promise<void> {
  return serial(async () => {
    try { await (kv ?? (await defaultHistoryKV())).set(KEY, []) } catch { /* ignore */ }
  })
}
