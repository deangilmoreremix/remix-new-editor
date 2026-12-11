/**
 * Saved designs with revisions, kept in this browser (IndexedDB, memory fallback). A design is the project JSON, so a
 * saved design reopens exactly (layers, picture sources, size). Each save of the same name adds a revision; the
 * newest few are kept. Per browser only: a full or blocked store reports an error instead of failing silently.
 */
import type { DesignProject } from '../model'
import { fontsUsedBy } from './brandFont'
import { memoryHistoryKV, type HistoryKV } from './exportHistory'

export interface SavedDesign { id: string; name: string; at: number; width: number; height: number; project: DesignProject; /** Uploaded brand fonts the design uses (family -> data URL), so it reopens with the same type. */ fonts?: Record<string, string> }
export const SAVED_LIMIT = 30
/** Over SAVED_LIMIT a save keeps every design (some exist only on this device), but never beyond this many, so storage cannot grow without bound. */
export const SAVED_HARD_LIMIT = SAVED_LIMIT * 2
/** Slots an account sync can always use for the account's own designs, even when designs that exist only on this device fill the list. */
const MIN_REMOTE_SLOTS = 10
export const REVISIONS_PER_NAME = 10
const KEY = 'thumbnail-saved-designs'

let shared: Promise<HistoryKV> | null = null
async function defaultKV(): Promise<HistoryKV> {
  if (!shared) {
    shared = (async () => {
      try {
        if (typeof indexedDB === 'undefined') throw new Error('no indexedDB')
        const idb = await import('idb-keyval')
        const store = idb.createStore('smartvideo-thumbnail-designs', 'designs')
        await Promise.race([idb.keys(store), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500))])
        return { get: (k: string) => idb.get(k, store), set: (k: string, v: unknown) => idb.set(k, v, store), update: (k: string, f: (o: unknown) => unknown) => idb.update(k, f, store), durable: true }
      } catch { return memoryHistoryKV() }
    })()
  }
  return shared
}

const ok = (d: unknown): d is SavedDesign => {
  const o = d as SavedDesign
  return !!o && typeof o.id === 'string' && typeof o.name === 'string' && typeof o.at === 'number' && !!o.project && Array.isArray((o.project as DesignProject).layers)
}

const listOf = (raw: unknown): SavedDesign[] => (Array.isArray(raw) ? raw.filter(ok).sort((a, b) => b.at - a.at) : [])

/** Changes the stored list in one read-and-write, so a second tab saving at the same moment cannot lose this change (or the other's). */
async function mutate(store: HistoryKV, change: (list: SavedDesign[]) => SavedDesign[]): Promise<void> {
  if (store.update) { await store.update(KEY, (raw) => change(listOf(raw))); return }
  await store.set(KEY, change(listOf(await store.get(KEY))))
}

/** Reads the stored list and throws on a read error, so a failed read can never be written back as an empty list. */
async function readDesigns(kv: HistoryKV): Promise<SavedDesign[]> {
  const raw = await kv.get(KEY)
  return Array.isArray(raw) ? raw.filter(ok).sort((a, b) => b.at - a.at) : []
}

export async function listDesigns(kv?: HistoryKV): Promise<SavedDesign[]> {
  try { return await readDesigns(kv ?? (await defaultKV())) } catch { return [] }
}

// Each save or delete reads then writes the same list, so they run one after another.
let queue: Promise<unknown> = Promise.resolve()
const serial = <T,>(job: () => Promise<T>): Promise<T> => { const run = queue.then(job, job); queue = run.catch(() => undefined); return run }

/** `durable` is false when the browser blocks storage, so the design only lasts until this page is closed. */
export type SaveDesignResult = { ok: true; design: SavedDesign; durable: boolean } | { ok: false; message: string }

export function saveDesign(name: string, project: DesignProject, kv?: HistoryKV, at = Date.now()): Promise<SaveDesignResult> {
  return serial(() => saveNow(name, project, kv, at))
}

async function saveNow(name: string, project: DesignProject, kv: HistoryKV | undefined, at: number): Promise<SaveDesignResult> {
  const clean = name.trim().slice(0, 80) || 'Untitled thumbnail'
  try {
    const store = kv ?? (await defaultKV())
    const fonts = fontsUsedBy(project)
    const design: SavedDesign = { id: `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name: clean, at, width: project.width, height: project.height, project: structuredClone(project), ...(Object.keys(fonts).length ? { fonts } : {}) }
    let full = false
    await mutate(store, (all) => {
      let seen = 0
      // Up to SAVED_LIMIT the oldest entry goes, as it always did. After an account merge the list can already be over the limit and hold
      // designs that exist only on this device, so a save then adds one and drops nothing; the next sync re-trims the account's own copies.
      const cap = all.length > SAVED_LIMIT ? all.length + 1 : SAVED_LIMIT
      const pruned = [design, ...all].filter((d) => d.name !== clean || ++seen <= REVISIONS_PER_NAME)
      if (pruned.length > SAVED_HARD_LIMIT) { full = true; return all }
      return pruned.slice(0, cap)
    })
    if (full) return { ok: false, message: `This browser already holds at least ${SAVED_HARD_LIMIT} saved designs. Delete some you no longer need and save again.` }
    return { ok: true, design, durable: store.durable !== false }
  } catch (e) {
    const quota = (e as Error)?.name === 'QuotaExceededError' || /quota/i.test(String((e as Error)?.message))
    return { ok: false, message: quota ? 'Browser storage is full. Delete an older saved design and try again.' : 'The design could not be saved in this browser.' }
  }
}

export function deleteDesign(id: string, kv?: HistoryKV): Promise<void> {
  return serial(async () => { try { const store = kv ?? (await defaultKV()); await mutate(store, (all) => all.filter((d) => d.id !== id)) } catch { /* ignore */ } })
}

/** Adds designs that came from the cloud copy and drops ones deleted elsewhere, in one read-and-write. Newest first, same limits as a local save. */
export function applyRemoteDesigns(add: SavedDesign[], removeIds: string[], kv?: HistoryKV, keep: ReadonlySet<string> = new Set()): Promise<void> {
  return serial(async () => {
    const store = kv ?? (await defaultKV())
    await mutate(store, (all) => {
      const drop = new Set(removeIds)
      const have = new Set(all.map((d) => d.id))
      const merged = [...all.filter((d) => !drop.has(d.id)), ...add.filter((d) => !have.has(d.id) && !drop.has(d.id) && ok(d))].sort((a, b) => b.at - a.at)
      // Designs that exist only on this device (too large for the account) are protected from both limits; remote ones fill the rest.
      // Designs that exist nowhere else are never dropped, and a few slots are always left for the account's designs.
      const kept = merged.filter((d) => keep.has(d.id))
      const rest = merged.filter((d) => !keep.has(d.id))
      const seen = new Map<string, number>()
      const fit = rest.filter((d) => { const n = (seen.get(d.name) ?? 0) + 1; seen.set(d.name, n); return n <= REVISIONS_PER_NAME }).slice(0, Math.max(MIN_REMOTE_SLOTS, SAVED_LIMIT - kept.length))
      return [...kept, ...fit].sort((a, b) => b.at - a.at)
    })
  })
}

/** Empties this browser's saved designs (used when a different account signs in and the user chooses to start over). */
export function clearDesigns(kv?: HistoryKV): Promise<void> {
  return serial(async () => { const store = kv ?? (await defaultKV()); await mutate(store, () => []) })
}

/** The browser store used for saved designs (also holds the pending cloud deletes). */
export const designStore = defaultKV
