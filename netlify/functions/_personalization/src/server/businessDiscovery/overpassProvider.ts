/**
 * Overpass API provider for OpenStreetMap business discovery.
 *
 * Queries Overpass to find businesses matching specific tags within a
 * geographic bounding box derived from a center point + radius.
 *
 * Follows the public instances' usage policy
 * (https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances):
 *  - ONE endpoint is asked at a time, in a fixed order. The next endpoint is tried only when the
 *    previous one failed, timed out or answered 429/503. There is no parallel fan-out and no retry
 *    loop on the same endpoint.
 *  - A 429/503 `Retry-After` closes that endpoint until it passes (and is reported to the caller as
 *    `retryAfterMs`). Nothing is sent to an endpoint that asked for quiet.
 *  - Request starts are spaced by one shared gate (OVERPASS_MIN_INTERVAL_MS), process-wide.
 *  - Answers are cached in memory keyed by the normalised query (bounded size and TTL), so repeating a
 *    search costs no request. Failures are never cached.
 *  - Every request has an explicit timeout (PER_REQUEST_TIMEOUT_MS), the stage has a hard budget
 *    (STAGE_DEADLINE_MS), the result cap is the named constant OVERPASS_RESULT_LIMIT, and a descriptive
 *    app User-Agent (OSM_USER_AGENT) is sent.
 *  - A per-endpoint circuit breaker opens an endpoint for COOLDOWN_MS after FAILURE_THRESHOLD
 *    consecutive failures.
 *  - When every endpoint is unavailable, throws `AllOverpassProvidersFailed` with a public-safe message;
 *    the public route turns it into a clear "busy / rate-limited, try again" answer.
 *
 * Endpoints: overpass-api.de (main), overpass.kumi.systems and lz4.overpass-api.de, all documented
 * public instances. maps.mail.ru and z.overpass-api.de were dropped: maps.mail.ru is a third party
 * outside the OSM Foundation's instances with no reason to send our users' searches there, and z. is a
 * second name for the same overpass-api.de cluster as lz4.
 */

import type { BusinessDiscoveryRecord, OverpassQueryOptions } from './types'
import { getNicheMapping, getSupportedNiches } from './nicheMappings'
import { createStageDeadline, type StageDeadline } from './deadline'
import { extractWebsiteAndSocial } from './websiteTags'
import { createStartGate } from './startGate'
import { BoundedTtlCache, OSM_USER_AGENT, OsmRateLimited, isBackoffStatus, parseRetryAfterMs } from './osmPolicy'

/** Ordered: the first healthy endpoint answers; the next is only a fallback. */
const DEFAULT_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
]

// Per-request timeout. Bounded so a single stuck endpoint cannot dominate.
const PER_REQUEST_TIMEOUT_MS = 6_000
/**
 * Hard budget for the whole Overpass stage (all endpoints tried in order).
 * Caps the stage at 9s so it fits inside the route's request budget.
 */
const STAGE_DEADLINE_MS = 9_000
/** Largest number of OSM elements one query returns (`out body N`). Kept at 50: the Lead Finder shows and scores
 *  at most 30 businesses, and a small cap keeps each public-instance query cheap. */
export const OVERPASS_RESULT_LIMIT = 50
const RESULT_LIMIT = OVERPASS_RESULT_LIMIT
/** Server-side query timeout written into every query (`[timeout:N]`), in seconds. */
export const OVERPASS_QUERY_TIMEOUT_S = 25
/** Minimum spacing between two request starts to any Overpass endpoint. */
export const OVERPASS_MIN_INTERVAL_MS = 1_000
/** Wait used when a 429/503 carries no (readable) Retry-After. */
const DEFAULT_BACKOFF_MS = 30_000
export const OVERPASS_CACHE_MAX_ENTRIES = 100
export const OVERPASS_CACHE_TTL_MS = 10 * 60_000
// Per-endpoint circuit breaker thresholds.
const FAILURE_THRESHOLD = 3
const COOLDOWN_MS = 60_000

const overpassGate = createStartGate(OVERPASS_MIN_INTERVAL_MS)
const overpassCache = new BoundedTtlCache<OverpassResult>(OVERPASS_CACHE_MAX_ENTRIES, OVERPASS_CACHE_TTL_MS)
/** endpoint → epoch ms until which it asked us to stay away (Retry-After). */
const backoffUntil = new Map<string, number>()

