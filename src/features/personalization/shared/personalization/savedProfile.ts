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
import type { DiscoveredAsset, DiscoveredAssetCategory, DiscoveryDepth } from './types'

export const SAVED_PROFILE_SCHEMA_VERSION = 1
/** Same as the public enrichment cache, so "stale" means the same thing everywhere. */
export const SAVED_PROFILE_MAX_AGE_DAYS = 7

/**
 * A photo the website published, kept small: where it is, what kind it is, how big, and which page it came from.
 * Enough for a bulk run to pick each business's own photos without opening it. Never the image bytes.
 */
export interface SavedAssetRef {
  id: string
  category: DiscoveredAssetCategory
  /** https address of the picture itself. */
  url: string
  /** https page it was found on. */
  sourcePage: string
  subtype?: string
  width?: number
  height?: number
  aspectRatio?: number
  transparency?: 'likely' | 'possible' | 'unlikely'
  quality?: number
  relevance?: number
  confidence?: number
  relatedName?: string
  relatedKind?: 'product' | 'service' | 'team'
  alt?: string
  /** How the picture was found (for example a structured data tag, a gallery, an image on the page). Kept so a saved business still says how each photo was read. */
  method?: string
}

export interface SavedBusinessProfile {
  schemaVersion: number
  savedAt: string
  depth: Exclude<DiscoveryDepth, 'quick'>
  /** Host the profile was discovered on (no scheme/path), used to refuse restoring onto another business. */
  host: string
  profile: BeamBusinessProfile
  /** Present once a run has looked at the photos (possibly empty). Older saved profiles have none. */
  assets?: SavedAssetRef[]
  /**
   * What the run asked for, kept only when it asked for part of the website: the business-profile sections and the photo kinds.
   * Absent means everything was asked for. A snapshot of a filtered run is never reused for a request it does not cover.
   */
  sections?: string[]
  categories?: string[]
}

/** The part of a website a discovery run was asked to read. Empty or absent means everything. */
export interface RequestScope { sections?: readonly string[]; categories?: readonly string[] }

const SCOPE_NAME = /^[a-z][a-z_]{0,39}$/
const scopeList = (input: unknown): string[] => {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  for (const v of input) if (typeof v === 'string' && SCOPE_NAME.test(v)) { seen.add(v); if (seen.size >= 30) break }
  return [...seen]
}

/** The scope to store: only the dimensions that were narrowed, each a short list of plain names. Nothing for a run that asked for everything. */
export function sanitizeScope(input: unknown): { sections?: string[]; categories?: string[] } {
  const r = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const sections = scopeList(r.sections)
  const categories = scopeList(r.categories)
  return { ...(sections.length ? { sections } : {}), ...(categories.length ? { categories } : {}) }
}

const dimensionCovers = (saved: readonly string[] | undefined, wanted: readonly string[] | undefined): boolean => {
  if (!saved || saved.length === 0) return true // the saved run read everything
  if (!wanted || wanted.length === 0) return false // asking for everything is not met by part of it
  return wanted.every((w) => saved.includes(w))
}

/** Whether a saved snapshot read at least what a new request asks for. A snapshot of a filtered run does not satisfy a wider request. */
export const coversRequest = (saved: RequestScope | null | undefined, wanted?: RequestScope | null): boolean =>
  dimensionCovers(saved?.sections, wanted?.sections) && dimensionCovers(saved?.categories, wanted?.categories)

/** The most photo references kept per business. */
export const MAX_ASSET_REFS = 40

const SECTIONS = ['products', 'services', 'offers', 'ctas', 'testimonials', 'selling_points', 'faqs', 'events', 'opening_hours', 'locations', 'video_items'] as const
type Section = (typeof SECTIONS)[number]
/** localStorage is small; the worker already caps these, this is the backstop. */
const MAX_PER_SECTION = 60

export const hostOf = (website: string | undefined | null): string => {
  const raw = (website ?? '').trim()
  if (!raw) return ''
  try { return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '').toLowerCase() } catch { return '' }
}

const isHttp = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//i.test(v)

const str = (v: unknown): v is string => typeof v === 'string'
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/**
 * What type each field of a record must have. A worker or a stored copy can carry a field of the wrong type (a number where text goes, a text
 * where a list goes); every reader assumes the declared type, so one bad field would otherwise take a whole screen down. A field of the wrong
 * type is removed (never guessed at); a record missing the field that makes it meaningful (a product's name, an offer's text) is dropped.
 * Fields this table does not name pass through untouched.
 */
