/**
 * The storage side of the profile bridge. It adds NO new storage: it reads and writes the Personalization saved
 * clients (localStorage `smartvideo_clients`, see personalization/clientProfile.ts) in their existing format, and
 * only through the two functions below, each called by an explicit user action:
 *
 *   savedProfilesFor(ownerId, ...)   the saved profiles this signed-in user may reuse (read only)
 *   findSavedProfile(ownerId, site)  the one for a website host, or null
 *   saveProfileToClients(...)        "Save to my clients": the Video Pages profile written as a saved client
 *   claimDeviceLocalProfile(...)     "Claim for my account": stamp a device-local profile with this user's id (explicit button only)
 *
 * Ownership. Saved clients live in this browser and have no user key of their own, so each snapshot carries
 * `ownerId` (the signed-in user's id). A snapshot is offered only when its ownerId is this user's. A snapshot with no
 * ownerId (saved before owners were recorded) is "device-local": it is offered only with `includeDeviceLocal` and is
 * labelled DEVICE_LOCAL_LABEL and can be claimed. Another owner's snapshot, a snapshot for another website host, a snapshot with another schema
 * version or no signed-in user: nothing. Reading never writes; nothing here touches a server.
 */
import { createClient, loadClients, saveClient } from '../../features/personalization/shared/personalization/clientProfile'
import { SAVED_PROFILE_SCHEMA_VERSION, hostOf, isProfileStale, profileAgeDays, restoreProfile, sanitizeProfile, type SavedBusinessProfile } from '../../features/personalization/shared/personalization/savedProfile'
import type { BeamBusinessProfile } from '../../features/personalization/shared/personalization/beamProfileContent'
import type { ClientProfile } from '../../features/personalization/shared/personalization/types'
import { beamToVideoPages, brandKitFromBeam, videoPagesToBeam, type BridgeBrandKit } from './profileBridge'
import { assetRefsFromVideoPages, modalSharedPayload } from './profileSync'
import { applyResolution, previewSave, validateSharedPayload, businessIdentity, type Resolve, type SaveChange } from './sharedProfile'

/** Same cut-off as the Personalization saved profile ("stale" means the same thing everywhere). */
export { SAVED_PROFILE_MAX_AGE_DAYS } from '../../features/personalization/shared/personalization/savedProfile'
const MAX_SNAPSHOT_CHARS = 200_000

export interface SavedProfileEntry {
  clientId: string
  clientName: string
  host: string
  website: string
  savedAt: string
  ageDays: number
  stale: boolean
  depth: SavedBusinessProfile['depth']
  origin: 'personalization' | 'video-pages'
  /** True when the snapshot has no recorded owner (saved on this device before owners were recorded). */
  deviceLocal: boolean
  profile: BeamBusinessProfile
}

export interface ListOptions { includeDeviceLocal?: boolean; now?: Date }