/** Cache key: the query with whitespace folded and coordinates rounded to ~100 m. */
export function overpassCacheKey(query: string): string {
  return query.replace(/\s+/g, ' ').trim().replace(/-?\d+\.\d{4,}/g, (n) => Number(n).toFixed(3))
}

// ── Circuit breaker (per mirror, module-scoped) ──────────────────────────────
// State is module-internal so it survives across calls within a single Node
// process (mirroring the upstream Overpass mirror outages we saw). Tests
// reset it via `__resetOverpassCircuitBreakerForTests`.

interface MirrorCircuit {
  consecutiveFailures: number
  openUntil: number // epoch ms; while Date.now < openUntil the mirror is skipped
}

const circuitByEndpoint: Map<string, MirrorCircuit> = new Map()

function recordSuccess(endpoint: string): void {
  // A mirror that works is tracked as well, so overpassHealth() counts every mirror that was tried.
  const c = circuitByEndpoint.get(endpoint) || { consecutiveFailures: 0, openUntil: 0 }
  c.consecutiveFailures = 0
  c.openUntil = 0
  circuitByEndpoint.set(endpoint, c)
}

function recordFailure(endpoint: string): void {
  const c = circuitByEndpoint.get(endpoint) || { consecutiveFailures: 0, openUntil: 0 }
  c.consecutiveFailures += 1
  if (c.consecutiveFailures >= FAILURE_THRESHOLD) {
    c.openUntil = Date.now() + COOLDOWN_MS
  }
  circuitByEndpoint.set(endpoint, c)
}

function isOpen(endpoint: string): boolean {
  const c = circuitByEndpoint.get(endpoint)
  if (!c) return false
  if (c.openUntil === 0) return false
  if (Date.now() >= c.openUntil) {
    // Cooldown expired: half-open — reset and allow one probe.
    c.openUntil = 0
    c.consecutiveFailures = 0
    return false
  }
  return true
}

/** Milliseconds until `endpoint` may be asked again: the later of its Retry-After deadline and its circuit cooldown. */
function eligibleInMs(endpoint: string, now: number): number {
  const circuit = circuitByEndpoint.get(endpoint)
  return Math.max(0, (backoffUntil.get(endpoint) ?? 0) - now, circuit && circuit.openUntil ? circuit.openUntil - now : 0)
}

/**
 * Retry hint for a failed search: the soonest any endpoint becomes eligible again. Only given when a rate limit
 * (Retry-After) is involved; a plain outage has no wait to report.
 */
function retryHintMs(allEndpoints: string[], now: number): number | undefined {
  if (!allEndpoints.some((e) => (backoffUntil.get(e) ?? 0) > now)) return undefined
  const waits = allEndpoints.map((e) => eligibleInMs(e, now)).filter((w) => w > 0)
  return waits.length ? Math.min(...waits) : undefined
}

/**
 * Marker error for "every Overpass mirror failed". The public route reads
 * `.userMessage` (a static, provider-internals-free copy) and translates it
 * to a 502. Carrying the marker on the error class lets the route stay
 * generic for unrelated throws without false positives.
 */
export class AllOverpassProvidersFailed extends Error {
  readonly userMessage =
    'Local business search is temporarily busy. Please try again in a moment or enter a business website manually to continue.'
  /** Set when at least one endpoint asked us to slow down: the shortest wait before trying again. */
  readonly retryAfterMs?: number
  constructor(message: string, retryAfterMs?: number) {
    super(message)
    this.name = 'AllOverpassProvidersFailed'
    this.retryAfterMs = retryAfterMs
  }
}

/**
 * Public, internals-free health summary of the Overpass mirrors seen by THIS server instance: how many have
 * been tried and how many are cooling down after repeated failures. No endpoint names or error text.
 */
export function overpassHealth(now: number = Date.now()): { tracked: number; coolingDown: number } {
  let coolingDown = 0
  for (const c of circuitByEndpoint.values()) if (c.openUntil !== 0 && now < c.openUntil) coolingDown++
  return { tracked: circuitByEndpoint.size, coolingDown }
}