interface RecordShape { need: string[]; needAny?: string[]; needHttp?: string[]; text: string[]; lists: string[]; numbers: string[]; flags: string[] }
const shape = (need: string[], o: Partial<Omit<RecordShape, 'need'>> = {}): RecordShape => ({ need, text: [], lists: [], numbers: [], flags: [], ...o })
const ITEM = ['description', 'price', 'image_url', 'amount', 'currency', 'availability', 'category', 'item_url', 'area_served', 'purchase_url', 'booking_url', 'method', 'source_url']
const SHAPES: Record<string, RecordShape> = {
  products: shape(['name'], { text: ITEM, lists: ['variants', 'image_urls', 'features', 'benefits', 'video_urls'], numbers: ['confidence'], flags: ['featured'] }),
  services: shape(['name'], { text: ITEM, lists: ['variants', 'image_urls', 'features', 'benefits', 'video_urls'], numbers: ['confidence'], flags: ['featured'] }),
  offers: shape(['text'], { text: ['valid_until', 'season', 'discount', 'promo_code', 'conditions', 'method', 'source_url'], numbers: ['confidence'], flags: ['limited'] }),
  ctas: shape(['text', 'url'], { text: ['intent', 'detail', 'method', 'source_url'], numbers: ['confidence'] }),
  testimonials: shape(['text'], { text: ['author', 'kind', 'date', 'about', 'method', 'source_url'], numbers: ['rating', 'confidence'] }),
  selling_points: shape(['text'], { text: ['kind', 'method', 'source_url'], numbers: ['confidence'] }),
  faqs: shape(['question', 'answer'], { text: ['method', 'source_url'], numbers: ['confidence'] }),
  events: shape(['name'], { text: ['start_date', 'end_date', 'location', 'url', 'method', 'source_url'], numbers: ['confidence'] }),
  opening_hours: shape(['day'], { text: ['open', 'close', 'method', 'source_url'], numbers: ['confidence'] }),
  locations: shape([], { needAny: ['name', 'address', 'city'], text: ['location_id', 'name', 'address', 'city', 'phone', 'method', 'source_url'], numbers: ['confidence'] }),
  video_items: shape(['video_id'], { needHttp: ['url'], text: ['kind', 'provider', 'title', 'description', 'poster_url', 'purpose', 'product', 'service', 'note', 'method', 'source_url'], numbers: ['duration_seconds', 'width', 'height', 'confidence'], flags: ['import_eligible'] }),
  history: shape(['text'], { text: ['method', 'source_url'], numbers: ['year', 'confidence'] }),
  people: shape(['name'], { text: ['role', 'image_url', 'method', 'source_url'], numbers: ['confidence'] }),
}

function cleanRecord(raw: unknown, sh: RecordShape): Record<string, unknown> | null {
  if (!isRecord(raw)) return null
  const r: Record<string, unknown> = { ...raw }
  for (const k of sh.need) if (!nonEmpty(r[k])) return null
  if (sh.needAny && !sh.needAny.some((k) => nonEmpty(r[k]))) return null
  for (const k of sh.needHttp ?? []) if (!isHttp(r[k])) return null
  for (const k of sh.text) if (k in r && r[k] != null && !str(r[k])) delete r[k]
  for (const k of sh.lists) if (k in r && r[k] != null) { r[k] = Array.isArray(r[k]) ? (r[k] as unknown[]).filter(nonEmpty) : undefined; if (r[k] === undefined) delete r[k] }
  for (const k of sh.numbers) if (k in r && r[k] != null && !(typeof r[k] === 'number' && Number.isFinite(r[k]))) delete r[k]
  for (const k of sh.flags) if (k in r && r[k] != null && typeof r[k] !== 'boolean') delete r[k]
  return r
}

const BRAND_TEXT = ['messaging', 'headline', 'slogan', 'tagline', 'primary_color', 'secondary_color', 'accent_color', 'background_color', 'typography', 'heading_font', 'body_font', 'heading_style', 'body_style', 'tone_of_voice', 'personality', 'source_url']

