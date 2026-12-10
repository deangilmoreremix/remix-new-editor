/**
 * Saved business profile (item 24): a versioned snapshot of what deep discovery found, kept on the
 * user's own saved client so the next video for that business starts from it instead of re-crawling.
 *
 * Rules:
 *  - It is the user's data in the user's browser storage (same place as the saved client). Nothing is
 *    shared across users here.
 *  - A snapshot is only restored for the same website and the same schema version; otherwise it is ignored.
 *  - Restored data is re-validated (every fact needs an http(s) source page) because storage can be edited.
 *  - A refresh never silently replaces it: the user sees what changed first (diffProfiles) and saves.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import type { DiscoveryDepth } from './types'

export const SAVED_PROFILE_SCHEMA_VERSION = 1
/** Same as the public enrichment cache, so "stale" means the same thing everywhere. */
export const SAVED_PROFILE_MAX_AGE_DAYS = 7

export interface SavedBusinessProfile {
  schemaVersion: number
  savedAt: string
  depth: Exclude<DiscoveryDepth, 'quick'>
  /** Host the profile was discovered on (no scheme/path), used to refuse restoring onto another business. */
  host: string
  profile: BeamBusinessProfile
}

const SECTIONS = ['products', 'services', 'offers', 'ctas', 'testimonials', 'selling_points', 'faqs', 'events', 'opening_hours', 'locations'] as const
type Section = (typeof SECTIONS)[number]
/** localStorage is small; the worker already caps these, this is the backstop. */
const MAX_PER_SECTION = 60

export const hostOf = (website: string | undefined | null): string => {
  const raw = (website ?? '').trim()
  if (!raw) return ''
  try { return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '').toLowerCase() } catch { return '' }
}

const isHttp = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//i.test(v)

/** Keep only well-formed, sourced facts. Anything without an http(s) source page is dropped, not repaired. */
export function sanitizeProfile(input: unknown): BeamBusinessProfile | null {
  if (!input || typeof input !== 'object') return null
  const p = input as Record<string, unknown>
  const out: Record<string, unknown> = { ...p }
  for (const s of SECTIONS) {
    const list = p[s]
    if (list == null) continue
    out[s] = Array.isArray(list)
      ? list.filter((it) => it && typeof it === 'object' && isHttp((it as { source_url?: unknown }).source_url)).slice(0, MAX_PER_SECTION)
      : []
  }
  if (Array.isArray(p.videos)) out.videos = p.videos.filter(isHttp).slice(0, MAX_PER_SECTION)
  // A published average needs a real number and a source page, or it is dropped.
  const rs = p.rating_summary as { value?: unknown; source_url?: unknown } | null | undefined
  if (rs != null && !(typeof rs === 'object' && typeof rs.value === 'number' && Number.isFinite(rs.value) && isHttp(rs.source_url))) delete out.rating_summary
  return out as BeamBusinessProfile
}

export function snapshotProfile(
  profile: BeamBusinessProfile | null | undefined,
  depth: DiscoveryDepth,
  website: string | undefined,
  now: Date = new Date(),
): SavedBusinessProfile | null {
  const host = hostOf(website)
  const clean = sanitizeProfile(profile)
  // Quick discovery produces no profile, and a profile with no known host can't be matched back safely.
  if (!clean || depth === 'quick' || !host) return null
  return { schemaVersion: SAVED_PROFILE_SCHEMA_VERSION, savedAt: now.toISOString(), depth, host, profile: clean }
}

export function restoreProfile(saved: unknown, website: string | undefined): BeamBusinessProfile | null {
  if (!saved || typeof saved !== 'object') return null
  const s = saved as Partial<SavedBusinessProfile>
  if (s.schemaVersion !== SAVED_PROFILE_SCHEMA_VERSION) return null
  if (!s.host || s.host !== hostOf(website)) return null
  return sanitizeProfile(s.profile)
}

export function profileAgeDays(saved: Pick<SavedBusinessProfile, 'savedAt'>, now: Date = new Date()): number {
  const t = Date.parse(saved.savedAt)
  return Number.isFinite(t) ? Math.max(0, Math.floor((now.getTime() - t) / 86_400_000)) : Number.POSITIVE_INFINITY
}

export const isProfileStale = (saved: Pick<SavedBusinessProfile, 'savedAt'>, now: Date = new Date()): boolean =>
  profileAgeDays(saved, now) >= SAVED_PROFILE_MAX_AGE_DAYS

export interface ProfileDiff { section: Section; added: number; removed: number }

const keyOf = (section: Section, it: Record<string, unknown>): string => {
  const pick = (k: string) => (typeof it[k] === 'string' ? (it[k] as string).trim().toLowerCase() : '')
  switch (section) {
    case 'products': case 'services': return `${pick('name')}|${pick('price')}`
    case 'ctas': return pick('url')
    case 'opening_hours': return `${pick('day')}|${pick('open')}|${pick('close')}`
    case 'locations': return pick('location_id') || pick('address')
    default: return pick('text')
  }
}

/** What a refresh would change, per section. Only sections with a change are returned. */
export function diffProfiles(oldP: BeamBusinessProfile | null | undefined, newP: BeamBusinessProfile | null | undefined): ProfileDiff[] {
  const out: ProfileDiff[] = []
  for (const section of SECTIONS) {
    const a = new Set(((oldP?.[section] ?? []) as unknown as Record<string, unknown>[]).map((i) => keyOf(section, i)))
    const b = new Set(((newP?.[section] ?? []) as unknown as Record<string, unknown>[]).map((i) => keyOf(section, i)))
    const added = [...b].filter((k) => !a.has(k)).length
    const removed = [...a].filter((k) => !b.has(k)).length
    if (added || removed) out.push({ section, added, removed })
  }
  return out
}
