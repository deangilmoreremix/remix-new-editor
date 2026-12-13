/**
 * Cloud copy of the saved designs (table `thumbnail_designs`, owner-only access for the signed-in user). The browser copy
 * stays the first place a design is saved and keeps working signed out or offline; when a sign-in exists a design is also
 * sent to the account and the other devices' designs are pulled in. Each save is its own revision (its own id), so the
 * merge is a union by id; a delete travels as a tombstone so a design removed on one device is removed on the others.
 * A design too big for the table (large embedded pictures) stays on this device and is counted, never sent half-way.
 */
import type { DesignProject } from '../model'
import { applyRemoteDesigns, clearDesigns, designStore, listDesigns, type SavedDesign } from './savedDesigns'
import type { HistoryKV } from './exportHistory'

export const CLOUD_MAX_BYTES = 2_800_000
const TOMBSTONES = 'thumbnail-design-tombstones'
const OWNER = 'thumbnail-designs-owner'

export interface DesignRow { id: string; name: string; width: number; height: number; project: { project: DesignProject; fonts?: Record<string, string> } | Record<string, never>; updated_at: string; deleted_at: string | null }
export interface DesignRemote {
  list(uid: string): Promise<DesignRow[]>
  upsert(uid: string, rows: DesignRow[]): Promise<void>
}

export interface SyncResult { pushed: number; pulled: number; removed: number; tooLarge: number; error?: string; /** This browser's saved designs belong to another account; nothing was sent or pulled. */ foreign?: boolean }

const sizeOf = (d: SavedDesign): number => { try { return JSON.stringify({ project: d.project, fonts: d.fonts }).length } catch { return Infinity } }

export const toRow = (d: SavedDesign): DesignRow => ({ id: d.id, name: d.name.slice(0, 120), width: d.width, height: d.height, project: { project: d.project, ...(d.fonts ? { fonts: d.fonts } : {}) }, updated_at: new Date(d.at).toISOString(), deleted_at: null })
const tombRow = (id: string, at: number): DesignRow => ({ id, name: 'Deleted design', width: 16, height: 16, project: {}, updated_at: new Date(at).toISOString(), deleted_at: new Date(at).toISOString() })

export function fromRow(r: DesignRow): SavedDesign | null {
  const wrap = r?.project as { project?: DesignProject; fonts?: Record<string, string> } | undefined
  const project = wrap?.project
  if (!r || r.deleted_at || !project || !Array.isArray(project.layers) || typeof r.id !== 'string') return null
  const at = Date.parse(r.updated_at)
  if (!Number.isFinite(at)) return null
  return { id: r.id, name: String(r.name || 'Untitled thumbnail'), at, width: Number(r.width) || project.width, height: Number(r.height) || project.height, project, ...(wrap?.fonts ? { fonts: wrap.fonts } : {}) }
}

const SYNC_ERRORS: Array<[RegExp, string]> = [
  [/PGRST205|42P01|Could not find the table|does not exist/i, 'Cloud saving is not set up on the server yet. Your designs are still saved in this browser.'],
  [/JWT|permission|row-level|401|403/i, 'Sign in again to keep your designs in your account. They are still saved in this browser.'],
  [/too many saved rows/i, 'Your account holds more saved-design records than can be read at once. Delete some designs to sync. They are still saved in this browser.'],
  [/limit of 200/i, 'Your account already holds 200 saved designs. Delete some to save more online. They are still saved in this browser.'],
]
const explain = (e: unknown): string => {
  const m = String((e as Error)?.message || e || '')
  return SYNC_ERRORS.find(([re]) => re.test(m))?.[1] ?? 'Cloud saving failed. Your designs are still saved in this browser.'
}

export const clerkUserId = (): string | null => { try { return (globalThis as { Clerk?: { user?: { id?: string } } }).Clerk?.user?.id || null } catch { return null } }

/** The table through the app's signed-in client; null where the app has no such client (the browser copy is then all there is). */
export function appRemote(loadClient: (uid: string) => Promise<any>): DesignRemote {
  return {
    async list(uid) {
      const c = await loadClient(uid)
      // Page through everything (stable order): delete markers count toward a page, so one window of 400 could hide live designs.
      const all: DesignRow[] = []
      const PAGE = 500
      const MAX_PAGES = 200
      let done = false
      // One page past the cap is read as a probe, so an account holding exactly the cap is not mistaken for an overflow.
      for (let from = 0, n = 0; n <= MAX_PAGES; from += PAGE, n += 1) {
        const { data, error } = await c.from('thumbnail_designs').select('id, name, width, height, project, updated_at, deleted_at').eq('clerk_user_id', uid).order('updated_at', { ascending: false }).order('id', { ascending: true }).range(from, from + PAGE - 1)
        if (error) throw new Error(error.message || 'list failed')
        const page = Array.isArray(data) ? data : []
        all.push(...page)
        if (page.length < PAGE) { done = true; break }
      }
      if (!done) throw new Error('too many saved rows to read; delete some designs')
      return all
    },
    async upsert(uid, rows) {
      const c = await loadClient(uid)
      let first: unknown = null
      for (let i = 0; i < rows.length; i += 10) {
        const { error } = await c.from('thumbnail_designs').upsert(rows.slice(i, i + 10).map((r) => ({ ...r, clerk_user_id: uid })), { onConflict: 'clerk_user_id,id' })
        if (error && !first) first = error
      }
      if (first) throw first
    },
  }
}