/** The profile with every field of the wrong type removed and every record that lost what made it meaningful dropped. Well-formed data comes back equal. */
export function cleanProfileTypes<T>(input: T): T {
  if (!isRecord(input)) return input
  const p: Record<string, unknown> = { ...input }
  for (const k of ['name', 'category', 'address', 'website', 'extraction_method', 'about_text', 'about_source_url', 'content_hash']) if (k in p && p[k] != null && !str(p[k])) delete p[k]
  for (const k of ['phone', 'email']) if (k in p && p[k] != null && !(isRecord(p[k]) && nonEmpty((p[k] as Record<string, unknown>).value))) delete p[k]
  if ('social_profiles' in p && p.social_profiles != null) {
    p.social_profiles = isRecord(p.social_profiles) ? Object.fromEntries(Object.entries(p.social_profiles).filter(([, v]) => nonEmpty(v))) : undefined
    if (p.social_profiles === undefined) delete p.social_profiles
  }
  for (const [name, sh] of Object.entries(SHAPES)) {
    if (!(name in p) || p[name] == null) continue
    p[name] = Array.isArray(p[name]) ? (p[name] as unknown[]).map((it) => cleanRecord(it, sh)).filter((x): x is Record<string, unknown> => x !== null) : []
  }
  if ('videos' in p && p.videos != null) p.videos = Array.isArray(p.videos) ? p.videos.filter(isHttp) : []
  if ('edited_fields' in p && p.edited_fields != null) p.edited_fields = Array.isArray(p.edited_fields) ? p.edited_fields.filter(str) : []
  const rs = p.rating_summary
  if (rs != null) {
    if (isRecord(rs)) {
      const r = { ...rs }
      for (const k of ['count', 'best']) if (k in r && r[k] != null && !(typeof r[k] === 'number' && Number.isFinite(r[k]))) delete r[k]
      p.rating_summary = r
    } else delete p.rating_summary
  }
  if ('brand' in p && p.brand != null) {
    if (!isRecord(p.brand)) delete p.brand
    else {
      const b: Record<string, unknown> = { ...p.brand }
      for (const k of BRAND_TEXT) if (k in b && b[k] != null && !str(b[k])) delete b[k]
      for (const k of ['palette', 'logo_variants']) if (k in b && b[k] != null) b[k] = Array.isArray(b[k]) ? (b[k] as unknown[]).filter(k === 'logo_variants' ? isHttp : nonEmpty) : []
      for (const k of ['heading_weight', 'body_weight']) if (k in b && b[k] != null && !(typeof b[k] === 'number' && Number.isFinite(b[k]) && b[k] >= 1 && b[k] <= 1000)) delete b[k]
      if ('confidence' in b && b.confidence != null && !(typeof b.confidence === 'number' && Number.isFinite(b.confidence))) delete b.confidence
      p.brand = b
    }
  }
  // Well-formed data comes back as the very same object, so nothing downstream sees a needless copy.
  return JSON.stringify(p) === JSON.stringify(input) ? input : (p as T)
}