/**
 * Test-only helper. Resets the per-mirror circuit breaker state so a fresh
 * test starts with all mirrors available. Not part of the public API.
 */
export function __resetOverpassCircuitBreakerForTests(): void {
  circuitByEndpoint.clear()
  backoffUntil.clear()
  overpassCache.clear()
  overpassGate.reset()
}

/**
 * Test-only helper. Returns a shallow snapshot of the per-mirror circuit
 * state (failures + openUntil epoch). Not part of the public API.
 */
export function __overpassCircuitStateForTests(): Record<string, { consecutiveFailures: number; openUntil: number }> {
  const out: Record<string, { consecutiveFailures: number; openUntil: number }> = {}
  for (const [endpoint, c] of circuitByEndpoint.entries()) {
    out[endpoint] = { consecutiveFailures: c.consecutiveFailures, openUntil: c.openUntil }
  }
  return out
}

/**
 * Test-only helper. Exposes the stage budgets so tests can assert that the
 * provider's worst case fits inside the route's request budget.
 */
export function __overpassBudgetForTests(): {
  perRequestTimeoutMs: number
  stageDeadlineMs: number
  /** Most requests one search can send: one per endpoint, in order. */
  maxRetries: number
} {
  return {
    perRequestTimeoutMs: PER_REQUEST_TIMEOUT_MS,
    stageDeadlineMs: STAGE_DEADLINE_MS,
    maxRetries: DEFAULT_ENDPOINTS.length,
  }
}

// OSM tags that indicate a business is closed or not operational.
const CLOSED_LIFEcycle_TAGS = [
  'abandoned',
  'disused',
  'demolished',
  'razed',
  'removed',
  'closed',
  'vacant',
  'proposed',
  'planned',
  'construction',
]

// Tags to extract from OSM elements.
const NAME_TAGS = ['name', 'name:en']
const PHONE_TAGS = ['phone', 'contact:phone', 'contact:mobile', 'mobile']
const EMAIL_TAGS = ['email', 'contact:email']
const ADDRESS_TAGS: Record<string, string> = {
  addr: 'address',
  'addr:street': 'street',
  'addr:city': 'city',
  'addr:state': 'region',
  'addr:postcode': 'postalCode',
  'addr:country': 'country',
}
// Website/social tags are parsed by extractWebsiteAndSocial (./websiteTags),
// which keeps social profiles out of the website field.
// Ownership hints. `brand` is the primary OSM franchise/chain tag; `owner` and
// `contact:person` are weaker ownership hints kept in the same field so
// classifyOwnership can use them as evidence (they are not strictly brands,
// so an unmatched value classifies as `unknown`, never as a chain).
// Wikidata-style tags (brand:wikidata etc.) are deliberately ignored.
const BRAND_TAGS = ['brand', 'owner', 'contact:person']

interface OverpassElement {
  type: 'node' | 'way' | 'relation'
  id: number
  tags?: Record<string, string>
  lat?: number
  lon?: number
}

interface OverpassResult {
  elements: OverpassElement[]
}

/**
 * Build the Overpass QL query for a niche's tag tuples.
 *
 * Each tuple becomes its OWN selector and the selectors are OR'd by the
 * surrounding union block. Overpass ANDs filters inside a single selector, so
 * the tuples must never be merged into one filter list.
 *
 * The previous implementation grouped the tuples by key and joined them into a
 * single filter chain, which produced e.g.
 *
 *   node["office"~"^(estate_agent|insurance)$"]["shop"="real_estate"](bbox)
 *
 * — an element carrying BOTH an office and a shop tag. No real business does
 * that, so every niche that spans more than one tag key (real-estate,
 * restaurants-food, ecommerce, beauty, wellness-fitness, …) returned zero
 * results and Lead Finder searches came back empty. See the regression test in
 * `src/server/businessDiscovery/__tests__/overpassQuery.test.ts`.
 */
