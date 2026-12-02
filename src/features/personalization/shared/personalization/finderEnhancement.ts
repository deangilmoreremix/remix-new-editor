/**
 * Pure helpers that ENHANCE the business finder's results without replacing anything:
 *  - merge extra records (Google Maps enrichment, CSV import) into the OSM list,
 *  - parse CSV exported by local-business-scraper (or any CSV with similar columns),
 *  - optional result filters (rating / reviews / phone / website / website type).
 */
import { identityKeys, mergeDuplicates } from '../../../../../netlify/functions/_personalization/src/server/businessDiscovery/backfill'
import { scoreBusiness } from '../../../../../netlify/functions/_personalization/src/server/businessDiscovery/businessScoring'
import { mapsRowToRecord } from '../../../../../netlify/functions/_personalization/src/server/businessDiscovery/googleMapsProvider'
import type { MapsListingRow } from '../../../../../netlify/functions/_personalization/src/server/businessDiscovery/googleMapsProvider'
import type { BusinessDiscoveryRecord } from './types'

type Source = NonNullable<BusinessDiscoveryRecord['sources']>[number]

const sourceOf = (r: BusinessDiscoveryRecord): Source => (r.source === 'GOOGLE_MAPS' || r.source === 'CSV_IMPORT' ? r.source : 'OPENSTREETMAP')

/**
 * Merges `extra` records into `current`. Records of the same business (shared phone/site/name+address identity) become
 * one record: the richest wins, gaps are filled from the other. Matched records are re-scored; the list is re-ranked.
 * `current` records that match nothing are returned untouched, so this can only add information.
 */
export function mergeEnhancement(current: BusinessDiscoveryRecord[], extra: BusinessDiscoveryRecord[]): BusinessDiscoveryRecord[] {
  if (extra.length === 0) return current
  const currentKeys = new Set(current.flatMap(identityKeys))
  const extraKeys = new Set(extra.flatMap(identityKeys))
  const merged = mergeDuplicates([...current, ...extra])
  const out = merged.map((r) => {
    const keys = identityKeys(r)
    const fromCurrent = keys.some((k) => currentKeys.has(k))
    const fromExtra = keys.some((k) => extraKeys.has(k))
    const sources = new Set<Source>()
    if (fromCurrent) for (const c of current) if (identityKeys(c).some((k) => keys.includes(k))) (c.sources ?? [sourceOf(c)]).forEach((s) => sources.add(s))
    if (fromExtra) for (const e of extra) if (identityKeys(e).some((k) => keys.includes(k))) (e.sources ?? [sourceOf(e)]).forEach((s) => sources.add(s))
    const base: BusinessDiscoveryRecord = { ...r, source: fromCurrent ? (current.find((c) => identityKeys(c).some((k) => keys.includes(k)))?.source ?? r.source) : r.source, sources: Array.from(sources) }
    // Records enriched by (or new from) another source are re-scored; untouched ones keep their exact score.
    return fromExtra ? (scoreBusiness(base) as BusinessDiscoveryRecord) : base
  })
  return out.sort((a, b) => (b.leadScore ?? 0) - (a.leadScore ?? 0))
}

// ── CSV import ────────────────────────────────────────────────────────────