/** Plain words for how old a saved profile is. */
export function describeAge(e: Pick<SavedProfileEntry, 'ageDays' | 'stale'>): string {
  const d = e.ageDays
  const when = !Number.isFinite(d) ? 'a while ago' : d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`
  return e.stale ? `Saved ${when}. It may be out of date.` : `Saved ${when}.`
}

/** The label for a profile with no recorded owner. Shown wherever one is offered. */
export const DEVICE_LOCAL_LABEL = 'Saved on this device (not synced)'
export const CLAIM_LABEL = 'Claim for my account'

const websiteOfClient = (c: Partial<ClientProfile>): string => (typeof c.website === 'string' ? c.website : '')

export function savedProfilesFor(ownerId: string | null | undefined, opts: ListOptions = {}): SavedProfileEntry[] {
  const owner = typeof ownerId === 'string' ? ownerId.trim() : ''
  if (!owner) return []   // nobody signed in: nothing is offered
  const now = opts.now ?? new Date()
  const out: SavedProfileEntry[] = []
  for (const c of loadClients()) {
    const s = c?.savedProfile as SavedBusinessProfile | undefined
    if (!s || typeof s !== 'object') continue
    if (s.ownerId && s.ownerId !== owner) continue
    const deviceLocal = !s.ownerId
    if (deviceLocal && !opts.includeDeviceLocal) continue
    const profile = restoreProfile(s, websiteOfClient(c) || `https://${s.host}`)
    if (!profile) continue
    out.push({
      clientId: c.id, clientName: c.businessName || c.name || s.host, host: s.host, website: websiteOfClient(c) || `https://${s.host}`,
      savedAt: s.savedAt, ageDays: profileAgeDays(s, now), stale: isProfileStale(s, now), depth: s.depth,
      origin: s.origin === 'video-pages' ? 'video-pages' : 'personalization', deviceLocal, profile,
    })
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

/** The saved profile for this website's host, for this user. A different host never matches. */
export function findSavedProfile(ownerId: string | null | undefined, website: string, opts: ListOptions = {}): SavedProfileEntry | null {
  const host = hostOf(website)
  if (!host) return null
  return savedProfilesFor(ownerId, opts).find((e) => e.host === host) ?? null
}

/** What Video Pages gets from a saved profile: a profile to REVIEW (nothing approved) and the brand kit of it. No crawl. */
export function importForVideoPages(entry: SavedProfileEntry, opts: { previousRevision?: number } = {}): { profile: any; brandKit: BridgeBrandKit | null } | null {
  const profile = beamToVideoPages(entry.profile, { website: entry.website, savedAt: entry.savedAt, previousRevision: opts.previousRevision, scope: entry.depth === 'complete_profile' ? 'complete_profile' : 'deep' })
  return profile ? { profile, brandKit: brandKitFromBeam(entry.profile, { website: entry.website }) } : null
}

export type SaveResult =
  | { ok: true; clientId: string; created: boolean; changes: SaveChange[]; status: 'new' | 'same' | 'update' | 'conflict' }
  | { ok: false; reason: 'no-user' | 'no-profile' | 'too-big' | 'storage' }
  | { ok: false; reason: 'conflict'; changes: SaveChange[]; clientId: string }

/**
 * The shared profile of ONE business for the signed-in owner, as the typed payload other tools (Video Outreach's campaign editor) may read.
 * Only a snapshot stamped with THIS owner's id is used: a device-local snapshot (no owner recorded) or another owner's is never shared, and a
 * profile for another website never answers. Reading never writes. Null when there is nothing the owner approved to share.
 */
export function sharedPayloadFor(ownerId: string | null | undefined, website: string): ReturnType<typeof validateSharedPayload> {
  const owner = typeof ownerId === 'string' ? ownerId.trim() : ''
  const host = businessIdentity(website)
  if (!owner || !host) return null
  for (const c of loadClients()) {
    const s = c?.savedProfile as SavedBusinessProfile | undefined
    if (!s || s.ownerId !== owner || s.host !== host || hostOf(websiteOfClient(c)) !== host) continue
    const vp = validateSharedPayload((s.profile as any)?.video_pages?.shared)
    // The Modal saved after the last Video Pages hand-off: its confirmed business facts are newer, so they replace those fields; the approved lists stay Video Pages'.
    const modalNewer = !!vp && s.origin !== 'video-pages' && Date.parse(s.savedAt) - Date.parse(vp.updatedAt || '') > 1000
    const own = vp && !modalNewer ? null : modalSharedPayload(c as any, s)
    const payload = vp ? (own ? { ...vp, business: { ...vp.business, ...Object.fromEntries(Object.entries(own.business).filter(([, v]) => !!v)) } } : vp) : own
    if (payload && payload.host === host) return payload
  }
  return null
}

/** What "Save to my clients" would do, without writing: new, same, an update, or a conflict (both sides edited), with the field-by-field diff. */
export function previewSaveToClients(ownerId: string | null | undefined, vpProfile: unknown, opts: { now?: Date; adoptDeviceLocal?: boolean } = {}): { status: 'new' | 'same' | 'update' | 'conflict'; changes: SaveChange[] } | null {
  const plan = planSave(ownerId, vpProfile, opts)
  return plan ? { status: plan.preview.status, changes: plan.preview.changes } : null
}

function planSave(ownerId: string | null | undefined, vpProfile: unknown, opts: { now?: Date; adoptDeviceLocal?: boolean }) {
  const owner = typeof ownerId === 'string' ? ownerId.trim() : ''
  if (!owner) return null
  const host = hostOf(typeof (vpProfile as any)?.website === 'string' ? (vpProfile as any).website : '')
  if (!host) return null
  const clients = loadClients()
  // A client of the same host that belongs to someone else (or to no one) is left exactly as it is.
  const mine = clients.find((c) => c.savedProfile && hostOf(websiteOfClient(c)) === host && c.savedProfile.host === host
    && (c.savedProfile.ownerId === owner || (opts.adoptDeviceLocal === true && !c.savedProfile.ownerId)))
  const existing = mine?.savedProfile ? restoreProfile(mine.savedProfile, websiteOfClient(mine)) : null
  const now = (opts.now ?? new Date()).toISOString()
  const incoming = videoPagesToBeam(vpProfile, { now })
  const ext: any = (mine?.savedProfile?.profile as any)?.video_pages
  const otherEditedAfter = !!mine && (!ext?.updatedAt || Date.parse(mine.savedProfile!.savedAt) - Date.parse(ext.updatedAt) > 1000)
  const preview = incoming ? previewSave(existing, incoming, {
    mineManual: Object.keys((vpProfile as any)?.manual || {}).filter((k) => (vpProfile as any).manual[k] === true).map((k) => k.replace(/^locations\./, 'locations.')),
    otherEditedAfter, mineUpdatedAt: now, theirsUpdatedAt: mine?.savedProfile?.savedAt,
  }) : { status: 'new' as const, changes: [] as SaveChange[] }
  return { mine, existing, incoming, preview, now, owner, host }
}

/**
 * "Save to my clients": write the owner's Video Pages profile as a saved client the Personalization Modal and Video Outreach can start from. An existing
 * client of THIS owner for the same host is updated (its form fields are not touched, what it already knew is kept); another owner's client is never
 * touched; otherwise a client is created. When both sides edited the same field the result says so (`reason: 'conflict'` with the diff) and nothing is
 * written until the caller says which side wins (`resolve: 'mine' | 'theirs'`) or accepts the automatic rule (`'auto'`: a hand-typed value wins, else the newer write).
 */
export function saveProfileToClients(ownerId: string | null | undefined, vpProfile: unknown, opts: { now?: Date; adoptDeviceLocal?: boolean; resolve?: Resolve } = {}): SaveResult {
  const owner = typeof ownerId === 'string' ? ownerId.trim() : ''
  if (!owner) return { ok: false, reason: 'no-user' }
  try {
    const plan = planSave(ownerId, vpProfile, opts)
    if (!plan || !plan.incoming) return { ok: false, reason: 'no-profile' }
    const { mine, existing, incoming, preview, now, host } = plan
    if (mine && preview.status === 'conflict' && !opts.resolve) return { ok: false, reason: 'conflict', changes: preview.changes, clientId: mine.id }
    const merged = videoPagesToBeam(vpProfile, { existing: existing || null, now })
    const resolved = merged && existing ? applyResolution(merged, existing, incoming, preview.changes, opts.resolve || 'auto') : merged
    const clean = resolved && sanitizeProfile(resolved as BeamBusinessProfile)
    if (!clean || !(Object.keys(clean).length)) return { ok: false, reason: 'no-profile' }
    const snapshot: SavedBusinessProfile = {
      schemaVersion: SAVED_PROFILE_SCHEMA_VERSION, savedAt: now, depth: (vpProfile as any)?.scope === 'complete_profile' ? 'complete_profile' : 'deep',
      host, profile: clean, ownerId: owner, origin: 'video-pages',
      // The Modal reads its pictures from here: only what the owner approved with a rights decision.
      assets: assetRefsFromVideoPages(vpProfile),
    }
    if (JSON.stringify(snapshot).length > MAX_SNAPSHOT_CHARS) return { ok: false, reason: 'too-big' }
    const cc = clean as any
    // The approved facts the owner typed or confirmed also fill the client's own form fields (what the account record and the Personalizer read), never blanking one.
    const fill = (have: string | undefined, next: unknown): string => (typeof next === 'string' && next.trim() ? next : (have || ''))
    if (mine) {
      saveClient({
        ...mine, savedProfile: snapshot,
        businessName: fill(mine.businessName, cc.name), industry: fill(mine.industry, cc.category), location: fill(mine.location, cc.address),
        phone: fill(mine.phone, cc.phone?.value), brandDescription: fill(mine.brandDescription, cc.about_text), tagline: fill(mine.tagline, cc.brand?.slogan),
      })
      return { ok: true, clientId: mine.id, created: false, changes: preview.changes, status: preview.status } }
    const c = clean as any
    const created = createClient({
      name: c.name || host, businessName: c.name || '', industry: c.category || '', location: c.address || '', phone: c.phone?.value || '',
      website: (vpProfile as any).website, brandDescription: c.about_text || '', tagline: c.brand?.slogan || '', savedProfile: snapshot,
    })
    return { ok: true, clientId: created.id, created: true, changes: [], status: 'new' }
  } catch {
    return { ok: false, reason: 'storage' }
  }
}

export type ClaimResult = { ok: true; claimed: boolean } | { ok: false; reason: 'no-user' | 'not-found' | 'other-owner' | 'storage' }

/**
 * "Claim for my account": stamp a device-local saved profile (one with no recorded owner) with this signed-in user's id, so it is
 * offered to them without the device-local label from then on. Only the owner field changes; the snapshot's content, time and depth
 * stay as they were. It never takes a profile that is stamped for a different owner (`other-owner`), and an already-mine profile is
 * left alone (`claimed: false`). Called only by an explicit button press.
 */
export function claimDeviceLocalProfile(ownerId: string | null | undefined, clientId: string): ClaimResult {
  const owner = typeof ownerId === 'string' ? ownerId.trim() : ''
  if (!owner) return { ok: false, reason: 'no-user' }
  try {
    const client = loadClients().find((c) => c.id === clientId)
    const snap = client?.savedProfile
    if (!client || !snap || typeof snap !== 'object') return { ok: false, reason: 'not-found' }
    if (snap.ownerId) return snap.ownerId === owner ? { ok: true, claimed: false } : { ok: false, reason: 'other-owner' }
    saveClient({ ...client, savedProfile: { ...snap, ownerId: owner } })
    return { ok: true, claimed: true }
  } catch {
    return { ok: false, reason: 'storage' }
  }
}