export function buildOverpassQuery(options: OverpassQueryOptions): string {
  const { south, west, north, east, tags, limit = RESULT_LIMIT } = options

  const bbox = `(${south},${west},${north},${east})`

  // Dedupe: a niche may list the same tuple twice (e.g. `spa` in both beauty
  // and wellness), and repeating a selector only duplicates rows.
  const selectors = Array.from(
    new Set(tags.map(([key, value]) => `["${key}"="${value.replace(/"/g, '\\"')}"]`)),
  )

  if (selectors.length === 0) {
    return `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}];();out body ${limit};`
  }

  const parts: string[] = []
  for (const selector of selectors) {
    parts.push(`node${selector}${bbox};`)
    parts.push(`way${selector}${bbox};`)
    parts.push(`relation${selector}${bbox};`)
  }

  // The trailing `(._;>;)` expands each way/relation into its member nodes so
  // the normalizer sees real coordinates instead of only a way id.
  return `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}];(${parts.join('')}(._;>;););out body ${limit};`
}

function isClosed(tags: Record<string, string> | undefined): boolean {
  if (!tags) return false

  for (const tag of CLOSED_LIFEcycle_TAGS) {
    const value = tags[tag]
    if (value === 'yes' || value === '1' || value === 'true') {
      return true
    }
  }

  // Check for lifecycle prefixes
  for (const key of Object.keys(tags)) {
    for (const closedTag of CLOSED_LIFEcycle_TAGS) {
      if (key.startsWith(`${closedTag}:`) && (tags[key] === 'yes' || tags[key] === '1')) {
        return true
      }
    }
  }

  return false
}

function extractFirst(tags: Record<string, string> | undefined, keys: string[]): string | undefined {
  if (!tags) return undefined
  for (const key of keys) {
    const value = tags[key]
    if (value && value.trim()) {
      return value.trim()
    }
  }
  return undefined
}

/**
 * Normalizes one OSM element into a business record.
 *
 * Returns `null` when the element cannot be a lead. An element without a
 * name is NOT a business as far as the Lead Finder is concerned: emitting a
 * placeholder ("Unnamed Business") would put a fabricated name in front of the
 * user, which is exactly what the "no fabrication" contract forbids. The
 * Nominatim fallback provider applies the same rule.
 */
function normalizeElement(
  element: OverpassElement,
  category: string,
): BusinessDiscoveryRecord | null {
  const tags = element.tags || {}

  const name = extractFirst(tags, NAME_TAGS)
  // Never fabricate a business: a POI without a usable name is not a lead.
  if (!name) return null
  const phone = extractFirst(tags, PHONE_TAGS)
  const email = extractFirst(tags, EMAIL_TAGS)

  const links = extractWebsiteAndSocial(tags)

  const addressParts: string[] = []
  let city: string | undefined
  let region: string | undefined
  let postalCode: string | undefined
  let country: string | undefined

  for (const [osmKey, displayKey] of Object.entries(ADDRESS_TAGS)) {
    const value = tags[osmKey]
    if (value && value.trim()) {
      if (displayKey === 'address') {
        addressParts.push(value.trim())
      } else if (displayKey === 'city') {
        city = value.trim()
      } else if (displayKey === 'region') {
        region = value.trim()
      } else if (displayKey === 'postalCode') {
        postalCode = value.trim()
      } else if (displayKey === 'country') {
        country = value.trim()
      }
    }
  }

  const address = addressParts.join(', ') || undefined

  const osmType = element.type as 'node' | 'way' | 'relation'
  const osmId = String(element.id)

  return {
    id: `osm-${osmType}-${osmId}`,
    source: 'OPENSTREETMAP',
    osmType,
    osmId,
    name,
    category,
    address,
    city,
    region,
    postalCode,
    country,
    latitude: element.lat,
    longitude: element.lon,
    phone,
    email,
    website: links.website,
    facebook: links.facebook,
    instagram: links.instagram,
    whatsapp: links.whatsapp,
    youtube: links.youtube,
    linkedin: links.linkedin,
    tiktok: links.tiktok,
    openingHours: tags['opening_hours'],
    operator: tags['operator'],
    brand: extractFirst(tags, BRAND_TAGS),
    websiteStatus: links.websiteStatus,
    verificationStatus: 'unverified',
    rawSource: tags,
  }
}

