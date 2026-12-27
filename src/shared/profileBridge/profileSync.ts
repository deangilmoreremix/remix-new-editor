/**
 * Two-way sync rules for the shared business profile (VP-012). Pure and deterministic: no storage, no network.
 *
 *   planSavedImport(local, entry)     Saved profile (from the Personalization Modal or Video Outreach) -> a Video Pages profile that already has one:
 *                                     the field-by-field differences (the same ones the "Refresh from website" review shows), and whether the saved copy is OLDER than
 *                                     what is on the page (stale: it must not overwrite it).
 *   finishSavedImport(local, next)    The profile to keep once the owner accepts: their approvals, typed values and rejections stay; anything the saved copy changed
 *                                     has to be approved again; nothing imported is approved.
 *   assetRefsFromVideoPages(profile)  Video Pages -> Modal: ONLY pictures the owner approved with a rights decision (owned or licensed), never a rejected or unreviewed one.
 *   carryVideoPagesExtension(prev, next)  A Modal save must not erase the Video Pages approvals kept beside a saved profile.
 *   modalSharedPayload(client, snap)  Modal -> Video Outreach: the business facts the owner saved on the client; no picture, quote or offer (the Modal has no rights decision).
 */
import { diffProfiles, mergeRefresh } from '../../lib/landingPages/enhance/businessProfile.js'
import { approvedView } from '../../lib/landingPages/enhance/approvedView.js'
import { sanitizeSavedProfile, safeProfileUrl } from '../../lib/landingPages/enhance/savedProfile.js'
import type { SavedAssetRef, SavedBusinessProfile } from '../../features/personalization/shared/personalization/savedProfile'
import { sanitizeAssetRefs } from '../../features/personalization/shared/personalization/savedProfile'
import { beamToVideoPages } from './profileBridge'
import type { SavedProfileEntry } from './savedProfileStore'
import { SHARED_KIND, SHARED_VERSION, validateSharedPayload } from './sharedProfile'

type Rec = Record<string, any>
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})
const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
const COLLECTIONS = ['products', 'services', 'offers', 'testimonials', 'faqs', 'locations', 'assets'] as const

export interface ImportPlan {
  status: 'none' | 'same' | 'stale' | 'changes'
  /** Plain words for the owner. */
  note: string
  changes: any[]
  /** The profile to review (the saved copy laid over the page's profile, nothing approved). Null unless there is something to apply. */
  next: Rec | null
}

const ms = (v: unknown) => { const t = Date.parse(typeof v === 'string' ? v : ''); return Number.isFinite(t) ? t : 0 }

/** The revision the saved copy last got from Video Pages (undefined when it was written by the Modal or Outreach only). */
const savedRevision = (entry: SavedProfileEntry): number | undefined => {
  const r = (entry.profile as any)?.video_pages?.revision
  return typeof r === 'number' && Number.isFinite(r) ? r : undefined
}

/** Is the saved copy older than the profile on the page? Compared by revision when Video Pages wrote it, otherwise by time. */
export function isSavedStale(local: Rec, entry: SavedProfileEntry): boolean {
  const rev = savedRevision(entry)
  if (rev !== undefined) return rev < (Number(local.revision) || 0)
  const localAt = Math.max(ms(local.discoveredAt), ms(local.updatedAt))
  return !!localAt && ms(entry.savedAt) < localAt
}

export function planSavedImport(localIn: unknown, entry: SavedProfileEntry | null | undefined): ImportPlan {
  const local = sanitizeSavedProfile(localIn) as Rec | null
  if (!local || !entry) return { status: 'none', note: '', changes: [], next: null }
  const imported = beamToVideoPages(entry.profile, { website: entry.website, savedAt: entry.savedAt, previousRevision: Number(local.revision) || 0, scope: entry.depth === 'complete_profile' ? 'complete_profile' : 'deep' }) as Rec | null
  if (!imported) return { status: 'none', note: '', changes: [], next: null }
  // Keep what the page has and the saved copy lacks: the saved copy must never delete anything.
  const next: Rec = JSON.parse(JSON.stringify(imported))
  for (const k of Object.keys(rec(local.business))) if (!rec(next.business)[k] && rec(local.business)[k]) next.business = { ...rec(next.business), [k]: local.business[k] }
  for (const c of COLLECTIONS) {
    const have = new Set(list(next[c]).map((i) => i.id))
    next[c] = [...list(next[c]), ...list(local[c]).filter((i) => !have.has(i.id))]
  }
  next.brand = { ...rec(local.brand), ...Object.fromEntries(Object.entries(rec(next.brand)).filter(([, v]) => (Array.isArray(v) ? v.length : !!v))) }
  const changes = diffProfiles(local, next).filter((c: any) => c.kind !== 'removed')
  const applicable = changes.filter((c: any) => c.kind !== 'kept')
  if (!applicable.length) return { status: 'same', note: changes.length ? 'The saved profile only differs where you typed your own version. Yours is kept.' : 'Your page already has everything in the saved profile.', changes, next: null }
  if (isSavedStale(local, entry)) return { status: 'stale', note: 'The saved profile is older than the one on this page, so it was not used. Nothing changed.', changes, next: null }
  return { status: 'changes', note: 'The saved profile differs from this page. Choose whether to update. Nothing you approved or typed is replaced without you seeing it here.', changes, next }
}

