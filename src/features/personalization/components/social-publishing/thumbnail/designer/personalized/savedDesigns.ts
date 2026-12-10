/**
 * Saved designs with revisions, kept in this browser (IndexedDB, memory fallback). A design is the project JSON, so a
 * saved design reopens exactly (layers, picture sources, size). Each save of the same name adds a revision; the
 * newest few are kept. Per browser only: a full or blocked store reports an error instead of failing silently.
 */
import type { DesignProject } from '../model'
import { memoryHistoryKV, type HistoryKV } from './exportHistory'

export interface SavedDesign { id: string; name: string; at: number; width: number; height: number; project: DesignProject }
export const SAVED_LIMIT = 30
export const REVISIONS_PER_NAME = 10
const KEY = 'thumbnail-saved-designs'

let shared: Promise<HistoryKV> | null = null
async function defaultKV(): Promise<HistoryKV> {
  if (!shared) {
    shared = (async () => {
      try {
        if (typeof indexedDB === 'undefined') throw new Error('no indexedDB')
        const idb = await import('idb-keyval')
        const store = idb.createStore('smartvideo-thumbnails', 'designs')
        await Promise.race([idb.keys(store), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500))])
        return { get: (k: string) => idb.get(k, store), set: (k: string, v: unknown) => idb.set(k, v, store) }
      } catch { return memoryHistoryKV() }
    })()
  }
  return shared
}

const ok = (d: unknown): d is SavedDesign => {
  const o = d as SavedDesign
  return !!o && typeof o.id === 'string' && typeof o.name === 'string' && typeof o.at === 'number' && !!o.project && Array.isArray((o.project as DesignProject).layers)
}

export async function listDesigns(kv?: HistoryKV): Promise<SavedDesign[]> {
  try {
    const raw = await (kv ?? (await defaultKV())).get(KEY)
    return Array.isArray(raw) ? raw.filter(ok).sort((a, b) => b.at - a.at) : []
  } catch { return [] }
}

export type SaveDesignResult = { ok: true; design: SavedDesign } | { ok: false; message: string }

export async function saveDesign(name: string, project: DesignProject, kv?: HistoryKV, at = Date.now()): Promise<SaveDesignResult> {
  const clean = name.trim().slice(0, 80) || 'Untitled thumbnail'
  try {
    const store = kv ?? (await defaultKV())
    const design: SavedDesign = { id: `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name: clean, at, width: project.width, height: project.height, project: structuredClone(project) }
    const all = await listDesigns(store)
    let seen = 0
    const kept = [design, ...all].filter((d) => d.name !== clean || ++seen <= REVISIONS_PER_NAME).slice(0, SAVED_LIMIT)
    await store.set(KEY, kept)
    return { ok: true, design }
  } catch (e) {
    const quota = (e as Error)?.name === 'QuotaExceededError' || /quota/i.test(String((e as Error)?.message))
    return { ok: false, message: quota ? 'Browser storage is full. Delete an older saved design and try again.' : 'The design could not be saved in this browser.' }
  }
}

export async function deleteDesign(id: string, kv?: HistoryKV): Promise<void> {
  try { const store = kv ?? (await defaultKV()); await store.set(KEY, (await listDesigns(store)).filter((d) => d.id !== id)) } catch { /* ignore */ }
}