function buildBoundingBox(
  latitude: number,
  longitude: number,
  radiusMiles: number,
): { south: number; west: number; north: number; east: number } {
  // Approximate conversion: 1 degree latitude ≈ 69 miles
  // 1 degree longitude ≈ 69 * cos(latitude) miles
  const earthRadiusMiles = 3958.8
  const radiusRad = radiusMiles / earthRadiusMiles

  const latRad = (latitude * Math.PI) / 180
  const north = latitude + (radiusRad * 180) / Math.PI
  const south = latitude - (radiusRad * 180) / Math.PI
  const east = longitude + (radiusRad * 180) / (Math.PI * Math.cos(latRad))
  const west = longitude - (radiusRad * 180) / (Math.PI * Math.cos(latRad))

  return { south, west, north, east }
}

export interface DiscoverBusinessesOptions {
  niche: string
  latitude: number
  longitude: number
  radiusMiles: number
  limit?: number
  /**
   * The caller's abort signal (the route's request budget).
   *
   * When it fires, every in-flight mirror request is cancelled: a spent
   * budget must cancel the upstream work instead of letting it linger on a
   * socket after the caller has already been answered.
   */
  signal?: AbortSignal
  /**
   * Test/operator override. Allows injecting a custom list of Overpass
   * mirrors (e.g. a loopback URL in tests). Defaults to the public mirrors.
   * Not part of the public API surface — callers should not rely on it.
   */
  __endpoints?: string[]
}

/** Rejects as soon as `signal` aborts, even when `work` (e.g. a body read that stalled) never settles. */
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abortErr = () => { const e = new Error('The operation was aborted'); e.name = 'AbortError'; return e }
    if (signal.aborted) { reject(abortErr()); return }
    const onAbort = () => reject(abortErr())
    signal.addEventListener('abort', onAbort, { once: true })
    work.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v) },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e) },
    )
  })
}

/** One request to one endpoint. Resolves with the payload; rejects with OsmRateLimited on 429/503, else Error. */
async function requestEndpoint(
  endpoint: string,
  query: string,
  signals: AbortSignal[],
  deadline: StageDeadline,
): Promise<OverpassResult> {
  // One controller covers the gate wait, the request AND reading the body: the per-request timeout, the stage
  // budget and the caller's cancellation all stay active until the payload has been read.
  const controller = new AbortController()
  const abortAll = () => controller.abort()
  const listeners: Array<() => void> = []
  for (const sg of signals) {
    if (sg.aborted) controller.abort()
    else { sg.addEventListener('abort', abortAll, { once: true }); listeners.push(() => sg.removeEventListener('abort', abortAll)) }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    // Polite spacing between request starts; abortable so a spent budget frees the slot.
    await overpassGate.reserve(controller.signal)

    // Another search may have been told to back off this endpoint while this one waited its turn.
    const blockedFor = (backoffUntil.get(endpoint) ?? 0) - Date.now()
    if (blockedFor > 0) throw new OsmRateLimited('overpass', blockedFor)

    const budgetLeft = deadline.remaining()
    if (budgetLeft <= 0) throw new Error('Overpass stage budget spent')
    timer = setTimeout(() => controller.abort(), Math.min(PER_REQUEST_TIMEOUT_MS, budgetLeft))

    const response = await abortable(fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': OSM_USER_AGENT,
        Accept: 'application/json',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    }), controller.signal)

    if (isBackoffStatus(response.status)) {
      const wait = parseRetryAfterMs(response.headers?.get?.('retry-after'), DEFAULT_BACKOFF_MS)
      throw new OsmRateLimited('overpass', wait, response.status)
    }
    if (!response.ok) {
      throw new Error(`Overpass HTTP ${response.status}`)
    }
    const result = (await abortable(Promise.resolve(response.json()), controller.signal)) as OverpassResult & { remark?: string }
    // Overpass answers 200 with a `remark` when the query ran out of time or memory; what came with it may be partial.
    if (typeof result?.remark === 'string' && /runtime error|timed out|out of memory/i.test(result.remark)) {
      throw new Error('Overpass query did not complete')
    }
    // A 200 that is not an Overpass answer must not stop the fallback. `{ elements: [] }` is an honest empty answer.
    if (!Array.isArray(result?.elements)) throw new Error('Overpass answer had no elements')
    return result
  } finally {
    if (timer) clearTimeout(timer)
    for (const remove of listeners) remove()
  }
}

