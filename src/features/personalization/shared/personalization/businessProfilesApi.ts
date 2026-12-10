/**
 * Saved businesses on the server (feature 24): the browser copy in localStorage stays the working copy and the
 * offline fallback; for a signed-in user the same records are mirrored to /api/personalization/business-profiles so
 * they follow the user to other devices and into campaigns.
 *
 * Rules:
 *  - Last write wins on each client's own `updatedAt`. An older copy never replaces a newer one, in either direction.
 *  - Every call is best effort. A failure never blocks saving locally and never throws into the UI.
 *  - A delete made while the request fails is remembered (a tombstone) and retried, so the record is not
 *    brought back from the server on the next sign-in.
 *  - The server re-validates everything (sourced facts only), so this file only shapes the payload.
 */
import type { ClientProfile } from './types'
import type { SavedBusinessProfile } from './savedProfile'
import { hostOf } from './savedProfile'

const ENDPOINT = '/api/personalization/business-profiles'
const TOMBSTONE_KEY = 'smartvideo_clients_deleted'

export interface ServerBusinessProfile {
  clientId: string
  host: string
  client: Partial<ClientProfile>
  savedProfile: SavedBusinessProfile | null
  clientUpdatedAt: string
}

export interface BusinessProfilePayload {
  clientId: string
  client: Record<string, unknown>
  savedProfile: SavedBusinessProfile | null
  clientUpdatedAt: string
}

/** The body the route accepts for one saved client. The discovery profile travels separately from the form fields. */
export function clientToPayload(client: ClientProfile): BusinessProfilePayload {
  const { savedProfile, id, createdAt: _createdAt, updatedAt, ...rest } = client
  return { clientId: id, client: rest, savedProfile: savedProfile ?? null, clientUpdatedAt: updatedAt }
}

/** Rebuilds a local client from a server row. Fields the row lacks fall back to empty text. */
export function serverToClient(row: ServerBusinessProfile): ClientProfile {
  const c = row.client ?? {}
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const audience = c.audience === 'customer' || c.audience === 'my-business' ? c.audience : 'me'
  const base: ClientProfile = {
    id: row.clientId,
    audience,
    name: text(c.name), businessName: text(c.businessName), industry: text(c.industry), location: text(c.location),
    productService: text(c.productService), offer: text(c.offer), ctaHeadline: text(c.ctaHeadline),
    callToAction: text(c.callToAction), phone: text(c.phone), website: text(c.website), brandDescription: text(c.brandDescription),
    createdAt: row.clientUpdatedAt, updatedAt: row.clientUpdatedAt,
  }
  for (const k of ['email', 'facebook', 'instagram', 'linkedin', 'youtube', 'tiktok'] as const) {
    const v = text(c[k])
    if (v) base[k] = v
  }
  const colours = c.brandColors
  if (colours && typeof colours === 'object') {
    const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : undefined)
    const primary = hex(colours.primary)
    const accent = hex(colours.accent)
    if (primary || accent) base.brandColors = { ...(primary ? { primary } : {}), ...(accent ? { accent } : {}) }
  }
  if (row.savedProfile && row.savedProfile.host === hostOf(base.website)) base.savedProfile = row.savedProfile
  return base
}

const time = (iso: string): number => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? t : 0
}

export interface MergeResult {
  /** Every client to keep locally after the merge, newest first. */
  merged: ClientProfile[]
  /** Local copies that are newer than (or missing from) the server and should be pushed. */
  toPush: ClientProfile[]
  /** Ids deleted locally that the server still holds. */
  toDelete: string[]
}

/** Last-write-wins merge of the local clients with the server's. Pure, so every case is unit-tested. */
export function mergeClients(local: ClientProfile[], server: ServerBusinessProfile[], deletedIds: ReadonlySet<string> = new Set()): MergeResult {
  const byId = new Map<string, ClientProfile>(local.map((c) => [c.id, c]))
  const toPush: ClientProfile[] = []
  const toDelete: string[] = []
  const seen = new Set<string>()
  for (const row of server) {
    seen.add(row.clientId)
    if (deletedIds.has(row.clientId)) { toDelete.push(row.clientId); byId.delete(row.clientId); continue }
    const mine = byId.get(row.clientId)
    if (!mine) { byId.set(row.clientId, serverToClient(row)); continue }
    const serverTime = time(row.clientUpdatedAt)
    const localTime = time(mine.updatedAt)
    if (serverTime > localTime) {
      const fromServer = serverToClient(row)
      // Keep the local discovery profile when the server copy has none; a refresh never silently drops data.
      byId.set(row.clientId, {
        ...fromServer,
        ...(fromServer.savedProfile || !mine.savedProfile ? {} : { savedProfile: mine.savedProfile }),
        // A server copy saved before palettes were synced has none: keep the one set on this device.
        ...(fromServer.brandColors || !mine.brandColors ? {} : { brandColors: mine.brandColors }),
        createdAt: mine.createdAt,
      })
    } else if (localTime > serverTime) {
      toPush.push(mine)
    }
  }
  for (const c of local) if (!seen.has(c.id) && !deletedIds.has(c.id)) toPush.push(c)
  const merged = [...byId.values()].sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')))
  return { merged, toPush, toDelete }
}