/** Keep only well-formed, sourced facts. Anything without an http(s) source page is dropped, not repaired. */
export function sanitizeProfile(input: unknown): BeamBusinessProfile | null {
  if (!input || typeof input !== 'object') return null
  const p = cleanProfileTypes(input as Record<string, unknown>)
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

const CATEGORIES = new Set<string>(['person', 'logo', 'product', 'service', 'completed_work', 'storefront', 'office', 'branded_vehicle', 'team', 'brand'])
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const unit = (v: unknown): number | undefined => (finite(v) ? Math.max(0, Math.min(1, v)) : undefined)
const short = (v: unknown, n: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined)

/** Keep only well-formed photo references: an https picture and an https page, a known kind, bounded text and numbers. */
export function sanitizeAssetRefs(input: unknown): SavedAssetRef[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const out: SavedAssetRef[] = []
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue
    const a = raw as Record<string, unknown>
    const url = typeof a.url === 'string' ? a.url.trim() : ''
    const sourcePage = typeof a.sourcePage === 'string' ? a.sourcePage.trim() : ''
    if (!/^https:\/\//i.test(url) || url.length > 600 || !isHttp(sourcePage) || sourcePage.length > 600) continue
    if (typeof a.category !== 'string' || !CATEGORIES.has(a.category)) continue
    const id = short(a.id, 80)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const ref: SavedAssetRef = { id, category: a.category as DiscoveredAssetCategory, url, sourcePage }
    const subtype = short(a.subtype, 40); if (subtype) ref.subtype = subtype
    if (finite(a.width) && finite(a.height) && a.width > 0 && a.height > 0 && a.width < 20000 && a.height < 20000) { ref.width = Math.round(a.width); ref.height = Math.round(a.height) }
    if (finite(a.aspectRatio) && a.aspectRatio > 0 && a.aspectRatio < 50) ref.aspectRatio = a.aspectRatio
    if (a.transparency === 'likely' || a.transparency === 'possible' || a.transparency === 'unlikely') ref.transparency = a.transparency
    const quality = unit(a.quality); if (quality !== undefined) ref.quality = quality
    const relevance = unit(a.relevance); if (relevance !== undefined) ref.relevance = relevance
    const confidence = unit(a.confidence); if (confidence !== undefined) ref.confidence = confidence
    const relatedName = short(a.relatedName, 120); if (relatedName) ref.relatedName = relatedName
    if (a.relatedKind === 'product' || a.relatedKind === 'service' || a.relatedKind === 'team') ref.relatedKind = a.relatedKind
    const alt = short(a.alt, 160); if (alt) ref.alt = alt
    const method = short(a.method, 40); if (method) ref.method = method
    out.push(ref)
    if (out.length >= MAX_ASSET_REFS) break
  }
  return out
}

const rank = (a: SavedAssetRef): number => (a.relevance ?? 0) + (a.quality ?? 0) + (a.confidence ?? 0)

/** From the assets found in a run: the usable ones (not rejected, not irrelevant), best first, capped. */
export function refsFromAssets(assets: ReadonlyArray<Pick<DiscoveredAsset, 'id' | 'category' | 'previewUrl' | 'sourceUrl' | 'sourcePage' | 'subtype' | 'width' | 'height' | 'aspectRatio' | 'transparencyHint' | 'qualityScore' | 'relevanceScore' | 'confidence' | 'relatedName' | 'relatedKind' | 'altText' | 'extractionMethod' | 'rejected'>> | null | undefined): SavedAssetRef[] {
  const refs = (assets ?? [])
    .filter((a) => !a.rejected && a.category !== 'irrelevant')
    .map((a) => ({
      id: a.id, category: a.category, url: a.previewUrl, sourcePage: a.sourcePage || a.sourceUrl,
      subtype: a.subtype, width: a.width, height: a.height, aspectRatio: a.aspectRatio, transparency: a.transparencyHint,
      quality: a.qualityScore, relevance: a.relevanceScore, confidence: a.confidence,
      relatedName: a.relatedName, relatedKind: a.relatedKind, alt: a.altText, method: a.extractionMethod,
    }))
  return sanitizeAssetRefs(refs.sort((x, y) => rank(y as SavedAssetRef) - rank(x as SavedAssetRef)))
}

/**
 * The same photos as discovered assets again, so the existing recommenders can rank them. Ids are prefixed with the
 * business's host: two businesses can never share an asset id, so a photo cannot be picked for the wrong business.
 */
export function assetsFromRefs(refs: readonly SavedAssetRef[] | null | undefined, host: string): DiscoveredAsset[] {
  return sanitizeAssetRefs(refs).map((r) => ({
    id: `${host}:${r.id}`, sourceUrl: r.url, previewUrl: r.url, sourcePage: r.sourcePage, sourceType: 'WEBSITE', category: r.category,
    confidence: r.confidence, qualityScore: r.quality, relevanceScore: r.relevance,
    selected: false, recommended: false, rejected: false, assignedSection: null, autoAssigned: false,
    subtype: r.subtype, width: r.width, height: r.height, aspectRatio: r.aspectRatio, transparencyHint: r.transparency,
    relatedName: r.relatedName, relatedKind: r.relatedKind, altText: r.alt,
  }) as DiscoveredAsset)
}

export function snapshotProfile(
  profile: BeamBusinessProfile | null | undefined,
  depth: DiscoveryDepth,
  website: string | undefined,
  now: Date = new Date(),
  assets?: readonly SavedAssetRef[] | null,
  scope?: RequestScope | null,
): SavedBusinessProfile | null {
  const host = hostOf(website)
  const clean = sanitizeProfile(profile)
  // Quick discovery produces no profile, and a profile with no known host can't be matched back safely.
  if (!clean || depth === 'quick' || !host) return null
  const refs = sanitizeAssetRefs(assets)
  // An empty list is kept when the run looked at the photos (nothing usable found), so it is not read again for nothing.
  return { schemaVersion: SAVED_PROFILE_SCHEMA_VERSION, savedAt: now.toISOString(), depth, host, profile: clean, ...(assets != null ? { assets: refs } : {}), ...sanitizeScope(scope) }
}

/**
 * The snapshot to store when a business is saved. A profile that was only reopened from storage (`reopened` is that same
 * object) keeps the snapshot it already had: it was not discovered now, so its time and depth must not change.
 */
export function snapshotForSave(
  discovered: BeamBusinessProfile | null | undefined,
  reopened: BeamBusinessProfile | null | undefined,
  depth: DiscoveryDepth,
  website: string | undefined,
  existing: SavedBusinessProfile | null | undefined,
  now: Date = new Date(),
  assets?: readonly SavedAssetRef[] | null,
  scope?: RequestScope | null,
): SavedBusinessProfile | null {
  if (discovered != null && discovered === reopened) return existing ?? null
  return snapshotProfile(discovered, depth, website, now, assets, scope) ?? existing ?? null
}

/** The photo references stored with a saved business, only when they belong to this website. */
export function restoreAssetRefs(saved: unknown, website: string | undefined): SavedAssetRef[] {
  if (!saved || typeof saved !== 'object') return []
  const s = saved as Partial<SavedBusinessProfile>
  if (s.schemaVersion !== SAVED_PROFILE_SCHEMA_VERSION || !s.host || s.host !== hostOf(website)) return []
  return sanitizeAssetRefs(s.assets)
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
    case 'video_items': return pick('video_id') || pick('url')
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
