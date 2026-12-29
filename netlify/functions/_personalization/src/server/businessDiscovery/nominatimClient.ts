/**
 * THE Nominatim client. Every request this app sends to nominatim.openstreetmap.org goes through
 * `nominatimGetJson`: the Lead Finder's geocoder, its business-list search and the Outreach site-shot
 * map background. One module means one rate gate, one cache and one rate-limit memory
 * (https://operations.osmfoundation.org/policies/nominatim/):
 *
 *  - at most one request start per second (the shared gate in nominatimRateGate.ts);
 *  - an identifying User-Agent that names the app only (OSM_USER_AGENT);
 *  - answers are cached (bounded, TTL), so the same address or query is not asked twice;
 *  - a 429/503 is honoured: its Retry-After closes the client until it passes, so nothing keeps
 *    knocking on a service that asked for quiet. No autocomplete and no bulk use: callers issue one
 *    request per user action.
 */
import { reserveNominatimStart } from './nominatimRateGate'
import { BoundedTtlCache, OSM_USER_AGENT, OsmRateLimited, isBackoffStatus, parseRetryAfterMs } from './osmPolicy'
import type { GeocodeResult } from './types'

export const NOMINATIM_BASE_URL = 'https://nominatim.openstreetmap.org'
export const NOMINATIM_CACHE_MAX_ENTRIES = 300
export const NOMINATIM_CACHE_TTL_MS = 6 * 60 * 60_000
/** Wait used when a 429/503 carries no (readable) Retry-After. */
export const NOMINATIM_DEFAULT_BACKOFF_MS = 60_000
export const NOMINATIM_DEFAULT_TIMEOUT_MS = 12_000

const cache = new BoundedTtlCache<unknown>(NOMINATIM_CACHE_MAX_ENTRIES, NOMINATIM_CACHE_TTL_MS)
let blockedUntil = 0

export interface NominatimGetOptions {
  signal?: AbortSignal
  /** Overall bound: covers the time queued at the gate AND the request itself. */
  timeoutMs?: number
  /**
   * Per-request allowance that starts only once the gate has admitted the request (so time spent queued does not eat it).
   * `timeoutMs` still bounds queue + request together; defaults to `timeoutMs`.
   */
  requestTimeoutMs?: number
  /** Injected fetch (tests, and callers that already hold one). Defaults to the global fetch at call time. */
  fetchImpl?: typeof fetch
  /** Prefix of the Error message for a non-OK answer, e.g. "Nominatim geocoding failed". */
  errorLabel?: string
}

/** Same request, same key: query text is case/whitespace-folded and params are sorted. */
export function nominatimCacheKey(rawUrl: string): string {
  const url = new URL(rawUrl)
  const params = [...url.searchParams.entries()]
    .map(([k, v]) => [k, k === 'q' ? v.trim().replace(/\s+/g, ' ').toLowerCase() : v] as const)
    .sort(([a], [b]) => a.localeCompare(b))
  return `${url.origin}${url.pathname}?${params.map(([k, v]) => `${k}=${v}`).join('&')}`
}

export async function nominatimGetJson(rawUrl: string, options: NominatimGetOptions = {}): Promise<unknown> {
  const key = nominatimCacheKey(rawUrl)
  const hit = cache.get(key)
  if (hit !== undefined) return hit

  const now = Date.now()
  if (now < blockedUntil) throw new OsmRateLimited('nominatim', blockedUntil - now)

  // The deadline and the caller's cancellation cover the time queued at the gate as well as the request itself.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? NOMINATIM_DEFAULT_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  if (options.signal) {
    if (options.signal.aborted) controller.abort()
    else options.signal.addEventListener('abort', onAbort, { once: true })
  }
  let requestTimer: ReturnType<typeof setTimeout> | undefined
  try {
    await reserveNominatimStart(controller.signal)
    if (options.requestTimeoutMs !== undefined) {
      // Admitted: from here the request has its own full allowance, still capped by the overall timeout above.
      requestTimer = setTimeout(() => controller.abort(), options.requestTimeoutMs)
      if (options.timeoutMs === undefined) clearTimeout(timer)
    }
    // Another request may have been told to back off while this one waited its turn.
    const afterGate = Date.now()
    if (afterGate < blockedUntil) throw new OsmRateLimited('nominatim', blockedUntil - afterGate)
    const res = await (options.fetchImpl ?? fetch)(rawUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' },
    })
    if (isBackoffStatus(res.status)) {
      const wait = parseRetryAfterMs(res.headers?.get?.('retry-after'), NOMINATIM_DEFAULT_BACKOFF_MS)
      blockedUntil = Math.max(blockedUntil, Date.now() + wait)
      // Report what is LEFT of the shared backoff (an overlapping longer one may be active), not only this response's wait.
      throw new OsmRateLimited('nominatim', Math.max(0, blockedUntil - Date.now()), res.status)
    }
    if (!res.ok) throw new Error(`${options.errorLabel ?? 'Nominatim request failed'}: HTTP ${res.status}`)
    const data = await res.json()
    cache.set(key, data)
    return data
  } finally {
    clearTimeout(timer)
    if (requestTimer) clearTimeout(requestTimer)
    options.signal?.removeEventListener('abort', onAbort)
  }
}

interface NominatimGeocodeRow {
  lat?: string
  lon?: string
  display_name?: string
  boundingbox?: [string, string, string, string]
}

/**
 * Text → coordinates. The ONLY geocoding entry point: `geocodeLocation` (Lead Finder) and
 * `geocodeAddress` (site-shot) both call it. Resolves null when Nominatim has no match;
 * rejects when the service fails or rate-limits.
 */
export async function geocodeText(text: string, options: NominatimGetOptions = {}): Promise<GeocodeResult | null> {
  const url = new URL('/search', NOMINATIM_BASE_URL)
  url.searchParams.set('q', text.trim())
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('limit', '1')
  url.searchParams.set('addressdetails', '1')
  const rows = (await nominatimGetJson(url.toString(), { errorLabel: 'Nominatim geocoding failed', ...options })) as NominatimGeocodeRow[] | null
  const row = Array.isArray(rows) ? rows[0] : undefined
  if (!row) return null
  const latitude = parseFloat(row.lat ?? '')
  const longitude = parseFloat(row.lon ?? '')
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) throw new Error('Invalid coordinates returned from geocoding')
  return {
    latitude,
    longitude,
    displayName: row.display_name ?? '',
    boundingBox: row.boundingbox?.map(Number) as [number, number, number, number] | undefined,
  }
}

/** Seconds a caller should wait before trying again, or 0 when the client is open. */
export function nominatimRetryAfterMs(now: number = Date.now()): number {
  return Math.max(0, blockedUntil - now)
}

/** Test-only: forget the cache and any remembered rate-limit. */
export function __resetNominatimClientForTests(): void {
  cache.clear()
  blockedUntil = 0
}