export async function discoverBusinesses(options: DiscoverBusinessesOptions): Promise<BusinessDiscoveryRecord[]> {
  const { niche, latitude, longitude, radiusMiles, limit = 30, __endpoints, signal } = options

  const mapping = getNicheMapping(niche)
  if (!mapping) {
    throw new Error(`Unsupported niche: "${niche}". Supported niches: ${getSupportedNiches().join(', ')}`)
  }

  const bbox = buildBoundingBox(latitude, longitude, radiusMiles)
  const query = buildOverpassQuery({
    south: bbox.south,
    west: bbox.west,
    north: bbox.north,
    east: bbox.east,
    tags: mapping.tags,
    limit: Math.min(limit * 3, RESULT_LIMIT),
  })

  // Repeat searches are answered from memory: no request, no gate wait.
  const cacheKey = overpassCacheKey(query)
  let chosen = overpassCache.get(cacheKey) ?? null

  if (!chosen) {
    const allEndpoints = __endpoints ?? DEFAULT_ENDPOINTS
    const now = Date.now()
    // Endpoints whose circuit is open, or that asked us to wait (Retry-After), are skipped entirely.
    const endpoints = allEndpoints.filter((endpoint) => !isOpen(endpoint) && (backoffUntil.get(endpoint) ?? 0) <= now)

    if (endpoints.length === 0) {
      const allRateLimited = allEndpoints.every((e) => (backoffUntil.get(e) ?? 0) > now)
      throw new AllOverpassProvidersFailed(
        allRateLimited
          ? 'All Overpass providers failed: every endpoint asked us to slow down (rate limited)'
          : 'All Overpass providers failed: every mirror is temporarily disabled',
        retryHintMs(allEndpoints, now),
      )
    }

    const deadline = createStageDeadline('overpass', STAGE_DEADLINE_MS)
    // Cancels the in-flight request when the stage budget expires or the caller's budget does.
    const stageController = new AbortController()
    const abortStage = () => stageController.abort()
    if (signal) {
      if (signal.aborted) stageController.abort()
      else signal.addEventListener('abort', abortStage, { once: true })
    }
    deadline.signal.addEventListener('abort', abortStage, { once: true })

    let lastError = null as Error | null
    try {
      // Sequential: one endpoint at a time, the next only after the previous one failed.
      for (const endpoint of endpoints) {
        if (deadline.expired() || stageController.signal.aborted) break
        try {
          const result = await requestEndpoint(endpoint, query, [stageController.signal], deadline)
          recordSuccess(endpoint)
          chosen = result
          break
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err))
          // Cancelled by the stage budget or the caller: the endpoint did not misbehave.
          if (deadline.expired() || stageController.signal.aborted) break
          if (err instanceof OsmRateLimited) {
            // Keep the LONGEST deadline: a shorter Retry-After arriving later must not shorten an active backoff.
            backoffUntil.set(endpoint, Math.max(backoffUntil.get(endpoint) ?? 0, Date.now() + err.retryAfterMs))
          } else {
            recordFailure(endpoint)
          }
        }
      }
    } finally {
      stageController.abort()
    }

    if (!chosen || !chosen.elements) {
      throw new AllOverpassProvidersFailed(
        lastError
          ? `All Overpass providers failed: ${lastError.message}`
          : 'All Overpass providers failed',
        // The soonest any endpoint is eligible again (Retry-After deadlines and circuit cooldowns), whatever the last error was.
        retryHintMs(allEndpoints, Date.now()),
      )
    }
    overpassCache.set(cacheKey, chosen)
  }

  // Filter closed businesses and normalize
  const records: BusinessDiscoveryRecord[] = []
  const seen = new Set<string>()

  const seenOsmIds = new Set<string>()
  for (const element of chosen.elements) {
    if (isClosed(element.tags)) continue
    // The same OSM object can appear twice (e.g. as a way member and in its own right).
    const osmKey = `${element.type}/${element.id}`
    if (seenOsmIds.has(osmKey)) continue
    seenOsmIds.add(osmKey)

    const record = normalizeElement(element, mapping.label)
    // A nameless OSM element is not a lead — never emit a placeholder name.
    if (!record) continue

    // Deduplicate by normalized name + approximate location
    const dedupeKey = `${record.name.toLowerCase()}-${record.city || ''}-${record.region || ''}`.trim()
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)

    records.push(record)

    if (records.length >= limit) break
  }

  return records
}