// ------------------------------------------------------------------ tombstones (local deletes not yet confirmed)
export function readTombstones(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = JSON.parse(localStorage.getItem(TOMBSTONE_KEY) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 500) : [])
  } catch { return new Set() }
}
function writeTombstones(ids: Set<string>): void {
  if (typeof window === 'undefined') return
  try { localStorage.setItem(TOMBSTONE_KEY, JSON.stringify([...ids].slice(-500))) } catch { /* storage full: best effort */ }
}
export const addTombstone = (id: string): void => { const t = readTombstones(); t.add(id); writeTombstones(t) }
export const clearTombstone = (id: string): void => { const t = readTombstones(); if (t.delete(id)) writeTombstones(t) }

// ------------------------------------------------------------------ network (best effort, never throws)
export async function fetchServerProfiles(): Promise<ServerBusinessProfile[] | null> {
  try {
    const res = await fetch(ENDPOINT, { credentials: 'same-origin' })
    if (!res.ok) return null
    const data = await res.json().catch(() => null) as { profiles?: unknown } | null
    return Array.isArray(data?.profiles) ? (data!.profiles as ServerBusinessProfile[]) : null
  } catch { return null }
}

export async function pushClient(client: ClientProfile): Promise<boolean> {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify(clientToPayload(client)),
    })
    return res.ok
  } catch { return false }
}

/** Deletes on the server; remembers the delete if it could not be confirmed so it is retried at the next sync. */
export async function deleteServerClient(id: string): Promise<boolean> {
  addTombstone(id)
  try {
    const res = await fetch(`${ENDPOINT}?clientId=${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' })
    // 404 means the server never had it: nothing left to delete.
    if (res.ok || res.status === 404) { clearTombstone(id); return true }
    return false
  } catch { return false }
}

/**
 * One sync pass for a signed-in user: fetch, merge, push what is newer here, retry unconfirmed deletes.
 * Returns the merged list for the caller to store locally, or null when the server could not be read
 * (the browser copy is then left exactly as it is).
 */
export async function syncBusinessProfiles(local: ClientProfile[]): Promise<ClientProfile[] | null> {
  const server = await fetchServerProfiles()
  if (!server) return null
  const result = mergeClients(local, server, readTombstones())
  await Promise.all([
    ...result.toPush.slice(0, 50).map((c) => pushClient(c)),
    ...result.toDelete.slice(0, 50).map((id) => deleteServerClient(id)),
  ])
  return result.merged
}

/**
 * Folds a finished sync back into what is on this device NOW. The sync worked from a snapshot taken before its
 * network calls, so anything the person did during them must win: a business saved or edited meanwhile is kept
 * as it is now, and one deleted meanwhile stays deleted instead of coming back from the server copy.
 */
export function rebaseAfterSync(snapshot: ClientProfile[], current: ClientProfile[], merged: ClientProfile[]): ClientProfile[] {
  const snap = new Map(snapshot.map((c) => [c.id, c]))
  const now = new Map(current.map((c) => [c.id, c]))
  const out: ClientProfile[] = []
  const used = new Set<string>()
  for (const m of merged) {
    const cur = now.get(m.id)
    const was = snap.get(m.id)
    if (was && !cur) continue // deleted while the sync ran
    if (cur && (!was || String(cur.updatedAt) !== String(was.updatedAt))) { out.push(cur); used.add(m.id); continue } // saved or edited meanwhile
    out.push(m); used.add(m.id)
  }
  for (const cur of current) if (!used.has(cur.id) && !snap.has(cur.id)) out.push(cur) // created while the sync ran
  return out.sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')))
}