/** RFC-4180-ish CSV parser (quotes, escaped quotes, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++ } else quoted = false } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((f) => f.trim() !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((f) => f.trim() !== '')) rows.push(row)
  return rows
}

const HEADER_ALIASES: Record<keyof MapsListingRow | 'city' | 'state' | 'country', string[]> = {
  name: ['name', 'business name', 'title'],
  category: ['category', 'type', 'categories'],
  address: ['address', 'full address'],
  phone: ['phone', 'phone number', 'telephone'],
  website: ['website', 'url', 'site'],
  rating: ['rating', 'stars', 'average rating'],
  reviewCount: ['review_count', 'reviews', 'review count', 'reviewcount', 'total reviews'],
  hours: ['hours', 'opening hours', 'schedule'],
  latitude: ['latitude', 'lat'],
  longitude: ['longitude', 'lng', 'lon', 'long'],
  placeUrl: ['place_url', 'place url', 'maps url', 'google maps url', 'link'],
  city: ['city'],
  state: ['state', 'region', 'province'],
  country: ['country'],
}
export const CSV_IMPORT_MAX_ROWS = 500

export interface CsvImportResult { records: BusinessDiscoveryRecord[]; skipped: number; error?: string }

/** Turns a local-business-scraper style CSV into finder records (source CSV_IMPORT). Never throws. */
export function recordsFromScraperCsv(text: string, fallbackCategory = 'Imported business'): CsvImportResult {
  let table: string[][]
  try { table = parseCsv(text) } catch { return { records: [], skipped: 0, error: 'That file could not be read as CSV.' } }
  if (table.length < 2) return { records: [], skipped: 0, error: 'The CSV has no data rows.' }
  const header = table[0].map((h) => h.trim().toLowerCase())
  const col = (key: keyof typeof HEADER_ALIASES): number => HEADER_ALIASES[key].map((a) => header.indexOf(a)).find((i) => i >= 0) ?? -1
  const idx = Object.fromEntries((Object.keys(HEADER_ALIASES) as Array<keyof typeof HEADER_ALIASES>).map((k) => [k, col(k)])) as Record<keyof typeof HEADER_ALIASES, number>
  if (idx.name < 0) return { records: [], skipped: 0, error: 'The CSV needs a "name" column.' }
  const records: BusinessDiscoveryRecord[] = []
  let skipped = 0
  for (const cells of table.slice(1, CSV_IMPORT_MAX_ROWS + 1)) {
    const get = (k: keyof typeof HEADER_ALIASES) => (idx[k] >= 0 ? (cells[idx[k]] ?? '').trim() : '')
    const row: MapsListingRow = {
      name: get('name'), category: get('category'), address: get('address'), phone: get('phone'), website: get('website'),
      rating: get('rating') || null, reviewCount: get('reviewCount') || null, hours: get('hours'),
      latitude: get('latitude') || null, longitude: get('longitude') || null, placeUrl: get('placeUrl'),
    }
    const rec = mapsRowToRecord(row, { category: fallbackCategory, source: 'CSV_IMPORT', index: records.length + skipped })
    if (!rec) { skipped++; continue }
    const city = get('city'); const region = get('state'); const country = get('country')
    records.push({ ...rec, ...(city ? { city } : {}), ...(region ? { region } : {}), ...(country ? { country } : {}) })
  }
  return { records, skipped: skipped + Math.max(0, table.length - 1 - CSV_IMPORT_MAX_ROWS) }
}

// ── Filters ───────────────────────────────────────────────────────────────

export interface FinderFilters {
  minRating?: number
  minReviews?: number
  requirePhone?: boolean
  requireWebsite?: boolean
  /** Keep only records whose website presents this way. */
  websiteType?: NonNullable<BusinessDiscoveryRecord['websiteType']> | 'any'
}

export const EMPTY_FINDER_FILTERS: FinderFilters = {}

export function filtersActive(f: FinderFilters): boolean {
  return !!(f.minRating || f.minReviews || f.requirePhone || f.requireWebsite || (f.websiteType && f.websiteType !== 'any'))
}

/** Filters never remove anything unless a filter is set. Records with no rating/review data are kept by rating filters only if unknown ratings are not excluded. */
export function applyFinderFilters(records: BusinessDiscoveryRecord[], f: FinderFilters): BusinessDiscoveryRecord[] {
  if (!filtersActive(f)) return records
  return records.filter((r) => {
    if (f.minRating && (r.rating ?? 0) < f.minRating) return false
    if (f.minReviews && (r.reviewCount ?? 0) < f.minReviews) return false
    if (f.requirePhone && !r.phone) return false
    if (f.requireWebsite && !r.website) return false
    if (f.websiteType && f.websiteType !== 'any' && r.websiteType !== f.websiteType) return false
    return true
  })
}
