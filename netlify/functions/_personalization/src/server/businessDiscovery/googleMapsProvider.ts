import type { BusinessDiscoveryRecord } from './types'
import { classifyWebsiteType } from './websiteType'

/** One listing as returned by the maps scraper worker (Netlify function or Beam worker). */
export interface MapsListingRow {
  name?: string
  category?: string
  address?: string
  phone?: string
  website?: string
  rating?: number | string | null
  reviewCount?: number | string | null
  hours?: string
  latitude?: number | string | null
  longitude?: number | string | null
  placeUrl?: string
}

export interface MapsScrapeResult {
  ok: boolean
  /** Consent wall, CAPTCHA or block detected: the scraper stopped and returned nothing further. */
  blocked?: boolean
  rows: MapsListingRow[]
  error?: string
}

const str = (v: unknown, max = 300): string | undefined => {
  if (typeof v !== 'string') return undefined
  const t = v.replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, max) : undefined
}
const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : undefined
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
}

/** Maps one scraper row to a finder record. Returns null when the row has no usable name. */
export function mapsRowToRecord(
  row: MapsListingRow,
  ctx: { category: string; source?: 'GOOGLE_MAPS' | 'CSV_IMPORT'; index?: number },
): BusinessDiscoveryRecord | null {
  const name = str(row.name, 200)
  if (!name) return null
  const source = ctx.source ?? 'GOOGLE_MAPS'
  const address = str(row.address, 300)
  const website = str(row.website, 300)
  const rating = num(row.rating)
  const reviewCount = num(row.reviewCount)
  const lat = num(row.latitude)
  const lng = num(row.longitude)
  const placeUrl = str(row.placeUrl, 500)
  const prefix = source === 'CSV_IMPORT' ? 'csv' : 'maps'
  return {
    id: `${prefix}-${slug(placeUrl ?? `${name}-${address ?? ctx.index ?? ''}`)}`,
    source,
    sources: [source],
    name,
    category: str(row.category, 120) ?? ctx.category,
    address,
    phone: str(row.phone, 60),
    website,
    websiteType: classifyWebsiteType(website),
    openingHours: str(row.hours, 400),
    ...(rating !== undefined && rating >= 0 && rating <= 5 ? { rating } : {}),
    ...(reviewCount !== undefined && reviewCount >= 0 ? { reviewCount: Math.round(reviewCount) } : {}),
    ...(lat !== undefined && lng !== undefined ? { latitude: lat, longitude: lng } : {}),
    ...(placeUrl ? { placeUrl } : {}),
    websiteStatus: website ? 'confirmed' : 'unknown',
    verificationStatus: 'unverified',
  }
}

export function mapsRowsToRecords(rows: MapsListingRow[], category: string): BusinessDiscoveryRecord[] {
  const out: BusinessDiscoveryRecord[] = []
  rows.forEach((row, index) => {
    const rec = mapsRowToRecord(row, { category, index })
    if (rec) out.push(rec)
  })
  return out
}

// ── Circuit breaker (same shape as the Nominatim search provider) ──────────
const FAILS_BEFORE_COOLDOWN = 2
const COOLDOWN_MS = 60_000
let consecutiveFailures = 0
let cooldownUntil = 0

export function mapsSourceAvailable(now = Date.now()): boolean {
  return now >= cooldownUntil
}
export function recordMapsOutcome(ok: boolean, now = Date.now()): void {
  if (ok) { consecutiveFailures = 0; return }
  consecutiveFailures += 1
  if (consecutiveFailures >= FAILS_BEFORE_COOLDOWN) cooldownUntil = now + COOLDOWN_MS
}
export function mapsHealth(now = Date.now()): { state: 'ok' | 'cooling-down'; failures: number; cooldownMsLeft: number } {
  return { state: mapsSourceAvailable(now) ? 'ok' : 'cooling-down', failures: consecutiveFailures, cooldownMsLeft: Math.max(0, cooldownUntil - now) }
}
export function __resetMapsCircuitForTests(): void { consecutiveFailures = 0; cooldownUntil = 0 }

export function mapsSourceEnabled(): boolean {
  return process.env.ENABLE_MAPS_BUSINESS_SOURCE === 'true'
}

export interface MapsQuery { keyword: string; location: string; limit: number; latitude?: number; longitude?: number }

interface FetchDeps { fetchImpl?: typeof fetch; netlifyUrl?: string | null; secret: string; workerUrl?: string; workerSecret?: string; timeoutMs?: number }

async function postJson(fetchImpl: typeof fetch, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<MapsScrapeResult> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal })
    if (!res.ok) return { ok: false, rows: [], error: `HTTP ${res.status}` }
    const data = (await res.json()) as Partial<MapsScrapeResult>
    return { ok: data.ok !== false, blocked: !!data.blocked, rows: Array.isArray(data.rows) ? data.rows : [], error: data.error }
  } catch (e) {
    return { ok: false, rows: [], error: e instanceof Error ? e.message : 'request failed' }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Runs the maps scrape: the Netlify browser function first; the Beam worker when that path is blocked, errors or is
 * unavailable. Neither path tries to defeat Google's bot protection: a block simply ends the enhancement.
 */
export async function fetchMapsListings(q: MapsQuery, deps: FetchDeps): Promise<MapsScrapeResult> {
  const fetchImpl = deps.fetchImpl ?? fetch
  const timeoutMs = deps.timeoutMs ?? 45_000
  let last: MapsScrapeResult = { ok: false, rows: [], error: 'no maps worker configured' }
  if (deps.netlifyUrl) {
    last = await postJson(fetchImpl, deps.netlifyUrl, { 'x-internal-service-token': deps.secret }, q, timeoutMs)
    if (last.ok && !last.blocked && last.rows.length) return last
  }
  if (deps.workerUrl) {
    const w = await postJson(fetchImpl, `${deps.workerUrl.replace(/\/+$/, '')}/scrape`, deps.workerSecret ? { 'x-api-key': deps.workerSecret } : {}, q, timeoutMs)
    if (w.ok && !w.blocked && w.rows.length) return w
    if (!last.rows.length) last = w
  }
  return last
}