const readTombs = async (kv: HistoryKV): Promise<Record<string, number>> => { try { const t = await kv.get(TOMBSTONES); return t && typeof t === 'object' ? (t as Record<string, number>) : {} } catch { return {} } }

/** Remembers a delete so the next sync tells the account (and so the other devices). Call it after deleting locally. */
export async function noteDeleted(id: string, at = Date.now(), kv?: HistoryKV): Promise<boolean> {
  try {
    const store = kv ?? (await designStore())
    return await changeTombs(store, (t) => { t[id] = at })
  } catch { return false }
}

/** Starts this browser's saved designs over for the signed-in account: clears what an earlier account left here. Only on the user's say-so. */
export async function resetForAccount(uid: string, kv?: HistoryKV): Promise<void> {
  const store = kv ?? (await designStore())
  // Designs first: if clearing fails nothing else is touched and the error reaches the caller. The owner is stamped last.
  await clearDesigns(store)
  await store.set(TOMBSTONES, {})
  await store.set(OWNER, uid)
}

/** Marks this browser's saved designs as this account's the first time it saves while signed in, before anything is sent. */
export async function claimOwner(uid: string, kv?: HistoryKV): Promise<void> {
  try {
    const store = kv ?? (await designStore())
    const cur = await store.get(OWNER)
    if (typeof cur !== 'string' || !cur) await store.set(OWNER, uid)
  } catch { /* ignore */ }
}

/** Reads and writes the tombstones in one step where the store allows it, so two quick deletes cannot lose one. */
async function changeTombs(kv: HistoryKV, change: (t: Record<string, number>) => void): Promise<boolean> {
  const next = (raw: unknown) => { const t = raw && typeof raw === 'object' ? { ...(raw as Record<string, number>) } : {}; change(t); return t }
  try {
    if (kv.update) await kv.update(TOMBSTONES, next)
    else await kv.set(TOMBSTONES, next(await kv.get(TOMBSTONES)))
    return true
  } catch { return false }
}

/**
 * Brings this browser and the account into step: sends designs the account lacks, sends pending deletes, pulls designs
 * made on other devices and drops the ones deleted there. Never throws: a failure is reported and the browser copy is untouched.
 */
export async function syncDesigns(opts: { remote: DesignRemote | null; uid?: string | null; kv?: HistoryKV }): Promise<SyncResult> {
  const out: SyncResult = { pushed: 0, pulled: 0, removed: 0, tooLarge: 0 }
  const uid = opts.uid === undefined ? clerkUserId() : opts.uid
  if (!opts.remote || !uid) return out
  try {
    const kv = opts.kv ?? (await designStore())
    // Designs cached here by another account must never be sent to this one; the user starts over explicitly.
    // A failed read must stop the sync: treating it as "no owner" could upload another account's cached designs to this one.
    const owner = await kv.get(OWNER)
    if (typeof owner === 'string' && owner && owner !== uid) {
      return { ...out, foreign: true, error: 'The saved designs in this browser belong to another account, so they are not synced to this one.' }
    }
    const rows = await opts.remote.list(uid)
    const byId = new Map(rows.map((r) => [r.id, r]))
    const tombs = await readTombs(kv)
    const local = await listDesigns(kv)

    const removeIds = rows.filter((r) => r.deleted_at).map((r) => r.id)
    const add = rows.map(fromRow).filter((d): d is SavedDesign => !!d && !tombs[d.id])
    const push: DesignRow[] = []
    const deviceOnly = new Set<string>()
    for (const d of local) {
      if (byId.has(d.id) || tombs[d.id]) continue
      if (sizeOf(d) > CLOUD_MAX_BYTES) { out.tooLarge += 1; deviceOnly.add(d.id); continue }
      push.push(toRow(d))
    }
    // A delete is stamped no earlier than the stored revision, so a device with a fast clock cannot make it lose.
    const tombPush = Object.entries(tombs).map(([id, at]) => tombRow(id, Math.max(at, (Date.parse(byId.get(id)?.updated_at ?? '') || 0) + 1)))

    // Deletes go first and on their own, so a live design the account refuses (limit reached) cannot roll them back.
    if (tombPush.length) await opts.remote.upsert(uid, tombPush)
    if (push.length) await opts.remote.upsert(uid, push)
    out.pushed = push.length
    // A design deleted while this sync ran must not come back with the merge.
    const nowTombs = await readTombs(kv)
    await applyRemoteDesigns(add.filter((d) => !nowTombs[d.id]), removeIds, kv, deviceOnly)
    // Stamped only once the merge has gone through, so a failed merge is retried as an ordinary first sync.
    await kv.set(OWNER, uid)
    out.pulled = add.filter((d) => !local.some((l) => l.id === d.id)).length
    out.removed = removeIds.filter((id) => local.some((l) => l.id === id)).length
    // Forget only the deletes that were just sent; one made while this sync ran is kept for the next.
    if (Object.keys(tombs).length) await changeTombs(kv, (t) => { for (const [id, at] of Object.entries(tombs)) if (t[id] === at) delete t[id] })
  } catch (e) {
    out.error = explain(e) + (out.tooLarge ? ` ${out.tooLarge} design${out.tooLarge === 1 ? ' is' : 's are'} also too large to sync and stay on this device.` : '')
  }
  return out
}
