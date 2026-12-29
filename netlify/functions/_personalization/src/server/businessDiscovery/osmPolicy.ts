/**
 * Shared usage-policy helpers for the free OpenStreetMap services the Lead Finder uses
 * (Overpass API and Nominatim).
 *
 *  - Overpass: https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
 *  - Nominatim: https://operations.osmfoundation.org/policies/nominatim/
 *
 * Nothing here talks to the network.
 */

/**
 * The User-Agent every request to an OSM service carries. It names the APP only (a generic app name plus
 * the public site address), never a person, an email address or any account detail. Browsers cannot set this
 * header; it is sent from the server runtime (Next route / Netlify function), where fetch allows it.
 */
export const OSM_USER_AGENT = 'SmartVideoGO-AI/1.0 (https://go.smartvid.app; lead finder)'

/** Attribution text OSM's licence (ODbL) asks for wherever OSM-derived data is shown or exported. */
export const OSM_ATTRIBUTION_TEXT = '© OpenStreetMap contributors (ODbL)'
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright'
/** Single line for exports. */
export const OSM_ATTRIBUTION_LINE = `${OSM_ATTRIBUTION_TEXT} - ${OSM_COPYRIGHT_URL}`

/** Absolute ceiling for a Retry-After we will honour (24 h): a server asking for an hour is obeyed in full; only an absurd value is clamped. */
export const MAX_RETRY_AFTER_MS = 24 * 60 * 60_000

/** Error for "the service asked us to slow down". Carries how long to wait. */
export class OsmRateLimited extends Error {
  readonly retryAfterMs: number
  readonly service: 'overpass' | 'nominatim'
  constructor(service: 'overpass' | 'nominatim', retryAfterMs: number, status?: number) {
    super(`${service === 'overpass' ? 'Overpass' : 'Nominatim'} rate limited${status ? ` (HTTP ${status})` : ''}; retry in ${Math.ceil(retryAfterMs / 1000)}s`)
    this.name = 'OsmRateLimited'
    this.service = service
    this.retryAfterMs = retryAfterMs
  }
}

/**
 * Reads a Retry-After header (delta-seconds or an HTTP date) as milliseconds, clamped to
 * [0, MAX_RETRY_AFTER_MS]. A missing or unreadable header gives `fallbackMs`.
 */
export function parseRetryAfterMs(value: string | null | undefined, fallbackMs: number, now: number = Date.now()): number {
  const clamp = (ms: number) => Math.max(0, Math.min(MAX_RETRY_AFTER_MS, ms))
  const raw = value?.trim()
  if (!raw) return clamp(fallbackMs)
  if (/^\d+(\.\d+)?$/.test(raw)) return clamp(Number(raw) * 1000)
  const at = Date.parse(raw)
  return Number.isFinite(at) ? clamp(at - now) : clamp(fallbackMs)
}

/** True for an HTTP status that means "slow down / try later" (and carries a Retry-After when the server sets it). */
export function isBackoffStatus(status: number): boolean {
  return status === 429 || status === 503
}

/** A small in-memory cache with a TTL and a hard entry cap (oldest entry evicted first). No timers. */
export class BoundedTtlCache<T> {
  private readonly map = new Map<string, { value: T; expiresAt: number }>()
  constructor(private readonly maxEntries: number, private readonly ttlMs: number) {}

  get size(): number { return this.map.size }

  get(key: string): T | undefined {
    const hit = this.map.get(key)
    if (!hit) return undefined
    if (hit.expiresAt <= Date.now()) { this.map.delete(key); return undefined }
    this.map.delete(key) // re-insert: most recently used last
    this.map.set(key, hit)
    return hit.value
  }

  set(key: string, value: T): void {
    this.map.delete(key)
    this.map.set(key, { value, expiresAt: Date.now() + this.ttlMs })
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next().value
      if (oldest === undefined) break
      this.map.delete(oldest)
    }
  }

  clear(): void { this.map.clear() }
}