/**
 * What to keep when the owner accepts a saved-profile update. The Refresh merge keeps approvals, typed values and rejections; on top of that,
 * a value or item that the saved copy CHANGED is no longer approved (the owner approved a different text), unless the owner typed it.
 */
export function finishSavedImport(localIn: unknown, nextIn: unknown): Rec {
  const local = rec(localIn); const next = rec(nextIn)
  const changes = diffProfiles(local, next)
  const merged = mergeRefresh(local, next) as Rec
  const manual = rec(local.manual)
  const reset = new Set<string>()
  const approved = new Set<string>(list(merged.approvedFields))
  for (const c of changes) {
    if (c.kind !== 'changed' || manual[c.path]) continue
    if (c.path.startsWith('business.')) approved.delete(c.path)
    else reset.add(c.path)
  }
  merged.approvedFields = [...approved]
  for (const coll of COLLECTIONS) merged[coll] = list(merged[coll]).map((i) => (reset.has(`${coll}.${i.id}`) ? { ...i, approved: false } : i))
  return merged
}

/**
 * Pictures the owner approved in Video Pages with a rights decision, as the Modal's photo references (a logo stays a logo).
 * Rejected, unapproved, broken and rights-unreviewed pictures are never returned.
 */
export function assetRefsFromVideoPages(profileIn: unknown): SavedAssetRef[] {
  const clean = sanitizeSavedProfile(profileIn) as Rec | null
  if (!clean || !clean.website) return []
  const kind: Rec = { logo: 'logo', product: 'product', service: 'service', completed_work: 'completed_work', storefront: 'storefront', office: 'office', branded_vehicle: 'branded_vehicle', team: 'team', person: 'person', brand: 'brand' }
  const logoId = rec(clean.brand).logoId
  const refs = list(approvedView(clean).assets).map((a) => {
    const category = a.id === logoId ? 'logo' : kind[a.category]
    return category ? { id: a.id, category, url: a.url, sourcePage: safeProfileUrl(a.sourcePage) || safeProfileUrl(rec(a.provenance).sourceUrl) || clean.website, ...(a.alt ? { alt: a.alt } : {}), method: 'video-pages' } : null
  }).filter(Boolean)
  return sanitizeAssetRefs(refs)
}

/** A Modal save replaces the saved profile with the freshly read one; the Video Pages part (approvals, rights, shared payload) beside it is kept. */
export function carryVideoPagesExtension(prev: SavedBusinessProfile | null | undefined, next: SavedBusinessProfile | null | undefined): SavedBusinessProfile | null | undefined {
  const ext = (prev?.profile as any)?.video_pages
  if (!next || !ext || (next.profile as any)?.video_pages) return next
  return { ...next, profile: { ...next.profile, video_pages: ext } as any, assets: next.assets?.length ? next.assets : prev?.assets }
}

/**
 * The shared payload for a business only the Modal saved (no Video Pages hand-off): the facts on the saved client the owner confirmed in the form.
 * No pictures, quotes or offers: the Modal records no rights or permission decision for them.
 */
export function modalSharedPayload(client: Rec, snap: SavedBusinessProfile): ReturnType<typeof validateSharedPayload> {
  const website = typeof client.website === 'string' ? client.website : ''
  const url = /^https?:\/\//i.test(website) ? website.replace(/^http:/i, 'https:') : `https://${website}`
  return validateSharedPayload({
    kind: SHARED_KIND, v: SHARED_VERSION, host: snap.host, website: url, revision: 0, updatedAt: snap.savedAt,
    business: { name: client.businessName || client.name, industry: client.industry, description: client.brandDescription, phone: client.phone, email: client.email, address: client.location },
    locations: [], testimonials: [], assets: [], offers: [], brand: { colors: [], fonts: [], logoUrl: '', tagline: '' },
  })
}
